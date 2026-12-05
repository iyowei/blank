// 自适应发布脚本：本机先编 Wasm 至 dist/wasm/；若本机 Docker/OrbStack/Podman 在线则原生构建 linux/arm64 镜像再 rsync 加载，否则降级推送至 rrpi 构建
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";

const originHost = process.env["ORIGIN_HOST"] ?? "rrpi";
const deployDir = process.env["DEPLOY_DIR"] ?? "/home/iyowei/blank";
const updatedAt = process.env["SITE_UPDATED_AT"] ?? `${new Date().toISOString().slice(0, 19)}Z`;

async function detectLocalDockerHost(): Promise<string | null> {
  const candidates = [
    process.env["DOCKER_HOST"],
    `unix://${join(homedir(), ".orbstack/run/docker.sock")}`,
    "unix:///var/run/docker.sock",
  ].filter((v): v is string => Boolean(v));

  for (const host of candidates) {
    if (host.startsWith("unix://") && !existsSync(host.slice(7))) continue;
    const probe = Bun.spawn(["docker", "info", "--format", "{{.ServerVersion}}"], {
      env: { ...process.env, DOCKER_HOST: host },
      stdout: "ignore",
      stderr: "ignore",
    });
    if ((await probe.exited) === 0) return host;
  }
  return null;
}

console.log(`🔧 1/4 本机编译 Rust Wasm -> dist/wasm/winter.wasm (SITE_UPDATED_AT=${updatedAt})...`);
await $`bun run scripts/build-wasm.ts`;

console.log(`🚀 2/4 通过 rsync 同步干净源码与 dist/wasm 产物至 ${originHost}:${deployDir}/blank/`);
await $`ssh ${originHost} ${`mkdir -p ${deployDir}/blank/dist`}`;
await $`rsync -avz --delete --exclude='.git' --exclude='node_modules' --exclude='wasm' --exclude='seasons' --exclude='*.rs' --exclude='*.modified' --exclude='*.deleted' --exclude='.DS_Store' ./src ${originHost}:${deployDir}/blank/`;
await $`rsync -avz --delete --exclude='*.modified' --exclude='*.deleted' --exclude='.DS_Store' ./dist/wasm ${originHost}:${deployDir}/blank/dist/`;
await $`rsync -avz --exclude='*.modified' --exclude='*.deleted' ./test ./Dockerfile ./.dockerignore ./package.json ./bun.lock ./tsconfig.json ./README.md ${originHost}:${deployDir}/blank/`;

const localDockerHost = await detectLocalDockerHost();

if (localDockerHost) {
  const archiveName = `blank-arm64-${Date.now()}.tar.gz`;
  await mkdir("dist/images", { recursive: true });
  const localArchive = join("dist/images", archiveName);
  const remoteArchive = `${deployDir}/${archiveName}`;
  const dockerEnv = { ...process.env, DOCKER_HOST: localDockerHost };

  console.log(
    `🐳 3/4 检测到本机容器引擎 (${localDockerHost})，原生构建 linux/arm64 镜像并推送归档...`,
  );
  await $`docker buildx build --platform linux/arm64 --load --build-arg SITE_UPDATED_AT=${updatedAt} -t blank:latest .`.env(
    dockerEnv,
  );

  try {
    const saveProc = Bun.spawn(["docker", "save", "blank:latest"], {
      env: dockerEnv,
      stdout: "pipe",
    });
    const rawTar = new Uint8Array(await new Response(saveProc.stdout).arrayBuffer());
    const exitCode = await saveProc.exited;
    if (exitCode !== 0) {
      throw new Error(`docker save 失败，退出码: ${exitCode}`);
    }
    const gzTar = Bun.gzipSync(rawTar, { level: 3 });
    await Bun.write(localArchive, gzTar);
    console.log(`   压缩归档体积: ${(gzTar.byteLength / 1024 / 1024).toFixed(2)} MB`);
    await $`rsync -avz ${localArchive} ${originHost}:${remoteArchive}`;

    console.log(`⚡ 4/4 在 ${originHost} 加载镜像并强重建容器...`);
    await $`ssh ${originHost} ${`cd ${deployDir} && gunzip -c ${archiveName} | docker load && rm -f ${archiveName} && docker compose up -d --force-recreate`}`;
  } finally {
    await rm(localArchive, { force: true });
  }
} else {
  console.log(
    `⚡ 3/4 本机未运行 Docker/OrbStack/Podman，降级为在 ${originHost} 用已同步的 dist/wasm 直接构建镜像并强重建...`,
  );
  await $`ssh ${originHost} ${`cd ${deployDir} && docker build --build-arg SITE_UPDATED_AT=${updatedAt} -t blank:latest ./blank && docker compose up -d --force-recreate`}`;
}

console.log(`✅ 部署完成 (${updatedAt})，请执行源站与公网边缘三编码终验。`);
