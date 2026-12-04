import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NORMALIZE_CSS } from "../src/normalize.ts";
import { buildBlankPage, SITE_MOTTOS } from "../src/page.ts";
import {
  createBlankApp,
  extractPathname,
  handleServerError,
  matchesEtag,
  supportsEncoding,
} from "../src/server.ts";

describe("page builder", () => {
  test("embeds dynamic year, ICP filing, snowfall & frost canvases, disabled selection, and matching CSP hashes", () => {
    const artifact = buildBlankPage(2026);
    expect(artifact.html).toContain('id="ambient-canvas"');
    expect(artifact.html).toContain('id="frost-canvas"');
    expect(artifact.html).toContain(".frost-canvas{z-index:2}");
    expect(artifact.html).toContain("prefers-reduced-motion: reduce");
    expect(artifact.html).toContain("user-select:none");
    expect(artifact.html).toContain("-webkit-user-select:none");
    expect(artifact.html).toContain('viewBox="0 0 129 20"');
    expect(artifact.html).not.toContain("<img ");
    expect(artifact.html).not.toContain("<!--");
    expect(artifact.html.length).toBeLessThan(24000);
    expect(artifact.html).toContain('id="site-motto"');
    for (const motto of SITE_MOTTOS) {
      expect(artifact.html).toContain(motto);
    }
    expect(SITE_MOTTOS).toContain("慢就是快，快更要慢。");
    expect(artifact.html).toContain("mask-image:");
    expect(artifact.html).toContain("height:100dvh");
    expect(artifact.html).toContain("viewport-fit=cover");
    expect(artifact.html).toContain('name="theme-color"');
    expect(artifact.html).toContain("/*! normalize.css v8.0.1");
    expect(artifact.html).toContain("-webkit-tap-highlight-color:transparent");
    expect(artifact.html).toContain("-webkit-appearance:none");
    expect(artifact.html).toContain("outline-style:none");
    expect(artifact.html).toContain("clip-path:circle(50%)");
    // :-moz-focusring 不得与 :focus/:focus-visible 同一逗号规则，防止 Chrome/Safari 丢弃整块规则
    expect(artifact.html).not.toContain(":focus-within,.theme-toggle:-moz-focusring");
    const customPage = buildBlankPage(2026, ["测试自定义标语"]);
    expect(customPage.html).toContain("测试自定义标语");
    const normalizePkgCss = join(import.meta.dir, "../node_modules/normalize.css/normalize.css");
    if (existsSync(normalizePkgCss)) {
      expect(NORMALIZE_CSS).toBe(readFileSync(normalizePkgCss, "utf-8"));
    }
    expect(artifact.html).toContain("苏ICP备2025206024号");
    expect(artifact.html).toContain(">｜<");
    expect(artifact.html).toContain('iYoWei<span class="footer-dot">。</span>');
    expect(artifact.html).toContain('<span id="copyright-year">2026</span>');
    expect(artifact.html).not.toContain("© 2025");
    expect(artifact.html).not.toContain('onclick="');

    const styleMatch = artifact.html.match(/<style>([\s\S]*?)<\/style>/);
    const scriptMatch = artifact.html.match(/<script>([\s\S]*?)<\/script>/);
    expect(styleMatch).not.toBeNull();
    expect(scriptMatch).not.toBeNull();

    const styleHash = new Bun.CryptoHasher("sha256").update(styleMatch![1]!).digest("base64");
    const scriptHash = new Bun.CryptoHasher("sha256").update(scriptMatch![1]!).digest("base64");
    expect(artifact.styleHash).toBe(styleHash);
    expect(artifact.scriptHash).toBe(scriptHash);
    // 校验内联客户端脚本语法无误（避免模板字符串逃过 TS 检查）
    expect(() => new Function(scriptMatch![1]!)).not.toThrow();
  });
});

describe("zero-alloc request parsers", () => {
  test("extractPathname parses origin, path, query, and fragment cleanly", () => {
    expect(extractPathname("https://qipao.world/")).toBe("/");
    expect(extractPathname("https://qipao.world")).toBe("/");
    expect(extractPathname("http://127.0.0.1:9888?next=/api/health")).toBe("/");
    expect(extractPathname("https://qipao.world#section")).toBe("/");
    expect(extractPathname("http://127.0.0.1:9888/api/health?foo=1#bar")).toBe("/api/health");
    expect(extractPathname("/favicon.ico#top")).toBe("/favicon.ico");
  });

  test("supportsEncoding handles case-insensitivity and q=0 rejection", () => {
    expect(supportsEncoding("gzip, deflate, br, zstd", "br")).toBe(true);
    expect(supportsEncoding("BR;q=0.8, gzip;q=1", "br")).toBe(true);
    expect(supportsEncoding("br;q=0.1", "br")).toBe(true);
    expect(supportsEncoding("br;q=0, gzip;q=1", "br")).toBe(false);
    expect(supportsEncoding("br; q=0.000", "br")).toBe(false);
    expect(supportsEncoding("x-br", "br")).toBe(false);
    expect(supportsEncoding("gzip;q=0.00", "gzip")).toBe(false);
    expect(supportsEncoding("br;q=0, gzip;q=1", "gzip")).toBe(true);
    expect(supportsEncoding(null, "br")).toBe(false);
  });

  test("matchesEtag handles strong, weak W/, multi-value, and wildcard", () => {
    const etag = '"abc123-br"';
    expect(matchesEtag('"abc123-br"', etag)).toBe(true);
    expect(matchesEtag('W/"abc123-br"', etag)).toBe(true);
    expect(matchesEtag('"other", W/"abc123-br"', etag)).toBe(true);
    expect(matchesEtag("*", etag)).toBe(true);
    expect(matchesEtag('"other"', etag)).toBe(false);
    expect(matchesEtag(null, etag)).toBe(false);
  });
});

