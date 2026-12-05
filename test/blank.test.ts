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
import { FS_COMP_SRC, minifyGlsl } from "../src/shaders.ts";

describe("shader minifier", () => {
  test("preserves #version header and strips comments/whitespace", () => {
    const out = minifyGlsl("#version 300 es\n// 注释\nvoid main() { float a = 1.0 + 2.0; }");
    expect(out.startsWith("#version 300 es\n")).toBe(true);
    expect(out).not.toContain("//");
    expect(out).toContain("float a=1.0+2.0;");
  });

  test("desktop viewport frost only renders bottom corners without top-corner frost", () => {
    expect(FS_COMP_SRC).toContain("sampleFrostCorner(vec2(p.x, uRes.y - p.y)");
    expect(FS_COMP_SRC).toContain("sampleFrostCorner(vec2(uRes.x - p.x, uRes.y - p.y)");
    expect(FS_COMP_SRC).not.toContain("sampleFrostCorner(vec2(p.x, p.y)");
    expect(FS_COMP_SRC).not.toContain("sampleFrostCorner(vec2(uRes.x - p.x, p.y)");
  });
});

describe("page builder", () => {
  test("embeds zero-FOUC head boot script, winter-only UI, iOS PWA standalone rules, and matching CSP hashes", () => {
    const artifact = buildBlankPage({
      year: 2026,
      wasmPath: "/assets/winter.12345678.wasm",
      deliveryMode: "inline-after-paint",
    });
    expect(artifact.html).toContain('id="ambient-canvas"');
    expect(artifact.html).toContain('id="front-canvas"');
    expect(artifact.html).toContain('id="frost-canvas"');
    expect(artifact.html).toContain('class="footer-card"');
    expect(artifact.html).toContain('id="pwa-update"');
    expect(artifact.html).toContain(`data-v="${artifact.version}"`);
    expect(artifact.html).toContain(
      ".ambient-canvas,.front-canvas,.frost-canvas{position:absolute",
    );
    expect(artifact.html).toContain('[data-gl="1"] canvas{display:block}');
    expect(artifact.html).not.toContain("position:fixed");
    expect(artifact.html).toContain('class="http3-pill"');
    expect(artifact.html).toContain('class="http3-dot"');
    expect(artifact.html).toContain('class="icon-moon"');
    expect(artifact.html).toContain('class="icon-sun"');
    expect(artifact.html).toContain('rel="icon" href="data:,"');
    expect(artifact.html).toContain('rel="preload" href="/assets/winter.12345678.wasm"');
    expect(artifact.html).toContain("display-mode:standalone");
    expect(artifact.html).toContain('[data-pwa="1"]:not([data-ready="1"]) canvas');
    expect(artifact.html).toContain("--sat:env(safe-area-inset-top,0px)");
    expect(artifact.html).toContain('[data-gl="1"] .footer-card');
    expect(artifact.html).toContain("webgl2");
    expect(artifact.html).toContain("prefers-reduced-motion: reduce");
    expect(artifact.html).toContain("user-select:none");
    expect(artifact.html).toContain("-webkit-user-select:none");
    expect(artifact.html).toContain('href="https://http3.wcode.net/?q=qipao.world"');
    expect(artifact.html).not.toContain("<img ");
    expect(artifact.html).not.toContain("<!--");
    // 严格校验已彻底清除春/夏/秋及季节切换残留
    expect(artifact.html).not.toContain("season-toggle");
    expect(artifact.html).not.toContain("data-season");
    expect(artifact.html).not.toContain("spring");
    expect(artifact.html).not.toContain("summer");
    expect(artifact.html).not.toContain("autumn");
    expect(artifact.html).toContain('id="site-motto"');
    for (const motto of SITE_MOTTOS) {
      expect(artifact.html).toContain(motto);
    }
    expect(artifact.html).toContain("mask-image:");
    expect(artifact.html).toContain("calc(100% - 44px)");
    expect(artifact.html).toContain("height:100dvh");
    expect(artifact.html).toContain(
      "minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover",
    );
    expect(artifact.html).toContain('name="mobile-web-app-capable" content="yes"');
    expect(artifact.html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(artifact.html).toContain(
      'name="apple-mobile-web-app-status-bar-style" content="black-translucent"',
    );
    expect(artifact.html).toContain("touch-action:none");
    expect(artifact.html).toContain("gesturestart");
    expect(artifact.html).toContain('name="theme-color"');
    expect(artifact.html).toContain("/*! normalize.css v8.0.1");
    expect(artifact.html).toContain("-webkit-tap-highlight-color:transparent");
    expect(artifact.html).toContain("-webkit-appearance:none");
    expect(artifact.html).toContain("outline-style:none");
    expect(artifact.html).toContain("clip-path:circle(50%)");
    // :-moz-focusring 严禁混入标准伪类逗号列表
    expect(artifact.html).not.toContain(":focus-within,.theme-toggle:-moz-focusring");
    expect(artifact.html).not.toContain(":focus-visible,.theme-toggle:-moz-focusring");
    const customPage = buildBlankPage(2026, ["测试自定义标语"]);
    expect(customPage.html).toContain("测试自定义标语");
    const normalizePkgCss = join(import.meta.dir, "../node_modules/normalize.css/normalize.css");
    if (existsSync(normalizePkgCss)) {
      expect(NORMALIZE_CSS).toBe(readFileSync(normalizePkgCss, "utf-8"));
    }
    expect(artifact.html).toContain("苏ICP备2025206024号");
    expect(artifact.html).toContain('<span id="copyright-year">2026</span> iYoWei</span>');
    expect(artifact.html).not.toContain('onclick="');

    const styleMatch = artifact.html.match(/<style>([\s\S]*?)<\/style>/);
    const scriptMatches = [...artifact.html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(styleMatch).not.toBeNull();
    expect(scriptMatches.length).toBe(2);

    const styleHash = new Bun.CryptoHasher("sha256").update(styleMatch![1]!).digest("base64");
    expect(artifact.styleHash).toBe(styleHash);
    expect(artifact.scriptHashes.length).toBe(2);
    for (let i = 0; i < 2; i++) {
      const code = scriptMatches[i]![1]!;
      const h = new Bun.CryptoHasher("sha256").update(code).digest("base64");
      expect(artifact.scriptHashes[i]).toBe(h);
      expect(() => new Function(code)).not.toThrow();
    }
  });
});

describe("zero-alloc request parsers", () => {
  test("extractPathname parses origin, path, query, and fragment cleanly", () => {
    expect(extractPathname("https://qipao.world/")).toBe("/");
    expect(extractPathname("https://qipao.world")).toBe("/");
    expect(extractPathname("http://127.0.0.1:9888?foo=1")).toBe("/");
    expect(extractPathname("https://qipao.world#section")).toBe("/");
    expect(extractPathname("http://127.0.0.1:9888/api/health?foo=1#bar")).toBe("/api/health");
    expect(extractPathname("/favicon.ico#top")).toBe("/favicon.ico");
  });

  test("supportsEncoding handles case-insensitivity and q=0 rejection", () => {
    expect(supportsEncoding("gzip, deflate, br, zstd", "br")).toBe(true);
    expect(supportsEncoding("BR;q=0.8, gzip;q=1", "br")).toBe(true);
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
  const app = createBlankApp({ year: 2026 });

  test("negotiates br/gzip/raw with strict CSP, Link preload, and fits well inside IW10", async () => {
    const resBr = app.fetch(
      new Request("https://qipao.world/", { headers: { "Accept-Encoding": "gzip, br" } }),
    );
    expect(resBr.status).toBe(200);
    expect(resBr.headers.get("content-encoding")).toBe("br");
    // HTML 主文档必须强制客户端条件重验，杜绝 iOS 桌面独立应用卡死在 24h 陈旧缓存
    expect(resBr.headers.get("cache-control")).toBe("no-cache");
    expect(resBr.headers.get("cache-control")).not.toContain("stale-while-revalidate");
    expect(Number(resBr.headers.get("content-length"))).toBe(app.brBytes);
    expect(app.brBytes).toBeLessThan(4200);
    expect(app.enginePath).toMatch(/^\/assets\/engine\.[0-9a-f]{8}\.js$/);
    expect(app.engineBrBytes).toBeLessThan(11200);
    // 引擎脚本与 Wasm 合计严控在 WireGuard 13.68KB 与 TCP 14.6KB IW10 单趟窗口内
    expect(app.engineBrBytes + app.wasmBrBytes).toBeLessThan(13200);
    expect(resBr.headers.get("link")).toContain(app.enginePath!);
    expect(resBr.headers.get("link")).toContain(app.wasmPath);
    const csp = resBr.headers.get("content-security-policy") ?? "";
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain("'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(resBr.headers.get("x-frame-options")).toBe("DENY");
    expect(resBr.headers.get("last-modified")).toMatch(
      /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/,
    );
    expect(resBr.headers.get("x-site-updated")).toBeNull();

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
    const version = resBr.headers.get("x-site-version") ?? "";
    expect(version).toMatch(/^[0-9a-f]{8}$/);
    expect(version).toBe(app.version);
    expect(body).toContain(`data-v="${version}"`);
    expect(body).toContain('id="pwa-update" hidden');
    expect(body).toContain(app.wasmPath);
    expect(body).toContain(app.enginePath!);
    expect(body).toContain(">2026</span>");

    const resEngine = app.fetch(
      new Request(`https://qipao.world${app.enginePath}`, {
        headers: { "Accept-Encoding": "br" },
      }),
    );
    expect(resEngine.status).toBe(200);
    expect(resEngine.headers.get("content-type")).toContain("text/javascript");
    expect(resEngine.headers.get("cache-control")).toContain("immutable");
    const engineRaw = await app.fetch(new Request(`https://qipao.world${app.enginePath}`)).text();
    expect(engineRaw).toContain("display-mode:standalone");
    expect(engineRaw).toContain("navigator.standalone");
    expect(engineRaw).toContain("/api/health");
    expect(engineRaw).toContain("pwa-update");
    // 回归锁定：BFCache 冻结保活、WebGL 失活退回 data-gl="0" 并隔离主动释放、监听/ResizeObserver 回收、PWA 唤醒冷却防吞、无 WebGL2 降级派发 blank:ready
    expect(engineRaw).toContain("removeEventListener");
    expect(engineRaw).toContain("disconnect");
    expect(engineRaw).toMatch(/pagehide[\s\S]{0,60}persisted/);
    expect(engineRaw).toMatch(/webglcontextlost[\s\S]{0,120}"data-gl","0"/);
    expect(engineRaw).toMatch(
      /Date\.now\(\)-[A-Za-z0-9_$]+<[A-Za-z0-9_$]+[\s\S]{0,30}clearTimeout/,
    );
    expect((engineRaw.match(/blank:ready/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(engineRaw).not.toContain("spring");
    expect(engineRaw).not.toContain("summer");
    expect(engineRaw).not.toContain("autumn");
    expect(engineRaw).not.toContain("bake_season");
  });

  test("serves precompressed immutable dist/wasm/winter.wasm and validates DLA frost export", async () => {
    expect(app.wasmPath).toMatch(/^\/assets\/winter\.[0-9a-f]{8}\.wasm$/);
    const resWasmBr = app.fetch(
      new Request(`https://qipao.world${app.wasmPath}`, {
        headers: { "Accept-Encoding": "gzip, br" },
      }),
    );
    expect(resWasmBr.status).toBe(200);
    expect(resWasmBr.headers.get("content-type")).toBe("application/wasm");
    expect(resWasmBr.headers.get("content-encoding")).toBe("br");
    expect(resWasmBr.headers.get("cache-control")).toContain("immutable");
    expect(Number(resWasmBr.headers.get("content-length"))).toBe(app.wasmBrBytes);
    expect(app.wasmBrBytes).toBeLessThan(2600);

    const resWasm304 = app.fetch(
      new Request(`https://qipao.world${app.wasmPath}`, {
        headers: {
          "Accept-Encoding": "br",
          "If-None-Match": app.wasmVariants.br.etag,
        },
      }),
    );
    expect(resWasm304.status).toBe(304);

    const resWasmRaw = app.fetch(new Request(`https://qipao.world${app.wasmPath}`));
    const wasmBuf = await resWasmRaw.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(wasmBuf);
    const ex = instance.exports as {
      memory: WebAssembly.Memory;
      frost_ptr: () => number;
      frost_size: () => number;
      bake_frost: (seed: number) => number;
      bake_season?: unknown;
    };
    expect(ex.bake_season).toBeUndefined();
    const size = ex.frost_size();
    expect(size).toBe(256);
    expect(ex.bake_frost(137)).toBeGreaterThan(1000);
    const view = new Uint8Array(ex.memory.buffer, ex.frost_ptr(), size * size * 4);
    expect(view[3]).toBeGreaterThan(0);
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
    const json = (await resHealth.json()) as {
      status: string;
      message: string;
      version: string;
      updatedAt: string;
    };
    expect(json.status).toBe("running");
    expect(json.version).toBe(app.version);
    expect(json.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/);

    expect(app.fetch(new Request("https://qipao.world/favicon.ico")).status).toBe(204);
    expect(app.fetch(new Request("https://qipao.world/unknown")).status).toBe(404);
    const res405 = app.fetch(new Request("https://qipao.world/", { method: "POST" }));
    expect(res405.status).toBe(405);
    expect(res405.headers.get("allow")).toBe("GET, HEAD");
    expect(handleServerError(new Error("boom")).status).toBe(500);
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
