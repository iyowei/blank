// 全量 API 与自建函数多方案分组压测套件
// 每组先做等价性校验，再独立预热、fullGC 隔离、测量耗时分位数与 JSC 堆/GC 波动
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import zlib from "node:zlib";
import { fullGC, heapStats } from "bun:jsc";
import { buildBlankPage } from "../src/page.ts";
import { createBlankApp } from "../src/server.ts";

interface BenchRow {
  readonly group: string;
  readonly variant: string;
  readonly avgNs: number;
  readonly p50Ns: number;
  readonly p95Ns: number;
  readonly p99Ns: number;
  readonly maxNs: number;
  readonly heapDeltaKB: number;
  readonly extraDeltaKB: number;
  readonly objDelta: number;
}

function runTimedGroup(
  group: string,
  variant: string,
  iterations: number,
  warmup: number,
  fn: (i: number) => void,
): BenchRow {
  const samples = new Float64Array(iterations);
  for (let i = 0; i < warmup; i++) fn(i);

  fullGC();
  const h0 = heapStats();
  for (let i = 0; i < iterations; i++) {
    const t0 = Bun.nanoseconds();
    fn(i);
    samples[i] = Bun.nanoseconds() - t0;
  }
  const h1 = heapStats();

  samples.sort();
  let sum = 0;
  for (let i = 0; i < iterations; i++) sum += samples[i]!;

  return {
    group,
    variant,
    avgNs: sum / iterations,
    p50Ns: samples[Math.floor(iterations * 0.5)]!,
    p95Ns: samples[Math.floor(iterations * 0.95)]!,
    p99Ns: samples[Math.floor(iterations * 0.99)]!,
    maxNs: samples[iterations - 1]!,
    heapDeltaKB: (h1.heapSize - h0.heapSize) / 1024,
    extraDeltaKB: (h1.extraMemorySize - h0.extraMemorySize) / 1024,
    objDelta: h1.objectCount - h0.objectCount,
  };
}

function printGroup(title: string, rows: BenchRow[]): void {
  console.log(`\n=== ${title} ===`);
  const sorted = [...rows].sort((a, b) => a.p50Ns - b.p50Ns || a.avgNs - b.avgNs);
  for (const r of sorted) {
    console.log(
      `  ${r.variant.padEnd(36)} | avg=${r.avgNs.toFixed(0).padStart(6)}ns p50=${r.p50Ns.toFixed(0).padStart(6)}ns p95=${r.p95Ns.toFixed(0).padStart(6)}ns p99=${r.p99Ns.toFixed(0).padStart(7)}ns | heap=${r.heapDeltaKB.toFixed(1).padStart(6)}KB extra=${r.extraDeltaKB.toFixed(1).padStart(6)}KB obj=${String(r.objDelta).padStart(5)}`,
    );
  }
  console.log(`  >>> 胜出: ${sorted[0]!.variant}`);
}

let sink = 0;

// ============================================================================
// Group 1: extractPathname 实现方案对比
// ============================================================================
const URL_CASES = [
  "https://qipao.world/",
  "https://qipao.world",
  "https://qipao.world/api/health?foo=1#bar",
  "http://127.0.0.1:9888?next=/api/health",
  "https://qipao.world/favicon.ico",
  "/unknown/path?x=1",
];

function pathnameV1_URL(rawUrl: string): string {
  if (rawUrl.charCodeAt(0) === 47) {
    const q = rawUrl.indexOf("?");
    const h = rawUrl.indexOf("#");
    const end = q === -1 ? h : h === -1 ? q : Math.min(q, h);
    return end === -1 ? rawUrl : rawUrl.slice(0, end);
  }
  return new URL(rawUrl).pathname;
}