describe("BlankApp HTTP handler", () => {
  const app = createBlankApp(2026);

  test("negotiates br, gzip, and raw with precomputed lengths and strict CSP", async () => {
    const resBr = app.fetch(
      new Request("https://qipao.world/", { headers: { "Accept-Encoding": "gzip, br" } }),
    );
    expect(resBr.status).toBe(200);
    expect(resBr.headers.get("content-encoding")).toBe("br");
    expect(Number(resBr.headers.get("content-length"))).toBe(app.brBytes);
    expect(app.brBytes).toBeLessThan(9000);
    expect(resBr.headers.get("content-security-policy")).not.toContain("unsafe-inline");
    expect(resBr.headers.get("x-frame-options")).toBe("DENY");
    expect(resBr.headers.get("last-modified")).toBeTruthy();
    expect(resBr.headers.get("x-site-updated")).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/,
    );

    const resGz = app.fetch(
      new Request("https://qipao.world/", { headers: { "Accept-Encoding": "br;q=0, gzip" } }),
    );
    expect(resGz.status).toBe(200);
    expect(resGz.headers.get("content-encoding")).toBe("gzip");
    expect(Number(resGz.headers.get("content-length"))).toBe(app.gzBytes);

    const resRaw = app.fetch(new Request("https://qipao.world/"));
    expect(resRaw.status).toBe(200);
    expect(resRaw.headers.get("content-encoding")).toBeNull();
    const body = await resRaw.text();
    expect(body).toContain('id="ambient-canvas"');
    expect(body).toContain('id="frost-canvas"');
    expect(body).toContain(">2026</span>");
  });

  test("supports 304 Not Modified, HEAD, /api/health, /favicon.ico, 404, 405, and 500", async () => {
    const res304 = app.fetch(
      new Request("https://qipao.world/", {
        headers: {
          "Accept-Encoding": "br",
          "If-None-Match": `W/${app.variants.br.etag}`,
        },
      }),
    );
    expect(res304.status).toBe(304);
    expect(await res304.text()).toBe("");

    const resHead = app.fetch(
      new Request("https://qipao.world/", {
        method: "HEAD",
        headers: { "Accept-Encoding": "br" },
      }),
    );
    expect(resHead.status).toBe(200);
    expect(Number(resHead.headers.get("content-length"))).toBe(app.brBytes);
    expect(await resHead.text()).toBe("");

    const resHealth = app.fetch(new Request("https://qipao.world/api/health"));
    expect(resHealth.status).toBe(200);
    const json = (await resHealth.json()) as { status: string; message: string };
    expect(json.status).toBe("running");

    const resFav = app.fetch(new Request("https://qipao.world/favicon.ico"));
    expect(resFav.status).toBe(204);

    const res404 = app.fetch(new Request("https://qipao.world/unknown"));
    expect(res404.status).toBe(404);

    const res405 = app.fetch(new Request("https://qipao.world/", { method: "POST" }));
    expect(res405.status).toBe(405);
    expect(res405.headers.get("allow")).toBe("GET, HEAD");

    const res500 = handleServerError(new Error("boom"));
    expect(res500.status).toBe(500);
  });

  test("live entrypoint responds over HTTP and shuts down cleanly on SIGTERM", async () => {
    const port = 19888;
    const proc = Bun.spawn(["bun", "run", "src/index.ts"], {
      env: { ...process.env, PORT: String(port) },
      stdout: "pipe",
      stderr: "pipe",
    });

    try {
      let ready = false;
      for (let i = 0; i < 20; i++) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/api/health`);
          if (res.status === 200) {
            ready = true;
            break;
          }
        } catch {
          await Bun.sleep(50);
        }
      }
      expect(ready).toBe(true);

      const pageRes = await fetch(`http://127.0.0.1:${port}/`, {
        headers: { "Accept-Encoding": "br" },
      });
      expect(pageRes.status).toBe(200);
      expect(pageRes.headers.get("content-encoding")).toBe("br");
      const html = await pageRes.text();
      expect(html).toContain('id="ambient-canvas"');
    } finally {
      proc.kill("SIGTERM");
      const code = await proc.exited;
      expect(code).toBe(0);
    }
  });
});
