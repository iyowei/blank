// WebGL2 冬日着色器模块 + 构建期 GLSL 压缩器（剥离注释空白并收窄内部私有符号）

const GLSL_PRIVATE_RENAMES: readonly (readonly [RegExp, string])[] = [
  [/\bsnowShade\b/g, "s0"],
  [/\bsdRoundRect\b/g, "s1"],
  [/\bsampleFrostCorner\b/g, "s2"],
  [/\bapplyFrostOptical\b/g, "s3"],
  [/\bhash21\b/g, "h2"],
  [/\blocalPx\b/g, "lp"],
  [/\bboxSize\b/g, "bz"],
  [/\bswapDiag\b/g, "sw"],
  [/\bedgeFade\b/g, "ef"],
  [/\bbaseCol\b/g, "bc"],
  [/\brefrUv\b/g, "ru"],
  [/\bcCenter\b/g, "cn"],
  [/\bcHalf\b/g, "ch"],
  [/\bhasCard\b/g, "hc"],
  [/\binCard\b/g, "ic"],
  [/\bbotSafe\b/g, "bs"],
  [/\btopSoft\b/g, "tf"],
  [/\bcolOut\b/g, "co"],
  [/\bcolCard\b/g, "cc"],
  [/\bpxStep\b/g, "ps"],
  [/\bbaseUv\b/g, "bu"],
  [/\bglassTint\b/g, "gt"],
  [/\btopSheen\b/g, "ts"],
  [/\bedgeGate\b/g, "eg"],
  [/\binBase\b/g, "ib"],
  [/\bcardW\b/g, "w0"],
  [/\bbackTint\b/g, "bt"],
  [/\brimCol\b/g, "rc"],
  [/\bglowCol\b/g, "gc"],
  [/\bsparkCol\b/g, "sk"],
  [/\biceTint\b/g, "it"],
  [/\bspecCol\b/g, "sc"],
  [/\bmistCol\b/g, "mc"],
  [/\bglwCol\b/g, "gw"],
  [/\bshCol\b/g, "sh"],
  [/\bshAlpha\b/g, "sa"],
  [/\bshFall\b/g, "sf"],
  [/\bcDens\b/g, "cd"],
  [/\bcNorm\b/g, "nm"],
  [/\bbdMask\b/g, "bm"],
  [/\bbdCol\b/g, "bd"],
  [/\bbdDeep\b/g, "dd"],
  [/\bbaseRx\b/g, "rx"],
  [/\bbaseRy\b/g, "ry"],
  [/\bvTopFade\b/g, "vf"],
  [/\bbMask\b/g, "bm"],
  [/\bfMask\b/g, "fm"],
  [/\bcbMask\b/g, "cb"],
  [/\bcfMask\b/g, "cf"],
  [/\bdEdge\b/g, "de"],
  [/\bspUv\b/g, "su"],
  [/\bdotM\b/g, "dm"],
  [/\bcorner\b/g, "cr"],
  [/\bpxPos\b/g, "pp"],
  [/\btDist\b/g, "td"],
  [/\bmeltR\b/g, "mr0"],
  [/\bmeltM\b/g, "mm"],
  [/\bmeltEdge\b/g, "me"],
  [/\bwarmCol\b/g, "wc"],
  [/\bfinalCol\b/g, "fc"],
  [/\bcGrow\b/g, "cg"],
  [/\bshOff\b/g, "so"],
  [/\bsdSh\b/g, "ss"],
  [/\bdTot\b/g, "dt"],
  [/\bnTot\b/g, "nt"],
];

/**
 * 构建期压缩 GLSL ES 3.00 源码：剥离注释、空行、冗余空白并收窄内部私有符号，保留 #version 换行与外部 Uniform 契约。
 */
