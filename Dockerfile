# 基于官方 Bun 1.4.5 Alpine 镜像
FROM oven/bun:1.4.5-alpine

# 设置工作目录
WORKDIR /app

# 创建非 root 用户并绑定主用户组 bunuser
RUN addgroup -g 1001 -S bunuser && \
    adduser -S -u 1001 -G bunuser bunuser

# 复制 TypeScript 源码，收紧目录与文件只读权限防容器内篡改
COPY --chown=root:bunuser src/ ./src/
RUN chmod 550 ./src && chmod 440 ./src/*.ts

# 切换到非 root 用户
USER bunuser

# 暴露端口
ARG SITE_UPDATED_AT=""
ENV SITE_UPDATED_AT=${SITE_UPDATED_AT}
EXPOSE 9888

# 健康检查（跟随 PORT 环境变量并直连 127.0.0.1 避免容器内 localhost IPv6 解析偏差）
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-9888}/api/health" || exit 1

# 启动命令（Bun 原生直接运行 TS）
CMD ["bun", "src/index.ts"]