const PATH_RE = /^(?:[a-z]+:\/\/[^/?#]*)?([^?#]*)/i;
function pathnameV2_Regex(rawUrl: string): string {
  const m = PATH_RE.exec(rawUrl);
  const p = m?.[1];
  return p && p.length > 0 ? p : "/";
}

function pathnameV3_CharScan(rawUrl: string): string {
  const schemeEnd = rawUrl.indexOf("://");
  const start = schemeEnd === -1 ? 0 : schemeEnd + 3;
  let pathStart = -1;
  for (let i = start; i < rawUrl.length; i++) {
    const ch = rawUrl.charCodeAt(i);
    if (ch === 47) {
      pathStart = i;
      break;
    }
    if (ch === 63 || ch === 35) return "/";
  }
  if (pathStart === -1) return "/";
  for (let i = pathStart + 1; i < rawUrl.length; i++) {
    const ch = rawUrl.charCodeAt(i);
    if (ch === 63 || ch === 35) return rawUrl.slice(pathStart, i);
  }
  return rawUrl.slice(pathStart);
}

function pathnameV4_IndexOf(rawUrl: string): string {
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

for (const u of URL_CASES) {
  const expected = pathnameV1_URL(u);
  assert.equal(pathnameV2_Regex(u), expected, `regex mismatch: ${u}`);
  assert.equal(pathnameV3_CharScan(u), expected, `charScan mismatch: ${u}`);
  assert.equal(pathnameV4_IndexOf(u), expected, `indexOf mismatch: ${u}`);
}

printGroup("Group 1: extractPathname (6 种 URL 混合)", [
  runTimedGroup("G1", "V1: new URL(rawUrl).pathname", 60_000, 5_000, (i) => {
    sink += pathnameV1_URL(URL_CASES[i % URL_CASES.length]!).length;
  }),
  runTimedGroup("G1", "V2: Precompiled RegExp", 60_000, 5_000, (i) => {
    sink += pathnameV2_Regex(URL_CASES[i % URL_CASES.length]!).length;
  }),
  runTimedGroup("G1", "V3: charCodeAt 单遍扫描", 60_000, 5_000, (i) => {
    sink += pathnameV3_CharScan(URL_CASES[i % URL_CASES.length]!).length;
  }),
  runTimedGroup("G1", "V4: indexOf 原生 SIMD 分隔符", 60_000, 5_000, (i) => {
    sink += pathnameV4_IndexOf(URL_CASES[i % URL_CASES.length]!).length;
  }),
]);

// ============================================================================
// Group 2: Accept-Encoding 编码协商对比 (输出 0=br, 1=gzip, 2=raw)
// ============================================================================
const AE_CASES: (string | null)[] = [
  "gzip, deflate, br, zstd",
  "gzip, deflate, br",
  "br",
  "gzip, deflate",
  "br;q=0, gzip;q=1",
  "BR;q=0.8, gzip;q=0.5",
  "br;q=0, gzip;q=0",
  null,
];

function aeV1_Split(ae: string | null): 0 | 1 | 2 {
  if (!ae) return 2;
  const parts = ae.toLowerCase().split(",");
  let hasGz = false;
  for (const p of parts) {
    const [nameRaw, ...params] = p.trim().split(";");
    const name = nameRaw!.trim();
    if (name !== "br" && name !== "gzip") continue;
    let q = 1;
    for (const pm of params) {
      const t = pm.trim();
      if (t.startsWith("q=")) {
        const v = Number.parseFloat(t.slice(2));
        if (!Number.isNaN(v)) q = v;
      }
    }
    if (q > 0) {
      if (name === "br") return 0;
      hasGz = true;
    }
  }
  return hasGz ? 1 : 2;
}

const BR_RE = /(?:^|[,\s])br(?:\s*;\s*q=(?!0+(?:\.0+)?(?:[,\s]|$))[0-9.]+)?(?:[,\s]|$)/i;
const GZ_RE = /(?:^|[,\s])gzip(?:\s*;\s*q=(?!0+(?:\.0+)?(?:[,\s]|$))[0-9.]+)?(?:[,\s]|$)/i;
function aeV2_Regex(ae: string | null): 0 | 1 | 2 {
  if (!ae) return 2;
  if (BR_RE.test(ae)) return 0;
  if (GZ_RE.test(ae)) return 1;
  return 2;
}

function supportsSingleScan(ae: string | null, target: "br" | "gzip"): boolean {
  if (!ae) return false;
  const len = ae.length;
  const tLen = target.length;
  let pos = 0;
  while (pos < len) {
    while (
      pos < len &&
      (ae.charCodeAt(pos) === 44 || ae.charCodeAt(pos) === 32 || ae.charCodeAt(pos) === 9)
    )
      pos++;
    if (pos >= len) break;
    let comma = ae.indexOf(",", pos);
    if (comma === -1) comma = len;
    let semi = ae.indexOf(";", pos);
    if (semi === -1 || semi > comma) semi = comma;
    let nameEnd = semi;
    while (nameEnd > pos && (ae.charCodeAt(nameEnd - 1) === 32 || ae.charCodeAt(nameEnd - 1) === 9))
      nameEnd--;
    if (nameEnd - pos === tLen) {
      let ok = true;
      for (let i = 0; i < tLen; i++) {
        if ((ae.charCodeAt(pos + i) | 32) !== target.charCodeAt(i)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        if (semi >= comma) return true;
        let q = 1;
        let p = semi + 1;
        while (p < comma) {
          let ns = ae.indexOf(";", p);
          if (ns === -1 || ns > comma) ns = comma;
          while (p < ns && (ae.charCodeAt(p) === 32 || ae.charCodeAt(p) === 9)) p++;
          if (p + 1 < ns && (ae.charCodeAt(p) | 32) === 113 && ae.charCodeAt(p + 1) === 61) {
            const v = Number.parseFloat(ae.slice(p + 2, ns));
            if (!Number.isNaN(v)) q = v;
          }
          p = ns + 1;
        }
        return q > 0;
      }
    }
    pos = comma + 1;
  }
  return false;
}

function aeV3_TwoPassChar(ae: string | null): 0 | 1 | 2 {
  return supportsSingleScan(ae, "br") ? 0 : supportsSingleScan(ae, "gzip") ? 1 : 2;
}

function aeV4_SinglePassCombined(ae: string | null): 0 | 1 | 2 {
  if (!ae) return 2;
  if (ae === "gzip, deflate, br, zstd" || ae === "gzip, deflate, br" || ae === "br") return 0;
  if (ae === "gzip" || ae === "gzip, deflate") return 1;

  const len = ae.length;
  let pos = 0;
  let hasGz = false;
  while (pos < len) {
    while (
      pos < len &&
      (ae.charCodeAt(pos) === 44 || ae.charCodeAt(pos) === 32 || ae.charCodeAt(pos) === 9)
    )
      pos++;
    if (pos >= len) break;
    let comma = ae.indexOf(",", pos);
    if (comma === -1) comma = len;
    let semi = ae.indexOf(";", pos);
    if (semi === -1 || semi > comma) semi = comma;
    let nameEnd = semi;
    while (nameEnd > pos && (ae.charCodeAt(nameEnd - 1) === 32 || ae.charCodeAt(nameEnd - 1) === 9))
      nameEnd--;

    const tokenLen = nameEnd - pos;
    let kind: 0 | 1 | 2 = 2;
    if (
      tokenLen === 2 &&
      (ae.charCodeAt(pos) | 32) === 98 &&
      (ae.charCodeAt(pos + 1) | 32) === 114
    ) {
      kind = 0;
    } else if (
      tokenLen === 4 &&
      (ae.charCodeAt(pos) | 32) === 103 &&
      (ae.charCodeAt(pos + 1) | 32) === 122 &&
      (ae.charCodeAt(pos + 2) | 32) === 105 &&
      (ae.charCodeAt(pos + 3) | 32) === 112
    ) {
      kind = 1;
    }

    if (kind !== 2) {
      let valid = true;
      if (semi < comma) {
        let q = 1;
        let p = semi + 1;
        while (p < comma) {
          let ns = ae.indexOf(";", p);
          if (ns === -1 || ns > comma) ns = comma;
          while (p < ns && (ae.charCodeAt(p) === 32 || ae.charCodeAt(p) === 9)) p++;
          if (p + 1 < ns && (ae.charCodeAt(p) | 32) === 113 && ae.charCodeAt(p + 1) === 61) {
            const v = Number.parseFloat(ae.slice(p + 2, ns));
            if (!Number.isNaN(v)) q = v;
          }
          p = ns + 1;
        }
        valid = q > 0;
      }
      if (valid) {
        if (kind === 0) return 0;
        hasGz = true;
      }
    }
    pos = comma + 1;
  }
  return hasGz ? 1 : 2;
}

for (const ae of AE_CASES) {
  const expected = aeV1_Split(ae);
  assert.equal(aeV2_Regex(ae), expected, `ae regex mismatch: ${ae}`);
  assert.equal(aeV3_TwoPassChar(ae), expected, `ae two-pass mismatch: ${ae}`);
  assert.equal(aeV4_SinglePassCombined(ae), expected, `ae combined mismatch: ${ae}`);
}

printGroup("Group 2: Accept-Encoding 编码协商", [
  runTimedGroup("G2", "V1: toLowerCase().split(',')", 60_000, 5_000, (i) => {
    sink += aeV1_Split(AE_CASES[i % AE_CASES.length]!);
  }),
  runTimedGroup("G2", "V2: Precompiled RegExp", 60_000, 5_000, (i) => {
    sink += aeV2_Regex(AE_CASES[i % AE_CASES.length]!);
  }),
  runTimedGroup("G2", "V3: 两次 charCodeAt 扫描 (当前)", 60_000, 5_000, (i) => {
    sink += aeV3_TwoPassChar(AE_CASES[i % AE_CASES.length]!);
  }),
  runTimedGroup("G2", "V4: 快路径 + 单遍合并扫描", 60_000, 5_000, (i) => {
    sink += aeV4_SinglePassCombined(AE_CASES[i % AE_CASES.length]!);
  }),
]);

// ============================================================================
// Group 3: matchesEtag 方案对比
// ============================================================================
const TARGET_ETAG = '"caee8cdfc6867b26-br"';
const ETAG_CASES: (string | null)[] = [
  TARGET_ETAG,
  `W/${TARGET_ETAG}`,
  `"other", W/${TARGET_ETAG}`,
  "*",
  '"other-etag-1", "other-etag-2"',
  null,
];

function etagV1_Split(inm: string | null, etag: string): boolean {
  if (!inm) return false;
  const t = inm.trim();
  if (t === "*") return true;
  return t.split(",").some((x) => x.trim().replace(/^W\//, "") === etag);
}

function etagV2_CharScan(inm: string | null, etag: string): boolean {
  if (!inm) return false;
  if (inm === etag) return true;
  const len = inm.length;
  const eLen = etag.length;
  let pos = 0;
  while (pos < len) {
    while (
      pos < len &&
      (inm.charCodeAt(pos) === 44 || inm.charCodeAt(pos) === 32 || inm.charCodeAt(pos) === 9)
    )
      pos++;
    if (pos >= len) break;
    let comma = inm.indexOf(",", pos);
    if (comma === -1) comma = len;
    let end = comma;
    while (end > pos && (inm.charCodeAt(end - 1) === 32 || inm.charCodeAt(end - 1) === 9)) end--;
    if (end - pos === 1 && inm.charCodeAt(pos) === 42) return true;
    if (end - pos >= 2 && inm.charCodeAt(pos) === 87 && inm.charCodeAt(pos + 1) === 47) pos += 2;
    if (end - pos === eLen) {
      let ok = true;
      for (let i = 0; i < eLen; i++) {
        if (inm.charCodeAt(pos + i) !== etag.charCodeAt(i)) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    pos = comma + 1;
  }
  return false;
}

function etagV3_FastPathChar(inm: string | null, etag: string): boolean {
  if (!inm) return false;
  if (inm === etag || inm === "*") return true;
  const len = inm.length;
  const eLen = etag.length;
  if (
    len === eLen + 2 &&
    inm.charCodeAt(0) === 87 &&
    inm.charCodeAt(1) === 47 &&
    inm.endsWith(etag)
  ) {
    return true;
  }
  let pos = 0;
  while (pos < len) {
    while (
      pos < len &&
      (inm.charCodeAt(pos) === 44 || inm.charCodeAt(pos) === 32 || inm.charCodeAt(pos) === 9)
    )
      pos++;
    if (pos >= len) break;
    let comma = inm.indexOf(",", pos);
    if (comma === -1) comma = len;
    let end = comma;
    while (end > pos && (inm.charCodeAt(end - 1) === 32 || inm.charCodeAt(end - 1) === 9)) end--;
    if (end - pos === 1 && inm.charCodeAt(pos) === 42) return true;
    if (end - pos >= 2 && inm.charCodeAt(pos) === 87 && inm.charCodeAt(pos + 1) === 47) pos += 2;
    if (end - pos === eLen && inm.startsWith(etag, pos)) return true;
    pos = comma + 1;
  }
  return false;
}

for (const inm of ETAG_CASES) {
  const expected = etagV1_Split(inm, TARGET_ETAG);
  assert.equal(etagV2_CharScan(inm, TARGET_ETAG), expected, `etag v2 mismatch: ${inm}`);
  assert.equal(etagV3_FastPathChar(inm, TARGET_ETAG), expected, `etag v3 mismatch: ${inm}`);
}

printGroup("Group 3: matchesEtag (If-None-Match)", [
  runTimedGroup("G3", "V1: split(',').some + replace", 60_000, 5_000, (i) => {
    if (etagV1_Split(ETAG_CASES[i % ETAG_CASES.length]!, TARGET_ETAG)) sink++;
  }),
  runTimedGroup("G3", "V2: charCodeAt 扫描 (当前)", 60_000, 5_000, (i) => {
    if (etagV2_CharScan(ETAG_CASES[i % ETAG_CASES.length]!, TARGET_ETAG)) sink++;
  }),
  runTimedGroup("G3", "V3: W/ 快路径 + startsWith", 60_000, 5_000, (i) => {
    if (etagV3_FastPathChar(ETAG_CASES[i % ETAG_CASES.length]!, TARGET_ETAG)) sink++;
  }),
]);

// ============================================================================
// Group 4: Response 构造方案对比 + Bun.serve 静态路由对比
// ============================================================================
const app = createBlankApp(2026);
const brBody = app.variants.br.body;
const brHeadersObj = Object.fromEntries(new Headers(app.variants.br.okInit.headers).entries());
const brHeadersInst = new Headers(brHeadersObj);
const brInitPlain = { status: 200, headers: brHeadersObj };
const brInitHeaders = { status: 200, headers: brHeadersInst };
const brTemplate = app.variants.br.okTemplate;

printGroup("Group 4: Response 构造 API", [
  runTimedGroup("G4", "V1: new Response(u8, plainObj)", 50_000, 5_000, () => {
    sink += new Response(brBody, brInitPlain).status;
  }),
  runTimedGroup("G4", "V2: new Response(u8, Headers)", 50_000, 5_000, () => {
    sink += new Response(brBody, brInitHeaders).status;
  }),
  runTimedGroup("G4", "V3: template.clone() (当前)", 50_000, 5_000, () => {
    sink += brTemplate.clone().status;
  }),
]);

// ============================================================================
// Group 5: /api/health 动态 JSON 生成对比
// ============================================================================
const healthHeaders = new Headers({ "Content-Type": "application/json; charset=utf-8" });
const healthInit = { status: 200, headers: healthHeaders };

function healthV1_JsonStringify(): Response {
  return new Response(
    JSON.stringify({
      status: "running",
      message: "如天行健，自强不息",
      timestamp: new Date().toISOString(),
    }),
    healthInit,
  );
}

function healthV2_TemplateString(): Response {
  return new Response(
    `{"status":"running","message":"如天行健，自强不息","timestamp":"${new Date().toISOString()}"}`,
    healthInit,
  );
}

let cachedSec = -1;
let cachedHealthResp = new Response("", healthInit);
function healthV3_SecCachedClone(): Response {
  const nowMs = Date.now();
  const sec = (nowMs / 1000) | 0;
  if (sec !== cachedSec) {
    cachedSec = sec;
    cachedHealthResp = new Response(
      `{"status":"running","message":"如天行健，自强不息","timestamp":"${new Date(nowMs).toISOString()}"}`,
      healthInit,
    );
  }
  return cachedHealthResp.clone();
}

assert.deepEqual(
  Object.keys(JSON.parse(await healthV2_TemplateString().text())),
  Object.keys(JSON.parse(await healthV1_JsonStringify().text())),
);

printGroup("Group 5: /api/health 响应构造", [
  runTimedGroup("G5", "V1: JSON.stringify({...})", 40_000, 4_000, () => {
    sink += healthV1_JsonStringify().status;
  }),
  runTimedGroup("G5", "V2: 模板字符串直拼 (毫秒精度)", 40_000, 4_000, () => {
    sink += healthV2_TemplateString().status;
  }),
  runTimedGroup("G5", "V3: 秒级缓存 + Response.clone()", 40_000, 4_000, () => {
    sink += healthV3_SecCachedClone().status;
  }),
]);

// ============================================================================
// Group 6: 启动期编码 / 压缩 / 哈希 API
// ============================================================================
const { html } = buildBlankPage(2026);
const rawBytes = new TextEncoder().encode(html);

printGroup("Group 6a: UTF-8 编码与 SHA-256 哈希", [
  runTimedGroup("G6a", "TextEncoder.encode(html)", 10_000, 1_000, () => {
    sink += new TextEncoder().encode(html).byteLength;
  }),
  runTimedGroup("G6a", "Buffer.from(html, 'utf-8')", 10_000, 1_000, () => {
    sink += Buffer.from(html, "utf-8").byteLength;
  }),
  runTimedGroup("G6a", "Bun.CryptoHasher('sha256')", 10_000, 1_000, () => {
    sink += new Bun.CryptoHasher("sha256").update(rawBytes).digest("hex").length;
  }),
  runTimedGroup("G6a", "node:crypto createHash('sha256')", 10_000, 1_000, () => {
    sink += createHash("sha256").update(rawBytes).digest("hex").length;
  }),
]);

printGroup("Group 6b: Gzip Level 9 压缩", [
  runTimedGroup("G6b", "Bun.gzipSync({ level: 9 })", 1_000, 100, () => {
    sink += Bun.gzipSync(rawBytes, { level: 9 }).byteLength;
  }),
  runTimedGroup("G6b", "node:zlib gzipSync({ level: 9 })", 1_000, 100, () => {
    sink += zlib.gzipSync(rawBytes, { level: 9 }).byteLength;
  }),
]);

// ============================================================================
// Group 7: escapeHtml 方案对比
// ============================================================================
const ESCAPE_CASES = [
  "天行健，君子以自强不息；地势坤，君子以厚德载物。",
  "慢就是快，快更要慢。",
  "A & B <tag> > value",
];

function escV1_Chain(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escV2_BunEscape(t: string): string {
  return Bun.escapeHTML(t);
}
for (const c of ESCAPE_CASES) {
  assert.equal(escV2_BunEscape(c), escV1_Chain(c));
}

printGroup("Group 7: escapeHtml", [
  runTimedGroup("G7", "V1: 链式 .replace()", 50_000, 5_000, (i) => {
    sink += escV1_Chain(ESCAPE_CASES[i % ESCAPE_CASES.length]!).length;
  }),
  runTimedGroup("G7", "V2: Bun.escapeHTML()", 50_000, 5_000, (i) => {
    sink += escV2_BunEscape(ESCAPE_CASES[i % ESCAPE_CASES.length]!).length;
  }),
]);

// ============================================================================
// Group 8: 飞雪客户端渲染分桶筛选（3-pass sin vs step预计算1-pass）
// ============================================================================
const COUNT = 96;
const PA = new Float32Array(COUNT);
const PPHASE = new Float32Array(COUNT);
const PLEVEL = new Uint8Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  PA[i] = 0.16 + ((i % 10) / 10) * 0.56;
  PPHASE[i] = i * 0.23;
}

function snowV1_ThreePassSin(timeSec: number): number {
  let drawn = 0;
  for (let level = 0; level < 3; level++) {
    for (let i = 0; i < COUNT; i++) {
      const shimmer = 0.86 + 0.14 * Math.sin(timeSec * 0.8 + PPHASE[i]!);
      const alpha = PA[i]! * shimmer;
      const pLevel = alpha < 0.28 ? 0 : alpha < 0.5 ? 1 : 2;
      if (pLevel !== level) continue;
      drawn++;
    }
  }
  return drawn;
}

const bucketHead = new Int32Array(3);
const bucketNext = new Int32Array(COUNT);
function snowV2_SinglePassLinked(timeSec: number): number {
  bucketHead[0] = -1;
  bucketHead[1] = -1;
  bucketHead[2] = -1;
  for (let i = 0; i < COUNT; i++) {
    const shimmer = 0.86 + 0.14 * Math.sin(timeSec * 0.8 + PPHASE[i]!);
    const alpha = PA[i]! * shimmer;
    const lvl = alpha < 0.28 ? 0 : alpha < 0.5 ? 1 : 2;
    bucketNext[i] = bucketHead[lvl]!;
    bucketHead[lvl] = i;
  }
  let drawn = 0;
  for (let lvl = 0; lvl < 3; lvl++) {
    let idx = bucketHead[lvl]!;
    while (idx !== -1) {
      drawn++;
      idx = bucketNext[idx]!;
    }
  }
  return drawn;
}

function snowV3_FlatLevelArray(timeSec: number): number {
  for (let i = 0; i < COUNT; i++) {
    const shimmer = 0.86 + 0.14 * Math.sin(timeSec * 0.8 + PPHASE[i]!);
    const alpha = PA[i]! * shimmer;
    PLEVEL[i] = alpha < 0.28 ? 0 : alpha < 0.5 ? 1 : 2;
  }
  let drawn = 0;
  for (let lvl = 0; lvl < 3; lvl++) {
    for (let i = 0; i < COUNT; i++) {
      if (PLEVEL[i] === lvl) drawn++;
    }
  }
  return drawn;
}

assert.equal(snowV2_SinglePassLinked(12.34), COUNT);
assert.equal(snowV3_FlatLevelArray(12.34), COUNT);

printGroup("Group 8: 飞雪绘制分桶 (N=96)", [
  runTimedGroup("G8", "V1: 3-pass 重复计算 Math.sin", 30_000, 3_000, (i) => {
    sink += snowV1_ThreePassSin(i * 0.016);
  }),
  runTimedGroup("G8", "V2: 单遍链表分桶 (1x Math.sin)", 30_000, 3_000, (i) => {
    sink += snowV2_SinglePassLinked(i * 0.016);
  }),
  runTimedGroup("G8", "V3: Uint8Array 等级缓存 (1x sin)", 30_000, 3_000, (i) => {
    sink += snowV3_FlatLevelArray(i * 0.016);
  }),
]);

if (sink === -1) console.log(sink);
