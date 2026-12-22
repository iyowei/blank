// 页面装配与构建期压缩模块：零运行时依赖，启动期经 Bun.build 完成 CSS/JS 压缩与多脚本严格 CSP SHA-256 摘要
import { buildEngineBody, FAST_DOM_SCRIPT, HEAD_BOOT_SCRIPT } from "./client.ts";
import {
  HTTP3_CHECK_URL,
  SITE_ICP,
  SITE_ICP_URL,
  SITE_MOTTOS,
  SITE_OWNER,
  SITE_TITLE,
} from "./config.ts";
import { RAW_STYLE_CONTENT } from "./styles.ts";

export { SITE_MOTTOS };

/**
 * 客户端引擎交付模式：
 * - external-defer（默认）: 首屏 HTML 仅留 ~3.6KB 关键样式与微脚本，冬日引擎剥离为不可变指纹外部脚本 /assets/engine.<hash>.js + preload
 * - inline-after-paint: 内联引擎并在首绘后双帧 rAF 异步启动
 * - inline-sync: 内联同步启动（仅用于回归对照）
 */
export type DeliveryMode = "external-defer" | "inline-after-paint" | "inline-sync";

export interface BlankPageOptions {
  readonly year?: number;
  readonly mottos?: readonly string[];
  readonly wasmPath?: string;
  readonly deliveryMode?: DeliveryMode;
  readonly engineScriptPath?: string;
  readonly siteUpdated?: string;
}

export interface BlankPageArtifact {
  readonly html: string;
  readonly version: string;
  readonly styleHash: string;
  readonly scriptHashes: readonly string[];
  /** 兼容单脚本断言字段：指向主内联脚本摘要 */
  readonly scriptHash: string;
  readonly externalEngineJs: string | null;
}

function escapeHtml(text: string): string {
  return Bun.escapeHTML(text);
}

const CFG_SENTINEL = "globalThis.__BLANK_CFG__";
const FAST_SENTINEL = "globalThis.__BLANK_FAST__";

async function compileStaticAssets(): Promise<{
  styleText: string;
  styleHash: string;
  headBootJs: string;
  headBootHash: string;
  inlineAfterPaintPrefix: string;
  inlineAfterPaintSuffix: string;
  inlineSyncPrefix: string;
  inlineSyncSuffix: string;
  fastOnlyPrefix: string;
  fastOnlySuffix: string;
  externalEnginePrefix: string;
  externalEngineSuffix: string;
}> {
  const engineBody = buildEngineBody();
  const [cssOut, headOut, apOut, syncOut, fastOut, extOut] = await Promise.all([
    Bun.build({
      entrypoints: ["/style.css"],
      files: { "/style.css": RAW_STYLE_CONTENT },
      minify: true,
    }),
    Bun.build({
      entrypoints: ["/head.js"],
      files: { "/head.js": HEAD_BOOT_SCRIPT },
      minify: true,
      target: "browser",
    }),
    Bun.build({
      entrypoints: ["/inline-ap.js"],
      files: {
        "/inline-ap.js": `((CFG)=>{const[MOTTOS,WASM_URL]=CFG;${FAST_DOM_SCRIPT};${engineBody};requestAnimationFrame(()=>requestAnimationFrame(()=>bootWinterEngine(WASM_URL)));})(${CFG_SENTINEL});`,
      },
      minify: true,
      target: "browser",
    }),
    Bun.build({
      entrypoints: ["/inline-sync.js"],
      files: {
        "/inline-sync.js": `((CFG)=>{const[MOTTOS,WASM_URL]=CFG;${FAST_DOM_SCRIPT};${engineBody};bootWinterEngine(WASM_URL);})(${CFG_SENTINEL});`,
      },
      minify: true,
      target: "browser",
    }),
    Bun.build({
      entrypoints: ["/fast.js"],
      files: {
        "/fast.js": `((MOTTOS)=>{${FAST_DOM_SCRIPT}})(${FAST_SENTINEL});`,
      },
      minify: true,
      target: "browser",
    }),
    Bun.build({
      entrypoints: ["/engine.js"],
      files: {
        "/engine.js": `((WASM_URL)=>{${engineBody};requestAnimationFrame(()=>requestAnimationFrame(()=>bootWinterEngine(WASM_URL)));})(${CFG_SENTINEL});`,
      },
      minify: true,
      target: "browser",
    }),
  ]);

  const mustText = async (res: Awaited<ReturnType<typeof Bun.build>>, label: string) => {
    if (!res.success || !res.outputs[0]) throw new Error(`${label} 压缩失败`);
    return (await res.outputs[0].text()).trim();
  };

  const splitSentinel = (code: string, sentinel: string, label: string) => {
    const idx = code.indexOf(sentinel);
    if (idx === -1) throw new Error(`${label} 压缩后缺失配置注入点`);
    return [code.slice(0, idx), code.slice(idx + sentinel.length)] as const;
  };

  const styleText = await mustText(cssOut, "CSS");
  const headBootJs = await mustText(headOut, "HEAD 脚本");
  const [inlineAfterPaintPrefix, inlineAfterPaintSuffix] = splitSentinel(
    await mustText(apOut, "内联首绘后引擎"),
    CFG_SENTINEL,
    "内联首绘后引擎",
  );
  const [inlineSyncPrefix, inlineSyncSuffix] = splitSentinel(
    await mustText(syncOut, "内联同步引擎"),
    CFG_SENTINEL,
    "内联同步引擎",
  );
  const [fastOnlyPrefix, fastOnlySuffix] = splitSentinel(
    await mustText(fastOut, "极简首屏脚本"),
    FAST_SENTINEL,
    "极简首屏脚本",
  );
  const [externalEnginePrefix, externalEngineSuffix] = splitSentinel(
    await mustText(extOut, "外部引擎模块"),
    CFG_SENTINEL,
    "外部引擎模块",
  );

  return {
    styleText,
    styleHash: new Bun.CryptoHasher("sha256").update(styleText).digest("base64"),
    headBootJs,
    headBootHash: new Bun.CryptoHasher("sha256").update(headBootJs).digest("base64"),
    inlineAfterPaintPrefix,
    inlineAfterPaintSuffix,
    inlineSyncPrefix,
    inlineSyncSuffix,
    fastOnlyPrefix,
    fastOnlySuffix,
    externalEnginePrefix,
    externalEngineSuffix,
  };
}

