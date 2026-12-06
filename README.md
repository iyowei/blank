# blank
面向自托管域名 (`qipao.world`) 的零运行时依赖冬日占位页服务, 基于 Bun 1.4.5 与 Rust `#![no_std]` WebAssembly (Wasm), 默认监听 `9888` 端口 (可用 `PORT` 环境变量覆盖)。

[![blank 冬日占位页暗色 16:9 实拍预览 (qipao.world)](docs/cover.png)](https://qipao.world/)

## 快速开始
日常开发与运行只需 Bun 1.4.5; 仅修改 `src/wasm/winter.rs` 时需准备 Rust 工具链与 `wasm32-unknown-unknown` 目标,
```shell
# 热重载本地开发 / 生产方式启动 (默认监听 :9888)
bun run dev
bun run start

# 类型检查、单测与格式校验
bun run check && bun test && bun run fmt:check

# 仅修改 src/wasm/winter.rs 后重编 dist/wasm/winter.wasm
bun run build:wasm

# 本地站点质量与 Lighthouse 双档门禁 (由 site-gate 驱动, 见 site-gate.config.json)
bun run lh
bun run lh:ci

# 单路由分位延迟与 GC 基准
bun run bench

# 构建镜像并部署源站 (可用 ORIGIN_HOST / DEPLOY_DIR 覆盖)
bun run scripts/deploy-rrpi.ts
```
