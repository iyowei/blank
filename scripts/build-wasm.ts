// 编译 src/wasm/winter.rs (#![no_std] Rust Wasm 冬日核心) 至 dist/wasm/winter.wasm
// Cargo 构建中间产物经 .cargo/config.toml 统一收口于 dist/target/
import { mkdir } from "node:fs/promises";
import zlib from "node:zlib";
import { $ } from "bun";

const artifactPath = "dist/target/wasm32-unknown-unknown/release/winter_core.wasm";
const targetDir = "dist/wasm";
const targetPath = `${targetDir}/winter.wasm`;

await mkdir(targetDir, { recursive: true });
await $`cargo build --target wasm32-unknown-unknown --release`;

const wasmBytes = new Uint8Array(await Bun.file(artifactPath).arrayBuffer());
await Bun.write(targetPath, wasmBytes);

const brBytes = zlib.brotliCompressSync(wasmBytes, {
  params: {
    [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
  },
}).byteLength;
const gzBytes = Bun.gzipSync(wasmBytes, { level: 9 }).byteLength;

console.log(
  `✅ Wasm 编译完成 -> ${targetPath}: raw=${wasmBytes.byteLength}B | br=${brBytes}B | gz=${gzBytes}B`,
);
