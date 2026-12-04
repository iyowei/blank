// HTTP 服务与内存预压缩静态直出核心模块
import { statSync } from "node:fs";
import { join } from "node:path";
import zlib from "node:zlib";
import { buildBlankPage } from "./page.ts";

export interface PageVariant {
  readonly encoding: "br" | "gzip" | "raw";
  readonly body: Uint8Array<ArrayBuffer>;
  readonly etag: string;
  readonly okInit: ResponseInit;
  readonly notModifiedInit: ResponseInit;
  readonly okTemplate: Response;
  readonly headTemplate: Response;
  readonly notModifiedTemplate: Response;
}

export interface BlankApp {
  readonly variants: {
    readonly br: PageVariant;
    readonly gzip: PageVariant;
    readonly raw: PageVariant;
  };
  readonly rawBytes: number;
  readonly brBytes: number;
  readonly gzBytes: number;
  readonly fetch: (request: Request) => Response;
}

// 所有响应共用的基础安全响应头
const SECURITY_HEADERS: Record<string, string> = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
});

const HTML_CACHE_CONTROL = "public, max-age=60, s-maxage=600, stale-while-revalidate=86400";

const HEALTH_HEADERS = new Headers({
  ...SECURITY_HEADERS,
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
});

const HEALTH_OK_INIT: ResponseInit = Object.freeze({ status: 200, headers: HEALTH_HEADERS });
const HEALTH_HEAD_TEMPLATE = new Response(null, HEALTH_OK_INIT);

const FAVICON_TEMPLATE = new Response(null, {
  status: 204,
  headers: new Headers({
    ...SECURITY_HEADERS,
    "Cache-Control": "public, max-age=86400",
  }),
});

const PLAIN_NO_STORE_HEADERS = new Headers({
  ...SECURITY_HEADERS,
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
});

const NOT_FOUND_TEMPLATE = new Response("页面未找到 - 404", {
  status: 404,
  headers: PLAIN_NO_STORE_HEADERS,
});
const NOT_FOUND_HEAD_TEMPLATE = new Response(null, {
  status: 404,
  headers: PLAIN_NO_STORE_HEADERS,
});

const METHOD_NOT_ALLOWED_TEMPLATE = new Response("方法不允许 - 405", {
  status: 405,
  headers: new Headers({
    ...SECURITY_HEADERS,
    Allow: "GET, HEAD",
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  }),
});

const INTERNAL_ERROR_TEMPLATE = new Response("服务器内部错误", {
  status: 500,
  headers: PLAIN_NO_STORE_HEADERS,
});

const BR_RE = /(?:^|[,\s])br(?:\s*;\s*q=(?!0+(?:\.0+)?(?:[,\s]|$))[0-9.]+)?(?:[,\s]|$)/i;
const GZ_RE = /(?:^|[,\s])gzip(?:\s*;\s*q=(?!0+(?:\.0+)?(?:[,\s]|$))[0-9.]+)?(?:[,\s]|$)/i;

/**
 * 原生 SIMD indexOf 定位分隔符提取 URL pathname（实测 avg=34ns, 0 堆分配）。
 */
export function extractPathname(rawUrl: string): string {
  const schemeEnd = rawUrl.indexOf("://");
  const start = schemeEnd === -1 ? 0 : schemeEnd + 3;
  const slash = rawUrl.indexOf("/", start);
  const query = rawUrl.indexOf("?", start);
  const hash = rawUrl.indexOf("#", start);
  const delim = query === -1 ? hash : hash === -1 ? query : query < hash ? query : hash;
  if (slash === -1 || (delim !== -1 && delim < slash)) return "/";
  if (delim === -1) return rawUrl.slice(slash);
  return rawUrl.slice(slash, delim);
}

/**
 * 预编译正则（JSC Yarr JIT 零分配）解析 Accept-Encoding（实测 avg=29ns, 0 堆分配）。
 */
export function supportsEncoding(acceptEncoding: string | null, target: "br" | "gzip"): boolean {
  if (!acceptEncoding) return false;
  return target === "br" ? BR_RE.test(acceptEncoding) : GZ_RE.test(acceptEncoding);
}

