# blank
面向自托管域名 (`qipao.world`) 的零运行时依赖冬日占位页服务, 基于 Bun 1.4.5 与 Rust `#![no_std]` WebAssembly (Wasm), 默认监听 `9888` 端口 (可用 `PORT` 环境变量覆盖)。

[![blank 冬日占位页暗色 16:9 实拍预览 (qipao.world)](docs/cover.png)](https://qipao.world/)

## 核心特性
- **纯算法冬窗**: 零图片素材、零第三方运行时依赖 (`normalize.css` 已内联)。Rust `#![no_std]` Wasm (Brotli 约 2 KB) 在启动期生成 DLA 树枝霜花与 Voronoi 冰裂纹, WebGL2 双 Pass 渲染三层飘雪、GPU 毛玻璃、底部两角桌面霜花、底雪丘与视差交互。支持按住融霜、拂雪与系统亮暗主题切换, 无 WebGL2 时自动降级为 CSS 毛玻璃。
- **单趟首屏**: 启动期一次性完成 CSS/JS 压缩及 Brotli/Gzip 预压缩, 首屏 HTML 压在 4.2 KB 内 (低于 QUIC 与 TCP IW10 首包预算)。配合 `Link` 响应头与 `<link rel="preload">` 并行预加载外部引擎与 Wasm, 做到零白屏闪烁与 `CLS = 0`。
- **iOS 主屏模式适配**: 针对 PWA standalone 统一画布与卡片坐标系, 冷启动平滑渐入; 后台静默比对版本指纹, 发现新版时在卡片内显示更新按钮。
- **最小只读运行态**: 严格 CSP 仅放行内联样式与双内联脚本的 SHA-256 摘要, 禁用 `unsafe-inline` 与 JS `'unsafe-eval'`。生产容器基于 `oven/bun:1.4.5-alpine`, 仅打包 `src/**/*.ts` 与 `dist/wasm/*.wasm`, 非 root 只读运行。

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

# 本地 Lighthouse 移动/桌面双档审计与严格门禁
bun run lh
bun run lh:ci

# 单路由分位延迟与 GC 基准
bun run bench

# 构建镜像并部署源站 (可用 ORIGIN_HOST / DEPLOY_DIR 覆盖)
bun run scripts/deploy-rrpi.ts
```

## 对外接口
服务仅放行 `GET` 与 `HEAD` 请求, 对外暴露四类路由,
| 路由与方法 | 缓存策略 | 说明 |
|---|---|---|
| `GET`、`HEAD` `/` | `no-cache` (支持 `ETag` / `304`) | 按 `Accept-Encoding` 返回预压缩首页 (`br` / `gzip` / 原始) |
| `GET`、`HEAD` `/assets/engine.<hash>.js`、`/assets/winter.<hash>.wasm` | `public, max-age=31536000, immutable` | 内容指纹外部引擎与 Wasm 纹理核心 |
| `GET`、`HEAD` `/api/health` | `no-store` | 健康状态、构建版本与发布时间 JSON |
| `GET` `/favicon.ico` | `public, max-age=86400` | 返回 `204` 空响应 |

## 目录概览
源码与预编译产物按目录分层收口, 开发期脚本、测试与封面素材不入生产镜像,
```text
src/                        # TypeScript 服务端、样式、WebGL2 着色器、客户端引擎与 wasm/winter.rs
dist/wasm/winter.wasm       # 预编译 Wasm 产物 (其余 dist/ 子目录为本地缓存与报告, 不入库)
scripts/                    # Wasm 构建、性能基准、Lighthouse 审计与部署脚本
test/                       # 路由、CSP、预压缩与首包体积红线单测
docs/cover.png              # README 封面图 (不入镜像、不随发布同步)
Dockerfile / .dockerignore  # 最小只读 Alpine 生产镜像配置
```

## 相关
- 线上实例: [https://qipao.world](https://qipao.world)
- 开发规范、首包红线与边缘缓存运维细则见 [AGENTS.md](./AGENTS.md)
