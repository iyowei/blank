# blank

轻量级站点占位服务：当域名已申请或备案完成、正式站点尚未开发就绪时，可直接部署该服务用于域名解析占位、备案核验展示与基础健康探测。

## 特性

- **极简占位页**：单文件零第三方运行时依赖（基于 Bun），默认端口 `9888`
- **主题自适应**：跟随系统亮/暗色偏好，支持右上角手动切换并持久化至 `localStorage`
- **页脚合规与自动年份**：展示备案链接、HTTP/3 徽章与动态同步的版权年份
- **静态预压缩与缓存协商**：启动时内存预压缩 Brotli（Level 11）与 Gzip（Level 9），支持 `ETag` / `304 Not Modified` 及 `HEAD` 请求
- **安全响应基线**：内置 `nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy`、`Permissions-Policy`、`COOP` 与基于 SHA-256 摘要的无 `unsafe-inline` CSP
- **容器友好**：非 root 用户只读部署、内置 `/api/health` 健康检查与 `SIGINT` / `SIGTERM` 优雅停机

## 本地运行

```shell
bun run start
# 或开发热重载
bun run dev
```

## Docker 部署

```shell
docker build . -t blank:latest
docker run -d --name blank --restart unless-stopped -p 9888:9888 blank:latest
```

## 接口

- `GET /`、`HEAD /`：返回站点占位页面
- `GET /api/health`、`HEAD /api/health`：健康检查，返回 JSON 状态（`status: "running"`）
