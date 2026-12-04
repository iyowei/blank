// 解释器 / JSC 引擎延迟与 GC 最低波动基准测试脚本
import { fullGC, heapStats } from "bun:jsc";
import { createBlankApp } from "../src/server.ts";

interface LatencyStats {
  readonly p50Ns: number;
  readonly p95Ns: number;
  readonly p99Ns: number;
  readonly p999Ns: number;
  readonly maxNs: number;
  readonly avgNs: number;
  readonly spikeCountGt10xP50: number;
}

function summarizeLatencies(samples: Float64Array): LatencyStats {
  const sorted = Float64Array.from(samples).sort();
  const n = sorted.length;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += sorted[i]!;
  }
  const p50Ns = sorted[Math.floor(n * 0.5)] ?? 0;
  const p95Ns = sorted[Math.floor(n * 0.95)] ?? 0;
  const p99Ns = sorted[Math.floor(n * 0.99)] ?? 0;
  const p999Ns = sorted[Math.floor(n * 0.999)] ?? 0;
  const maxNs = sorted[n - 1] ?? 0;

  let spikeCount = 0;
  const spikeThreshold = Math.max(p50Ns * 10, 50_000);
  for (let i = 0; i < n; i++) {
    if (sorted[i]! > spikeThreshold) spikeCount++;
  }

  return {
    p50Ns,
    p95Ns,
    p99Ns,
    p999Ns,
    maxNs,
    avgNs: sum / n,
    spikeCountGt10xP50: spikeCount,
  };
}

function formatNs(ns: number): string {
  if (ns >= 1_000_000) return `${(ns / 1_000_000).toFixed(3)}ms`;
  if (ns >= 1_000) return `${(ns / 1_000).toFixed(2)}us`;
  return `${ns.toFixed(0)}ns`;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)}KB`;
}

async function runBenchmark(): Promise<void> {
  const app = createBlankApp(2026);
  const reqBr = new Request("https://qipao.world/", {
    headers: { "Accept-Encoding": "gzip, deflate, br, zstd" },
  });
  const req304 = new Request("https://qipao.world/", {
    headers: {
      "Accept-Encoding": "gzip, deflate, br, zstd",
      "If-None-Match": `W/${app.variants.br.etag}`,
    },
  });

  // 预分配样本缓冲区，避免将基准数组本身计入压测期间堆增长
  const ITERATIONS = 50_000;
  const samples200 = new Float64Array(ITERATIONS);
  const samples304 = new Float64Array(ITERATIONS);

  // 1. 预热 JIT/FTL 解释器与内联缓存
  const WARMUP = 5_000;
  for (let i = 0; i < WARMUP; i++) {
    app.fetch(i % 2 === 0 ? reqBr : req304);
  }

  fullGC();
  const memBefore = process.memoryUsage();
  const jscBefore = heapStats();

  // 2. 热路径微基准（50,000 次请求，测量延迟分布与 GC 波动）
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = Bun.nanoseconds();
    const r = app.fetch(reqBr);
    const t1 = Bun.nanoseconds();
    samples200[i] = t1 - t0;
    if (r.status !== 200) throw new Error(`unexpected status ${r.status}`);
  }

  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = Bun.nanoseconds();
    const r = app.fetch(req304);
    const t1 = Bun.nanoseconds();
    samples304[i] = t1 - t0;
    if (r.status !== 304) throw new Error(`unexpected status ${r.status}`);
  }

  const jscAfterNoGC = heapStats();
  const memAfterNoGC = process.memoryUsage();
  fullGC();
  const jscAfterFullGC = heapStats();
  const memAfterFullGC = process.memoryUsage();

  const stats200 = summarizeLatencies(samples200);
  const stats304 = summarizeLatencies(samples304);

  // 3. 本地回环 HTTP 全链路波动测试（2,000 次真实 TCP/HTTP fetch）
  const server = Bun.serve({ port: 0, fetch: app.fetch });
  const baseUrl = `http://127.0.0.1:${server.port}/`;
  const httpSamples = new Float64Array(2_000);

  try {
    // 预热连接池
    for (let i = 0; i < 100; i++) {
      const res = await fetch(baseUrl, { headers: { "Accept-Encoding": "br" } });
      await res.arrayBuffer();
    }

    for (let i = 0; i < httpSamples.length; i++) {
      const t0 = Bun.nanoseconds();
      const res = await fetch(baseUrl, { headers: { "Accept-Encoding": "br" } });
      await res.arrayBuffer();
      httpSamples[i] = Bun.nanoseconds() - t0;
    }
  } finally {
    await server.stop(true);
  }

  const httpStats = summarizeLatencies(httpSamples);

  console.log("=== 解释器 & GC 最低波动基准测试报告 ===");
  console.log(`Bun 版本: ${Bun.version} | 平台: ${process.platform}/${process.arch}`);
  console.log(`静态体积: raw=${app.rawBytes}B | br=${app.brBytes}B | gz=${app.gzBytes}B`);
  console.log("\n[1] 200 OK (br) 热路径延迟 (50,000 次):");
  console.log(
    `  avg=${formatNs(stats200.avgNs)} p50=${formatNs(stats200.p50Ns)} p95=${formatNs(stats200.p95Ns)} p99=${formatNs(stats200.p99Ns)} p99.9=${formatNs(stats200.p999Ns)} max=${formatNs(stats200.maxNs)} spikes(>10x&>50us)=${stats200.spikeCountGt10xP50}`,
  );
  console.log("[2] 304 Not Modified 热路径延迟 (50,000 次):");
  console.log(
    `  avg=${formatNs(stats304.avgNs)} p50=${formatNs(stats304.p50Ns)} p95=${formatNs(stats304.p95Ns)} p99=${formatNs(stats304.p99Ns)} p99.9=${formatNs(stats304.p999Ns)} max=${formatNs(stats304.maxNs)} spikes(>10x&>50us)=${stats304.spikeCountGt10xP50}`,
  );
  console.log("[3] 真实本地回环 HTTP fetch (2,000 次):");
  console.log(
    `  avg=${formatNs(httpStats.avgNs)} p50=${formatNs(httpStats.p50Ns)} p95=${formatNs(httpStats.p95Ns)} p99=${formatNs(httpStats.p99Ns)} p99.9=${formatNs(httpStats.p999Ns)} max=${formatNs(httpStats.maxNs)}`,
  );
  console.log("\n[4] JSC 堆与 GC 波动快照 (100,000 次热路径调用前后):");
  console.log(
    `  基准(fullGC 后): heap=${formatKb(jscBefore.heapSize)} extra=${formatKb(jscBefore.extraMemorySize)} objects=${jscBefore.objectCount} rss=${formatKb(memBefore.rss)}`,
  );
  console.log(
    `  压测后(未触发GC): heap=${formatKb(jscAfterNoGC.heapSize)} extra=${formatKb(jscAfterNoGC.extraMemorySize)} objects=${jscAfterNoGC.objectCount} rss=${formatKb(memAfterNoGC.rss)}`,
  );
  console.log(
    `  回收后(fullGC 后): heap=${formatKb(jscAfterFullGC.heapSize)} extra=${formatKb(jscAfterFullGC.extraMemorySize)} objects=${jscAfterFullGC.objectCount} rss=${formatKb(memAfterFullGC.rss)}`,
  );
  console.log(
    `  净增量(回收前后对照): objectDelta=${jscAfterFullGC.objectCount - jscBefore.objectCount} heapDelta=${formatKb(jscAfterFullGC.heapSize - jscBefore.heapSize)}`,
  );
}

await runBenchmark();
