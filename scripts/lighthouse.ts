// 本地 Lighthouse 自动化审计与门禁脚本：一键起本地生产等效服务、跑移动/桌面双档审计并产出可驱动优化的诊断报告
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import lighthouse from "lighthouse";
import { createBlankApp } from "../src/server.ts";

type Preset = "mobile" | "desktop";

interface CliOptions {
  presets: Preset[];
  url: string | null;
  strict: boolean;
  minPerf: number;
  minA11y: number;
  minBp: number;
  minSeo: number;
  maxLongTasks: number;
  cpuSlowdown: number | null;
  coldGpu: boolean;
  outDir: string;
  locale: string;
}

interface LongTaskItem {
  url?: string;
  startTime?: number;
  duration?: number;
}

interface AuditSummary {
  preset: Preset;
  scores: Record<string, number>;
  metrics: {
    fcp: string;
    lcp: string;
    tbt: string;
    tbtMs: number;
    cls: string;
    si: string;
    ttfb: string;
  };
  longTasks: Array<{ url: string; startMs: number; durationMs: number }>;
  mainThreadTop: Array<{ groupLabel: string; durationMs: number }>;
  bootupTop: Array<{ url: string; totalMs: number; scriptingMs: number }>;
  findings: Array<{ id: string; title: string; score: number | null; displayValue: string }>;
  htmlPath: string;
  jsonPath: string;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let presetArg = "both";
  let url: string | null = null;
  let strict = false;
  let minPerf = 98;
  // 本仓库按规范锁定 viewport 禁手动缩放，无障碍上限为 92（可用 --min-a11y=100 收紧）
  let minA11y = 92;
  let minBp = 100;
  let minSeo = 100;
  let maxLongTasks = 0;
  let cpuSlowdown: number | null = null;
  let coldGpu = false;
  let outDir = "dist/lighthouse";
  let locale = "zh";

  for (const arg of argv) {
    if (arg === "--strict") strict = true;
    else if (arg === "--cold-gpu") coldGpu = true;
    else if (arg.startsWith("--preset=")) presetArg = arg.slice(9);
    else if (arg.startsWith("--url=")) url = arg.slice(6);
    else if (arg.startsWith("--min-perf=")) minPerf = Number(arg.slice(11));
    else if (arg.startsWith("--min-a11y=")) minA11y = Number(arg.slice(11));
    else if (arg.startsWith("--min-bp=")) minBp = Number(arg.slice(9));
    else if (arg.startsWith("--min-seo=")) minSeo = Number(arg.slice(10));
    else if (arg.startsWith("--max-long-tasks=")) maxLongTasks = Number(arg.slice(17));
    else if (arg.startsWith("--cpu-slowdown=")) cpuSlowdown = Number(arg.slice(15));
    else if (arg.startsWith("--out-dir=")) outDir = arg.slice(10);
    else if (arg.startsWith("--locale=")) locale = arg.slice(9);
  }

  const presets: Preset[] =
    presetArg === "mobile"
      ? ["mobile"]
      : presetArg === "desktop"
        ? ["desktop"]
        : ["mobile", "desktop"];

  return {
    presets,
    url,
    strict,
    minPerf,
    minA11y,
    minBp,
    minSeo,
    maxLongTasks,
    cpuSlowdown,
    coldGpu,
    outDir,
    locale,
  };
}

function resolveChromePath(): string {
  const candidates = [
    process.env["CHROME_PATH"],
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ].filter((p): p is string => Boolean(p));

  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  throw new Error("未检测到本机 Chrome/Chromium，请安装 Chrome 或通过 CHROME_PATH 指定路径。");
}

async function waitForDevToolsPort(port: number): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {}
    await Bun.sleep(100);
  }
  throw new Error(`Chrome 调试端口 ${port} 未在超时时间内就绪`);
}

async function launchChrome(
  chromePath: string,
  coldGpu: boolean,
): Promise<{
  port: number;
  cleanup: () => Promise<void>;
}> {
  // 先探测可用随机端口避免并发冲突
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") });
  const port = probe.port ?? 19222;
  probe.stop(true);

  const profileDir = await mkdtemp(join(tmpdir(), "blank-lh-"));
  const flags = [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-extensions-with-background-pages",
    "--disable-default-apps",
    "--ignore-gpu-blocklist",
    ...(coldGpu ? ["--disable-gpu-shader-disk-cache"] : []),
    ...(process.platform === "darwin" ? ["--use-gl=angle", "--use-angle=metal"] : []),
    "about:blank",
  ];

  const proc = Bun.spawn([chromePath, ...flags], {
    stdout: "ignore",
    stderr: "ignore",
  });

  await waitForDevToolsPort(port);

  return {
    port,
    cleanup: async () => {
      proc.kill();
      await proc.exited.catch(() => {});
      await Bun.sleep(120);
      await rm(profileDir, { recursive: true, force: true }).catch(() => {});
    },
  };
}

