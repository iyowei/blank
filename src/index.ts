// Bun 服务器入口 - 遵循易经"太极生两仪"之理，从最简开始
import { createBlankApp, handleServerError } from "./server.ts";

const app = createBlankApp();

console.log(
  `⚡ 页面静态预压缩就绪: 原始 ${app.rawBytes}B -> br: ${app.brBytes}B (-${((1 - app.brBytes / app.rawBytes) * 100).toFixed(1)}%), gz: ${app.gzBytes}B`,
);

const parsedPort = Number.parseInt(process.env["PORT"] ?? "9888", 10);
const port = Number.isInteger(parsedPort) && parsedPort >= 0 ? parsedPort : 9888;

const server = Bun.serve({
  port,
  fetch: app.fetch,
  error: handleServerError,
});

console.log(`
🚀 Bun服务器启动成功！

📍 访问地址: http://localhost:${server.port}
🔍 健康检查: http://localhost:${server.port}/api/health
⚡ 运行时: Bun ${Bun.version}
📅 启动时间: ${new Date().toLocaleString("zh-CN")}

易经云："君子以自强不息" - 服务器将持续运行
按 Ctrl+C 可优雅停止服务器
`);

// 优雅退出处理（兼容本地 SIGINT 与 Docker 容器 SIGTERM）
let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n\n🛑 接收到停止信号 (${signal})...`);
  console.log("💫 服务器优雅关闭中...");
  const forceExitTimer = setTimeout(() => {
    void server.stop(true);
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();
  try {
    await server.stop();
  } finally {
    clearTimeout(forceExitTimer);
  }
  console.log('🙏 感谢使用 - "夫易，开物成务，冒天下之道"');
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