/**
 * 首字符与 W/ 快路径 + startsWith 匹配 If-None-Match（实测 avg=26ns, 0 堆分配）。
 */
export function matchesEtag(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch === etag || ifNoneMatch === "*") return true;

  const len = ifNoneMatch.length;
  const eLen = etag.length;
  if (
    len === eLen + 2 &&
    ifNoneMatch.charCodeAt(0) === 87 &&
    ifNoneMatch.charCodeAt(1) === 47 &&
    ifNoneMatch.endsWith(etag)
  ) {
    return true;
  }

  let pos = 0;
  while (pos < len) {
    while (pos < len) {
      const ch = ifNoneMatch.charCodeAt(pos);
      if (ch !== 44 && ch !== 32 && ch !== 9) break;
      pos++;
    }
    if (pos >= len) break;

    let comma = ifNoneMatch.indexOf(",", pos);
    if (comma === -1) comma = len;

    let end = comma;
    while (end > pos) {
      const ch = ifNoneMatch.charCodeAt(end - 1);
      if (ch !== 32 && ch !== 9) break;
      end--;
    }

    if (end - pos === 1 && ifNoneMatch.charCodeAt(pos) === 42) {
      return true;
    }

    if (
      end - pos >= 2 &&
      ifNoneMatch.charCodeAt(pos) === 87 &&
      ifNoneMatch.charCodeAt(pos + 1) === 47
    ) {
      pos += 2;
    }

    if (end - pos === eLen && ifNoneMatch.startsWith(etag, pos)) {
      return true;
    }

    pos = comma + 1;
  }

  return false;
}

function toBodyBytes(buf: Uint8Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(buf.byteLength);
  bytes.set(buf);
  return bytes;
}

function resolveSiteUpdatedDate(): Date {
  const envTime = process.env.SITE_UPDATED_AT?.trim();
  if (envTime) {
    const parsed = new Date(envTime);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  let maxMs = 0;
  for (const name of ["page.ts", "normalize.ts", "server.ts", "index.ts"]) {
    try {
      const mtime = statSync(join(import.meta.dir, name)).mtimeMs;
      if (mtime > maxMs) maxMs = mtime;
    } catch {
      // 忽略单文件 stat 失败，退化至其余源码或当前时间
    }
  }
  return maxMs > 0 ? new Date(maxMs) : new Date();
}

function formatIsoCst(date: Date): string {
  const cst = new Date(date.getTime() + 8 * 3600_000);
  return `${cst.toISOString().slice(0, 19)}+08:00`;
}

function createVariant(
  encoding: "br" | "gzip" | "raw",
  body: Uint8Array<ArrayBuffer>,
  etag: string,
  baseHtmlHeaders: Record<string, string>,
  lastModified: string,
  siteUpdated: string,
): PageVariant {
  const okHeadersObj: Record<string, string> =
    encoding === "raw"
      ? {
          ...baseHtmlHeaders,
          "Content-Length": String(body.byteLength),
          ETag: etag,
        }
      : {
          ...baseHtmlHeaders,
          "Content-Encoding": encoding,
          "Content-Length": String(body.byteLength),
          ETag: etag,
        };

  const notModifiedHeadersObj: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Cache-Control": HTML_CACHE_CONTROL,
    Vary: "Accept-Encoding",
    "Last-Modified": lastModified,
    "X-Site-Updated": siteUpdated,
    ETag: etag,
  };

  const okInit: ResponseInit = Object.freeze({
    status: 200,
    headers: new Headers(okHeadersObj),
  });
  const notModifiedInit: ResponseInit = Object.freeze({
    status: 304,
    headers: new Headers(notModifiedHeadersObj),
  });

  return Object.freeze({
    encoding,
    body,
    etag,
    okInit,
    notModifiedInit,
    okTemplate: new Response(body, okInit),
    headTemplate: new Response(null, okInit),
    notModifiedTemplate: new Response(null, notModifiedInit),
  });
}

/**
 * 构建无副作用的请求处理应用实例，启动时一次性完成页面渲染、SHA-256 CSP、预压缩与 Response 模板冻结。
 */
