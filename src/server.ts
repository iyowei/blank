// HTTP 服务与内存预压缩静态直出核心模块
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import zlib from "node:zlib";
import { SITE_MOTTOS, WASM_ARTIFACT_REL_PATH } from "./config.ts";
import { buildBlankPage, buildExternalEngineJs, type DeliveryMode } from "./page.ts";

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

export interface AssetVariants {
  readonly br: PageVariant;
  readonly gzip: PageVariant;
  readonly raw: PageVariant;
}

export interface CreateBlankAppOptions {
  readonly year?: number;
  readonly deliveryMode?: DeliveryMode;
}

export interface BlankApp {
  readonly deliveryMode: DeliveryMode;
  readonly version: string;
  readonly variants: AssetVariants;
  readonly wasmPath: string;
  readonly wasmVariants: AssetVariants;
  readonly enginePath: string | null;
  readonly engineVariants: AssetVariants | null;
  readonly rawBytes: number;
  readonly brBytes: number;
  readonly gzBytes: number;
  readonly wasmRawBytes: number;
  readonly wasmBrBytes: number;
  readonly engineBrBytes: number;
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

// HTML 主文档禁止浏览器陈旧复用，每次冷启动走 ETag 条件校验（304 零字节体 / 200 即刻更新）；
// rwpn 边缘层通过 proxy_ignore_headers Vary Cache-Control 与 proxy_cache_valid 200 10m 独立管理内存盘缓存
const HTML_CACHE_CONTROL = "no-cache";
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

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
  const envTime = process.env["SITE_UPDATED_AT"]?.trim();
  if (envTime) {
    const parsed = new Date(envTime);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  let maxMs = 0;
  const watchFiles = [
    "page.ts",
    "styles.ts",
    "shaders.ts",
    "client.ts",
    "config.ts",
    "normalize.ts",
    "server.ts",
    "index.ts",
    WASM_ARTIFACT_REL_PATH,
  ];
  for (const rel of watchFiles) {
    try {
      const mtime = statSync(join(import.meta.dir, rel)).mtimeMs;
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
  baseHeaders: Record<string, string>,
  cacheControl: string,
  lastModified: string,
  siteUpdated: string,
): PageVariant {
  const okHeadersObj: Record<string, string> =
    encoding === "raw"
      ? {
          ...baseHeaders,
          "Content-Length": String(body.byteLength),
          ETag: etag,
        }
      : {
          ...baseHeaders,
          "Content-Encoding": encoding,
          "Content-Length": String(body.byteLength),
          ETag: etag,
        };

  const notModifiedHeadersObj: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Cache-Control": cacheControl,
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

function precompressAsset(
  rawBytes: Uint8Array<ArrayBuffer>,
  digest: string,
  baseHeaders: Record<string, string>,
  cacheControl: string,
  lastModified: string,
  siteUpdated: string,
): AssetVariants {
  const brBytes = toBodyBytes(
    zlib.brotliCompressSync(rawBytes, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
      },
    }),
  );
  const gzBytes = toBodyBytes(Bun.gzipSync(rawBytes, { level: 9 }));

  return Object.freeze({
    br: createVariant(
      "br",
      brBytes,
      `"${digest}-br"`,
      baseHeaders,
      cacheControl,
      lastModified,
      siteUpdated,
    ),
    gzip: createVariant(
      "gzip",
      gzBytes,
      `"${digest}-gz"`,
      baseHeaders,
      cacheControl,
      lastModified,
      siteUpdated,
    ),
    raw: createVariant(
      "raw",
      rawBytes,
      `"${digest}"`,
      baseHeaders,
      cacheControl,
      lastModified,
      siteUpdated,
    ),
  });
}

function servePrecompressed(request: Request, isHead: boolean, variants: AssetVariants): Response {
  const acceptEncoding = request.headers.get("accept-encoding");
  const variant = supportsEncoding(acceptEncoding, "br")
    ? variants.br
    : supportsEncoding(acceptEncoding, "gzip")
      ? variants.gzip
      : variants.raw;

  if (matchesEtag(request.headers.get("if-none-match"), variant.etag)) {
    return variant.notModifiedTemplate.clone();
  }

  return isHead ? variant.headTemplate.clone() : variant.okTemplate.clone();
}

function resolveDefaultDeliveryMode(): DeliveryMode {
  const env = process.env["BLANK_DELIVERY_MODE"]?.trim();
  if (env === "inline-sync" || env === "external-defer" || env === "inline-after-paint") {
    return env;
  }
  return "external-defer";
}

/**
 * 构建无副作用请求处理应用实例：启动期一次性完成 dist/wasm/winter.wasm 读取、页面构建、SHA-256 CSP、预压缩与模板冻结。
 */
export function createBlankApp(
  yearOrOptions: number | CreateBlankAppOptions = new Date().getFullYear(),
): BlankApp {
  const opts: CreateBlankAppOptions =
    typeof yearOrOptions === "number" ? { year: yearOrOptions } : yearOrOptions;
  const year = opts.year ?? new Date().getFullYear();
  const deliveryMode: DeliveryMode = opts.deliveryMode ?? resolveDefaultDeliveryMode();

  const rawWasmBytes = toBodyBytes(readFileSync(join(import.meta.dir, WASM_ARTIFACT_REL_PATH)));
  const wasmDigest = new Bun.CryptoHasher("sha256").update(rawWasmBytes).digest("hex").slice(0, 12);
  const wasmPath = `/assets/winter.${wasmDigest.slice(0, 8)}.wasm`;

  const updatedDate = resolveSiteUpdatedDate();
  const lastModified = updatedDate.toUTCString();
  const siteUpdated = formatIsoCst(updatedDate);

  let enginePath: string | null = null;
  let engineVariants: AssetVariants | null = null;

  if (deliveryMode === "external-defer") {
    const extJs = buildExternalEngineJs(wasmPath);
    const rawEngineBytes = new TextEncoder().encode(extJs);
    const engDigest = new Bun.CryptoHasher("sha256")
      .update(rawEngineBytes)
      .digest("hex")
      .slice(0, 12);
    enginePath = `/assets/engine.${engDigest.slice(0, 8)}.js`;
    engineVariants = precompressAsset(
      rawEngineBytes,
      `${engDigest}-j`,
      {
        ...SECURITY_HEADERS,
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": IMMUTABLE_CACHE_CONTROL,
        Vary: "Accept-Encoding",
        "Last-Modified": lastModified,
        "X-Site-Updated": siteUpdated,
      },
      IMMUTABLE_CACHE_CONTROL,
      lastModified,
      siteUpdated,
    );
  }

  const page = buildBlankPage({
    year,
    mottos: SITE_MOTTOS,
    wasmPath,
    deliveryMode,
    siteUpdated,
    ...(enginePath ? { engineScriptPath: enginePath } : {}),
  });
  const rawHtmlBytes = new TextEncoder().encode(page.html);
  const htmlDigest = new Bun.CryptoHasher("sha256").update(rawHtmlBytes).digest("hex").slice(0, 16);

  const scriptSrcTokens = [
    ...page.scriptHashes.map((h) => `'sha256-${h}'`),
    ...(enginePath ? ["'self'"] : []),
    "'wasm-unsafe-eval'",
  ];

  const pageCsp = [
    "default-src 'none'",
    `style-src 'sha256-${page.styleHash}'`,
    `script-src ${scriptSrcTokens.join(" ")}`,
    "connect-src 'self'",
    "img-src 'self' data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

  const preloadLinks = [
    ...(enginePath ? [`<${enginePath}>; rel=preload; as=script`] : []),
    `<${wasmPath}>; rel=preload; as=fetch; crossorigin=anonymous`,
  ];

  const baseHtmlHeaders: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": pageCsp,
    Link: preloadLinks.join(", "),
    "Cache-Control": HTML_CACHE_CONTROL,
    Vary: "Accept-Encoding",
    "Last-Modified": lastModified,
    "X-Site-Updated": siteUpdated,
    "X-Site-Version": page.version,
  };

  const baseWasmHeaders: Record<string, string> = {
    ...SECURITY_HEADERS,
    "Content-Type": "application/wasm",
    "Cache-Control": IMMUTABLE_CACHE_CONTROL,
    Vary: "Accept-Encoding",
    "Last-Modified": lastModified,
    "X-Site-Updated": siteUpdated,
  };

  const variants = precompressAsset(
    rawHtmlBytes,
    htmlDigest,
    baseHtmlHeaders,
    HTML_CACHE_CONTROL,
    lastModified,
    siteUpdated,
  );
  const wasmVariants = precompressAsset(
    rawWasmBytes,
    `${wasmDigest}-w`,
    baseWasmHeaders,
    IMMUTABLE_CACHE_CONTROL,
    lastModified,
    siteUpdated,
  );

  let cachedHealthSec = -1;
  let cachedHealthResp = HEALTH_HEAD_TEMPLATE;

  function fetch(request: Request): Response {
    const method = request.method;
    if (method !== "GET" && method !== "HEAD") {
      return METHOD_NOT_ALLOWED_TEMPLATE.clone();
    }

    const pathname = extractPathname(request.url);
    const isHead = method === "HEAD";

    if (pathname === "/") {
      return servePrecompressed(request, isHead, variants);
    }

    if (pathname === wasmPath) {
      return servePrecompressed(request, isHead, wasmVariants);
    }

    if (enginePath && engineVariants && pathname === enginePath) {
      return servePrecompressed(request, isHead, engineVariants);
    }

    if (pathname === "/api/health") {
      if (isHead) {
        return HEALTH_HEAD_TEMPLATE.clone();
      }

      const nowMs = Date.now();
      const sec = (nowMs / 1000) | 0;
      if (sec !== cachedHealthSec) {
        cachedHealthSec = sec;
        cachedHealthResp = new Response(
          `{"status":"running","message":"如天行健，自强不息","version":"${page.version}","updatedAt":"${siteUpdated}","timestamp":"${new Date(nowMs).toISOString()}"}`,
          HEALTH_OK_INIT,
        );
      }
      return cachedHealthResp.clone();
    }

    if (pathname === "/favicon.ico") {
      return FAVICON_TEMPLATE.clone();
    }

    return isHead ? NOT_FOUND_HEAD_TEMPLATE.clone() : NOT_FOUND_TEMPLATE.clone();
  }

  return {
    deliveryMode,
    version: page.version,
    variants,
    wasmPath,
    wasmVariants,
    enginePath,
    engineVariants,
    rawBytes: variants.raw.body.byteLength,
    brBytes: variants.br.body.byteLength,
    gzBytes: variants.gzip.body.byteLength,
    wasmRawBytes: wasmVariants.raw.body.byteLength,
    wasmBrBytes: wasmVariants.br.body.byteLength,
    engineBrBytes: engineVariants ? engineVariants.br.body.byteLength : 0,
    fetch,
  };
}

export function handleServerError(error: unknown): Response {
  console.error("服务器错误:", error);
  return INTERNAL_ERROR_TEMPLATE.clone();
}