// 启动期一次性完成 CSS/JS 压缩与摘要计算，请求热路径保持零构建开销
const COMPILED = await compileStaticAssets();

function safeJson(val: unknown): string {
  return JSON.stringify(val).replace(/</g, "\\u003c");
}

/**
 * 构建外部不可变引擎脚本文本（用于 external-defer 交付模式）。
 */
export function buildExternalEngineJs(wasmPath: string): string {
  return `${COMPILED.externalEnginePrefix}${safeJson(wasmPath)}${COMPILED.externalEngineSuffix}`;
}

/**
 * 生成空白占位页 HTML 及其严格 CSP 所需的内联样式与双脚本 SHA-256 摘要。
 */
export function buildBlankPage(
  yearOrOptions: number | BlankPageOptions = new Date().getFullYear(),
  mottosArg: readonly string[] = SITE_MOTTOS,
  wasmPathArg: string = "",
): BlankPageArtifact {
  const opts: BlankPageOptions =
    typeof yearOrOptions === "number"
      ? { year: yearOrOptions, mottos: mottosArg, wasmPath: wasmPathArg }
      : yearOrOptions;

  const year = opts.year ?? new Date().getFullYear();
  const activeMottos = opts.mottos && opts.mottos.length > 0 ? opts.mottos : SITE_MOTTOS;
  const wasmPath = opts.wasmPath ?? "";
  const deliveryMode: DeliveryMode = opts.deliveryMode ?? "inline-after-paint";
  const engineScriptPath = opts.engineScriptPath ?? "";
  const fallbackMotto = escapeHtml(activeMottos[0] ?? "");

  let bodyScript: string;
  let externalEngineJs: string | null = null;
  let extraHeadLinks = "";
  let extraBodyTags = "";

  if (wasmPath) {
    extraHeadLinks += `<link rel="preload" href="${wasmPath}" as="fetch" crossorigin="anonymous">`;
  }

  if (deliveryMode === "external-defer" && engineScriptPath) {
    bodyScript = `${COMPILED.fastOnlyPrefix}${safeJson(activeMottos)}${COMPILED.fastOnlySuffix}`;
    externalEngineJs = buildExternalEngineJs(wasmPath);
    extraHeadLinks =
      `<link rel="preload" href="${engineScriptPath}" as="script" fetchpriority="high">` +
      extraHeadLinks;
    extraBodyTags = `<script defer src="${engineScriptPath}"></script>`;
  } else if (deliveryMode === "inline-sync") {
    const cfg = safeJson([activeMottos, wasmPath]);
    bodyScript = `${COMPILED.inlineSyncPrefix}${cfg}${COMPILED.inlineSyncSuffix}`;
  } else {
    const cfg = safeJson([activeMottos, wasmPath]);
    bodyScript = `${COMPILED.inlineAfterPaintPrefix}${cfg}${COMPILED.inlineAfterPaintSuffix}`;
  }

  const bodyScriptHash = new Bun.CryptoHasher("sha256").update(bodyScript).digest("base64");
  const scriptHashes = Object.freeze([COMPILED.headBootHash, bodyScriptHash]);
  const version = new Bun.CryptoHasher("sha256")
    .update(
      `${COMPILED.styleHash}|${COMPILED.headBootHash}|${bodyScriptHash}|${engineScriptPath}|${wasmPath}|${opts.siteUpdated ?? ""}|${year}`,
    )
    .digest("hex")
    .slice(0, 8);

  const html =
    `<!DOCTYPE html><html lang="zh-CN" data-v="${version}"><head><meta charset="UTF-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">` +
    `<meta name="description" content="${fallbackMotto}">` +
    `<meta name="mobile-web-app-capable" content="yes">` +
    `<meta name="apple-mobile-web-app-capable" content="yes">` +
    `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">` +
    `<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">` +
    `<meta name="theme-color" content="#1a1a1a" media="(prefers-color-scheme: dark)">` +
    `<link rel="icon" href="data:,">` +
    `${extraHeadLinks}` +
    `<title>${SITE_TITLE}</title><style>${COMPILED.styleText}</style>` +
    `<script>${COMPILED.headBootJs}</script></head>` +
    `<body><canvas id="ambient-canvas" class="ambient-canvas" aria-hidden="true"></canvas>` +
    `<main class="footer"><div class="footer-card">` +
    `<div class="card-body"><div class="card-head"><p class="card-motto" id="site-motto">${fallbackMotto}</p>` +
    `<button type="button" class="theme-toggle" id="tilt-btn" hidden aria-label="倾斜视差">` +
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6l7-2 4 14-7 2zM3.8 9.5a7 7 0 0 0 0 5M20.2 9.5a7 7 0 0 1 0 5"/></svg>` +
    `</button>` +
    `<button type="button" class="theme-toggle" id="theme-toggle" aria-label="切换主题" title="切换主题">` +
    `<svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>` +
    `<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>` +
    `</button></div><div class="card-bar"><div class="card-meta">` +
    `<span class="footer-owner">© <span id="copyright-year">${year}</span> ${SITE_OWNER}</span>` +
    `<span class="footer-sep" aria-hidden="true">·</span>` +
    `<a href="${SITE_ICP_URL}" target="_blank" rel="noopener noreferrer">${SITE_ICP}</a>` +
    `</div><div class="card-actions">` +
    `<button type="button" class="update-pill" id="pwa-update" hidden aria-label="发现新版本，点击更新" title="发现新版本，点击更新">` +
    `<span class="update-dot" aria-hidden="true"></span><span>更新</span></button>` +
    `<a class="http3-pill" href="${HTTP3_CHECK_URL}" target="_blank" rel="noopener noreferrer" aria-label="本站支持 HTTP/3" title="本站支持 HTTP/3">` +
    `<span class="http3-dot" aria-hidden="true"></span><span>HTTP/3</span></a>` +
    `</div></div></div></div></main>` +
    `<canvas id="front-canvas" class="front-canvas" aria-hidden="true"></canvas>` +
    `<canvas id="frost-canvas" class="frost-canvas" aria-hidden="true"></canvas>` +
    `<script>${bodyScript}</script>${extraBodyTags}</body></html>`;

  return {
    html,
    version,
    styleHash: COMPILED.styleHash,
    scriptHashes,
    scriptHash: bodyScriptHash,
    externalEngineJs,
  };
}
