// 自适应发布脚本：本机先编 Wasm 至 dist/wasm/；若本机 Docker/OrbStack/Podman 在线则原生构建 linux/arm64 镜像再 rsync 加载，否则降级推送至 rrpi 构建
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const ORIGIN_HOST_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DEPLOY_DIR_RE = /^\/[A-Za-z0-9._/-]+$/;
const UPDATED_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export interface DeployConfig {
  originHost: string;
  deployDir: string;
  updatedAt: string;
}

// 单引号 shell 转义，作为远程 sh 脚本插值的纵深防御
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

// 按严格白名单校验发布环境变量，杜绝远端命令注入与路径穿越
export function validateDeployConfig(env: Record<string, string | undefined>): DeployConfig {
  const originHost = env["ORIGIN_HOST"] ?? "rrpi";
  if (!ORIGIN_HOST_RE.test(originHost)) {
    throw new Error(
      `非法 ORIGIN_HOST: ${JSON.stringify(originHost)}（仅允许以字母/数字开头且只含 A-Za-z0-9._-）`,
    );
  }

  const rawDeployDir = env["DEPLOY_DIR"] ?? "/home/iyowei/blank";
  if (!DEPLOY_DIR_RE.test(rawDeployDir) || rawDeployDir.split("/").includes("..")) {
    throw new Error(
      `非法 DEPLOY_DIR: ${JSON.stringify(rawDeployDir)}（必须为不含 .. 与空白的绝对安全路径）`,
    );
  }
  const deployDir = rawDeployDir.replace(/\/+$/, "");
  if (deployDir.length === 0) {
    throw new Error(`非法 DEPLOY_DIR: ${JSON.stringify(rawDeployDir)}（不允许直接使用根目录 /）`);
  }

  const updatedAt = env["SITE_UPDATED_AT"] ?? `${new Date().toISOString().slice(0, 19)}Z`;
  if (!UPDATED_AT_RE.test(updatedAt) || Number.isNaN(Date.parse(updatedAt))) {
    throw new Error(
      `非法 SITE_UPDATED_AT: ${JSON.stringify(updatedAt)}（必须为合法 UTC ISO 时间 YYYY-MM-DDTHH:MM:SSZ）`,
    );
  }

  return { originHost, deployDir, updatedAt };
}

async function runCommand(cmd: string[], env?: Record<string, string | undefined>): Promise<void> {
  const proc = Bun.spawn(cmd, {
    env: env ?? process.env,
    stdout: "inherit",
    stderr: "inherit",
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`命令执行失败 (${exitCode}): ${cmd[0] ?? ""}`);
  }
}

// 远端命令统一经 stdin 交给 sh -s 执行，避免 ssh 拼接 argv 被远端 shell 二次解析
async function runRemoteScript(originHost: string, script: string): Promise<void> {
  const payload = `set -eu\n${script}\n`;
  const proc = Bun.spawn(["ssh", "-T", "--", originHost, "sh -s"], {
    stdin: new TextEncoder().encode(payload),
    stdout: "inherit",
    stderr: "inherit",
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`远端脚本执行失败 (${exitCode}): ${originHost}`);
  }
}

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

async function deploy(): Promise<void> {
  const { originHost, deployDir, updatedAt } = validateDeployConfig(process.env);
  const remoteBase = `${originHost}:${deployDir}/blank/`;
  const remoteDist = `${originHost}:${deployDir}/blank/dist/`;

  console.log(
    `🔧 1/4 本机编译 Rust Wasm -> dist/wasm/winter.wasm (SITE_UPDATED_AT=${updatedAt})...`,
  );
  await runCommand(["bun", "run", "scripts/build-wasm.ts"]);

  console.log(`🚀 2/4 通过 rsync 同步干净源码与 dist/wasm 产物至 ${remoteBase}`);
  await runRemoteScript(originHost, `mkdir -p ${shellQuote(`${deployDir}/blank/dist`)}`);
  await runCommand([
    "rsync",
    "-avz",
    "--delete",
    "--exclude=.git",
    "--exclude=node_modules",
    "--exclude=wasm",
    "--exclude=seasons",
    "--exclude=*.rs",
    "--exclude=*.modified",
    "--exclude=*.deleted",
    "--exclude=.DS_Store",
    "./src",
    remoteBase,
  ]);
  await runCommand([
    "rsync",
    "-avz",
    "--delete",
    "--exclude=*.modified",
    "--exclude=*.deleted",
    "--exclude=.DS_Store",
    "./dist/wasm",
    remoteDist,
  ]);
  await runCommand([
    "rsync",
    "-avz",
    "--exclude=*.modified",
    "--exclude=*.deleted",
    "./test",
    "./Dockerfile",
    "./.dockerignore",
    "./package.json",
    "./bun.lock",
    "./tsconfig.json",
    "./README.md",
    remoteBase,
  ]);

  const localDockerHost = await detectLocalDockerHost();

  if (localDockerHost) {
    const archiveName = `blank-arm64-${Date.now()}.tar.gz`;
    await mkdir("dist/images", { recursive: true });
    const localArchive = join("dist/images", archiveName);
    const remoteArchive = `${originHost}:${deployDir}/${archiveName}`;
    const dockerEnv = { ...process.env, DOCKER_HOST: localDockerHost };

    console.log(
      `🐳 3/4 检测到本机容器引擎 (${localDockerHost})，原生构建 linux/arm64 镜像并推送归档...`,
    );
    await runCommand(
      [
        "docker",
        "buildx",
        "build",
        "--platform",
        "linux/arm64",
        "--load",
        "--build-arg",
        `SITE_UPDATED_AT=${updatedAt}`,
        "-t",
        "blank:latest",
        ".",
      ],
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
      await runCommand(["rsync", "-avz", localArchive, remoteArchive]);

      console.log(`⚡ 4/4 在 ${originHost} 加载镜像并强重建容器...`);
      const qDir = shellQuote(deployDir);
      const qArchive = shellQuote(archiveName);
      await runRemoteScript(
        originHost,
        `cd ${qDir} && gunzip -c ${qArchive} | docker load && rm -f ${qArchive} && docker compose up -d --force-recreate`,
      );
    } finally {
      await rm(localArchive, { force: true });
    }
  } else {
    console.log(
      `⚡ 3/4 本机未运行 Docker/OrbStack/Podman，降级为在 ${originHost} 用已同步的 dist/wasm 直接构建镜像并强重建...`,
    );
    const qDir = shellQuote(deployDir);
    const qBuildArg = shellQuote(`SITE_UPDATED_AT=${updatedAt}`);
    await runRemoteScript(
      originHost,
      `cd ${qDir} && docker build --build-arg ${qBuildArg} -t blank:latest ./blank && docker compose up -d --force-recreate`,
    );
  }

  console.log(`✅ 部署完成 (${updatedAt})，请执行源站与公网边缘三编码终验。`);
}

if (import.meta.main) {
  await deploy();
}
