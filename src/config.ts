// 站点内容与静态产物路径的单一事实来源

export const SITE_MOTTOS: readonly string[] = Object.freeze([
  "天行健，君子以自强不息；地势坤，君子以厚德载物。",
  "慢就是快，快更要慢。",
]);

export const SITE_TITLE = "iYoWei";
export const SITE_OWNER = "iYoWei";
export const SITE_ICP = "苏ICP备2025206024号";
export const SITE_ICP_URL = "https://beian.miit.gov.cn";
export const HTTP3_CHECK_URL = "https://http3.wcode.net/?q=qipao.world";

/** Wasm 构建产物相对 src/ 目录路径（对应仓库 dist/wasm/winter.wasm） */
export const WASM_ARTIFACT_REL_PATH = "../dist/wasm/winter.wasm";
