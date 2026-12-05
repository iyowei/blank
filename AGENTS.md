# AGENTS.md

## 开发与校验规范

- 使用中文回复对话消息与编写代码注释；每次修改后在仓库根目录执行完整校验（改过 `src/wasm/winter.rs` 时需先执行 `bun run build:wasm`）：
  ```shell
  bun run check && bun test && bun run fmt:check
  ```
- **模块化 `src/` + `dist/` 分层与零第三方运行时依赖**：
  - 源码统一收口在 `src/`（`src/config.ts`、`src/shaders.ts`、`src/styles.ts`、`src/client.ts`、`src/page.ts`、`src/server.ts`、`src/wasm/winter.rs`），`normalize.css` 通过 `src/normalize.ts` 内联。
  - Cargo 通过 `.cargo/config.toml` 将中间编译目录收口在 `dist/target/`，Wasm 交付产物统一输出至 `dist/wasm/winter.wasm`（`dist/assets/`、`dist/images/` 预留给其余构建产物）。
  - 容器镜像只打包 `src/**/*.ts` 与 `dist/wasm/*.wasm`（`.dockerignore` 严格排除 `node_modules`、`dist/target/`、`dist/images/`、`src/wasm/`、`src/**/*.rs`、`*.modified`、`*.deleted`），运行容器无 `node_modules/` 与 Rust 工具链。
- **极致首屏、零闪烁与严格 CSP 约束**：
  - `src/page.ts` 启动期经 `Bun.build(..., { minify: true })` 压缩内联 CSS、`<head>` 同步零闪烁微脚本、首屏极简脚本与不可变 `/assets/engine.<hash>.js`，严格禁止 `unsafe-inline` 与 JS `'unsafe-eval'`（仅放行双脚本 SHA-256、`'self'`、`'wasm-unsafe-eval'` 与 `connect-src 'self'`）。
  - 首屏 HTML Brotli 必须严控在 QUIC 12KB 与 TCP 14.6KB IW10 单趟首包预算内（当前 `~3.6KB`），通过 `<link rel="preload">` 与 HTTP `Link` 头并行预加载引擎与 Wasm。
  - 禁止内联 `onclick=`；CSS 中严禁将 Firefox 专属伪类（`:-moz-focusring`）与标准伪类（`:focus`、`:focus-visible`、`:active`）写入同一逗号选择器列表，否则 Chrome/Safari 会丢弃整条规则。
  - 全屏画布采用 `body { position: relative; }` 内 `position: absolute; inset: 0;`（禁止用 `position: fixed` 与普通流 `.footer` 拆成两个合成坐标系），卡片坐标以 `canvas.getBoundingClientRect()` 为基准并配合 `{ box: 'border-box' }` 的 `ResizeObserver` 与逐帧零写同步，彻底消除 iOS 桌面独立应用模式（PWA standalone）的纵向错位；HTML 入口固定 `Cache-Control: no-cache` 并写入构建指纹 `data-v`（与 `/api/health` 的 `version` 一致），仅在 PWA 模式（`display-mode: standalone` / `navigator.standalone`）下主动比对远程指纹并在发现差异时展示卡片内 `#pwa-update` 胶囊按钮供一键缓存击穿刷新。

## 构建与部署流程（本机原生构建 + `rrpi` 加载）

- **核心踩坑**：
  1. `compose.yaml` 直接引用 `image: "blank:latest"` 且无 `build:`，单独 `docker compose up -d --build` 不会更新镜像，必须先加载/构建新镜像再 `--force-recreate`。
  2. 本机（Apple Silicon `arm64`）与 `rrpi`（`aarch64 linux`）同属 `linux/arm64`；**优先本机编译 Wasm 至 `dist/wasm/` 并原生构建 `linux/arm64` 镜像再 `rsync` 归档至源站 `docker load`**（若本机未启动容器引擎，`scripts/deploy-rrpi.ts` 会自动降级为同步干净源码与 `dist/wasm/` 到 `rrpi` 直接构建）。
  3. 必须透传 `SITE_UPDATED_AT`（UTC ISO 时间）固化发布时间，使 `Last-Modified`、`X-Site-Updated` 与 `/api/health` 的 `updatedAt` 保持一致。
- **标准发布入口**：
  ```shell
  bun run scripts/deploy-rrpi.ts
  ```
- **源站健康复测**：
  ```shell
  ssh rrpi "docker ps --filter name=blank --format '{{.ID}} {{.Status}}' && curl -sS -D - -o /dev/null -H 'Accept-Encoding: br' http://127.0.0.1:9888/ && curl -sS http://127.0.0.1:9888/api/health"
  ```

## 边缘反向代理缓存与安全基线

- **核心踩坑**：
  1. 边缘缓存按 `$request_method`（`GET` vs `HEAD`）与 `Accept-Encoding` 分别建键；`curl -I` 只刷新 `HEAD` 键，zsh 中不可用未拆词的 `${enc:+-H ...}` 拼接双参数。
  2. `rwpn` Nginx 1.30.8 需保持 `quic_retry off;`、`ssl_session_tickets on;`、`location /` 的 `proxy_ignore_headers Vary Cache-Control;`（解耦浏览器 `no-cache` 与边缘 10m tmpfs 缓存）与 `/assets/` 365d 不可变强缓存（避免热重载场景启用 `quic_bpf on;`），详见 sibling 仓库 `nginx-forge/docs/nginx-setup.md`。
- **发版后三编码 `GET` 原地刷新**（600 秒内急刷时带受控旁路头，严禁将真实凭证写入仓库）：
  ```shell
  curl -sS -o /dev/null -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
  curl -sS -o /dev/null -H "Accept-Encoding: br" -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
  curl -sS -o /dev/null -H "Accept-Encoding: gzip" -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
  ```
- **普通 `GET` 终验**（确认 `raw` / `br` / `gzip` 与 `/assets/engine.<hash>.js`、`/assets/winter.<hash>.wasm` 均返回 `HIT` 且不暴露 `Server` 指纹头）：
  ```shell
  curl -sS -D - -o /dev/null https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|x-site-updated|x-edge-cache|etag|server:'
  curl -sS -D - -o /dev/null -H "Accept-Encoding: br" https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|x-site-updated|x-edge-cache|etag|server:'
  curl -sS -D - -o /dev/null -H "Accept-Encoding: gzip" https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|x-site-updated|x-edge-cache|etag|server:'
  ```