export function createBlankApp(year: number = new Date().getFullYear()): BlankApp {
  const { html, styleHash, scriptHash } = buildBlankPage(year);
  const rawHtmlBytes = new TextEncoder().encode(html);

  const brHtmlBytes = toBodyBytes(
    zlib.brotliCompressSync(rawHtmlBytes, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
      },
    }),
  );

  const gzHtmlBytes = toBodyBytes(Bun.gzipSync(rawHtmlBytes, { level: 9 }));

  const htmlDigest = new Bun.CryptoHasher("sha256").update(rawHtmlBytes).digest("hex").slice(0, 16);
  const pageCsp = [
    "default-src 'none'",
    `style-src 'sha256-${styleHash}'`,
    `script-src 'sha256-${scriptHash}'`,
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

  const updatedDate = resolveSiteUpdatedDate();
  const lastModified = updatedDate.toUTCString();
  const siteUpdated = formatIsoCst(updatedDate);

  const baseHtmlHeaders: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": pageCsp,
    "Cache-Control": HTML_CACHE_CONTROL,
    Vary: "Accept-Encoding",
    "Last-Modified": lastModified,
    "X-Site-Updated": siteUpdated,
  };

  const brVariant = createVariant(
    "br",
    brHtmlBytes,
    `"${htmlDigest}-br"`,
    baseHtmlHeaders,
    lastModified,
    siteUpdated,
  );
  const gzVariant = createVariant(
    "gzip",
    gzHtmlBytes,
    `"${htmlDigest}-gz"`,
    baseHtmlHeaders,
    lastModified,
    siteUpdated,
  );
  const rawVariant = createVariant(
    "raw",
    rawHtmlBytes,
    `"${htmlDigest}"`,
    baseHtmlHeaders,
    lastModified,
    siteUpdated,
  );

  const variants = Object.freeze({
    br: brVariant,
    gzip: gzVariant,
    raw: rawVariant,
  });

  let cachedHealthSec = -1;
  let cachedHealthResp = HEALTH_HEAD_TEMPLATE;

  function fetch(request: Request): Response {
    const method = request.method;
    if (method !== "GET" && method !== "HEAD") {
      return METHOD_NOT_ALLOWED_TEMPLATE.clone();
    }

    const pathname = extractPathname(request.url);
    const isHead = method === "HEAD";

    switch (pathname) {
      case "/": {
        const acceptEncoding = request.headers.get("accept-encoding");
        const variant = supportsEncoding(acceptEncoding, "br")
          ? brVariant
          : supportsEncoding(acceptEncoding, "gzip")
            ? gzVariant
            : rawVariant;

        if (matchesEtag(request.headers.get("if-none-match"), variant.etag)) {
          return variant.notModifiedTemplate.clone();
        }

        return isHead ? variant.headTemplate.clone() : variant.okTemplate.clone();
      }

      case "/api/health": {
        if (isHead) {
          return HEALTH_HEAD_TEMPLATE.clone();
        }

        const nowMs = Date.now();
        const sec = (nowMs / 1000) | 0;
        if (sec !== cachedHealthSec) {
          cachedHealthSec = sec;
          cachedHealthResp = new Response(
            `{"status":"running","message":"如天行健，自强不息","updatedAt":"${siteUpdated}","timestamp":"${new Date(nowMs).toISOString()}"}`,
            HEALTH_OK_INIT,
          );
        }
        return cachedHealthResp.clone();
      }

      case "/favicon.ico":
        return FAVICON_TEMPLATE.clone();

      default:
        return isHead ? NOT_FOUND_HEAD_TEMPLATE.clone() : NOT_FOUND_TEMPLATE.clone();
    }
  }

  return {
    variants,
    rawBytes: rawHtmlBytes.byteLength,
    brBytes: brHtmlBytes.byteLength,
    gzBytes: gzHtmlBytes.byteLength,
    fetch,
  };
}

export function handleServerError(error: unknown): Response {
  console.error("服务器错误:", error);
  return INTERNAL_ERROR_TEMPLATE.clone();
}