function buildConfig(preset: Preset, cpuSlowdown: number | null) {
  if (preset === "desktop") {
    return {
      extends: "lighthouse:default",
      settings: {
        formFactor: "desktop" as const,
        screenEmulation: {
          mobile: false,
          width: 1350,
          height: 940,
          deviceScaleFactor: 1,
          disabled: false,
        },
        throttling: {
          rttMs: 40,
          throughputKbps: 10240,
          cpuSlowdownMultiplier: cpuSlowdown ?? 1,
          requestLatencyMs: 0,
          downloadThroughputKbps: 0,
          uploadThroughputKbps: 0,
        },
      },
    };
  }
  return {
    extends: "lighthouse:default",
    settings: {
      formFactor: "mobile" as const,
      ...(cpuSlowdown !== null
        ? {
            throttling: {
              rttMs: 150,
              throughputKbps: 1638.4,
              cpuSlowdownMultiplier: cpuSlowdown,
              requestLatencyMs: 562.5,
              downloadThroughputKbps: 1474.56,
              uploadThroughputKbps: 675,
            },
          }
        : {}),
    },
  };
}

async function runAudit(
  targetUrl: string,
  preset: Preset,
  opts: CliOptions,
  chromePath: string,
): Promise<AuditSummary> {
  const browser = await launchChrome(chromePath, opts.coldGpu);
  try {
    const runnerResult = await lighthouse(
      targetUrl,
      {
        port: browser.port,
        output: ["html", "json"],
        logLevel: "error",
        locale: opts.locale as "zh",
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      },
      buildConfig(preset, opts.cpuSlowdown),
    );
    if (!runnerResult) {
      throw new Error(`Lighthouse (${preset}) 未返回结果`);
    }

    await mkdir(opts.outDir, { recursive: true });
    const htmlPath = join(opts.outDir, `report-${preset}.html`);
    const jsonPath = join(opts.outDir, `report-${preset}.json`);
    const reports = Array.isArray(runnerResult.report)
      ? runnerResult.report
      : [runnerResult.report];
    if (reports[0]) await Bun.write(htmlPath, reports[0]);
    if (reports[1]) await Bun.write(jsonPath, reports[1]);

    const lhr = runnerResult.lhr;
    const scores: Record<string, number> = {};
    for (const key of ["performance", "accessibility", "best-practices", "seo"] as const) {
      const s = lhr.categories[key]?.score;
      scores[key] = typeof s === "number" ? Math.round(s * 100) : -1;
    }

    const audits = lhr.audits;
    const longTaskAudit = audits["long-tasks"];
    const longTaskItems =
      longTaskAudit?.details && "items" in longTaskAudit.details
        ? (longTaskAudit.details.items as LongTaskItem[])
        : [];
    const longTasks = longTaskItems.map((it) => ({
      url: String(it.url ?? "Unattributable"),
      startMs: Math.round(Number(it.startTime ?? 0)),
      durationMs: Math.round(Number(it.duration ?? 0)),
    }));

    const mtAudit = audits["mainthread-work-breakdown"];
    const mtItems =
      mtAudit?.details && "items" in mtAudit.details
        ? (mtAudit.details.items as Array<{ groupLabel?: string; duration?: number }>)
        : [];
    const mainThreadTop = mtItems
      .filter((it) => Number(it.duration ?? 0) >= 5)
      .slice(0, 6)
      .map((it) => ({
        groupLabel: String(it.groupLabel ?? ""),
        durationMs: Math.round(Number(it.duration ?? 0)),
      }));

    const bootAudit = audits["bootup-time"];
    const bootItems =
      bootAudit?.details && "items" in bootAudit.details
        ? (bootAudit.details.items as Array<{ url?: string; total?: number; scripting?: number }>)
        : [];
    const bootupTop = bootItems.slice(0, 5).map((it) => ({
      url: String(it.url ?? ""),
      totalMs: Math.round(Number(it.total ?? 0)),
      scriptingMs: Math.round(Number(it.scripting ?? 0)),
    }));

    const findings: AuditSummary["findings"] = [];
    for (const [id, audit] of Object.entries(audits)) {
      const score = audit.score;
      const mode = audit.scoreDisplayMode;
      const isFail = typeof score === "number" && score < 1;
      const isLongTasksWarn = id === "long-tasks" && longTasks.length > 0;
      if (
        (isFail && mode !== "manual" && mode !== "notApplicable" && mode !== "informative") ||
        isLongTasksWarn
      ) {
        findings.push({
          id,
          title: audit.title,
          score,
          displayValue: audit.displayValue ?? "",
        });
      }
    }
    findings.sort((a, b) => (a.score ?? 1) - (b.score ?? 1));

    return {
      preset,
      scores,
      metrics: {
        fcp: audits["first-contentful-paint"]?.displayValue ?? "-",
        lcp: audits["largest-contentful-paint"]?.displayValue ?? "-",
        tbt: audits["total-blocking-time"]?.displayValue ?? "-",
        tbtMs: Math.round(Number(audits["total-blocking-time"]?.numericValue ?? 0)),
        cls: audits["cumulative-layout-shift"]?.displayValue ?? "-",
        si: audits["speed-index"]?.displayValue ?? "-",
        ttfb: audits["server-response-time"]?.displayValue ?? "-",
      },
      longTasks,
      mainThreadTop,
      bootupTop,
      findings,
      htmlPath,
      jsonPath,
    };
  } finally {
    await browser.cleanup();
  }
}

