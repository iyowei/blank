// 客户端引导与 WebGL2 + Rust Wasm 冬日渲染引擎源码生成器
// 拆分：
// 1) HEAD_BOOT_SCRIPT: <head> 同步微脚本（~140B），首绘前锁定主题与 theme-color，实现 0ms FOUC
// 2) FAST_DOM_SCRIPT: </footer> 后极简同步初始化（标语、年份与主题切换绑定），实现 0 CLS 且不阻塞首绘
// 3) buildEngineBody(): 纯冬日 WebGL2 双 Pass + Wasm DLA 冰霜引擎（并行着色器编译 + iOS PWA 零漂移同步）
import { MINIFIED_SHADERS } from "./shaders.ts";

export const HEAD_BOOT_SCRIPT = `(()=>{const h=document.documentElement,m=matchMedia('(prefers-color-scheme:dark)');let t='';try{t=localStorage.getItem('theme')||''}catch{}if(t==='dark'||t==='light')h.setAttribute('data-theme',t);const p=navigator.standalone||matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches;if(p)h.setAttribute('data-pwa','1');const c=(t==='dark'||(!t&&m.matches))?(p?'#000000':'#1a1a1a'):'#ffffff';for(const el of document.querySelectorAll('meta[name="theme-color"]'))el.setAttribute('content',c)})();`;

export const FAST_DOM_SCRIPT = `
const doc = document;
const htmlEl = doc.documentElement;
const $ = id => doc.getElementById(id);
const darkMQ = matchMedia('(prefers-color-scheme: dark)');

if (location.search.includes('_u=')) {
  window.addEventListener('load', () => { try { history.replaceState(null, '', '/'); } catch {} }, { once: true });
}

function store(k, v) {
  try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; }
}
function isDark() {
  const t = htmlEl.getAttribute('data-theme');
  return t === 'dark' || (!t && darkMQ.matches);
}
function syncThemeMeta() {
  const c = isDark() ? '#1a1a1a' : '#ffffff';
  for (const m of doc.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', c);
}
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  htmlEl.setAttribute('data-theme', next);
  store('theme', next);
  syncThemeMeta();
  window.dispatchEvent(new Event('blank:theme'));
}

const yearEl = $('copyright-year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

const mottoEl = $('site-motto');
if (mottoEl && Array.isArray(MOTTOS) && MOTTOS.length) {
  let idx = 0;
  if (MOTTOS.length > 1) {
    const p = Number.parseInt(store('motto_idx') || '', 10);
    const last = Number.isInteger(p) && p >= 0 && p < MOTTOS.length ? p : -1;
    idx = Math.floor(Math.random() * (MOTTOS.length - (last >= 0 ? 1 : 0)));
    if (last >= 0 && idx >= last) idx++;
    store('motto_idx', String(idx));
  }
  if (MOTTOS[idx]) mottoEl.textContent = MOTTOS[idx];
}

const themeBtn = $('theme-toggle');
if (themeBtn) {
  themeBtn.addEventListener('click', e => {
    toggleTheme();
    if (e.detail > 0) themeBtn.blur();
  });
}
darkMQ.addEventListener('change', () => {
  const s = store('theme');
  if (s !== 'dark' && s !== 'light') {
    htmlEl.removeAttribute('data-theme');
    syncThemeMeta();
    window.dispatchEvent(new Event('blank:theme'));
  }
});

// 全端禁止手动缩放：拦截 iOS/macOS Safari gesture 捏合、多指触摸捏合、触控板/滚轮 Ctrl/Cmd 缩放及键盘缩放快捷键
const blockZoom = e => e.preventDefault();
const nonPassive = { passive: false };
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) doc.addEventListener(ev, blockZoom, nonPassive);
for (const ev of ['touchstart', 'touchmove']) doc.addEventListener(ev, e => { if (e.touches.length > 1) e.preventDefault(); }, nonPassive);
window.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, nonPassive);
window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_' || e.key === '0')) e.preventDefault(); });
if (htmlEl.getAttribute('data-pwa') === '1' || matchMedia('(display-mode:standalone)').matches || navigator.standalone) {
  setTimeout(() => { if (!htmlEl.getAttribute('data-ready')) { htmlEl.setAttribute('data-ready', '1'); syncThemeMeta(); } }, 1200);
}
window.addEventListener('blank:ready', syncThemeMeta);
`;

