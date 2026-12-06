# 在 blank 仓库改代码、发版本和刷边缘缓存的硬规矩
> 适用于在 `blank` 仓库里改代码、部署到源站 `rrpi`, 以及刷新边缘反代 `rwpn` 缓存的开发者与 AI 协作代理。

## 目录
- [动工前先摸清目录分层和容器边界](#动工前先摸清目录分层和容器边界)
- [改代码时严守首包、安全与样式渲染红线](#改代码时严守首包安全与样式渲染红线)
- [涉及 iOS 主屏模式时稳住视口并保留更新机制](#涉及-ios-主屏模式时稳住视口并保留更新机制)
- [每次改动后在本地跑完校验](#每次改动后在本地跑完校验)
- [优先本机构建镜像并部署到源站](#优先本机构建镜像并部署到源站)
- [发版后刷掉边缘缓存再做终验](#发版后刷掉边缘缓存再做终验)

## 动工前先摸清目录分层和容器边界
在这个仓库里协作, 对话回复和代码注释一律用中文。修改或删除任何文件前, 先在原路径旁留一份本地备份, 文件名后附上精确到秒的日期和改动类型后缀 (`.modified` 或 `.deleted`, 如 `file.ts.YYYYMMDD_HHMMSS.modified`), 方便随时对照回退; `.dockerignore` 与 `scripts/deploy-rrpi.ts` 已排除 `*.modified` 与 `*.deleted`, 备份不会混进镜像或源站。整个项目靠 Bun (JavaScript 与 TypeScript 运行时, 同时承担本仓库的打包、测试和脚本执行) 跑起来, 运行态保持零第三方依赖。连重置浏览器默认样式的 `normalize.css` 也没有装外部包, 而是直接内联在 `src/normalize.ts` 里。

源码和构建产物按 `src/` 与 `dist/` 切得很清楚, 动文件前先认准归属,
- **源码全部收口在 `src/`**: 包含 `src/index.ts`、`src/config.ts`、`src/shaders.ts`、`src/styles.ts`、`src/normalize.ts`、`src/client.ts`、`src/page.ts`、`src/server.ts` 与 `src/wasm/winter.rs`。
- **构建产物与中间文件全部收口在 `dist/`**: Cargo (Rust 构建工具) 经 `.cargo/config.toml` 把中间编译目录收在 `dist/target/`, 不会把根目录弄脏; WebAssembly (简称 Wasm, 浏览器里跑的二进制格式) 交付产物统一输出到 `dist/wasm/winter.wasm`; `dist/lighthouse/` 存放本地 Lighthouse 审计报告; `dist/assets/` 与 `dist/images/` 预留给其余构建产物。

线上容器走的不是全仓打包路线, 而是最小只读运行态。镜像里只打包两类文件: `src/**/*.ts` 与 `dist/wasm/*.wasm`。容器内权限收紧为只读 (`550`/`440`), 进程切到非 root 用户 `bunuser` 执行; `.dockerignore` 严格排除 `node_modules`、`dist/target/`、`dist/images/`、`dist/lighthouse/`、`docs/`、`src/wasm/`、`src/**/*.rs`、`*.modified`、`*.deleted` 与 `*.md`。运行容器里既没有 `node_modules/`, 也没有 Rust 工具链。要是运行时代码顺手读了某个被排除路径里的文件, 本地跑得欢, 进容器立刻翻车。

## 改代码时严守首包、安全与样式渲染红线
页面要做到点开就见内容, 不白屏也不闪屏。我把资源压缩提前到了服务启动期: 首屏只吐骨架和极轻的引导脚本, 大块渲染逻辑拆进可长久缓存的静态文件。落点在 `src/page.ts`: 服务启动时调用 `Bun.build(..., { minify: true })`, 一次性压缩内联 CSS、`<head>` 同步防闪烁微脚本、首屏极简脚本, 以及带内容哈希的不可变资产 `/assets/engine.<hash>.js`。

代码一内联, 内容安全策略 (Content Security Policy, 简称 CSP) 反而不能松口。本仓库严禁 `unsafe-inline` 与 JS `'unsafe-eval'`, 白名单只放行内联样式与两段内联脚本 (`<head>` 同步微脚本、首屏极简脚本) 的 SHA-256 哈希、`'self'`、`'wasm-unsafe-eval'` (专供加载 Wasm 模块) 以及 `connect-src 'self'`。这条 CSP 不是走过场的响应头, 而是浏览器端的硬门禁: 缺了对应哈希, 浏览器会直接拦下脚本。以后增改内联样式或脚本, 必须走 `src/page.ts` 的启动期计算流程, 手工往模板里塞散装 `<script>` 只会静默失效。

体积上限同样卡得很死。网络建连后的第一个往返包有物理天花板: QUIC (HTTP/3 底层基于 UDP 的传输协议) 单趟首包预算 12 KB, TCP IW10 (初始拥塞窗口, 首趟能发出的最大字节量) 预算 14.6 KB。首屏 HTML 只要撑破这份首包预算, 浏览器就得多等一整个往返才能拿到剩余内容。当前首屏 HTML 经 Brotli (高压缩率网页算法, 对应 `Accept-Encoding: br`) 压缩后为 `4,181 B` (约 4.2 KB), 单元测试上限必须低于 4,200 B; 引擎脚本加 Wasm 合计 `13,153 B`, 单测上限低于 13,200 B。为了不让关键资源排队等 HTML 解析完再下载, 服务端同时用 HTML 的 `<link rel="preload">` 和 HTTP `Link` 响应头并行预加载 `/assets/engine.<hash>.js` 与 `/assets/winter.<hash>.wasm`。

HTML 模板里严禁写内联 `onclick=` (直接撞 CSP 拦截); 交互层面全端必须维持禁止手动缩放, 靠 viewport 锁定、`touch-action: none`, 再配合拦截 `gesture*` 事件、多指触摸、`Ctrl`/`Cmd` 滚轮和缩放快捷键这几道防线一起拦住, 改交互代码时别把其中哪一道拆漏。

样式里还有一处很阴的坑, 值得单独拎出来说。严禁把 Firefox 专属伪类 `:-moz-focusring` 和标准伪类 `:focus`、`:focus-visible`、`:active` 写在同一条逗号分隔的选择器列表里。按 CSS 解析规矩, 浏览器只要在逗号列表里撞见一个不认识的伪类, 就会把整条规则当成无效语法整段丢弃。结果就是 Firefox 上测着一切正常, 切到 Chrome 和 Safari, 焦点样式安静地彻底消失, 控制台连半句报错都不吐。

暗色渲染、跨端冰霜策略与卡片圆角有三处不能手滑改漏的细节。暗底上铺柔和阴影, 在 8-bit 屏幕上很容易切出一圈圈灰阶断层。我在 `src/shaders.ts` 里给暗色卡片用了水平略内收的高斯软阴影, 再叠加屏幕空间 IGN (Interleaved Gradient Noise, 交错梯度噪声) 三角分布 `±1 LSB` (最低有效位, 8-bit 色深下的最小亮度台阶) 抖动, 靠微弱噪点抹平阶梯色带, 改动着色器时必须保留。多端展示策略按 `(max-width: 1024px), (hover: none), (pointer: coarse)` 切分: 平板与手机统一走紧凑模式 (无窗口角冰霜与底雪丘、底部柔和融底), 仅宽屏精细指针的桌面端在底部左右两角渲染冰霜与底部雪丘, 窗口顶部两角不渲染冰霜。此外, `.footer-card` 的 CSS 圆角 (当前桌面 `24px`、移动 `26px`) 必须与 `src/client.ts` 传给着色器的 `uRd` (构建期映射为 `up`) 保持一致, 否则毛玻璃边角与 DOM 边框会错开。

## 涉及 iOS 主屏模式时稳住视口并保留更新机制
网页添加到 iPhone 主屏后, 会进入 PWA standalone (桌面独立应用模式)。表面看像原生 App, 底层视口却和普通浏览器差着一截, 我在这里踩过最折腾的坑。

先说画布和页脚错位。如果把全屏 `<canvas>` 写成 `position: fixed`, 再让 `.footer` 留在普通文档流里, iOS 独立模式会把画布和页脚拆进两套合成坐标系, 纵向位置随时对不上。现在的铁律是让 `body` 设为 `position: relative`, 全屏 `<canvas>` 放在 `body` 内部用 `position: absolute; inset: 0;` 铺满, 严禁改回 `position: fixed`。卡片坐标统一以 `canvas.getBoundingClientRect()` 为基准, 配合 `{ box: 'border-box' }` 选项的 `ResizeObserver` 和逐帧零写同步, 把卡片和画布牢牢锁死在同一个坐标系里。

另一个麻烦出在杀掉主屏应用重开的那半秒。在带灵动岛的 iPhone 上, 59 pt 灵动岛区域引发的视口跳变不会在第一帧就落稳, 而且 iOS 暗色原生启动屏是纯黑 `#000000`, 直接硬切到 `#1a1a1a` 也会带出闪屏感。解法是设一道「纯黑承接、等落稳、再呼吸渐入」的启动门控,
- `<head>` 同步微脚本在第 0 ms 用 `navigator.standalone` 与 `display-mode` 双重检测独立模式, 命中后立刻写入 `html[data-pwa="1"]`, 暗色独立模式下先把 `<meta name="theme-color">` 设为 `#000000`。
- CSS 同时挂 `[data-pwa="1"]` 与 `@media (display-mode: standalone)` 锁定高度与移动端 `50px` 底部留白; 未落稳前用 `--bg0` (`#000`) 承接暗色原生黑屏, 并把 `.footer` 与 `<canvas>` 一并隐藏。
- 引擎持续监测画布尺寸、卡片尺寸、视口高度以及 `--sat`/`--sab` 安全区变量, 覆盖至少 450 ms 的冷启动窗口且连续稳定 140 ms 后写入 `data-ready="1"` 并派发 `blank:ready` 同步 `theme-color`, 让背景以 480 ms 从 `#000` 呼吸渐入 `#1a1a1a`, 同时画布与卡片以 420 ms 同步原地淡入。

这套门控不是装饰性淡入动效, 而是拿 450 ms 换掉肉眼可见的界面抽搐和黑灰硬切。好比开演前先拉着幕布, 等布景推到位再缓慢点亮场灯; 删掉这道门或把稳定窗口压太短, 灵动岛位移和启动闪屏立刻复发。

独立模式还有个现实麻烦: 页面顶上没有地址栏, 在手机上没法随手下拉刷新, 旧前端很容易一直粘在设备里。因此 HTML 入口固定返回 `Cache-Control: no-cache`, 同时写入构建指纹 `data-v` 与响应头 `X-Site-Version`, 两者与 `Cache-Control: no-store` 的 `/api/health` 接口返回的 `version` 保持一致。仅在 PWA 模式 (`display-mode: standalone` 或 `navigator.standalone`) 下, 客户端才静默比对远程指纹, 同时包含 iOS 后台唤醒后 350 ms 延迟检查与 15 s 动画帧时钟跃迁兜底。一旦比出版本差异, 卡片内就会展示 `#pwa-update` 胶囊按钮, 点击时先停帧并调用 `WEBGL_lose_context` 主动释放旧上下文、再延迟 60 ms 击穿缓存跳转 (同时将 `history.replaceState` 清理延后至 `load` 之后, 并保留 `webglcontextlost`/`webglcontextrestored` 重连与启动重试, 防止 iOS 同进程重载丢失 WebGL2 动画)。

## 每次改动后在本地跑完校验
只要改过 Rust 源码 `src/wasm/winter.rs`, 必须先把 Wasm 重新编到 `dist/wasm/winter.wasm`, 再跑后续检查,
```shell
bun run build:wasm
```

每次代码改完, 都在仓库根目录跑一遍完整三连校验 (类型检查、单元测试、代码格式检查); 涉及前端渲染、着色器或首屏加载时, 顺手跑一次由 `site-gate` 驱动的本地站点质量与 Lighthouse 门禁 (`bun run lh:ci`, 见 `site-gate.config.json`, 可加 `--cold-gpu` 模拟冷着色器缓存),
```shell
bun run check && bun test && bun run fmt:check
bun run lh:ci
```

别嫌烦跳过 `bun test`。首屏 HTML 低于 4,200 B 与引擎加 Wasm 低于 13,200 B 的体积红线 (见「改代码时严守首包、安全与样式渲染红线」) 全卡在单测里, 跑一遍就能在提交前拦住体积膨胀。

## 优先本机构建镜像并部署到源站
部署到源站 `rrpi` (`aarch64 linux` 主机) 之前, 有几处机制和常规 Docker 用法不太一样, 都是我实打实踩过空才定下的规矩,
- **`compose.yaml` 里没有 `build:` 字段**: 配置文件直接引用 `image: "blank:latest"`。单独跑 `docker compose up -d --build` 不会更新镜像, 命令走完看着风平浪静, 线上跑的其实还是旧版本。必须先构建或加载新镜像, 再配 `--force-recreate` 强制重建容器。
- **本机与源站同架构, 优先本机打包**: Apple Silicon 开发机 (`arm64`) 与源站 `rrpi` (`aarch64 linux`) 同属 `linux/arm64`。部署脚本 `scripts/deploy-rrpi.ts` 优先在本机把 Wasm 编至 `dist/wasm/`, 原生构建 `linux/arm64` 镜像, 再经 `rsync` (增量文件同步工具) 归档传到源站执行 `docker load` (镜像导入)。如果本机没开容器引擎, `scripts/deploy-rrpi.ts` 会自动降级, 同步干净源码与 `dist/wasm/` 到 `rrpi` 直接构建。
- **必须透传 `SITE_UPDATED_AT`**: 发版时要传入 UTC ISO (世界协调时标准格式) 的 `SITE_UPDATED_AT` 固化发布时间, 让标准头 `Last-Modified` 和 `/api/health` 返回的 `updatedAt` 两处时间严丝合缝保持一致。

日常发版直接跑标准发布入口, 不用手工拆步敲命令,
```shell
bun run scripts/deploy-rrpi.ts
```

发完版用 `ssh` (远程命令执行工具) 登录 `rrpi` 做源站健康复测: 用 `docker ps` 查容器运行状态, 用 `curl` (命令行 HTTP 客户端, `-sS` 静默但保留报错、`-D -` 打印响应头、`-o /dev/null` 丢弃正文) 直连本机 `9888` 端口验 Brotli 首页与 `/api/health` 输出,
```shell
ssh rrpi "docker ps --filter name=blank --format '{{.ID}} {{.Status}}' && curl -sS -D - -o /dev/null -H 'Accept-Encoding: br' http://127.0.0.1:9888/ && curl -sS http://127.0.0.1:9888/api/health"
```

## 发版后刷掉边缘缓存再做终验
源站更新到位还只走完一半, 前面还挡着边缘反向代理节点 `rwpn` (Nginx 1.30.8)。不摸清边缘缓存的建键规矩, 发完版立刻用浏览器打开多半还会撞见旧页面。

发版后手动刷缓存, 拿 `curl -I` 试是最容易白忙活的。边缘缓存按请求方法 `$request_method` (`GET` 与 `HEAD` 分开) 和 `Accept-Encoding` (压缩编码) 分别建键; `curl -I` 发的是 `HEAD` 请求, 刷半天只动了 `HEAD` 键, 浏览器实际走的 `GET` 缓存纹丝不动。写脚本批量刷的时候也别在 zsh 里用未拆词的 `${enc:+-H ...}` 拼双参数: zsh 默认不做变量词拆分, 会把 `-H` 和请求头捏成一个怪参数塞给 `curl`。拆成三条命令分开跑最稳。

`rwpn` 节点上的 Nginx 1.30.8 有几项基线配置不能乱动: 保持 `quic_retry off;` 与 `ssl_session_tickets on;`, `/assets/` 保持 `365d` 不可变强缓存, 热重载场景下不要启用 `quic_bpf on;`, `location /` 保持 `proxy_ignore_headers Vary Cache-Control;`。其中 `proxy_ignore_headers Vary Cache-Control;` 是解耦浏览器和边缘缓存的关键: 源站给浏览器发 `no-cache`, 逼着浏览器每次回来确认有没有新版, 但 `rwpn` 忽略掉 `Vary` 和 `Cache-Control` 后, 照样把首页存在 `10m` (600 秒) 的内存临时文件系统 `tmpfs` 缓存里。这套做法不是把页面写死在浏览器本地, 而是像前台把最新通知印了一叠放桌面管十分钟: 访客每次都得问前台, 但前台十分钟内不用回回跑进里屋打扰源站。

不想干等 600 秒自然过期时, 发版后立刻带上受控旁路头对无压缩 (`raw`)、Brotli (`br`)、Gzip (`gzip`) 三种编码各跑一次 `GET` 原地急刷。命令里的 `<CACHE_BYPASS_HEADER>`、`<TOKEN>` 与 `<YOUR_DOMAIN>` 均为占位符, 严禁将真实凭证写入仓库,
```shell
curl -sS -o /dev/null -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
curl -sS -o /dev/null -H "Accept-Encoding: br" -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
curl -sS -o /dev/null -H "Accept-Encoding: gzip" -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
```

急刷完去掉旁路头, 跑三条普通 `GET` 配合 `grep` (文本正则过滤工具) 做终验, 确认 `raw`、`br`、`gzip` 三种编码首页以及 `/assets/engine.<hash>.js`、`/assets/winter.<hash>.wasm` 均返回 `HIT`, 且响应头不暴露 `Server` 指纹头,
```shell
curl -sS -D - -o /dev/null https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|last-modified|x-edge-cache|etag|server:'
curl -sS -D - -o /dev/null -H "Accept-Encoding: br" https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|last-modified|x-edge-cache|etag|server:'
curl -sS -D - -o /dev/null -H "Accept-Encoding: gzip" https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|last-modified|x-edge-cache|etag|server:'
```

首页三编码与引擎、Wasm 资源全是 `HIT`, `last-modified` 对得上本次发版时间, 且 `Server` 一栏空着, 这趟发版才算彻底收尾。

## 相关
- 边缘反代 `rwpn` 的完整 Nginx 1.30.8 配置与细节, 见同级仓库 `nginx-forge/docs/nginx-setup.md`。
