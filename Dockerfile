# 基于官方 Bun 1.5.0 Alpine 镜像（按多架构索引 digest 不可变锁定，防上游 tag 漂移或替换）
FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645

# 设置工作目录
WORKDIR /app

# 创建非 root 用户并绑定主用户组 bunuser
RUN addgroup -g 1001 -S bunuser && \
    adduser -S -u 1001 -G bunuser bunuser

# 复制纯 TypeScript 源码与 dist/wasm 预编译产物，收紧只读权限防容器内篡改
COPY --chown=root:bunuser src/ ./src/
COPY --chown=root:bunuser dist/wasm/ ./dist/wasm/
RUN find ./src ./dist -type d -exec chmod 550 {} + && \
    find ./src -type f -name '*.ts' -exec chmod 440 {} + && \
    find ./dist/wasm -type f -name '*.wasm' -exec chmod 440 {} +

# 切换到非 root 用户
USER bunuser

# 暴露端口
ARG SITE_UPDATED_AT=""
ENV SITE_UPDATED_AT=${SITE_UPDATED_AT}
EXPOSE 9888

# 健康检查（使用 exec 形式固定端口 9888，避免 shell 插值未校验的 PORT 并直连 127.0.0.1 避免容器内 localhost IPv6 解析偏差）
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:9888/api/health"]

# 启动命令（Bun 原生直接运行 TS）
CMD ["bun", "src/index.ts"]
