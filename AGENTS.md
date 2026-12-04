# AGENTS.md

## 开发与校验规范

- 使用中文回复对话消息与编写代码注释；每次修改后在仓库根目录依次执行完整校验：
  ```shell
  bun run check && bun test && bun run fmt:check
  ```
- 保持**零第三方运行时依赖**：前端基础样式（已在 `package.json` 精确锁定 `normalize.css` 版本）通过 `src/normalize.ts` 内联源码，确保容器镜像只复制 `src/` 即可直接运行，不打包 `node_modules/`。
- **内联压缩与严格 CSP 约束**：
  - `src/page.ts` 在模块启动期通过 `Bun.build(..., { minify: true })` 压缩内联 CSS 并压缩混淆客户端 JS，预先固定 `styleHash`，并按请求年份与标语快速计算 `scriptHash` 以维持无 `unsafe-inline` 的严格 CSP。
  - 客户端交互事件禁止内联 `onclick=` 等属性。
  - CSS 中严禁将浏览器专属伪类（如 Firefox `:-moz-focusring`）与标准伪类（`:focus`、`:focus-visible`、`:active`）写进同一逗号选择器列表，否则 Chrome/Safari 会丢弃整条规则。

## 构建与部署流程（源站容器）

- **核心踩坑：`compose.yaml` 若直接引用 `image: "blank:latest"` 而未声明 `build:`**，单独执行 `docker compose up -d --build` 不会重新构建镜像，会继续启动旧镜像。每次更新源码后必须显式先 `docker build` 再 `--force-recreate`。
- **标准发布命令**（将 `<ORIGIN_HOST>` 与 `<DEPLOY_DIR>` 替换为实际源站主机与部署目录）：
  1. 同步代码（排除 `.git`、`node_modules`、`*.modified`、`*.deleted`、`.DS_Store`）：
     ```shell
     rsync -avz --exclude='.git' --exclude='node_modules' --exclude='*.modified' --exclude='*.deleted' --exclude='.DS_Store' \
       ./src ./test ./Dockerfile ./package.json ./bun.lock ./tsconfig.json \
       <ORIGIN_HOST>:<DEPLOY_DIR>/blank/
     ```
  2. 构建镜像并固化发布时间（不传 `SITE_UPDATED_AT` 时退回源码文件系统 `mtime`；传参后响应头 `Last-Modified`、`X-Site-Updated` 与 `/api/health` 的 `updatedAt` 均稳定锁定发布时间）：
     ```shell
     UPDATED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
     ssh <ORIGIN_HOST> "cd <DEPLOY_DIR> && docker build --build-arg SITE_UPDATED_AT=$UPDATED_AT -t blank:latest ./blank && docker compose up -d --force-recreate"
     ```
  3. 源站健康复测：
     ```shell
     ssh <ORIGIN_HOST> "docker ps --filter name=blank --format '{{.ID}} {{.Status}}' && curl -sS -D - -o /dev/null http://127.0.0.1:9888/ && curl -sS http://127.0.0.1:9888/api/health"
     ```

## 边缘反向代理缓存与安全基线

- **核心踩坑：边缘缓存若按 `$request_method`（`GET` vs `HEAD`）与压缩编码分别建键**，容易出现以下两类假刷新：
  1. 发版后若只带随机查询参数（`?_=...`）绕过测试，只会生成带参数的新缓存键，**不会更新 `/` 根路径的既有缓存**。
  2. 用 `curl -I` 携带绕过请求头只会发送 **`HEAD`** 请求，仅刷新 `HEAD` 缓存键；浏览器发起的 **`GET`** 缓存键（尤其是 `br`）仍会命中旧版本直到缓存过期。
- **发版后必执行的 3 编码 `GET` 原地刷新**（或清理边缘缓存目录后用 `GET` 预热；若启用受控的旁路刷新请求头 `<CACHE_BYPASS_HEADER>`，需与编码归一化键配合使用且勿将真实刷新凭证硬编码入仓库）：
  ```shell
  curl -sS -o /dev/null -H "<CACHE_BYPASS_HEADER>: <TOKEN>" https://<YOUR_DOMAIN>/
  curl -sS -o /dev/null -H "<CACHE_BYPASS_HEADER>: <TOKEN>" -H "Accept-Encoding: br" https://<YOUR_DOMAIN>/
  curl -sS -o /dev/null -H "<CACHE_BYPASS_HEADER>: <TOKEN>" -H "Accept-Encoding: gzip" https://<YOUR_DOMAIN>/
  ```
- **普通 `GET` 请求终验**（确认不带绕过头直接命中新版缓存，不使用 `-I` 误测 `HEAD`）：
  ```shell
  curl -sS -D - -o /dev/null https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-length|last-modified|x-site-updated|x-edge-cache|etag|server:'
  curl -sS -D - -o /dev/null -H "Accept-Encoding: br" https://<YOUR_DOMAIN>/ | grep -iE 'http/|content-encoding|content-length|x-site-updated|x-edge-cache|server:'
  ```
  两路均返回命中边缘缓存且 `X-Site-Updated`、`ETag`、`Content-Length` 与源站一致，方可判定线上发布完成。
- **关于 `Server` 响应头安全基线**：`blank` 本身不输出 `Server` 头；若前置 Nginx 反向代理即使配置 `server_tokens off;` 仍会默认输出 `Server: nginx`，需在编译 Nginx 时额外编入 `headers-more-nginx-module`（例如配合 Brotli：`--add-module=../ngx_brotli --add-module=../headers-more-nginx-module`），并在 `http` 块配置 `more_clear_headers Server;`，统一抹除 `200`/`301`/`404` 等全状态码响应中的 `Server` 指纹头。
