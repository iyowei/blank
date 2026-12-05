# blank

轻量级站点占位服务：零第三方运行时依赖（基于 Bun），默认端口 `9888`，提供冬日 WebGL2 + Rust Wasm 沉浸式视觉与极致首屏加载性能。

## 特性

- **WebGL2 + Rust Wasm 冬日引擎**：通过零依赖 `#![no_std]` Wasm（`/assets/winter.<hash>.wasm`，`immutable` 预压缩）实时烘焙 DLA 树枝霜花与 Voronoi 冰裂纹法线贴图；WebGL2 双 Pass 管线负责卡片 GPU 12-Tap 毛玻璃模糊、冰晶折射、三层景深飘雪、卡顶积雪枕与 Mobile Safari / iOS PWA 上下无痕融底（无 WebGL2 环境自动静态降级）
- **极致首屏与零视觉缺陷**：
  - `<head>` 同步微脚本（`~140B`）在首绘前锁定主题与 `theme-color`，杜绝 FOUC 与文字闪烁
  - 首屏 HTML Brotli 仅 `~3.6KB`（远低于 QUIC 12KB 与 TCP 14.6KB IW10 单趟首包），引擎脚本与 Wasm 拆分为不可变指纹资产并行预加载，配合 `KHR_parallel_shader_compile` 与双帧让步实现 `CLS = 0`、零接管闪烁
  - 针对 Mobile Safari 与 iOS 桌面独立应用模式（PWA standalone）采用 `canvas.getBoundingClientRect()` 统一坐标系 + `border-box` `ResizeObserver` 实时追踪安全区变化，零错位、零底边裁切
- **零依赖安全与运维基线**：
  - 生产容器仅包含 `src/**/*.ts` 与 `dist/wasm/winter.wasm`（只读 `440`/`550` 权限，无 `node_modules`、无 Rust 工具链）
  - 严格 CSP（双脚本 SHA-256 + `'self'` + `'wasm-unsafe-eval'`，无 `unsafe-inline` 与 JS `'unsafe-eval'`）、启动期 Brotli-11 / Gzip-9 预压缩、`ETag`/`304`/`HEAD` 与 `/api/health`

## 目录结构

```text
.cargo/config.toml        # Cargo target-dir 统一指向 dist/target
Cargo.toml                # Rust #![no_std] Wasm 核心配置 (src/wasm/winter.rs)
src/
  index.ts                # 进程入口与优雅停机
  server.ts               # 内存预压缩路由、Link Preload 与不可变指纹资产分发
  config.ts               # 站点元数据与产物路径单一事实来源
  styles.ts               # 主题/PWA 安全区样式（内联 src/normalize.ts）
  shaders.ts              # 冬日 WebGL2 着色器与构建期 GLSL 压缩器
  client.ts               # 零闪烁引导脚本与冬日 WebGL2/Wasm 渲染引擎
  page.ts                 # HTML 壳装配、Bun.build 压缩与多脚本 CSP 摘要
  wasm/winter.rs          # Rust #![no_std] 零分配 DLA 霜花与 Voronoi 冰裂纹核心
dist/
  target/                 # Cargo 编译缓存（git/docker 忽略）
  wasm/winter.wasm        # Wasm 构建交付物（容器仅打包此目录）
  assets/                 # 预留：其他构建静态产物目录
  images/                 # 预留：本机交叉构建容器镜像归档目录
```

## 开发与部署

```shell
# 编译 Rust Wasm -> dist/wasm/winter.wasm
bun run build:wasm

# 完整校验（类型检查 + 测试 + 格式）
bun run check && bun test && bun run fmt:check

# 本地启动 / 热重载
bun run start
bun run dev

# 一键部署至 rrpi（本机编 Wasm -> 自适应原生构建或远端构建 + 强重建）
bun run scripts/deploy-rrpi.ts
```

## 接口

- `GET /`、`HEAD /`：返回站点占位页面
- `GET /assets/engine.<hash>.js`、`GET /assets/winter.<hash>.wasm`：返回预压缩不可变引擎脚本与 Wasm 资产（`max-age=31536000, immutable`）
- `GET /api/health`、`HEAD /api/health`：健康检查，返回 JSON 状态（`status: "running"`）