export function buildEngineBody(): string {
  return `
let pokeUpdate, disposeGl, oriCur;
function bootWinterEngine(WASM_URL, retry = 0) {
  const doc = document, htmlEl = doc.documentElement, $ = id => doc.getElementById(id);
  let offs, stopCur, dead;
  const on = (t, ev, fn, o, k) => { t.addEventListener(ev, fn, o); if (offs && !k) offs.push(() => t.removeEventListener(ev, fn, o)); };
  const attr = (k, v) => (v === undefined ? htmlEl.getAttribute(k) : htmlEl.setAttribute(k, v));
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const compactMQ = matchMedia('(hover:none),(pointer:coarse)');
  const isDark = () => {
    const t = attr('data-theme');
    return t === 'dark' || (!t && darkMQ.matches);
  };

  // 识别 PWA 独立应用与普通浏览器：仅 PWA 模式主动比对远程构建指纹，发现更新时展示卡片内刷新按钮
  const isPwa = attr('data-pwa') === '1' || matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches || navigator.standalone;
  const curVer = attr('data-v');
  if (isPwa) {
    attr('data-pwa', '1');
    const updBtn = $('pwa-update');
    if (curVer && updBtn && !updBtn.dataset.b) {
      updBtn.dataset.b = '1';
      let busy, hidden, last = 0, nextVer, updTid;
      const runCheck = gap => {
        if (busy || doc.hidden || Date.now() - last < gap) return;
        busy = true;
        fetch('/api/health', { cache: 'no-store' })
          .then(r => (r.ok ? r.json() : 0))
          .then(d => {
            const rv = d?.version;
            if (!rv) return;
            last = Date.now();
            if (rv !== curVer) { nextVer = rv; updBtn.hidden = false; }
            else updBtn.hidden = true;
          })
          .catch(() => {})
          .finally(() => { busy = false; });
      };
      // iOS 后台唤醒时网络栈滞后于 JS 线程 100-300ms，延后 350ms 再发请求；冷却未满直接早退，防止紧随的 focus(15s) 覆盖 visibilitychange(2s)/pageshow(0s) 唤醒定时器
      pokeUpdate = (gap, delay) => {
        if (Date.now() - last < gap) return;
        clearTimeout(updTid);
        updTid = setTimeout(() => runCheck(gap), delay);
      };
      on(updBtn, 'click', () => {
        updBtn.disabled = true;
        if (updBtn.lastChild) updBtn.lastChild.textContent = '更新中';
        disposeGl?.();
        const url = '/?_u=' + (nextVer || 1) + '&t=' + Date.now();
        fetch('/', { cache: 'reload' }).catch(() => {}).finally(() => setTimeout(() => location.replace(url), 60));
      });
      pokeUpdate(0, 600);
      on(doc, 'visibilitychange', () => {
        if (doc.hidden) hidden = true;
        else if (hidden) { hidden = false; pokeUpdate(2000, 350); }
      });
      on(window, 'pageshow', e => { if (e.persisted) pokeUpdate(0, 350); }, { passive: true });
      on(window, 'focus', () => pokeUpdate(15000, 350));
    }
  }

  // 立即并行拉取 2KB Wasm（配合 head preload / Link 头零瀑布流延迟，直接 arrayBuffer 避免 iOS clone 流式兼容雷区）
  const wasmPromise = WASM_URL && window.WebAssembly &&
    fetch(WASM_URL).then(r => r.ok && r.arrayBuffer()).then(b => b && WebAssembly.instantiate(b)).then(r => r?.instance).catch(() => 0);

  const canvas = $('ambient-canvas'), cardEl = doc.querySelector('.footer-card');
  // 统一回收本轮 WebGL 实例挂接的监听与 ResizeObserver 并复原卡片偏移，防止重连泄漏及失活后卡片停偏
  const tearDown = () => { dead = 1; oriCur = 0; stopCur?.(); if (cardEl) cardEl.style.translate = ''; if (offs) while (offs.length) offs.pop()(); };
  // 降级无 WebGL2 时同步派发 blank:ready，确保 PWA 暗色 theme-color 从 #000000 切回 #1a1a1a
  const failGl = () => { tearDown(); attr('data-gl', '0'); attr('data-ready', '1'); dispatchEvent(new Event('blank:ready')); };
  if (!canvas?.getContext) { failGl(); return; }
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl || gl.isContextLost()) {
    if (retry < 2) { setTimeout(() => bootWinterEngine(WASM_URL, retry + 1), 180); return; }
    failGl();
    return;
  }
  // webglcontextlost 与 webglcontextrestored 留在 offs 之外，确保启动期同步丢失不被 failGl 误撤监听而中断浏览器恢复；非主动卸载(dead!==2)失活即退回 data-gl="0" 恢复 CSS 毛玻璃
  on(canvas, 'webglcontextlost', e => { if (dead !== 2) { e.preventDefault(); tearDown(); attr('data-gl', '0'); } }, { once: true });
  on(canvas, 'webglcontextrestored', () => bootWinterEngine(WASM_URL), { once: true });
  offs = [];
  disposeGl = () => {
    tearDown();
    dead = 2;
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 0;
  };
  // BFCache 切出时仅停帧保活上下文，真实卸载再释放 WebGL2，防止浏览器后退返回后画布 0x0 且卡片透明
  on(window, 'pagehide', e => (e.persisted ? stopCur?.() : disposeGl()));

  const frontCanvas = $('front-canvas');
  const frontCtx = frontCanvas?.getContext?.('2d');
  const frostCanvas = $('frost-canvas');
  // 移动端不绘制桌面底雪裙边，延迟创建 2D 上下文免除 5MB+ 离屏帧缓冲分配
  let frostCtx;
  const footerEl = doc.querySelector('.footer');

  const { sin, cos, abs, min, max, hypot, random, round, floor, sqrt, PI } = Math;
  const TAU = PI * 2;
  const f32 = n => new Float32Array(n);
  const mixHex = (a, b, t) =>
    (((a >> 16) + ((b >> 16) - (a >> 16)) * t) | 0) + ',' +
    ((((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t) | 0) + ',' +
    (((a & 255) + ((b & 255) - (a & 255)) * t) | 0);
  const rgba = (rgb, a) => 'rgba(' + rgb + ',' + a.toFixed(3) + ')';

  // ===== 并行批量提交三套着色器编译与链接（与 getContext 拆帧让出主线程，配合 KHR_parallel_shader_compile 零长任务阻塞） =====
  function startLink(vs, fs) {
    const sv = gl.createShader(gl.VERTEX_SHADER);
    const sf = gl.createShader(gl.FRAGMENT_SHADER);
    if (!sv || !sf) return null;
    gl.shaderSource(sv, vs); gl.compileShader(sv);
    gl.shaderSource(sf, fs); gl.compileShader(sf);
    const p = gl.createProgram();
    if (!p) return null;
    gl.attachShader(p, sv); gl.attachShader(p, sf);
    gl.linkProgram(p);
    gl.deleteShader(sv); gl.deleteShader(sf);
    return p;
  }

  let progSnow, progFlake, progComp;
  const parallelExt = gl.getExtension('KHR_parallel_shader_compile');
  const gpp = (p, k) => gl.getProgramParameter(p, k);

  function finishBoot() {
    if (dead) return;
    if (!gpp(progSnow, gl.LINK_STATUS) || !gpp(progFlake, gl.LINK_STATUS) || !gpp(progComp, gl.LINK_STATUS)) { failGl(); return; }

    const uLoc = (p, ks) => {
      const o = {};
      for (const k of ks.split(' ')) o[k] = gl.getUniformLocation(p, k);
      return o;
    };
    const uSnow = uLoc(progSnow, 'ur ud ut um uc ug us uk ul');
    const uFlake = uLoc(progFlake, 'ur ut');
    const uComp = uLoc(progComp, 'ue uf ur ud ut uc ui uj uo up uk uq');

    function makeTex() {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    const sceneTex = makeTex();
    const snowTex = makeTex();
    const frostTex = makeTex();
    const sceneFbo = gl.createFramebuffer();
    const quadVao = gl.createVertexArray();
    const flakeVao = gl.createVertexArray();
    const instBuf = gl.createBuffer();

    gl.bindTexture(gl.TEXTURE_2D, frostTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 255, 0]));

    const SNOW_COLS = 128;
    const CARD_COLS = 64;
    const snowLut = new Uint8Array((SNOW_COLS + 1) * 2 * 4);
    gl.bindTexture(gl.TEXTURE_2D, snowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SNOW_COLS + 1, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, snowLut);

    const MAX_COUNT = 112;
    const PUFF_MAX = 56;
    const instData = f32((MAX_COUNT + PUFF_MAX) * 8);
    gl.bindVertexArray(flakeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);

    // ===== 物理状态（SoA 平坦数组） =====
    let width = 0, height = 0, dpr = 1, count = 0, isCompact = false;
    const px = f32(MAX_COUNT), py = f32(MAX_COUNT), pWindX = f32(MAX_COUNT), pFallY = f32(MAX_COUNT);
    const pz = f32(MAX_COUNT), pr = f32(MAX_COUNT), pa = f32(MAX_COUNT), pPhase = f32(MAX_COUNT);
    const pKind = new Uint8Array(MAX_COUNT);

    const snowFront = f32(SNOW_COLS + 1), snowBack = f32(SNOW_COLS + 1), snowCap = f32(SNOW_COLS + 1), snowHug = f32(SNOW_COLS + 1);
    const KERNEL = [0.03, 0.07, 0.12, 0.18, 0.2, 0.18, 0.12, 0.07, 0.03];
    let snowInit = false, snowPeakCap = 120, snowPeakH = 24, footerClearY = 26, snowDeep = false, deepSnowMix = 0;

    const cardSnow = f32(CARD_COLS + 1), cardSnowBack = f32(CARD_COLS + 1), cardCap = f32(CARD_COLS + 1);
    let cardL = 0, cardT = 0, cardR = 0, cardB = 0, cardW = 0, cardPeakH = 10, cardInit = false;

    const puffX = f32(PUFF_MAX), puffY = f32(PUFF_MAX), puffVx = f32(PUFF_MAX), puffVy = f32(PUFF_MAX);
    const puffR = f32(PUFF_MAX), puffLife = f32(PUFF_MAX), puffMaxLife = f32(PUFF_MAX), puffRot = f32(PUFF_MAX);
    const puffKind = new Uint8Array(PUFF_MAX);
    let puffCursor = 0;
    const addPuff = (x, y, vx, vy, r, life, kind = 4) => {
      const i = puffCursor;
      puffCursor = (puffCursor + 1) % PUFF_MAX;
      puffX[i] = x; puffY[i] = y; puffVx[i] = vx; puffVy[i] = vy;
      puffR[i] = r; puffLife[i] = life; puffMaxLife[i] = life; puffRot[i] = random() * TAU; puffKind[i] = kind;
    };

    let frostLevel = reducedMQ.matches ? 1 : 0.46;
    let frostReadyTarget = 0, frostReady = 0, lastHugKey = -1, cachedHugTheme = -1;
    let pointerX = -9999, pointerY = -9999, prevPointerX = -9999, prevPointerY = -9999;
    let pointerActive = false, pointerDown = false, pointerStrength = 0;
    let warmX = -9999, warmY = -9999, warmHold = 0, warmMelt = 0, holdSec = 0;
    let parX = 0, parY = 0, parTX = 0, parTY = 0, cpx = 0, cpy = 0, baseG = 999, baseB = 999;
    let themeMix = isDark() ? 1 : 0;

    const sampleArr = (arr, cols, u) => {
      const f = max(0, min(cols, u * cols)), idx = f | 0;
      return arr[idx] + (arr[idx < cols ? idx + 1 : cols] - arr[idx]) * (f - idx);
    };
    const sampleCardSnow = x => (cardW > 48 ? sampleArr(cardSnow, CARD_COLS, (x - cardL - 20) / (cardW - 40)) : 0);
    const sampleSnowHeight = x => (width > 0 ? sampleArr(snowFront, SNOW_COLS, x / width) : 0);

    function computeCardCaps() {
      const peak = cardW <= 420 ? max(22, min(32, height * 0.038)) : max(34, min(46, height * 0.058));
      for (let i = 0; i <= CARD_COLS; i++) {
        const u = i / CARD_COLS, e = min(1, u / 0.22, (1 - u) / 0.22);
        const arch = e * e * (3 - 2 * e) * (0.76 + 0.24 * sin(u * PI));
        cardCap[i] = peak * arch * (0.84 + 0.11 * sin(u * 7.8 + 0.6) + 0.06 * sin(u * 16.5 + 2.1));
      }
    }

    function seedCardSnow(ratio) {
      let pk = 0;
      for (let i = 0; i <= CARD_COLS; i++) {
        const h = cardCap[i] * ratio;
        cardSnow[i] = h;
        if (h > pk) pk = h;
      }
      for (let i = 0; i <= CARD_COLS; i++) {
        const u = i / CARD_COLS, e = min(1, u / 0.22, (1 - u) / 0.22), h = cardSnow[i];
        cardSnowBack[i] = i === 0 || i === CARD_COLS ? 0 : cardSnow[min(CARD_COLS, i + 4)] * (0.94 + 0.1 * (0.5 + 0.5 * sin(u * 10.2 + 2.1))) + min(5, (1.1 + h * 0.08) * e * e * (3 - 2 * e));
      }
      cardPeakH = pk;
      cardInit = true;
    }

    function computeSnowCaps(w, h) {
      const midCap = max(72, min(152, h * 0.15));
      const edgeBoost = midCap * 0.46;
      let pk = 1;
      for (let i = 0; i <= SNOW_COLS; i++) {
        const u = i / SNOW_COLS, x = u * w;
        const lb = max(0, 1 - u / 0.28), rb = max(0, 1 - (1 - u) / 0.32);
        const bank = lb * lb * (3 - 2 * lb) * 0.88 + rb * rb * (3 - 2 * rb) * 1.08;
        const hills = sin(u * 11.4 + 0.5) * 0.085 + sin(u * 23.1 + 2.1) * 0.055 + cos(u * 39.7 + 1.1) * 0.025;
        let shelter = 1;
        if (cardW > 36 && height - cardB < 140 && x >= cardL - 36 && x <= cardR + 36) {
          const t = min(1, max(0, (x - cardL + 36) / 48), max(0, (cardR + 36 - x) / 48));
          shelter = 1 - 0.52 * t * t * (3 - 2 * t);
        }
        const c = max(28, (midCap + edgeBoost * bank) * (0.94 + hills) * shelter);
        snowCap[i] = c;
        if (c > pk) pk = c;
      }
      snowPeakCap = pk;
    }

    function seedSnowBank(ratio) {
      let pk = 0;
      for (let i = 0; i <= SNOW_COLS; i++) {
        const u = i / SNOW_COLS;
        const h = max(4.5, snowCap[i] * ratio * (0.92 + 0.08 * sin(u * 18.6 + 0.9)));
        snowFront[i] = h;
        if (h > pk) pk = h;
      }
      for (let i = 0; i <= SNOW_COLS; i++) {
        const u = i / SNOW_COLS, h = snowFront[i];
        snowBack[i] = snowFront[min(SNOW_COLS, i + 7)] * (0.98 + 0.1 * (0.5 + 0.5 * sin(u * 9.6 + 2.5))) + min(9, 1.8 + h * 0.05);
      }
      snowPeakH = pk;
      snowInit = true;
    }

    function syncFooterSnow() {
      if (isCompact) { snowDeep = false; return; }
      const mid = (snowFront[48] + snowFront[64] + snowFront[80]) / 3;
      if (!snowDeep && mid > footerClearY + 3) snowDeep = true;
      else if (snowDeep && mid < footerClearY - 3) snowDeep = false;
    }

    function seedFlake(i, w, h, fromTop) {
      const roll = random(), kind = roll > 0.88 ? 3 : roll > 0.72 ? 2 : roll > 0.52 ? 1 : 0;
      const u = random(), depth = kind === 1 ? 0.52 + u * 0.48 : kind === 2 ? 0.42 + u * 0.54 : 0.2 + u * 0.72;
      pKind[i] = kind;
      px[i] = random() * (w + 184) - 92;
      py[i] = fromTop ? -48 - random() * 44 : random() * (h + 96) - 48;
      pWindX[i] = 0;
      pFallY[i] = (0.24 + depth * 0.96) * (kind === 1 ? 1.15 : 1);
      pz[i] = depth;
      pr[i] = kind === 1 ? 8 + depth * 18 : kind === 2 ? 8 + depth * 10 : kind === 3 ? 6 + depth * 7 : 0.7 + depth * 1.1;
      pa[i] = kind === 1 ? 0.14 + depth * 0.22 : kind === 2 ? 0.34 + depth * 0.46 : kind === 3 ? 0.4 + depth * 0.5 : 0.22 + depth * 0.46;
      pPhase[i] = random() * TAU;
    }

    function renderDesktopHug(force) {
      if (!frostCtx || !frostCanvas || width <= 0 || height <= 0) return;
      const tb = round(themeMix * 12), m = tb / 12;
      const hugKey = isCompact ? -2 : round(snowPeakH * 2);
      if (!force && hugKey === lastHugKey && tb === cachedHugTheme) return;
      lastHugKey = hugKey;
      cachedHugTheme = tb;
      frostCtx.clearRect(0, 0, width, height);
      if (isCompact || !snowInit) return;

      const colW = width / SNOW_COLS, cardGap = cardW > 0 ? max(0, height - cardB) : 22;
      let maxHug = 1;
      for (let i = 0; i <= SNOW_COLS; i++) {
        const sh = snowFront[i], x = i * colW, sideH = min(sh * 0.34, height * 0.11);
        let h = sideH;
        if (cardW > 0 && x >= cardL - 48 && x <= cardR + 48) {
          const t = min(1, max(0, (x - cardL + 48) / 56), max(0, (cardR + 48 - x) / 56));
          const mask = t * t * (3 - 2 * t);
          h = sideH * (1 - mask) + min(sh * 0.55, cardGap + min(7.5, max(0, (sh - cardGap) * 0.14))) * mask;
        }
        snowHug[i] = h;
        if (h > maxHug) maxHug = h;
      }
      const trace = () => {
        frostCtx.beginPath();
        frostCtx.moveTo(0, height - snowHug[0]);
        for (let i = 1; i < SNOW_COLS; i++) {
          frostCtx.quadraticCurveTo(i * colW, height - snowHug[i], (i + 0.5) * colW, height - (snowHug[i] + snowHug[i + 1]) * 0.5);
        }
        frostCtx.lineTo(width, height - snowHug[SNOW_COLS]);
      };
      trace();
      frostCtx.lineTo(width, height);
      frostCtx.lineTo(0, height);
      frostCtx.closePath();
      const fg = frostCtx.createLinearGradient(0, height - maxHug - 2, 0, height);
      fg.addColorStop(0, rgba(mixHex(0xf4f9ff, 0xf2f8ff, m), 0.14 + 0.08 * m));
      fg.addColorStop(0.42, rgba(mixHex(0xe5f0fc, 0xe4effb, m), 0.48 + 0.12 * m));
      fg.addColorStop(1, rgba(mixHex(0xc2d8f0, 0xbfd4ea, m), 0.76 + 0.1 * m));
      frostCtx.fillStyle = fg;
      frostCtx.fill();
      if (maxHug > 4) {
        trace();
        frostCtx.lineWidth = 1.15;
        frostCtx.strokeStyle = rgba(mixHex(0x88b0dc, 0xffffff, m), 0.28 + 0.3 * m);
        frostCtx.stroke();
      }
    }

    function rescaleCardSnow() {
      const prevRatio = cardInit ? cardSnow.map((v, i) => (cardCap[i] > 0.05 ? v / cardCap[i] : 0)) : null;
      computeCardCaps();
      if (!cardInit) {
        seedCardSnow(reducedMQ.matches ? 0.65 : 0.36);
      } else if (prevRatio) {
        let pk = 0;
        for (let i = 0; i <= CARD_COLS; i++) {
          const h = cardCap[i] * min(1, prevRatio[i]);
          cardSnow[i] = h;
          cardSnowBack[i] = i === 0 || i === CARD_COLS ? 0 : h * 1.08;
          if (h > pk) pk = h;
        }
        cardPeakH = pk;
      }
    }

    // 以 canvas 实际渲染盒为唯一坐标系，配合绝对定位统一包含块，彻底根治 iOS 独立 PWA 模式安全区偏移
    function syncCardRect() {
      if (!cardEl) return false;
      const vr = canvas.getBoundingClientRect();
      const vw = vr.width || innerWidth, vh = vr.height || innerHeight;
      if (abs(vw - width) > 0.8 || abs(vh - height) > 0.8) {
        resize();
        return true;
      }
      const cr = cardEl.getBoundingClientRect();
      const nL = cr.left - vr.left, nT = cr.top - vr.top, nR = cr.right - vr.left, nB = cr.bottom - vr.top;
      if (abs(nL - cardL) < 0.4 && abs(nT - cardT) < 0.4 && abs(nR - cardR) < 0.4 && abs(nB - cardB) < 0.4) {
        return false;
      }
      const widthChanged = abs((nR - nL) - cardW) > 1;
      cardL = nL; cardT = nT; cardR = nR; cardB = nB; cardW = nR - nL;
      footerClearY = max(18, height - cardB + 8);
      if (widthChanged || !cardInit) rescaleCardSnow();
      lastHugKey = -1;
      return true;
    }

    function resize() {
      const vr = canvas.getBoundingClientRect();
      const nextW = vr.width || innerWidth, nextH = vr.height || innerHeight;
      if (nextW <= 0 || nextH <= 0) return;
      const prevW = width || nextW, prevH = height || nextH;
      width = nextW; height = nextH; dpr = min(devicePixelRatio || 1, 2);
      isCompact = compactMQ.matches || width <= 1024;

      const bw = max(1, floor(width * dpr)), bh = max(1, floor(height * dpr));
      canvas.width = bw; canvas.height = bh;
      const dbw = gl.drawingBufferWidth || bw, dbh = gl.drawingBufferHeight || bh;
      gl.viewport(0, 0, dbw, dbh);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, dbw, dbh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      if (frontCanvas && frontCtx) {
        frontCanvas.width = bw; frontCanvas.height = bh;
        frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (frostCanvas) {
        if (!isCompact) {
          if (!frostCtx) frostCtx = frostCanvas.getContext('2d', { alpha: true });
          if (frostCtx) {
            frostCanvas.width = bw; frostCanvas.height = bh;
            frostCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }
        } else if (frostCtx) {
          frostCanvas.width = frostCanvas.height = 1;
        }
      }

      if (cardEl) {
        cardL = cardW = -1e4;
        syncCardRect();
      } else {
        footerClearY = 26;
      }
      lastHugKey = -1;

      if (!snowInit) {
        computeSnowCaps(width, height);
        seedSnowBank(reducedMQ.matches ? 0.13 : 0.068);
      } else {
        const prevCap = f32(SNOW_COLS + 1);
        for (let i = 0; i <= SNOW_COLS; i++) prevCap[i] = snowCap[i] > 0 ? snowFront[i] / snowCap[i] : 0.068;
        computeSnowCaps(width, height);
        let pk = 0;
        for (let i = 0; i <= SNOW_COLS; i++) {
          const h = max(4.5, snowCap[i] * min(1.04, max(0.05, prevCap[i])));
          snowFront[i] = h;
          snowBack[i] = h * 1.14 + min(14, 2.2 + h * 0.08);
          if (h > pk) pk = h;
        }
        snowPeakH = pk;
      }
      syncFooterSnow();

      const targetCount = min(MAX_COUNT, max(48, floor((width * height) / 16000)));
      if (count === 0) {
        count = targetCount;
        for (let i = 0; i < count; i++) seedFlake(i, width, height, false);
      } else {
        const sx = width / prevW, sy = height / prevH, shared = min(count, targetCount);
        for (let i = 0; i < shared; i++) { px[i] *= sx; py[i] *= sy; }
        for (let i = count; i < targetCount; i++) seedFlake(i, width, height, false);
        count = targetCount;
      }
    }

    function step(timeSec, dtSec) {
      // 零 DOM 写场景下读取缓存布局盒仅 ~2us，确保 iOS PWA 独立模式安全区/工具栏变化永远 0px 漂移
      syncCardRect();
      const targetMix = isDark() ? 1 : 0;
      themeMix += (targetMix - themeMix) * min(1, dtSec * 6.5);
      if (abs(targetMix - themeMix) < 0.002) themeMix = targetMix;
      pointerStrength += ((pointerActive ? 1 : 0) - pointerStrength) * min(1, dtSec * 4.5);
      if (pointerDown) {
        holdSec += dtSec;
        warmHold = min(1, warmHold + dtSec * 2.8);
        warmMelt = min(1, warmMelt + dtSec * 1.45);
        if (warmX < -9000) { warmX = pointerX; warmY = pointerY; }
        else {
          const f = min(1, dtSec * 14);
          warmX += (pointerX - warmX) * f;
          warmY += (pointerY - warmY) * f;
        }
      } else {
        warmHold = max(0, warmHold - dtSec * 1.8);
        // 松手后融开的霜花约 3.8 秒沿晶格缓慢复结
        warmMelt = max(0, warmMelt - dtSec * 0.26);
      }
      frostReady += (frostReadyTarget - frostReady) * min(1, dtSec * 3.8);
      deepSnowMix += ((snowDeep ? 1 : 0) - deepSnowMix) * min(1, dtSec * 2.5);
      // 多景深视差弹簧阻尼平滑追随（减少动效模式下锁定归零）
      const pf = min(1, dtSec * 4.5);
      parX += (parTX - parX) * pf;
      parY += (parTY - parY) * pf;

      if (frostLevel < 1) {
        const rate = frostLevel < 0.86 ? 0.022 * (1.15 - frostLevel * 0.4) : 0.0008;
        frostLevel = min(1, frostLevel + dtSec * rate);
      }

      const dtScale = dtSec * 60, windDecay = 0.958 ** dtScale;
      const globalBreeze = sin(timeSec * 0.16) * 0.18 + sin(timeSec * 0.41) * 0.06, margin = 92;

      for (let i = 0; i < count; i++) {
        const depth = pz[i], ph = pPhase[i], kind = pKind[i];
        let x = px[i], y = py[i], wx = pWindX[i] * windDecay, fallScale = 1;
        if (pointerStrength > 0.01) {
          const dx = x - pointerX, dy = y - pointerY, d2 = dx * dx + dy * dy;
          if (d2 < 22500 && d2 > 1) {
            const dist = sqrt(d2), fo = 1 - dist / 150, nx = dx / dist, ny = dy / dist;
            if (warmHold > 0.02) {
              // 按住形成掌心静风圈与柔和旋涡，外圈缓旋、内圈温柔推开并减速悬浮
              const calm = max(0, 1 - dist / 58);
              wx += (nx * (0.28 + calm * 0.95) - ny * 0.88) * fo * 0.16 * warmHold * depth * dtScale;
              fallScale = max(0.24, 1 - fo * (0.42 + calm * 0.45) * warmHold);
            } else {
              wx += (nx * 0.65 - ny * 0.75) * fo * fo * 0.1 * pointerStrength * depth * dtScale;
            }
          }
        }
        const sway = sin(timeSec * (0.48 + (ph % 0.88)) + ph) * (0.16 + ((ph * 5) % 0.32)) * (0.45 + depth * 0.55);
        x += (globalBreeze * depth + sway + sin(y * 0.0042 + timeSec * 0.34 + ph) * 0.12 * depth + wx) * dtScale;
        y += pFallY[i] * fallScale * dtScale;
        if (x < -margin) x += width + margin * 2;
        else if (x > width + margin) x -= width + margin * 2;

        const isFront = depth >= 0.82;
        const onRoof = !isFront && cardW > 48 && depth > 0.38 && x >= cardL + 20 && x <= cardR - 20;
        const roofSurfY = onRoof ? cardT + 2 - sampleCardSnow(x) : 1e9;
        const surfY = isCompact
          ? 1e9
          : isFront
            ? height - max(3, sampleArr(snowHug, SNOW_COLS, x / width))
            : height - sampleSnowHeight(x);

        if (kind !== 3 && onRoof && py[i] <= cardT + 3 && y >= roofSurfY) {
          const rc = round(((x - cardL - 20) / (cardW - 40)) * CARD_COLS);
          const ramt = kind === 2 ? 1.55 : kind === 1 ? 1.15 : 0.55;
          for (let k = -4; k <= 4; k++) {
            const ri = rc + k;
            if (ri > 0 && ri < CARD_COLS && cardCap[ri] > 0.2) {
              const comp = max(0.06, max(0, 1 - cardSnow[ri] / cardCap[ri]) ** 1.3);
              cardSnow[ri] = min(cardCap[ri] * 1.03, cardSnow[ri] + ramt * KERNEL[k + 4] * comp);
            }
          }
          if (kind === 2 && random() < 0.38) {
            addPuff(x, roofSurfY, (random() - 0.5) * 0.65, -0.4 - random() * 0.5, 0.7 + random() * 0.7, 0.42);
          }
          seedFlake(i, width, height, true);
        } else if (kind !== 3 && y >= surfY + 2) {
          const center = round((x / width) * SNOW_COLS), amt = kind === 2 ? 1.55 : kind === 1 ? 1.15 : 0.55;
          for (let k = -4; k <= 4; k++) {
            const idx = center + k;
            if (idx < 0 || idx > SNOW_COLS) continue;
            const cap = snowCap[idx], comp = max(0.06, max(0, 1 - snowFront[idx] / cap) ** 1.35);
            snowFront[idx] = min(cap * 1.04, snowFront[idx] + amt * KERNEL[k + 4] * comp);
          }
          if (kind === 2 && random() < 0.35) {
            addPuff(x, surfY, (random() - 0.5) * 0.6, -0.35 - random() * 0.45, 0.7 + random() * 0.7, 0.42);
          }
          seedFlake(i, width, height, true);
        } else if (y > height + margin) {
          seedFlake(i, width, height, true);
        } else {
          px[i] = x; py[i] = y; pWindX[i] = wx;
        }
      }

      const relax = min(0.14, dtSec * 2.0), backMix = min(0.1, dtSec * 1.2);
      if (!isCompact) {
        const amb = dtSec * 0.042;
        let pk = 0;
        for (let i = 0; i <= SNOW_COLS; i++) {
          const avg = ((i > 0 ? snowFront[i - 1] : snowFront[0]) + (i < SNOW_COLS ? snowFront[i + 1] : snowFront[SNOW_COLS])) * 0.5;
          let h = snowFront[i], diff = h - avg;
          if (abs(diff) > 1.45) h -= diff * relax;
          const cap = snowCap[i];
          if (h < cap) h += amb * (cap / snowPeakCap) * ((1 - h / cap) ** 1.35);
          else h += (cap - h) * min(0.06, dtSec * 0.3);
          snowFront[i] = h;
          if (h > pk) pk = h;
          const tb = snowFront[min(SNOW_COLS, i + 7)] * (0.98 + 0.1 * (0.5 + 0.5 * sin((i / SNOW_COLS) * 9.6 + 2.5))) + min(9, 1.8 + h * 0.05);
          snowBack[i] += (tb - snowBack[i]) * backMix;
        }
        snowPeakH = pk;
      }
      syncFooterSnow();

      if (cardW > 36) {
        const cAmb = dtSec * 0.036;
        let pk = 0;
        for (let i = 1; i < CARD_COLS; i++) {
          const avg = (cardSnow[i - 1] + cardSnow[i + 1]) * 0.5;
          let h = cardSnow[i], diff = h - avg;
          if (abs(diff) > 1.25) h -= diff * relax;
          const cap = cardCap[i];
          if (h < cap) h += cAmb * ((1 - h / max(0.2, cap)) ** 1.25);
          else h += (cap - h) * min(0.06, dtSec * 0.3);
          cardSnow[i] = max(0, h);
          if (h > pk) pk = h;
          const u = i / CARD_COLS, e = min(1, u / 0.22, (1 - u) / 0.22);
          const tb = cardSnow[min(CARD_COLS, i + 4)] * (0.94 + 0.1 * (0.5 + 0.5 * sin(u * 10.2 + 2.1))) + min(5, (1.1 + h * 0.08) * e * e * (3 - 2 * e));
          cardSnowBack[i] += (tb - cardSnowBack[i]) * backMix;
        }
        cardSnow[0] = cardSnow[CARD_COLS] = cardSnowBack[0] = cardSnowBack[CARD_COLS] = 0;
        cardPeakH = pk;
      }

      if (pointerActive && prevPointerX > -9000) {
        const mvx = pointerX - prevPointerX, mvy = pointerY - prevPointerY, speed = hypot(mvx, mvy);
        const dvx = max(-2.6, min(2.6, mvx * 0.14));
        const minSp = isCompact ? 1.2 : 2.2;
        if (speed > minSp && cardW > 36 && pointerX >= cardL + 10 && pointerX <= cardR - 10) {
          const rSurf = cardT + 2 - sampleCardSnow(pointerX);
          if (pointerY >= rSurf - (isCompact ? 44 : 34) && pointerY <= cardT + (isCompact ? 22 : 14)) {
            const puffs = min(4, 1 + ((speed / (isCompact ? 9 : 12)) | 0));
            for (let p = 0; p < puffs; p++) {
              addPuff(pointerX + (random() - 0.5) * 10, rSurf - random() * 2, dvx + (random() - 0.5) * 1.1, min(0, mvy * 0.06) - (0.65 + random() * 1.4), 0.9 + random() * 1.5, 0.45 + random() * 0.38);
            }
            const rIdx = round(((pointerX - cardL - 20) / (cardW - 40)) * CARD_COLS);
            for (let k = -2; k <= 2; k++) {
              const ri = rIdx + k;
              if (ri > 0 && ri < CARD_COLS) cardSnow[ri] = max(0, cardSnow[ri] - min(2.4, 0.52 + cardSnow[ri] * 0.045) * (1 - abs(k) * 0.28));
            }
          }
        }
        if (!isCompact && speed > 2.2) {
          const surfY = height - sampleSnowHeight(pointerX);
          if (pointerY >= surfY - 46 && pointerY <= height + 10) {
            const puffs = min(3, 1 + ((speed / 12) | 0));
            for (let p = 0; p < puffs; p++) {
              addPuff(pointerX + (random() - 0.5) * 10, surfY - random() * 3, dvx + (random() - 0.5) * 1.2, min(0, mvy * 0.06) - (0.7 + random() * 1.5), 1 + random() * 1.8, 0.48 + random() * 0.42);
            }
            const cIdx = round((pointerX / width) * SNOW_COLS);
            for (let k = -2; k <= 2; k++) {
              const bi = cIdx + k;
              if (bi >= 0 && bi <= SNOW_COLS) snowFront[bi] = max(4.5, snowFront[bi] - min(2.0, 0.36 + snowFront[bi] * 0.018) * (1 - abs(k) * 0.28));
            }
          }
        }
      }
      prevPointerX = pointerActive ? pointerX : -9999;
      prevPointerY = pointerActive ? pointerY : -9999;

      const pDecay = 0.94 ** dtScale, fDecay = 0.972 ** dtScale;
      for (let i = 0; i < PUFF_MAX; i++) {
        if (puffLife[i] <= 0) continue;
        puffLife[i] -= dtSec;
        if (puffKind[i] === 4) {
          puffVx[i] = puffVx[i] * pDecay + globalBreeze * 0.06 * dtScale;
          puffVy[i] += 0.045 * dtScale;
        } else {
          // 松手绽开的真实雪花采用轻盈空气阻尼与缓落重力，先散开再随风飘落
          puffVx[i] = puffVx[i] * fDecay + (globalBreeze * 0.035 + sin(timeSec * 1.4 + puffRot[i]) * 0.018) * dtScale;
          puffVy[i] = min(1.45, puffVy[i] * 0.992 ** dtScale + 0.016 * dtScale);
        }
        puffX[i] += puffVx[i] * dtScale;
        puffY[i] += puffVy[i] * dtScale;
      }
    }

    // 极轻前景层：仅绘制飘过卡片面前的 ~12 颗近景雪晶/光斑/暖星（叠加多景深视差偏移）
    function drawFrontLayer(timeSec, ox, oy) {
      if (!frontCtx) return;
      frontCtx.clearRect(0, 0, width, height);
      const coolRgb = mixHex(0x7086a8, 0xe4eeff, themeMix);
      const goldRgb = mixHex(0xa88a5c, 0xfae0a8, themeMix);
      for (let i = 0; i < count; i++) {
        if (pz[i] < 0.82) continue;
        const z = pz[i], d = z * z * z * 1.46 - 0.46;
        const kind = pKind[i], x = px[i] + ox * d, y = py[i] + oy * d, s = pr[i], ph = pPhase[i];
        if (kind === 0) {
          frontCtx.fillStyle = rgba(coolRgb, pa[i] * (0.4 + 0.2 * themeMix));
          frontCtx.beginPath();
          frontCtx.arc(x, y, s, 0, TAU);
          frontCtx.fill();
        } else if (kind === 1) {
          const g = frontCtx.createRadialGradient(x, y, 0, x, y, s * 0.5);
          g.addColorStop(0, rgba(coolRgb, pa[i] * 0.72));
          g.addColorStop(1, rgba(coolRgb, 0));
          frontCtx.fillStyle = g;
          frontCtx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
        } else {
          frontCtx.save();
          frontCtx.translate(x, y);
          const pulse = 0.5 + 0.5 * sin(timeSec * 1.9 + ph);
          frontCtx.rotate(ph + timeSec * (i & 1 ? 0.52 : -0.52) * (0.4 + pz[i] * 0.6));
          frontCtx.strokeStyle = rgba(kind === 3 ? goldRgb : coolRgb, pa[i] * (0.65 + 0.3 * pulse));
          frontCtx.lineWidth = 1.1;
          const arm = s * 0.34;
          frontCtx.beginPath();
          const n = kind === 3 ? 2 : 3;
          for (let a = 0; a < n; a++) {
            const ang = (a * PI) / n;
            const cx = cos(ang) * arm, cy = sin(ang) * arm;
            frontCtx.moveTo(-cx, -cy);
            frontCtx.lineTo(cx, cy);
          }
          frontCtx.stroke();
          frontCtx.restore();
        }
      }
    }

    function render(timeSec) {
      if (width <= 0 || height <= 0) return;

      const row1Off = (SNOW_COLS + 1) * 4;
      for (let i = 0; i <= SNOW_COLS; i++) {
        const o = i * 4;
        snowLut[o] = min(255, max(0, round(snowFront[i])));
        snowLut[o + 1] = min(255, max(0, round(snowBack[i])));
        const cu = i / SNOW_COLS;
        snowLut[row1Off + o] = min(255, max(0, round(sampleArr(cardSnow, CARD_COLS, cu) * 4)));
        snowLut[row1Off + o + 1] = min(255, max(0, round(sampleArr(cardSnowBack, CARD_COLS, cu) * 4)));
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, snowTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SNOW_COLS + 1, 2, gl.RGBA, gl.UNSIGNED_BYTE, snowLut);

      // 四层中景焦平面多景深视差：远景同向稳底、悬浮卡片与雪枕/毛玻璃/投影差分同步位移、贴窗前景大步掠过
      const ox = parX * max(56, min(84, width * 0.066));
      const oy = parY * max(34, min(48, height * 0.054));
      const nx = parX * min(22, max(10, (width - cardW) * 0.32));
      const ny = parY * max(8, min(13, height * 0.015));
      const dx = nx - cpx, dy = ny - cpy;
      cardL += dx; cardR += dx; cardT += dy; cardB += dy;
      cpx = nx; cpy = ny;
      if (cardEl) cardEl.style.translate = cpx + 'px ' + cpy + 'px';

      // Pass 1a: 天空 + 底雪 + 卡顶双层雪枕
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
      gl.disable(gl.BLEND);
      gl.useProgram(progSnow);
      gl.uniform2f(uSnow.ur, width, height);
      gl.uniform1f(uSnow.ud, dpr);
      gl.uniform1f(uSnow.ut, themeMix);
      gl.uniform1f(uSnow.um, timeSec);
      gl.uniform1f(uSnow.uc, isCompact ? 1 : 0);
      gl.uniform1f(uSnow.ug, max(36, snowPeakH + 10));
      gl.uniform1f(uSnow.us, max(16, cardPeakH + 8));
      gl.uniform4f(uSnow.uk, cardL, cardT, cardR, cardB);
      gl.uniform1i(uSnow.ul, 0);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 1b: Instanced 远/中景雪花（中景焦平面三次景深视差）+ 交互平面扬雪微粒
      let instCount = 0;
      for (let i = 0; i < count; i++) {
        if (pz[i] >= 0.82) continue;
        const z = pz[i], d = z * z * z * 1.46 - 0.46, kind = pKind[i], o = instCount * 8, baseA = pa[i];
        let a = baseA, s = pr[i], rot = 0;
        if (kind === 0) {
          a = baseA * (0.78 + 0.22 * sin(timeSec * 1.1 + pPhase[i])) * (0.72 + 0.28 * themeMix);
          s = pr[i] * 1.35;
        } else if (kind === 1) {
          s = pr[i] * 0.55;
        } else if (kind === 2) {
          a = baseA * (0.84 + 0.16 * sin(timeSec * 0.9 + pPhase[i]));
          s = pr[i] * 0.55;
          rot = pPhase[i] + timeSec * (i & 1 ? 0.52 : -0.52) * (0.4 + pz[i] * 0.6);
        } else {
          const pulse = 0.5 + 0.5 * sin(timeSec * 2.1 + pPhase[i]);
          a = baseA * (0.25 + 0.75 * pulse * pulse * pulse);
          s = pr[i] * 0.55 * (0.85 + 0.3 * pulse);
        }
        instData[o] = px[i] + ox * d; instData[o + 1] = py[i] + oy * d; instData[o + 2] = s; instData[o + 3] = rot;
        instData[o + 4] = a; instData[o + 5] = kind; instData[o + 6] = pPhase[i]; instData[o + 7] = 0;
        instCount++;
      }
      for (let i = 0; i < PUFF_MAX; i++) {
        const life = puffLife[i];
        if (life <= 0) continue;
        const ml = puffMaxLife[i] || 0.85, t = min(1, life / ml), k = puffKind[i], o = instCount * 8;
        const fade = min(1, t / 0.38), born = min(1, (1 - t) / 0.07);
        instData[o] = puffX[i];
        instData[o + 1] = puffY[i];
        instData[o + 2] = k === 4 ? puffR[i] * (0.6 + 0.6 * t) : puffR[i] * (0.72 + 0.28 * fade);
        instData[o + 3] = k === 2 ? puffRot[i] + timeSec * (i & 1 ? 0.65 : -0.65) : 0;
        instData[o + 4] = (k === 4 ? t * t * (0.62 + 0.28 * themeMix) : (k === 1 ? 0.44 : k === 2 ? 0.84 : 0.76) * fade * born * (0.74 + 0.26 * themeMix));
        instData[o + 5] = k;
        instData[o + 6] = puffRot[i];
        instData[o + 7] = 0;
        instCount++;
      }
      if (instCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(progFlake);
        gl.uniform2f(uFlake.ur, width, height);
        gl.uniform1f(uFlake.ut, themeMix);
        gl.bindVertexArray(flakeVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, instCount * 8));
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
      }

      // Pass 2: 屏幕终合（GPU 毛玻璃 + Wasm DLA 冰霜折射 + 移动端无痕融底）
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.BLEND);
      gl.useProgram(progComp);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, frostTex);
      gl.uniform1i(uComp.ue, 0);
      gl.uniform1i(uComp.uf, 1);
      gl.uniform2f(uComp.ur, width, height);
      gl.uniform1f(uComp.ud, dpr);
      gl.uniform1f(uComp.ut, themeMix);
      gl.uniform1f(uComp.uc, isCompact ? 1 : 0);
      gl.uniform1f(uComp.ui, frostLevel);
      gl.uniform1f(uComp.uj, frostReady);
      gl.uniform1f(uComp.uo, deepSnowMix);
      gl.uniform1f(uComp.up, width <= 560 ? 26 : 24);
      gl.uniform4f(uComp.uk, cardL, cardT, cardR, cardB);
      gl.uniform4f(uComp.uq, warmX, warmY, warmHold * (0.88 + 0.12 * sin(timeSec * 2.6)), warmMelt);
      gl.bindVertexArray(quadVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      drawFrontLayer(timeSec, ox, oy);
      renderDesktopHug(false);
    }

    let rafId = 0, lastTs = 0, lastWall = Date.now();
    function frame(now) {
      const wall = Date.now();
      if (pokeUpdate && wall - lastWall > 15000) pokeUpdate(2000, 350);
      lastWall = wall;
      if (!lastTs) lastTs = now;
      const dtSec = min(0.05, max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const tSec = now / 1000;
      step(tSec, dtSec);
      render(tSec);
      rafId = requestAnimationFrame(frame);
    }
    const startLoop = () => { if (!dead && !reducedMQ.matches && !doc.hidden && !rafId) { lastTs = 0; rafId = requestAnimationFrame(frame); } };
    const stopLoop = () => { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } };
    stopCur = stopLoop;
    const renderStatic = () => { frostReady = frostReadyTarget; deepSnowMix = snowDeep ? 1 : 0; render(0); renderDesktopHug(true); };
    const syncThemeNow = () => { if (reducedMQ.matches) { themeMix = isDark() ? 1 : 0; frostLevel = 1; renderStatic(); } };
    const setPar = (x, y) => {
      if (width > 0 && height > 0 && !reducedMQ.matches) {
        parTX = -(x / width - 0.5) * 2;
        parTY = -(y / height - 0.5) * 2;
      }
    };
    const clearPointer = () => { pointerActive = false; prevPointerX = -9999; parTX = parTY = 0; };
    const releaseHold = () => {
      if (pointerDown && holdSec >= 0.06 && warmX > -9000) {
        // 按住时间越长蓄势越饱满：推开周围雪场，并绽放 10-20 颗真实六角雪晶、光斑雪与微星缓缓飘落
        const charge = min(1, max(0, (holdSec - 0.06) / 0.95));
        for (let i = 0; i < count; i++) {
          const dx = px[i] - warmX, dy = py[i] - warmY, d2 = dx * dx + dy * dy;
          if (d2 < 32400 && d2 > 1) {
            const d = sqrt(d2);
            pWindX[i] += (dx / d) * (1 - d / 180) * (1.1 + 0.75 * charge) * pz[i];
          }
        }
        const burst = round(10 + charge * 10), sc = 0.88 + 0.28 * charge;
        for (let p = 0; p < burst; p++) {
          const a = (p / burst) * TAU + (random() - 0.5) * 0.45;
          const dist0 = 8 + random() * (22 + charge * 16);
          const sp = (0.55 + random() * 1.45) * (0.82 + 0.38 * charge);
          const roll = random(), kind = roll < 0.5 ? 2 : roll < 0.78 ? 1 : roll < 0.9 ? 3 : 4;
          const r = kind === 2 ? (5.4 + random() * 5.6) * sc : kind === 1 ? (6.8 + random() * 7.2) * sc : kind === 3 ? 4.4 + random() * 3.8 : 1.8 + random() * 1.8;
          const life = kind === 4 ? 0.85 + random() * 0.55 : (1.85 + random() * 1.35) * (0.9 + 0.2 * charge);
          addPuff(warmX + cos(a) * dist0, warmY + sin(a) * dist0, cos(a) * sp, sin(a) * sp * 0.65 - (0.35 + random() * 0.7), r, life, kind);
        }
      }
      pointerDown = false;
      holdSec = 0;
    };
    const onLayoutChange = () => {
      syncCardRect();
      if (reducedMQ.matches) renderStatic();
      else renderDesktopHug(true);
    };

    const P = { passive: true };
    on(window, 'pointerdown', e => {
      if (e.target?.closest?.('a,button')) return;
      pointerX = prevPointerX = warmX = e.clientX;
      pointerY = prevPointerY = warmY = e.clientY;
      setPar(pointerX, pointerY);
      pointerActive = pointerDown = true;
      holdSec = 0;
    }, P);
    on(window, 'pointermove', e => { pointerX = e.clientX; pointerY = e.clientY; setPar(pointerX, pointerY); pointerActive = true; }, P);
    // 重力倾斜视差：低通自校准握持零点（换姿势自动缓回正）；iOS 经卡片右上角圆钮点击触发原生授权，完成后立刻淡出隐去
    const onOri = e => {
      if (pointerActive || reducedMQ.matches || e.gamma == null || e.beta == null) return;
      const dg = e.gamma - baseG, db = e.beta - baseB;
      if (abs(dg) > 60 || abs(db) > 60) { baseG = e.gamma; baseB = e.beta; return; }
      baseG += dg * 0.006; baseB += db * 0.006;
      parTX = max(-1, min(1, -dg / 16));
      parTY = max(-1, min(1, -db / 15));
    };
    const DOE = window.DeviceOrientationEvent, tiltBtn = $('tilt-btn');
    if (DOE && compactMQ.matches) {
      oriCur = onOri;
      if (DOE.requestPermission) {
        if (tiltBtn && !tiltBtn.disabled && !reducedMQ.matches) {
          tiltBtn.hidden = false;
          on(tiltBtn, 'click', () => {
            tiltBtn.disabled = true;
            DOE.requestPermission().then(s => { if (s === 'granted') on(window, 'deviceorientation', e => oriCur?.(e), P, 1); }).catch(() => {}).finally(() => { tiltBtn.hidden = true; });
          }, { once: true });
        }
      } else {
        on(window, 'deviceorientation', onOri, P);
      }
    }
    on(htmlEl, 'pointerleave', () => { releaseHold(); clearPointer(); }, P);
    on(window, 'pointercancel', () => { releaseHold(); clearPointer(); }, P);
    on(window, 'pointerup', e => { releaseHold(); if (e.pointerType !== 'mouse') clearPointer(); }, P);
    on(window, 'blur', () => { releaseHold(); clearPointer(); });
    on(window, 'resize', () => { resize(); if (reducedMQ.matches) renderStatic(); else renderDesktopHug(true); }, P);
    on(window, 'orientationchange', () => { baseG = baseB = 999; onLayoutChange(); }, P);
    on(window, 'pageshow', e => { onLayoutChange(); if (e.persisted) startLoop(); }, P);
    if (window.visualViewport) {
      on(window.visualViewport, 'resize', onLayoutChange, P);
      on(window.visualViewport, 'scroll', onLayoutChange, P);
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(onLayoutChange);
      for (const el of [htmlEl, doc.body, footerEl, cardEl]) if (el) ro.observe(el, { box: 'border-box' });
      offs.push(() => ro.disconnect());
    }
    on(doc, 'visibilitychange', () => { if (doc.hidden) stopLoop(); else if (reducedMQ.matches) renderStatic(); else startLoop(); });
    on(reducedMQ, 'change', () => { if (reducedMQ.matches) { stopLoop(); parX = parY = parTX = parTY = 0; if (tiltBtn) tiltBtn.hidden = true; seedSnowBank(0.13); seedCardSnow(0.65); syncFooterSnow(); syncThemeNow(); } else startLoop(); });
    on(window, 'blank:theme', syncThemeNow);

    // 零闪烁接管：同步完成第 0 帧 GPU 渲染；PWA 独立模式经冷启动视口与安全区落稳门控后再一体化原地淡入
    attr('data-gl', '1');
    resize();
    render(0);
    renderDesktopHug(true);
    if (isPwa) {
      const bootAt = performance.now();
      let stableSince = bootAt;
      const readGeo = () => {
        const vr = canvas.getBoundingClientRect(), cr = cardEl ? cardEl.getBoundingClientRect() : vr;
        const cs = getComputedStyle(htmlEl), gp = k => parseFloat(cs.getPropertyValue(k)) || 0;
        return [vr.width, vr.height, cr.top - cpy, cr.bottom - cpy, innerHeight, gp('--sat'), gp('--sab')].map(round).join();
      };
      let lastGeo = readGeo();
      const waitSettle = () => {
        if (dead || attr('data-ready') === '1') return;
        const now = performance.now(), geo = readGeo();
        if (geo !== lastGeo) {
          lastGeo = geo;
          stableSince = now;
          syncCardRect();
          render(now / 1000);
        }
        if ((now >= 450 && now - stableSince >= 140) || now - bootAt >= 950) {
          syncCardRect();
          render(now / 1000);
          renderDesktopHug(true);
          attr('data-ready', '1');
          dispatchEvent(new Event('blank:ready'));
          return;
        }
        requestAnimationFrame(waitSettle);
      };
      requestAnimationFrame(waitSettle);
    } else {
      attr('data-ready', '1');
    }
    if (!reducedMQ.matches) startLoop();
    else for (const ms of [150, 450]) setTimeout(() => !dead && onLayoutChange(), ms);

    // 将 Wasm DLA 烘焙推迟到独立宏任务，彻底切断与 finishBoot 首帧渲染的 Microtask 黏连，消除主线程长任务
    wasmPromise?.then(inst => {
      if (!inst) return;
      setTimeout(() => {
        if (dead || gl.isContextLost()) return;
        const ex = inst.exports;
        const sz = ex.frost_size();
        ex.bake_frost(137);
        const pixels = new Uint8Array(ex.memory.buffer, ex.frost_ptr(), sz * sz * 4);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, frostTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sz, sz, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        frostReadyTarget = 1;
        if (reducedMQ.matches) renderStatic();
      }, 24);
    });
  }

  // 与 getContext('webgl2') 切分到独立宏任务提交着色器编译，避免首屏主线程出现 >50ms 连续阻塞
  setTimeout(() => {
    if (dead || gl.isContextLost()) return;
    progSnow = startLink(${JSON.stringify(MINIFIED_SHADERS.VS_QUAD)}, ${JSON.stringify(MINIFIED_SHADERS.FS_SNOW)});
    progFlake = startLink(${JSON.stringify(MINIFIED_SHADERS.VS_FLAKE)}, ${JSON.stringify(MINIFIED_SHADERS.FS_FLAKE)});
    progComp = startLink(${JSON.stringify(MINIFIED_SHADERS.VS_QUAD)}, ${JSON.stringify(MINIFIED_SHADERS.FS_COMP)});
    if (!progSnow || !progFlake || !progComp) { failGl(); return; }
    if (parallelExt) {
      let tries = 0;
      const cs = parallelExt.COMPLETION_STATUS_KHR;
      const waitLink = () => {
        if (dead || gl.isContextLost()) return;
        if (++tries > 90 || (gpp(progSnow, cs) && gpp(progFlake, cs) && gpp(progComp, cs))) {
          finishBoot();
        } else {
          requestAnimationFrame(waitLink);
        }
      };
      requestAnimationFrame(waitLink);
    } else {
      finishBoot();
    }
  }, 0);
}
`;
}