export function minifyGlsl(src: string): string {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, "");
  const lines = noBlock.split("\n");
  const out: string[] = [];
  for (const raw of lines) {
    const stripped = raw.replace(/\/\/.*$/, "").trim();
    if (!stripped) continue;
    if (stripped.startsWith("#")) {
      out.push(`${stripped}\n`);
      continue;
    }
    const compact = stripped
      .replace(/\s+/g, " ")
      .replace(/\s*([=+\-*/<>!&|,;:?(){}[\]])\s*/g, "$1");
    out.push(compact);
  }
  let res = out.join("").replace(/\n+/g, "\n");
  for (const [re, rep] of GLSL_PRIVATE_RENAMES) {
    res = res.replace(re, rep);
  }
  return res;
}

export const VS_QUAD_SRC = `#version 300 es
void main() {
  gl_Position = vec4(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0, 0.0, 1.0);
}`;

// Pass 1a: 天空 + 桌面底雪丘 + 全端卡顶双层蓬松雪枕 + 雪面径向微晶闪烁
export const FS_SNOW_SRC = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uDpr, uTheme, uTime, uCm, uGS, uCS;
uniform vec4 uCard;
uniform sampler2D uST;
out vec4 oCol;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 snowShade(float t, float m) {
  vec3 c0 = mix(vec3(1.0), vec3(0.980, 0.992, 1.0), m);
  vec3 c1 = mix(vec3(0.894, 0.937, 0.988), vec3(0.910, 0.945, 0.980), m);
  vec3 c2 = mix(vec3(0.761, 0.847, 0.941), vec3(0.765, 0.835, 0.914), m);
  vec3 c3 = mix(vec3(0.627, 0.753, 0.886), vec3(0.635, 0.722, 0.824), m);
  vec3 a = mix(c0, c1, smoothstep(0.0, 0.38, t));
  vec3 b = mix(c2, c3, smoothstep(0.72, 1.0, t));
  return mix(a, b, smoothstep(0.36, 0.78, t));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / uDpr, uRes.y - gl_FragCoord.y / uDpr);
  vec3 bg = mix(vec3(1.0), vec3(0.10196), uTheme);
  vec3 col = bg;
  vec3 backTint = mix(vec3(0.675, 0.792, 0.918), vec3(0.847, 0.910, 0.973), uTheme);
  vec3 rimCol = mix(vec3(0.455, 0.612, 0.784), vec3(1.0), uTheme);
  vec3 glowCol = mix(vec3(0.635, 0.776, 0.933), vec3(0.886, 0.941, 1.0), uTheme);
  vec3 sparkCol = mix(vec3(0.494, 0.651, 0.831), vec3(1.0), uTheme);

  // 桌面端：底部双层柔和积雪丘
  if (uCm < 0.5) {
    float u = clamp(p.x / uRes.x, 0.0, 1.0);
    vec2 g = texture(uST, vec2(u, 0.25)).rg * 255.0;
    float dy = uRes.y - p.y;
    float bMask = smoothstep(1.2, -0.8, dy - g.y);
    col = mix(col, backTint, bMask * (0.38 - 0.08 * uTheme));
    float fMask = smoothstep(1.1, -0.8, dy - g.x);
    if (fMask > 0.001) {
      float t = clamp((g.x - dy) / uGS, 0.0, 1.0);
      vec3 sc = snowShade(t, uTheme);
      vec2 spUv = p * 0.20;
      float rnd = hash21(floor(spUv));
      float dotM = smoothstep(0.30, 0.04, length(fract(spUv) - 0.5));
      float pulse = 0.5 + 0.5 * sin(uTime * 1.5 + rnd * 31.4);
      float sp = step(0.955, rnd) * dotM * smoothstep(14.0, 0.0, g.x - dy) * pow(pulse, 3.0) * (0.45 + 0.4 * uTheme);
      sc = mix(sc, sparkCol, sp);
      col = mix(col, sc, fMask * (0.96 - 0.02 * uTheme));
    }
    float dEdge = abs(dy - g.x);
    col = mix(col, glowCol, exp(-dEdge * 0.58) * (0.18 + 0.12 * uTheme));
    col = mix(col, rimCol, exp(-dEdge * 1.9) * (0.52 + 0.4 * uTheme));
  }

  // 全端：卡片顶缘主承雪双层蓬松雪枕
  float cardW = uCard.z - uCard.x;
  if (cardW > 36.0 && uCard.y > 14.0) {
    float rL = uCard.x + 14.0, rW = cardW - 28.0, baseY = uCard.y + 2.0;
    if (p.x >= rL - 2.0 && p.x <= rL + rW + 2.0 && p.y <= baseY + 1.5 && p.y >= baseY - uCS - 10.0) {
      float ru = clamp((p.x - rL) / rW, 0.0, 1.0);
      vec2 cs = texture(uST, vec2(ru, 0.75)).rg * 64.0;
      float cdy = baseY - p.y;
      float inBase = smoothstep(-1.0, 0.8, cdy);
      float cbMask = smoothstep(1.1, -0.7, cdy - cs.y) * inBase;
      col = mix(col, backTint, cbMask * (0.38 - 0.08 * uTheme));
      float cfMask = smoothstep(1.0, -0.7, cdy - cs.x) * inBase;
      if (cfMask > 0.001) {
        float t = clamp((cs.x - cdy) / uCS, 0.0, 1.0);
        vec3 sc = snowShade(t, uTheme);
        vec2 spUv = p * 0.24;
        float rnd = hash21(floor(spUv) + 19.3);
        float dotM = smoothstep(0.30, 0.04, length(fract(spUv) - 0.5));
        float pulse = 0.5 + 0.5 * sin(uTime * 1.7 + rnd * 27.1);
        float sp = step(0.945, rnd) * dotM * smoothstep(10.0, 0.0, cs.x - cdy) * pow(pulse, 3.0) * (0.45 + 0.42 * uTheme);
        sc = mix(sc, sparkCol, sp);
        col = mix(col, sc, cfMask * 0.97);
      }
      float edgeGate = smoothstep(0.0, 1.4, cs.x) * inBase;
      float dEdge = abs(cdy - cs.x);
      col = mix(col, glowCol, exp(-dEdge * 0.65) * (0.18 + 0.12 * uTheme) * edgeGate);
      col = mix(col, rimCol, exp(-dEdge * 1.9) * (0.52 + 0.4 * uTheme) * edgeGate);
    }
  }

  oCol = vec4(col, 1.0);
}`;

// Pass 1b: WebGL2 Instanced 远/中景程序化雪花与扬雪微粒
export const VS_FLAKE_SRC = `#version 300 es
layout(location = 0) in vec4 aPos;
layout(location = 1) in vec4 aMeta;
uniform vec2 uRes;
out vec2 vUv;
out vec4 vMeta;
out float vTopFade;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  float c = cos(aPos.w), s = sin(aPos.w);
  vec2 rot = vec2(corner.x * c - corner.y * s, corner.x * s + corner.y * c);
  vec2 pxPos = aPos.xy + rot * aPos.z;
  vec2 ndc = vec2(pxPos.x / uRes.x * 2.0 - 1.0, 1.0 - pxPos.y / uRes.y * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);
  vUv = corner;
  vMeta = aMeta;
  vTopFade = smoothstep(0.0, 56.0, aPos.y);
}`;

export const FS_FLAKE_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vMeta;
in float vTopFade;
uniform float uTheme;
out vec4 oCol;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float alpha = vMeta.x * vTopFade;
  float kind = vMeta.y;
  vec3 cool = mix(vec3(0.439, 0.525, 0.659), vec3(0.894, 0.933, 1.0), uTheme);
  vec3 gold = mix(vec3(0.659, 0.541, 0.361), vec3(0.980, 0.878, 0.659), uTheme);
  vec3 spark = mix(vec3(0.494, 0.651, 0.831), vec3(1.0), uTheme);
  vec3 col = cool;
  float m = 0.0;
  if (kind < 0.5) {
    m = smoothstep(1.0, 0.32, r);
  } else if (kind < 1.5) {
    m = exp(-r * r * 3.6) * 0.85 + smoothstep(1.0, 0.1, r) * 0.15;
  } else if (kind < 2.5) {
    float ang = atan(vUv.y, vUv.x);
    float seg = 1.04719755;
    float a = mod(ang + seg * 0.5, seg) - seg * 0.5;
    vec2 f = vec2(cos(a), abs(sin(a))) * r;
    float arm = smoothstep(0.068, 0.018, abs(f.y)) * smoothstep(0.88, 0.74, f.x) * step(0.0, f.x);
    vec2 b1 = f - vec2(0.36, 0.0);
    float br1 = smoothstep(0.056, 0.015, abs(b1.y - b1.x * 0.85)) * smoothstep(0.26, 0.18, b1.x) * step(0.0, b1.x);
    vec2 b2 = f - vec2(0.58, 0.0);
    float br2 = smoothstep(0.048, 0.014, abs(b2.y - b2.x * 0.85)) * smoothstep(0.19, 0.12, b2.x) * step(0.0, b2.x);
    float core = smoothstep(0.15, 0.04, r);
    float halo = exp(-r * r * 4.2) * (0.26 + 0.12 * uTheme);
    m = clamp(max(max(arm, max(br1, br2)), core) * 0.94 + halo, 0.0, 1.0);
  } else if (kind < 3.5) {
    col = gold;
    vec2 a = abs(vUv);
    float star = exp(-(a.x * 9.5 + a.y * 1.4)) * 0.55 + exp(-(a.y * 9.5 + a.x * 1.4)) * 0.55;
    m = clamp(star + exp(-r * r * 5.2) * 0.72, 0.0, 1.0);
  } else {
    col = spark;
    m = smoothstep(1.0, 0.18, r);
  }
  oCol = vec4(col, alpha * m);
}`;