function printSummary(res: AuditSummary): void {
  const { preset, scores, metrics, longTasks, mainThreadTop, bootupTop, findings } = res;
  console.log(`\n================ Lighthouse (${preset.toUpperCase()}) ================`);
  console.log(
    `评分: 性能 ${scores["performance"]} | 无障碍 ${scores["accessibility"]} | 最佳实践 ${scores["best-practices"]} | SEO ${scores["seo"]}`,
  );
  console.log(
    `指标: FCP ${metrics.fcp} | LCP ${metrics.lcp} | TBT ${metrics.tbt} | CLS ${metrics.cls} | SI ${metrics.si} | TTFB ${metrics.ttfb}`,
  );

  if (longTasks.length === 0) {
    console.log("主线程长任务 (>50ms): 0 项 ✅");
  } else {
    console.log(`主线程长任务 (>50ms): 发现 ${longTasks.length} 项 ⚠️`);
    for (const t of longTasks) {
      console.log(`  - ${t.durationMs}ms @ ${t.startMs}ms | ${t.url}`);
    }
  }

  if (mainThreadTop.length > 0) {
    console.log(
      `主线程耗时拆解: ${mainThreadTop.map((m) => `${m.groupLabel} ${m.durationMs}ms`).join(" / ")}`,
    );
  }
  if (bootupTop.length > 0) {
    console.log(
      `脚本启动耗时: ${bootupTop.map((b) => `${b.url.replace(/^https?:\/\/[^/]+/, "") || b.url} ${b.totalMs}ms (JS ${b.scriptingMs}ms)`).join(" | ")}`,
    );
  }

  if (findings.length === 0) {
    console.log("扣分与警告项: 无 ✅");
  } else {
    console.log(`扣分与警告项 (${findings.length}):`);
    for (const f of findings) {
      const tag = f.score === null ? "提示" : `${Math.round(f.score * 100)}`;
      console.log(
        `  - [${tag}] ${f.id}: ${f.title}${f.displayValue ? ` (${f.displayValue})` : ""}`,
      );
    }
  }
  console.log(`报告路径: ${res.htmlPath} | ${res.jsonPath}`);
}

const opts = parseArgs(Bun.argv.slice(2));
const chromePath = resolveChromePath();
let localServer: ReturnType<typeof Bun.serve> | null = null;
let targetUrl = opts.url;

if (!targetUrl) {
  const app = createBlankApp();
  localServer = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: app.fetch,
  });
  targetUrl = `http://127.0.0.1:${localServer.port}/`;
  console.log(
    `🚀 已启动本地审计实例: ${targetUrl} (HTML br=${app.brBytes}B, Engine br=${app.engineBrBytes}B, Wasm br=${app.wasmBrBytes}B)`,
  );
} else {
  console.log(`🌐 正在审计指定目标: ${targetUrl}`);
}

const failures: string[] = [];

try {
  for (const preset of opts.presets) {
    const summary = await runAudit(targetUrl, preset, opts, chromePath);
    printSummary(summary);

    if (opts.strict) {
      if ((summary.scores["performance"] ?? 0) < opts.minPerf) {
        failures.push(`${preset} performance=${summary.scores["performance"]} < ${opts.minPerf}`);
      }
      if ((summary.scores["accessibility"] ?? 0) < opts.minA11y) {
        failures.push(
          `${preset} accessibility=${summary.scores["accessibility"]} < ${opts.minA11y}`,
        );
      }
      if ((summary.scores["best-practices"] ?? 0) < opts.minBp) {
        failures.push(
          `${preset} best-practices=${summary.scores["best-practices"]} < ${opts.minBp}`,
        );
      }
      if ((summary.scores["seo"] ?? 0) < opts.minSeo) {
        failures.push(`${preset} seo=${summary.scores["seo"]} < ${opts.minSeo}`);
      }
      if (summary.longTasks.length > opts.maxLongTasks) {
        failures.push(`${preset} long-tasks=${summary.longTasks.length} > ${opts.maxLongTasks}`);
      }
    }
  }
} finally {
  if (localServer) localServer.stop(true);
}

if (failures.length > 0) {
  console.error(`\n❌ Lighthouse 门禁未通过:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