// Pass 2: 屏幕终合 —— GPU 12-Tap 毛玻璃模糊 + Wasm DLA 冰晶法线折射 + 指尖余温融霜与柔和微光 + 移动端无痕融底
export const FS_COMP_SRC = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uFrost;
uniform vec2 uRes;
uniform float uDpr, uTheme, uCm, uFL, uFR, uDS, uRd;
uniform vec4 uCard, uTc;
out vec4 oCol;

float sdRoundRect(vec2 p, vec2 c, vec2 b, float r) {
  vec2 q = abs(p - c) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 sampleFrostCorner(vec2 localPx, vec2 boxSize, float grow, float swapDiag, out vec2 nOut) {
  nOut = vec2(0.0);
  vec2 uv = localPx / max(vec2(1.0), boxSize * grow);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  vec2 tuv = swapDiag > 0.5 ? uv.yx : uv;
  vec4 f = texture(uFrost, tuv);
  float vis = smoothstep(f.b - 0.16, f.b + 0.05, uFL) * uFR;
  float edgeFade = smoothstep(1.0, 0.82, max(uv.x, uv.y));
  float dens = f.a * vis * edgeFade;
  vec2 n = (f.rg - 0.5) * 2.0;
  nOut = (swapDiag > 0.5 ? n.yx : n) * dens;
  return vec3(dens, f.b, vis * edgeFade);
}

vec3 applyFrostOptical(vec3 baseCol, vec2 uv, vec2 normal, float dens, float m) {
  vec2 refrUv = clamp(uv + normal * (0.016 + 0.008 * m), vec2(0.002), vec2(0.998));
  vec3 refr = texture(uScene, refrUv).rgb;
  vec3 c = mix(baseCol, refr, clamp(dens * 0.78, 0.0, 0.85));
  vec3 iceTint = mix(vec3(0.46, 0.67, 0.88), vec3(0.82, 0.90, 0.98), m);
  vec3 specCol = mix(vec3(0.84, 0.93, 1.0), vec3(0.96, 0.98, 1.0), m);
  float spec = pow(max(0.0, dot(normalize(vec3(normal * 2.4, 0.85)), normalize(vec3(-0.45, -0.55, 0.7)))), 3.2);
  float rim = clamp(length(normal) * 1.25, 0.0, 1.0);
  c = mix(c, iceTint, clamp(dens * (0.28 + 0.06 * m), 0.0, 0.48));
  c += specCol * (spec * dens * (0.30 + 0.18 * m) + rim * dens * (0.10 + 0.12 * m));
  return c;
}

void main() {
  vec2 uv = gl_FragCoord.xy / (uRes * uDpr);
  vec2 p = vec2(gl_FragCoord.x / uDpr, uRes.y - gl_FragCoord.y / uDpr);
  vec3 bg = mix(vec3(1.0), vec3(0.10196), uTheme);

  vec2 cCenter = vec2((uCard.x + uCard.z) * 0.5, (uCard.y + uCard.w) * 0.5);
  vec2 cHalf = vec2((uCard.z - uCard.x) * 0.5, (uCard.w - uCard.y) * 0.5);
  float hasCard = step(20.0, cHalf.x);
  float sd = hasCard > 0.5 ? sdRoundRect(p, cCenter, cHalf, uRd) : 1e5;
  float inCard = smoothstep(0.85, -0.65, sd) * hasCard;

  float tDist = length(p - uTc.xy);
  float meltR = uCm > 0.5 ? 76.0 : 92.0;
  float meltM = uTc.w * smoothstep(meltR, meltR * 0.22, tDist);

  // 移动端与 PWA 独立模式底边零裁切安全衰减
  float botSafe = uCm > 0.5 ? smoothstep(4.0, 32.0, uRes.y - p.y) : 1.0;

  vec3 colOut = texture(uScene, uv).rgb;

  if (uCm < 0.5) {
    float baseRx = min(285.0, max(96.0, uRes.x * 0.22));
    float baseRy = min(212.0, max(82.0, uRes.y * 0.21));
    float grow = 0.62 + uFL * 0.38;
    vec2 n0, n1, n2, n3;
    vec3 f0 = sampleFrostCorner(vec2(p.x, uRes.y - p.y), vec2(baseRx * 1.06, baseRy * 1.06), grow, 0.0, n0);
    vec3 f1 = sampleFrostCorner(vec2(uRes.x - p.x, uRes.y - p.y), vec2(baseRx * 1.24, baseRy * 1.24), grow, 1.0, n1);
    vec3 f2 = sampleFrostCorner(vec2(p.x, p.y), vec2(baseRx * 0.64, baseRy * 0.64), grow, 1.0, n2);
    vec3 f3 = sampleFrostCorner(vec2(uRes.x - p.x, p.y), vec2(baseRx * 0.7, baseRy * 0.7), grow, 0.0, n3);
    float topSoft = smoothstep(0.0, 12.0, p.y);
    float dTot = clamp(f0.x * 0.95 + f1.x * 1.05 + (f2.x * 0.62 + f3.x * 0.68) * topSoft, 0.0, 1.0) * (1.0 - meltM * 0.94);
    vec2 nTot = (n0 * vec2(1.0, -1.0) + n1 * vec2(-1.0, -1.0) + (n2 * vec2(1.0, 1.0) + n3 * vec2(-1.0, 1.0)) * topSoft) * (1.0 - meltM * 0.94);
    if (dTot > 0.004) {
      colOut = applyFrostOptical(colOut, uv, nTot, dTot, uTheme);
    }
  }

  // GPU 高斯软衰减卡片投影（水平略内收模拟自然顶光）+ 移动端卡下寒雾托光
  if (hasCard > 0.5 && inCard < 0.999) {
    vec2 shOff = vec2(0.0, uCm > 0.5 ? 7.0 : 11.0);
    float sdSh = sdRoundRect(p - shOff, cCenter, max(vec2(12.0), cHalf - vec2(4.0, 2.0)), uRd);
    float shD = max(0.0, sdSh) / (uCm > 0.5 ? 12.0 : 19.0);
    float shFall = exp(-shD * shD * 1.45) * botSafe;
    vec3 shCol = mix(vec3(0.298, 0.439, 0.612), vec3(0.0), uTheme);
    float shAlpha = mix(0.12, uCm > 0.5 ? 0.30 : 0.38, uTheme);
    colOut = mix(colOut, shCol, shFall * shAlpha);

    if (uCm > 0.5) {
      vec2 md = vec2((p.x - cCenter.x) / max(80.0, cHalf.x * 1.12), (p.y - (uCard.w + 2.0)) / 24.0);
      float mr = length(md);
      float mist = exp(-mr * mr * 2.6) * smoothstep(1.25, 0.0, mr) * botSafe;
      vec3 mistCol = mix(vec3(0.486, 0.667, 0.847), vec3(0.72, 0.86, 1.0), uTheme);
      colOut = mix(colOut, mistCol, mist * (0.15 - 0.01 * uTheme));
    } else if (uDS > 0.01) {
      float glw = exp(-max(0.0, sd) * 0.075) * uDS;
      vec3 glwCol = mix(vec3(1.0), vec3(0.737, 0.863, 1.0), uTheme);
      colOut = mix(colOut, glwCol, glw * (0.24 - 0.12 * uTheme));
    }
  }

  // 移动端全外景底部 42px 无痕融底
  if (uCm > 0.5) {
    colOut = mix(bg, colOut, smoothstep(0.0, 42.0, uRes.y - p.y));
  }

  // ===== 卡片内部：GPU 12-Tap 毛玻璃模糊 + Wasm DLA 冰霜折射与指尖余温融霜 + 1px 冰光边框 =====
  vec3 colCard = colOut;
  if (sd < 2.0 && hasCard > 0.5) {
    float cGrow = 0.72 + uFL * 0.28;
    float cw = cHalf.x * 2.0, ch = cHalf.y * 2.0;
    vec2 cn0, cn1, cn3;
    vec3 cf0 = sampleFrostCorner(vec2(p.x - uCard.x, uCard.w - p.y), vec2(min(cw * (uCm > 0.5 ? 0.17 : 0.20), 128.0), min(ch * (uCm > 0.5 ? 0.56 : 0.72), 74.0)), cGrow, 0.0, cn0);
    vec3 cf1 = sampleFrostCorner(vec2(uCard.z - p.x, uCard.w - p.y), vec2(min(cw * 0.30, 168.0), min(ch * 0.92, 98.0)), cGrow, 1.0, cn1);
    vec3 cf3 = sampleFrostCorner(vec2(uCard.z - p.x, p.y - uCard.y), vec2(min(cw * (uCm > 0.5 ? 0.26 : 0.30), 162.0), min(ch * (uCm > 0.5 ? 0.68 : 0.80), 82.0)), cGrow, 0.0, cn3);
    float blW = uCm > 0.5 ? 0.36 : 0.52;
    float cDens = clamp(cf0.x * blW + cf1.x * 0.78 + cf3.x * 0.70, 0.0, 1.0);
    float meltEdge = uTc.w * smoothstep(meltR, meltR * 0.55, tDist) * smoothstep(meltR * 0.16, meltR * 0.62, tDist) * cDens;
    cDens *= (1.0 - meltM * 0.94);
    vec2 cNorm = (cn0 * vec2(1.0, -1.0) * blW + cn1 * vec2(-1.0, -1.0) * 0.78 + cn3 * vec2(-1.0, 1.0) * 0.70) * (1.0 - meltM * 0.94);

    vec2 pxStep = 1.0 / uRes;
    vec2 baseUv = uv + cNorm * 0.015;
    vec3 blur = texture(uScene, clamp(baseUv, vec2(0.002), vec2(0.998))).rgb * 0.16;
    for (int k = 0; k < 12; k++) {
      float fk = float(k);
      float ang = fk * 2.39996323;
      float rad = sqrt((fk + 0.5) / 12.0) * 13.5;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * pxStep;
      blur += texture(uScene, clamp(baseUv + off, vec2(0.002), vec2(0.998))).rgb * 0.07;
    }
    float lum = dot(blur, vec3(0.299, 0.587, 0.114));
    blur = mix(vec3(lum), blur, 1.22);

    vec3 glassTint = mix(vec3(0.980, 0.988, 1.0), vec3(0.071, 0.078, 0.098), uTheme);
    colCard = mix(blur, glassTint, mix(0.74, 0.78, uTheme));

    if (cDens > 0.004) {
      vec3 iceTint = mix(vec3(0.46, 0.68, 0.90), vec3(0.78, 0.88, 0.98), uTheme);
      vec3 specCol = mix(vec3(0.86, 0.94, 1.0), vec3(0.95, 0.98, 1.0), uTheme);
      float spec = pow(max(0.0, dot(normalize(vec3(cNorm * 2.5, 0.82)), normalize(vec3(-0.4, -0.55, 0.72)))), 3.4);
      float rim = clamp(length(cNorm) * 1.25, 0.0, 1.0);
      colCard = mix(colCard, iceTint, clamp(cDens * (0.24 - 0.02 * uTheme), 0.0, 0.34));
      colCard += specCol * (spec * cDens * (0.22 + 0.14 * uTheme) + rim * cDens * (0.08 + 0.10 * uTheme));
    }
    if (meltEdge > 0.004) {
      colCard += mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.95, 0.88), uTheme) * meltEdge * (0.28 + 0.12 * uTheme);
    }

    float topSheen = smoothstep(2.6, 0.0, abs(p.y - uCard.y - 1.0)) * smoothstep(-1.0, -3.5, sd);
    colCard = mix(colCard, vec3(1.0), topSheen * mix(0.65, 0.09, uTheme));

    float bdMask = smoothstep(1.25, 0.0, abs(sd + 0.5));
    vec3 bdCol = mix(vec3(0.447, 0.596, 0.769), vec3(1.0), uTheme);
    vec3 bdDeep = mix(vec3(0.369, 0.541, 0.737), vec3(0.808, 0.902, 1.0), uTheme);
    float bdA = mix(0.28, 0.14, uTheme) + uDS * 0.10 + cDens * 0.12;
    colCard = mix(colCard, mix(bdCol, bdDeep, uDS), bdMask * clamp(bdA, 0.0, 0.65));
  }

  vec3 finalCol = mix(colOut, colCard, inCard);
  if (uTc.z > 0.004) {
    float gD = tDist / (uCm > 0.5 ? 92.0 : 108.0);
    float aura = exp(-gD * gD * 2.5) * uTc.z;
    float ring = exp(-pow((gD - 0.36) * 5.0, 2.0)) * uTc.z;
    vec3 warmCol = mix(vec3(0.58, 0.76, 0.96), vec3(0.98, 0.86, 0.70), uTheme);
    finalCol = mix(finalCol, warmCol, clamp(aura * mix(0.14, 0.10, uTheme) + ring * mix(0.08, 0.055, uTheme), 0.0, 0.24));
  }
  // 屏幕空间三角分布 IGN 蓝噪抖动（±1 LSB），彻底消除暗色模式 8-bit 阴影与微光色带断层
  float dn1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dn2 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238, vec2(0.06711056, 0.00583715))));
  finalCol = clamp(finalCol + (dn1 + dn2 - 1.0) / 255.0, 0.0, 1.0);
  oCol = vec4(finalCol, 1.0);
}`;

export const MINIFIED_SHADERS = Object.freeze({
  VS_QUAD: minifyGlsl(VS_QUAD_SRC),
  FS_SNOW: minifyGlsl(FS_SNOW_SRC),
  VS_FLAKE: minifyGlsl(VS_FLAKE_SRC),
  FS_FLAKE: minifyGlsl(FS_FLAKE_SRC),
  FS_COMP: minifyGlsl(FS_COMP_SRC),
});
