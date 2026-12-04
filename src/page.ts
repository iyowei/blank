// 页面构建模块 - 抽离静态页面结构、视觉样式、整屏唯美飞雪、底部实时积雪与四角冰霜冰晶动画
// 维持启动时内存预生成与严格 CSP (SHA-256) 架构
import { NORMALIZE_CSS } from "./normalize.ts";

export interface BlankPageArtifact {
  readonly html: string;
  readonly styleHash: string;
  readonly scriptHash: string;
}

/**
 * 页脚标语集合（单一事实来源），新增标语只需向此数组追加条目。
 */
export const SITE_MOTTOS: readonly string[] = Object.freeze([
  "天行健，君子以自强不息；地势坤，君子以厚德载物。",
  "慢就是快，快更要慢。",
]);

const RAW_STYLE_CONTENT = `
${NORMALIZE_CSS}
        :root {
            color-scheme: light dark;
            /* 亮色主题 */
            --bg-color: #ffffff;
            --text-color: #333333;
            --footer-color: #8B8B83;
            --border-color: #e0e0e0;
            --hover-bg: #f5f5f5;
        }

        /* 系统偏好适配 - 仅在没有手动设置时生效 */
        @media (prefers-color-scheme: dark) {
            :root:not([data-theme]) {
                color-scheme: dark;
                --bg-color: #1a1a1a;
                --text-color: #e0e0e0;
                --footer-color: #9d9d9d;
                --border-color: #333333;
                --hover-bg: #2d2d2d;
            }
        }

        /* 手动设置的暗色主题 - 优先级最高 */
        [data-theme="dark"] {
            color-scheme: dark;
            --bg-color: #1a1a1a;
            --text-color: #e0e0e0;
            --footer-color: #9d9d9d;
            --border-color: #333333;
            --hover-bg: #2d2d2d;
        }

        [data-theme="light"] {
            color-scheme: light;
        }

        html,
        body,
        .theme-toggle {
            transition: background-color 0.3s ease, color 0.3s ease, border-color 0.3s ease;
        }

        html,
        body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            height: 100dvh;
            overflow: hidden;
            overscroll-behavior: none;
            background-color: var(--bg-color);
        }

        body {
            display: flex;
            flex-direction: column;
            color: var(--text-color);
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            user-select: none;
            -webkit-user-select: none;
        }

        .ambient-canvas,
        .frost-canvas {
            position: fixed;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
        }

        .ambient-canvas {
            z-index: 0;
            -webkit-mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, 0.35) 20px, #000 56px);
            mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, 0.35) 20px, #000 56px);
        }

        .frost-canvas {
            z-index: 2;
        }

        button,
        a,
        .theme-toggle,
        .theme-toggle * {
            -webkit-tap-highlight-color: transparent;
        }

        .theme-toggle {
            position: fixed;
            top: calc(16px + env(safe-area-inset-top, 0px));
            right: calc(16px + env(safe-area-inset-right, 0px));
            box-sizing: border-box;
            appearance: none;
            -webkit-appearance: none;
            -webkit-tap-highlight-color: transparent;
            touch-action: manipulation;
            outline: 0;
            outline-style: none;
            overflow: hidden;
            clip-path: circle(50%);
            isolation: isolate;
            transform: translateZ(0);
            background: var(--hover-bg);
            border: 1px solid var(--border-color);
            border-radius: 50%;
            width: 44px;
            height: 44px;
            padding: 0;
            color: inherit;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 20px;
            line-height: 1;
            user-select: none;
            -webkit-user-select: none;
            z-index: 1000;
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
        }

        .theme-toggle:hover {
            background-color: var(--border-color);
        }

        /* 严禁将 Firefox 专属 :-moz-focusring 混入标准伪类列表，否则 Chrome/Safari 会丢弃整条规则 */
        .theme-toggle:active,
        .theme-toggle:focus,
        .theme-toggle:focus-visible,
        .theme-toggle:focus-within {
            outline: 0;
            outline-style: none;
            outline-width: 0;
            outline-offset: 0;
            box-shadow: none;
            -webkit-tap-highlight-color: transparent;
        }

        .theme-toggle:-moz-focusring {
            outline: none;
        }

        .theme-toggle::-moz-focus-inner {
            border: 0;
            padding: 0;
        }

        .footer {
            position: relative;
            z-index: 1;
            margin-top: auto;
            padding: 20px 16px max(28px, env(safe-area-inset-bottom, 0px));
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: center;
            column-gap: 8px;
            row-gap: 8px;
            text-align: center;
            font-size: 14px;
            line-height: 1.5;
            color: var(--footer-color);
        }

        .footer-meta {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            line-height: 1.15;
            white-space: nowrap;
        }

        .footer-copy {
            text-align: center;
            line-height: 1.5;
        }

        .footer a {
            color: var(--footer-color);
            text-decoration: none;
        }

        .footer a:hover {
            text-decoration: underline;
        }

        .footer-sep {
            line-height: 1;
        }

        .badge-link {
            display: inline-flex;
            align-items: center;
        }

        .http3-badge {
            display: block;
            width: 96.75px;
            height: 15px;
        }

        @media (max-width: 780px) {
            .footer {
                flex-direction: column;
                padding: 16px 14px max(22px, env(safe-area-inset-bottom, 0px));
                font-size: clamp(11px, 3.05vw, 13px);
                row-gap: 6px;
            }

            .footer-copy {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 4px;
                text-wrap: balance;
            }

            .footer-dot {
                display: none;
            }
        }
    `;

const SCRIPT_BODY = `
        const doc = document;
        const htmlEl = doc.documentElement;
        const $ = id => doc.getElementById(id);
        const themeIconEl = $('theme-icon');
        const darkMediaQuery = matchMedia('(prefers-color-scheme: dark)');

        function store(key, value) {
            try {
                return value === undefined ? localStorage.getItem(key) : localStorage.setItem(key, value);
            } catch {
                return null;
            }
        }

        function isDarkActive() {
            const t = htmlEl.getAttribute('data-theme');
            return t === 'dark' || (!t && darkMediaQuery.matches);
        }

        function syncThemeColorMeta() {
            const color = isDarkActive() ? '#1a1a1a' : '#ffffff';
            for (const m of doc.querySelectorAll('meta[name="theme-color"]')) m.setAttribute('content', color);
        }

        // 主题切换逻辑 - 体现易经"阴阳转换"之理
        function toggleTheme() {
            const next = isDarkActive() ? 'light' : 'dark';
            htmlEl.setAttribute('data-theme', next);
            if (themeIconEl) themeIconEl.textContent = next === 'dark' ? '☀️' : '🌙';
            store('theme', next);
            syncThemeColorMeta();
        }

        // 初始化主题 - 遵循用户偏好和系统设置
        function initTheme() {
            const saved = store('theme');
            if (saved === 'dark' || saved === 'light') {
                htmlEl.setAttribute('data-theme', saved);
                if (themeIconEl) themeIconEl.textContent = saved === 'dark' ? '☀️' : '🌙';
            } else {
                htmlEl.removeAttribute('data-theme');
                if (themeIconEl) themeIconEl.textContent = darkMediaQuery.matches ? '☀️' : '🌙';
            }
            syncThemeColorMeta();
        }

        // 绑定主题切换事件（避免内联事件处理器，兼容严格 CSP；指针点击后主动失焦消除残留焦点环）
        const themeToggleBtn = $('theme-toggle');
        if (themeToggleBtn) {
            themeToggleBtn.addEventListener('click', e => {
                toggleTheme();
                if (e.detail > 0) themeToggleBtn.blur();
            });
        }

        darkMediaQuery.addEventListener('change', e => {
            if (!store('theme')) {
                htmlEl.removeAttribute('data-theme');
                if (themeIconEl) themeIconEl.textContent = e.matches ? '☀️' : '🌙';
                syncThemeColorMeta();
            }
        });

        // 同步客户端当前年份，避免容器跨年运行未重启时显示旧年份
        const copyrightYearEl = $('copyright-year');
        if (copyrightYearEl) copyrightYearEl.textContent = String(new Date().getFullYear());

        // 每次访问切换标语（避免连续两次命中同一条）
        const mottoEl = $('site-motto');
        if (mottoEl && Array.isArray(MOTTOS) && MOTTOS.length) {
            let nextIdx = 0;
            if (MOTTOS.length > 1) {
                const parsed = Number.parseInt(store('motto_idx') || '', 10);
                const lastIdx = Number.isInteger(parsed) && parsed >= 0 && parsed < MOTTOS.length ? parsed : -1;
                nextIdx = Math.floor(Math.random() * (MOTTOS.length - (lastIdx >= 0 ? 1 : 0)));
                if (lastIdx >= 0 && nextIdx >= lastIdx) nextIdx++;
                store('motto_idx', String(nextIdx));
            }
            if (MOTTOS[nextIdx]) mottoEl.textContent = MOTTOS[nextIdx];
        }

        initTheme();

        // 整屏唯美飞雪 + 底部动态积雪 + 视口四角冰块霜花动画（零稳态每帧堆分配）
        (function initSnowfall() {
            const canvas = $('ambient-canvas');
            if (!(canvas instanceof HTMLCanvasElement)) return;
            const ctx = canvas.getContext('2d', { alpha: true });
            if (!ctx) return;

            const frostEl = $('frost-canvas');
            const frostCanvas = frostEl instanceof HTMLCanvasElement ? frostEl : null;
            const frostCtx = frostCanvas ? frostCanvas.getContext('2d', { alpha: true }) : null;

            const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
            const { sin, cos, abs, min, max, hypot, random, round, floor, ceil, sqrt, PI } = Math;
            const TAU = PI * 2;
            const f32 = n => new Float32Array(n);
            const on = (t, ev, fn, o) => t.addEventListener(ev, fn, o);
            const mixHex = (a, b, t) =>
                (((a >> 16) + ((b >> 16) - (a >> 16)) * t) | 0) + ',' +
                ((((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t) | 0) + ',' +
                (((a & 255) + ((b & 255) - (a & 255)) * t) | 0);
            const rgba = (rgb, a) => 'rgba(' + rgb + ',' + a.toFixed(3) + ')';
            const mkSprite = (w, h) => {
                const c = doc.createElement('canvas');
                c.width = w;
                c.height = h;
                return [c, c.getContext('2d')];
            };
            const fillRad = (gCtx, x, y, r0, r1, rgb, stops, fw, fh) => {
                const g = gCtx.createRadialGradient(x, y, r0, x, y, max(1, r1));
                for (let i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], rgba(rgb, stops[i + 1]));
                gCtx.fillStyle = g;
                gCtx.fillRect(0, 0, fw, fh);
            };
            const dot = (dCtx, x, y, r) => { dCtx.beginPath(); dCtx.arc(x, y, r, 0, TAU); dCtx.fill(); };

            let width = 0, height = 0, dpr = 1, count = 0;

            // SoA 平坦类型数组，消除帧循环中的 GC 抖动
            const MAX_COUNT = 112;
            const px = f32(MAX_COUNT), py = f32(MAX_COUNT), pWindX = f32(MAX_COUNT), pFallY = f32(MAX_COUNT);
            const pz = f32(MAX_COUNT), pr = f32(MAX_COUNT), pa = f32(MAX_COUNT), pPhase = f32(MAX_COUNT);
            const pKind = new Uint8Array(MAX_COUNT); // 0=微雪, 1=柔焦光斑, 2=六角冰晶, 3=星尘微芒
            const bucketHead = new Int32Array(2), bucketNext = new Int32Array(MAX_COUNT);

            // 底部积雪 1D 高度场与指针扬雪微粒池
            const SNOW_COLS = 128;
            const snowFront = f32(SNOW_COLS + 1), snowBack = f32(SNOW_COLS + 1), snowCap = f32(SNOW_COLS + 1);
            const SNOW_KERNEL = [0.06, 0.14, 0.24, 0.34, 0.24, 0.14, 0.06];
            let snowInitialized = false;

            const PUFF_MAX = 40;
            const puffX = f32(PUFF_MAX), puffY = f32(PUFF_MAX), puffVx = f32(PUFF_MAX), puffVy = f32(PUFF_MAX);
            const puffR = f32(PUFF_MAX), puffLife = f32(PUFF_MAX);
            let puffCursor = 0;

            // 四角冰块与窗花霜晶离屏缓存（0=左下, 1=右下, 2=左上, 3=右上）：[sx, sy, scale, alpha, seed]
            const CORNERS = [
                [1, -1, 1.06, 1.02, 137],
                [-1, -1, 1.26, 1.15, 263],
                [1, 1, 0.62, 0.68, 419],
                [-1, 1, 0.68, 0.74, 577],
            ];
            const frostSprites = CORNERS.map(() => mkSprite(1, 1));
            const frostSize = [0, 0, 0, 0, 0, 0, 0, 0];
            let frostLevel = reducedMotionQuery.matches ? 1 : 0.46;
            let lastFrostComposite = -1, cachedFrostTheme = -1, frostNeedsBake = true;

            let pointerX = -9999, pointerY = -9999, prevPointerX = -9999, prevPointerY = -9999;
            let pointerActive = false, pointerStrength = 0;
            let themeMix = isDarkActive() ? 1 : 0, cachedThemeBucket = -1, cachedSnowH = 0;
            const dustFillStyles = ['', ''];
            let snowGrad = null, snowBackFill = '', snowRimStroke = '', snowGlowStroke = '', snowSparkRgb = '';

            // 预渲染离屏飞雪精灵
            const [bokehSprite, bokehCtx] = mkSprite(64, 64);
            const [crystalSprite, crystalCtx] = mkSprite(64, 64);
            const [sparkleSprite, sparkleCtx] = mkSprite(48, 48);

            // 角落局部坐标 (0,0)->(cw,ch) 绘制冰雾底霜、多面折光冰块、羽状霜花冰针与高密细霜微粒
            function bakeCornerFrost(c, m) {
                const cfg = CORNERS[c], cw = frostSize[c * 2], ch = frostSize[c * 2 + 1];
                const [tile, tCtx] = frostSprites[c];
                if (cw <= 0 || ch <= 0 || !tCtx) return;

                tile.width = max(1, ceil(cw * dpr));
                tile.height = max(1, ceil(ch * dpr));
                tCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                tCtx.clearRect(0, 0, cw, ch);

                let seed = cfg[4];
                const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
                const isBot = c < 2, aMul = cfg[3] * (1.18 - 0.14 * m);
                const veilRgb = mixHex(0x709ed0, 0xd6eafc, m);
                const lineRgb = mixHex(0x4476b2, 0xf0f8ff, m);
                const iceRgb = mixHex(0x7eb0e2, 0xdceeff, m);
                const specRgb = mixHex(0xe0f2ff, 0xffffff, m);

                // 1. 三瓣贴边冰雾底霜
                for (const lb of [[1, 1, 0, 0, min(cw, ch) * 0.84, 0.3], [1.4, 0.42, cw * 0.14, 0, cw * 0.52, 0.24], [0.42, 1.4, 0, ch * 0.16, ch * 0.52, 0.24]]) {
                    tCtx.save();
                    tCtx.scale(lb[0], lb[1]);
                    fillRad(tCtx, lb[2], lb[3], 0, lb[4], veilRgb, [0, lb[5] * aMul, 0.52, lb[5] * 0.34 * aMul, 1, 0], cw / lb[0], ch / lb[1]);
                    tCtx.restore();
                }

                // 2. 多面晶莹冰块碎晶（折光冰体 + 内部切面 + 玻璃亮棱 + 晶角微光）
                for (let s = 0, lim = isBot ? 15 : 8; s < lim; s++) {
                    const md = s % 3, u = rnd() ** 1.45;
                    const cx = md === 1 ? (0.04 + u * 0.52) * cw : (rnd() ** (md ? 2.1 : 1.5)) * cw * (md ? 0.14 : 0.32);
                    const cy = md === 2 ? (0.04 + u * 0.52) * ch : (rnd() ** (md ? 2.1 : 1.5)) * ch * (md ? 0.14 : 0.32);
                    const prox = max(0, 1 - hypot(cx / (cw * 0.86), cy / (ch * 0.86)));
                    if (prox < 0.2) continue;

                    const rad = (8 + rnd() * 17) * (isBot ? 1 : 0.72) * (0.45 + prox * 0.78);
                    const sides = 4 + (rnd() > 0.45 ? 1 : 0) + (rnd() > 0.8 ? 1 : 0);
                    const bAng = rnd() * TAU, vx = [], vy = [];
                    for (let k = 0; k < sides; k++) {
                        const a = bAng + (k / sides) * TAU + (rnd() - 0.5) * 0.36, rr = rad * (0.58 + rnd() * 0.52);
                        vx.push(cx + cos(a) * rr);
                        vy.push(cy + sin(a) * rr);
                    }

                    const sg = tCtx.createLinearGradient(vx[0], vy[0], vx[2], vy[2]);
                    const ba = (0.13 + rnd() * 0.16) * prox * aMul;
                    sg.addColorStop(0, rgba(specRgb, ba * (1.3 + 0.3 * m)));
                    sg.addColorStop(0.54, rgba(iceRgb, ba));
                    sg.addColorStop(1, rgba(lineRgb, ba * 0.25));

                    tCtx.beginPath();
                    for (let k = 0; k < sides; k++) k ? tCtx.lineTo(vx[k], vy[k]) : tCtx.moveTo(vx[0], vy[0]);
                    tCtx.closePath();
                    tCtx.fillStyle = sg;
                    tCtx.fill();
                    tCtx.lineWidth = 0.58;
                    tCtx.strokeStyle = rgba(lineRgb, (0.24 + 0.14 * m) * prox * aMul);
                    tCtx.stroke();

                    // 内部折光切面与亮棱
                    tCtx.beginPath();
                    tCtx.moveTo(vx[0], vy[0]);
                    tCtx.lineTo(vx[1], vy[1]);
                    tCtx.lineTo(vx[sides >> 1], vy[sides >> 1]);
                    tCtx.closePath();
                    tCtx.fillStyle = rgba(specRgb, (0.12 + 0.16 * m) * prox * aMul);
                    tCtx.fill();

                    tCtx.lineWidth = 1;
                    tCtx.strokeStyle = rgba(specRgb, (0.38 + 0.36 * m) * prox * aMul);
                    tCtx.beginPath();
                    tCtx.moveTo(vx[0], vy[0]);
                    tCtx.lineTo(vx[1], vy[1]);
                    tCtx.lineTo(vx[2], vy[2]);
                    tCtx.stroke();

                    if (s < 7) {
                        tCtx.fillStyle = rgba(specRgb, (0.45 + 0.35 * m) * prox * aMul);
                        dot(tCtx, vx[1], vy[1], 1.25);
                    }
                }

                // 3. 羽状窗花冰晶枝与细腻霜针
                tCtx.lineCap = 'round';
                for (let v = 0, lim = isBot ? 28 : 15; v < lim; v++) {
                    const md = v % 3, t = rnd() ** 1.22;
                    let curX = md ? (md === 1 ? t * cw * 0.76 : 0) : rnd() * 5;
                    let curY = md ? (md === 2 ? t * ch * 0.76 : 0) : rnd() * 5;
                    let curAng = md ? (md === 1 ? 0.46 + rnd() * 1.18 : 0.1 + rnd() * 0.96) : 0.12 + rnd() * 1.32;
                    const segs = 4 + (rnd() > 0.4 ? 2 : 0);
                    const stepL = ((md ? (md === 1 ? ch : cw) * (0.16 + (1 - t) * 0.46) : min(cw, ch) * 0.74) * (0.6 + rnd() * 0.44)) / segs;

                    for (let st = 0; st < segs; st++) {
                        const nx = curX + cos(curAng) * stepL * (0.76 + rnd() * 0.44);
                        const ny = curY + sin(curAng) * stepL * (0.76 + rnd() * 0.44);
                        const ef = max(0, 1 - hypot(nx / (cw * 0.92), ny / (ch * 0.92)));
                        if (ef <= 0.04) break;
                        const dec = (1 - st / segs) * ef;

                        tCtx.lineWidth = max(0.28, (0.28 + dec * 0.7) * (isBot ? 1 : 0.82));
                        tCtx.strokeStyle = rgba(lineRgb, (0.11 + dec * 0.4) * aMul);
                        tCtx.beginPath();
                        tCtx.moveTo(curX, curY);
                        tCtx.lineTo(nx, ny);
                        tCtx.stroke();

                        if (st < segs - 1) {
                            const bLen = stepL * (0.46 + rnd() * 0.56) * (1 - st / segs);
                            tCtx.lineWidth = max(0.24, dec * 0.5);
                            tCtx.strokeStyle = rgba(lineRgb, (0.09 + dec * 0.3) * aMul);
                            tCtx.beginPath();
                            for (let sd = -1; sd <= 1; sd += 2) {
                                if (rnd() < 0.18) continue;
                                const ba = curAng + sd * (0.92 + rnd() * 0.22);
                                tCtx.moveTo(nx, ny);
                                tCtx.lineTo(nx + cos(ba) * bLen, ny + sin(ba) * bLen);
                            }
                            tCtx.stroke();
                        }
                        curX = nx; curY = ny; curAng += (rnd() - 0.5) * 0.36;
                    }
                }

                // 4. 高密霜尘微粒
                for (let g = 0, lim = isBot ? 340 : 140; g < lim; g++) {
                    const e = rnd() < 0.5;
                    const gx = (rnd() ** (e ? 1.3 : 2.4)) * cw * 0.9, gy = (rnd() ** (e ? 2.4 : 1.3)) * ch * 0.9;
                    const prox = max(0, 1 - hypot(gx / (cw * 0.92), gy / (ch * 0.92)));
                    if (prox <= 0.03) continue;
                    tCtx.fillStyle = rgba(lineRgb, (0.16 + rnd() * 0.64) * (prox ** 1.22) * aMul);
                    dot(tCtx, gx, gy, 0.32 + (rnd() ** 2.2) * 1.12);
                }

                // 5. 视口边沿结冰寒光细棱
                for (let ax = 0; ax < 2; ax++) {
                    const len = (ax ? ch : cw) * 0.85;
                    const rg = tCtx.createLinearGradient(0, 0, ax ? 0 : len, ax ? len : 0);
                    rg.addColorStop(0, rgba(specRgb, (0.34 + 0.32 * m) * aMul));
                    rg.addColorStop(1, rgba(specRgb, 0));
                    tCtx.fillStyle = rg;
                    tCtx.fillRect(0, 0, ax ? 1.2 : len, ax ? len : 1.2);
                }
            }

            // 将四角冰霜按凝结进度由边角向外生长合成至 #frost-canvas（凝结完成后稳态零重绘）
            function renderFrostLayer(force) {
                if (!frostCtx || !frostCanvas || width <= 0 || height <= 0) return;
                const tb = round(themeMix * 12);
                if (frostNeedsBake || tb !== cachedFrostTheme) {
                    cachedFrostTheme = tb;
                    frostNeedsBake = false;
                    for (let c = 0; c < 4; c++) bakeCornerFrost(c, tb / 12);
                    force = true;
                }
                if (!force && abs(frostLevel - lastFrostComposite) < 0.008) return;
                lastFrostComposite = frostLevel;

                frostCtx.clearRect(0, 0, width, height);
                const grow = 0.58 + frostLevel * 0.42;
                frostCtx.globalAlpha = 0.56 + frostLevel * 0.44;
                for (let c = 0; c < 4; c++) {
                    const cfg = CORNERS[c], cw = frostSize[c * 2], ch = frostSize[c * 2 + 1];
                    if (cw <= 0 || ch <= 0) continue;
                    frostCtx.save();
                    frostCtx.translate(cfg[0] < 0 ? width : 0, cfg[1] < 0 ? height : 0);
                    frostCtx.scale(cfg[0] * grow, cfg[1] * grow);
                    frostCtx.drawImage(frostSprites[c][0], 0, 0, cw, ch);
                    frostCtx.restore();
                }
                frostCtx.globalAlpha = 1;
            }

            // 计算底部积雪包络：全幅自然柔和雪枕起伏 + 两侧向冰角平滑堆高
            function computeSnowCaps(w, h) {
                const mob = w <= 780, hs = min(1, h / 540);
                const midCap = (mob ? 13.5 : 19.5) * hs, edgeBoost = (mob ? 13.5 : 23.0) * hs;
                for (let i = 0; i <= SNOW_COLS; i++) {
                    const u = i / SNOW_COLS;
                    const lb = max(0, 1 - u / 0.22), rb = max(0, 1 - (1 - u) / 0.26);
                    const bank = lb * lb * (3 - 2 * lb) * 0.9 + rb * rb * (3 - 2 * rb) * 1.12;
                    const pillows = abs(sin(u * PI * 11.5 + 0.4)) * 0.26 + sin(u * 23.7 + 1.5) * 0.14 + sin(u * 47.3 + 0.8) * 0.08 + cos(u * 71.1 + 2.2) * 0.04;
                    snowCap[i] = max(5.5, (midCap + edgeBoost * bank) * (0.78 + pillows));
                }
            }

            function seedSnowBank(ratio) {
                for (let i = 0; i <= SNOW_COLS; i++) {
                    const u = i / SNOW_COLS;
                    snowFront[i] = snowCap[i] * ratio * (0.9 + 0.1 * sin(u * 31.4 + 0.9));
                    snowBack[i] = snowFront[i] * (1.16 + 0.14 * abs(sin(u * PI * 8.5 + 1.7))) + 2.2;
                }
                snowInitialized = true;
            }

            const sampleSnowHeight = x => {
                if (width <= 0) return 0;
                const f = max(0, min(SNOW_COLS, (x / width) * SNOW_COLS)), idx = f | 0;
                return snowFront[idx] + (snowFront[idx < SNOW_COLS ? idx + 1 : SNOW_COLS] - snowFront[idx]) * (f - idx);
            };

            function updatePaletteCache(mix) {
                const bucket = round(mix * 40);
                if (bucket === cachedThemeBucket && height === cachedSnowH) return;
                cachedThemeBucket = bucket;
                cachedSnowH = height;

                const m = bucket / 40;
                const cRgb = mixHex(0x7086a8, 0xe4eeff, m), gRgb = mixHex(0xa88a5c, 0xfae0a8, m);

                if (height > 0) {
                    const sg = ctx.createLinearGradient(0, height - 48, 0, height);
                    sg.addColorStop(0, rgba(mixHex(0xffffff, 0xfafdff, m), 0.98));
                    sg.addColorStop(0.52, rgba(mixHex(0xe0ecfa, 0xeaf2fb, m), 0.95));
                    sg.addColorStop(1, rgba(mixHex(0xb8d2ee, 0xc6d7ea, m), 0.92));
                    snowGrad = sg;
                    snowBackFill = rgba(mixHex(0xaccaea, 0xd8e8f8, m), 0.38 - 0.08 * m);
                    snowRimStroke = rgba(mixHex(0x749cc8, 0xffffff, m), 0.54 + 0.42 * m);
                    snowGlowStroke = rgba(mixHex(0xa2c6ee, 0xe2f0ff, m), 0.16 + 0.12 * m);
                    snowSparkRgb = mixHex(0x7ea6d4, 0xffffff, m);
                }

                const dScale = 0.72 + 0.28 * m;
                dustFillStyles[0] = rgba(cRgb, 0.22 * dScale);
                dustFillStyles[1] = rgba(cRgb, 0.52 * dScale);

                if (bokehCtx) {
                    bokehCtx.clearRect(0, 0, 64, 64);
                    fillRad(bokehCtx, 32, 32, 0, 31, cRgb, [0, 0.78 + 0.16 * m, 0.35, 0.42 + 0.14 * m, 0.72, 0.1, 1, 0], 64, 64);
                }
                if (crystalCtx) {
                    crystalCtx.clearRect(0, 0, 64, 64);
                    fillRad(crystalCtx, 32, 32, 2, 30, cRgb, [0, 0.28 + 0.12 * m, 0.6, 0.06, 1, 0], 64, 64);
                    crystalCtx.save();
                    crystalCtx.translate(32, 32);
                    crystalCtx.strokeStyle = rgba(cRgb, 0.8 + 0.18 * m);
                    crystalCtx.lineCap = 'round';
                    crystalCtx.lineWidth = 1.65;
                    for (let arm = 0; arm < 6; arm++) {
                        crystalCtx.save();
                        crystalCtx.rotate((arm * PI) / 3);
                        crystalCtx.beginPath();
                        crystalCtx.moveTo(0, 0); crystalCtx.lineTo(0, -23);
                        crystalCtx.moveTo(-4.8, -14.8); crystalCtx.lineTo(0, -10); crystalCtx.lineTo(4.8, -14.8);
                        crystalCtx.moveTo(-3.6, -20.1); crystalCtx.lineTo(0, -16.5); crystalCtx.lineTo(3.6, -20.1);
                        crystalCtx.stroke();
                        crystalCtx.restore();
                    }
                    crystalCtx.fillStyle = rgba(cRgb, 0.95);
                    dot(crystalCtx, 0, 0, 2.2);
                    crystalCtx.restore();
                }
                if (sparkleCtx) {
                    sparkleCtx.clearRect(0, 0, 48, 48);
                    fillRad(sparkleCtx, 24, 24, 0, 22, gRgb, [0, 0.72 + 0.22 * m, 0.32, 0.22, 1, 0], 48, 48);
                    sparkleCtx.fillStyle = rgba(gRgb, 0.86 + 0.12 * m);
                    sparkleCtx.beginPath();
                    sparkleCtx.moveTo(24, 4);
                    sparkleCtx.quadraticCurveTo(25.2, 22.8, 44, 24);
                    sparkleCtx.quadraticCurveTo(25.2, 25.2, 24, 44);
                    sparkleCtx.quadraticCurveTo(22.8, 25.2, 4, 24);
                    sparkleCtx.quadraticCurveTo(22.8, 22.8, 24, 4);
                    sparkleCtx.fill();
                }
            }

            function seedFlake(i, w, h, fromTop) {
                const roll = random(), kind = roll > 0.88 ? 3 : roll > 0.72 ? 2 : roll > 0.52 ? 1 : 0;
                const u = random(), depth = kind === 1 ? 0.52 + u * 0.48 : kind === 2 ? 0.42 + u * 0.54 : 0.2 + u * 0.72;
                pKind[i] = kind;
                px[i] = random() * w;
                py[i] = fromTop ? -22 - random() * 28 : random() * h;
                pWindX[i] = 0;
                pFallY[i] = (0.24 + depth * 0.96) * (kind === 1 ? 1.15 : 1);
                pz[i] = depth;
                pr[i] = kind === 1 ? 8 + depth * 18 : kind === 2 ? 8 + depth * 10 : kind === 3 ? 6 + depth * 7 : 0.7 + depth * 1.1;
                pa[i] = kind === 1 ? 0.14 + depth * 0.22 : kind === 2 ? 0.34 + depth * 0.46 : kind === 3 ? 0.4 + depth * 0.5 : 0.22 + depth * 0.46;
                pPhase[i] = random() * TAU;
            }

            function resize() {
                const nextW = innerWidth, nextH = innerHeight;
                if (nextW <= 0 || nextH <= 0) return;
                const prevW = width || nextW, prevH = height || nextH;
                width = nextW; height = nextH; dpr = min(devicePixelRatio || 1, 2);

                canvas.width = max(1, floor(width * dpr));
                canvas.height = max(1, floor(height * dpr));
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                if (frostCanvas && frostCtx) {
                    frostCanvas.width = canvas.width;
                    frostCanvas.height = canvas.height;
                    frostCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                }

                const baseRx = min(285, max(96, width * 0.22)), baseRy = min(212, max(82, height * 0.21));
                for (let c = 0; c < 4; c++) {
                    const sc = CORNERS[c][2];
                    frostSize[c * 2] = max(48, min(floor(width * 0.44), ceil(baseRx * sc)));
                    frostSize[c * 2 + 1] = max(48, min(floor(height * 0.40), ceil(baseRy * sc)));
                }
                frostNeedsBake = true;
                cachedSnowH = 0;

                if (!snowInitialized) {
                    computeSnowCaps(width, height);
                    seedSnowBank(reducedMotionQuery.matches ? 0.94 : 0.56);
                } else {
                    const prevCap = f32(SNOW_COLS + 1);
                    for (let i = 0; i <= SNOW_COLS; i++) prevCap[i] = snowCap[i] > 0 ? snowFront[i] / snowCap[i] : 0.56;
                    computeSnowCaps(width, height);
                    for (let i = 0; i <= SNOW_COLS; i++) {
                        snowFront[i] = snowCap[i] * min(1.04, max(0.32, prevCap[i]));
                        snowBack[i] = snowFront[i] * 1.18 + 2.2;
                    }
                }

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

            // 物理步进：飞雪湍流 + 落雪积厚 + 保凹凸雪枕松弛 + 冰晶渐凝 + 指针轻扬雪粉
            function step(timeSec, dtSec) {
                const targetMix = isDarkActive() ? 1 : 0;
                themeMix += (targetMix - themeMix) * min(1, dtSec * 6.5);
                if (abs(targetMix - themeMix) < 0.002) themeMix = targetMix;
                pointerStrength += ((pointerActive ? 1 : 0) - pointerStrength) * min(1, dtSec * 4.5);

                if (frostLevel < 1) frostLevel = min(1, frostLevel + dtSec * 0.03 * (1.2 - frostLevel * 0.42));

                const dtScale = dtSec * 60, windDecay = 0.958 ** dtScale;
                const globalBreeze = sin(timeSec * 0.16) * 0.18 + sin(timeSec * 0.41) * 0.06, margin = 36;

                for (let i = 0; i < count; i++) {
                    const depth = pz[i], ph = pPhase[i];
                    let x = px[i], y = py[i], wx = pWindX[i] * windDecay;
                    if (pointerStrength > 0.01) {
                        const dx = x - pointerX, dy = y - pointerY, distSq = dx * dx + dy * dy;
                        if (distSq < 22500 && distSq > 1) {
                            const dist = sqrt(distSq), fo = 1 - dist / 150;
                            wx += ((dx / dist) * 0.65 - (dy / dist) * 0.75) * fo * fo * 0.1 * pointerStrength * depth * dtScale;
                        }
                    }
                    const sway = sin(timeSec * (0.48 + (ph % 0.88)) + ph) * (0.16 + ((ph * 5) % 0.32)) * (0.45 + depth * 0.55);
                    x += (globalBreeze * depth + sway + sin(y * 0.0042 + timeSec * 0.34 + ph) * 0.12 * depth + wx) * dtScale;
                    y += pFallY[i] * dtScale;
                    if (x < -margin) x += width + margin * 2;
                    else if (x > width + margin) x -= width + margin * 2;

                    const kind = pKind[i];
                    if (kind !== 3 && y >= height - sampleSnowHeight(x) + 2) {
                        const center = round((x / width) * SNOW_COLS), amt = kind === 2 ? 2.4 : kind === 1 ? 1.8 : 1.25;
                        for (let k = -3; k <= 3; k++) {
                            const idx = center + k;
                            if (idx < 0 || idx > SNOW_COLS) continue;
                            const cap = snowCap[idx], gain = amt * SNOW_KERNEL[k + 3] * max(0.03, 1 - snowFront[idx] / cap);
                            snowFront[idx] = min(cap * 1.06, snowFront[idx] + gain);
                            snowBack[idx] = min(cap * 1.28 + 3.5, snowBack[idx] + gain * 0.78);
                        }
                        seedFlake(i, width, height, true);
                    } else if (y > height + margin) {
                        seedFlake(i, width, height, true);
                    } else {
                        px[i] = x; py[i] = y; pWindX[i] = wx;
                    }
                }

                // 限坡度安息角原地松弛：消除尖刺同时保留自然起伏的雪枕轮廓
                const ambientGrow = dtSec * 0.22, relax = min(0.14, dtSec * 2.2), backMix = min(0.12, dtSec * 1.4);
                for (let i = 0; i <= SNOW_COLS; i++) {
                    const avg = ((i > 0 ? snowFront[i - 1] : snowFront[0]) + (i < SNOW_COLS ? snowFront[i + 1] : snowFront[SNOW_COLS])) * 0.5;
                    let h = snowFront[i], diff = h - avg;
                    if (abs(diff) > 1.35) h -= diff * relax;
                    const cap = snowCap[i];
                    h += h < cap ? ambientGrow * (1 - h / cap) : (cap - h) * min(0.08, dtSec * 0.4);
                    snowFront[i] = h;
                    snowBack[i] += (h * (1.16 + 0.14 * abs(sin((i / SNOW_COLS) * PI * 8.5 + 1.7))) + 2.2 - snowBack[i]) * backMix;
                }

                // 指针贴近雪面移动时轻扬细雪并微刷雪脊
                if (pointerActive && prevPointerX > -9000) {
                    const mvx = pointerX - prevPointerX, mvy = pointerY - prevPointerY;
                    const speed = hypot(mvx, mvy), surfY = height - sampleSnowHeight(pointerX);
                    if (speed > 2.2 && pointerY >= surfY - 46 && pointerY <= height + 10) {
                        const puffs = min(3, 1 + ((speed / 12) | 0)), dvx = max(-2.6, min(2.6, mvx * 0.14));
                        for (let p = 0; p < puffs; p++) {
                            const idx = puffCursor;
                            puffCursor = (puffCursor + 1) % PUFF_MAX;
                            puffX[idx] = pointerX + (random() - 0.5) * 10;
                            puffY[idx] = surfY - random() * 3;
                            puffVx[idx] = dvx + (random() - 0.5) * 1.2;
                            puffVy[idx] = min(0, mvy * 0.06) - (0.7 + random() * 1.6);
                            puffR[idx] = 1 + random() * 1.9;
                            puffLife[idx] = 0.5 + random() * 0.45;
                        }
                        const cIdx = round((pointerX / width) * SNOW_COLS);
                        for (let k = -2; k <= 2; k++) {
                            const bi = cIdx + k;
                            if (bi >= 0 && bi <= SNOW_COLS) snowFront[bi] = max(snowCap[bi] * 0.3, snowFront[bi] - (0.42 - abs(k) * 0.12));
                        }
                    }
                }
                prevPointerX = pointerActive ? pointerX : -9999;
                prevPointerY = pointerActive ? pointerY : -9999;

                const puffDecay = 0.94 ** dtScale;
                for (let i = 0; i < PUFF_MAX; i++) {
                    if (puffLife[i] <= 0) continue;
                    puffLife[i] -= dtSec;
                    puffVx[i] = puffVx[i] * puffDecay + globalBreeze * 0.06 * dtScale;
                    puffVy[i] += 0.045 * dtScale;
                    puffX[i] += puffVx[i] * dtScale;
                    puffY[i] += puffVy[i] * dtScale;
                }
            }

            function traceSnow(arr, close) {
                const colW = width / SNOW_COLS;
                ctx.beginPath();
                if (close) { ctx.moveTo(0, height); ctx.lineTo(0, height - arr[0]); }
                else ctx.moveTo(0, height - arr[0]);
                for (let i = 1; i < SNOW_COLS; i++) {
                    ctx.quadraticCurveTo(i * colW, height - arr[i], (i + 0.5) * colW, height - (arr[i] + arr[i + 1]) * 0.5);
                }
                ctx.lineTo(width, height - arr[SNOW_COLS]);
                if (close) { ctx.lineTo(width, height); ctx.closePath(); }
            }

            function render(timeSec) {
                if (width <= 0 || height <= 0) return;
                updatePaletteCache(themeMix);
                ctx.clearRect(0, 0, width, height);

                bucketHead[0] = bucketHead[1] = -1;
                for (let i = 0; i < count; i++) {
                    if (pKind[i] !== 0) continue;
                    const lvl = pa[i] * (0.78 + 0.22 * sin(timeSec * 1.1 + pPhase[i])) < 0.36 ? 0 : 1;
                    bucketNext[i] = bucketHead[lvl];
                    bucketHead[lvl] = i;
                }
                for (let level = 0; level < 2; level++) {
                    let idx = bucketHead[level];
                    if (idx === -1) continue;
                    ctx.fillStyle = dustFillStyles[level];
                    ctx.beginPath();
                    while (idx !== -1) {
                        const x = px[idx], y = py[idx], r = pr[idx];
                        ctx.moveTo(x + r, y);
                        ctx.arc(x, y, r, 0, TAU);
                        idx = bucketNext[idx];
                    }
                    ctx.fill();
                }

                for (let i = 0; i < count; i++) {
                    const kind = pKind[i];
                    if (kind === 0) continue;
                    const x = px[i], y = py[i], size = pr[i];
                    if (kind === 1) {
                        ctx.globalAlpha = pa[i];
                        ctx.drawImage(bokehSprite, x - size * 0.5, y - size * 0.5, size, size);
                    } else if (kind === 2) {
                        ctx.save();
                        ctx.globalAlpha = pa[i] * (0.84 + 0.16 * sin(timeSec * 0.9 + pPhase[i]));
                        ctx.translate(x, y);
                        ctx.rotate(pPhase[i] + timeSec * (i & 1 ? 0.52 : -0.52) * (0.4 + pz[i] * 0.6));
                        ctx.drawImage(crystalSprite, -size * 0.5, -size * 0.5, size, size);
                        ctx.restore();
                    } else {
                        const pulse = 0.5 + 0.5 * sin(timeSec * 2.1 + pPhase[i]);
                        ctx.globalAlpha = pa[i] * (0.25 + 0.75 * pulse * pulse * pulse);
                        const s = size * (0.85 + 0.3 * pulse);
                        ctx.drawImage(sparkleSprite, x - s * 0.5, y - s * 0.5, s, s);
                    }
                }
                ctx.globalAlpha = 1;

                // 底部双层柔和积雪丘 + 雪脊微光
                traceSnow(snowBack, true);
                ctx.fillStyle = snowBackFill;
                ctx.fill();
                traceSnow(snowFront, true);
                if (snowGrad) { ctx.fillStyle = snowGrad; ctx.fill(); }
                traceSnow(snowFront, false);
                ctx.lineCap = 'round';
                ctx.lineWidth = 3.6;
                ctx.strokeStyle = snowGlowStroke;
                ctx.stroke();
                ctx.lineWidth = 1.25;
                ctx.strokeStyle = snowRimStroke;
                ctx.stroke();

                // 雪面微晶闪烁与指针扬雪
                for (let i = 0; i < 20; i++) {
                    const gx = (((i + 0.5) / 20) * 0.94 + 0.03 + sin(i * 7.3) * 0.014) * width;
                    const sh = sampleSnowHeight(gx), pulse = 0.5 + 0.5 * sin(timeSec * 1.45 + i * 1.93);
                    const ga = (0.08 + 0.42 * pulse * pulse * pulse) * (0.65 + 0.35 * themeMix);
                    if (ga < 0.1) continue;
                    ctx.fillStyle = rgba(snowSparkRgb, ga);
                    dot(ctx, gx, height - sh + min(sh * 0.55, 2.2 + ((i * 37) % 10) * 0.5), 0.75 + pulse * 0.6);
                }
                for (let i = 0; i < PUFF_MAX; i++) {
                    const life = puffLife[i];
                    if (life <= 0) continue;
                    const t = min(1, life / 0.85);
                    ctx.fillStyle = rgba(snowSparkRgb, t * t * (0.62 + 0.28 * themeMix));
                    dot(ctx, puffX[i], puffY[i], puffR[i] * (0.5 + 0.5 * t));
                }

                renderFrostLayer(false);
            }

            let rafId = 0, lastTimestamp = 0;
            function frame(now) {
                if (!lastTimestamp) lastTimestamp = now;
                const dtSec = min(0.05, max(0.001, (now - lastTimestamp) / 1000));
                lastTimestamp = now;
                const timeSec = now / 1000;
                step(timeSec, dtSec);
                render(timeSec);
                rafId = requestAnimationFrame(frame);
            }
            const startLoop = () => { if (!reducedMotionQuery.matches && !doc.hidden && !rafId) { lastTimestamp = 0; rafId = requestAnimationFrame(frame); } };
            const stopLoop = () => { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } };
            const renderStatic = () => { render(0); renderFrostLayer(true); };
            const syncReducedMotionTheme = () => { if (reducedMotionQuery.matches) { themeMix = isDarkActive() ? 1 : 0; frostLevel = 1; renderStatic(); } };
            const clearPointer = () => { pointerActive = false; prevPointerX = -9999; };

            on(window, 'pointermove', e => { pointerX = e.clientX; pointerY = e.clientY; pointerActive = true; }, { passive: true });
            on(htmlEl, 'pointerleave', clearPointer, { passive: true });
            on(window, 'pointercancel', clearPointer, { passive: true });
            on(window, 'pointerup', e => { if (e.pointerType !== 'mouse') clearPointer(); }, { passive: true });
            on(window, 'blur', clearPointer);
            on(window, 'resize', () => { resize(); if (reducedMotionQuery.matches) render(0); renderFrostLayer(true); }, { passive: true });
            on(doc, 'visibilitychange', () => { if (doc.hidden) stopLoop(); else if (reducedMotionQuery.matches) renderStatic(); else startLoop(); });
            on(reducedMotionQuery, 'change', () => { if (reducedMotionQuery.matches) { stopLoop(); seedSnowBank(0.94); syncReducedMotionTheme(); } else startLoop(); });
            on(darkMediaQuery, 'change', syncReducedMotionTheme);
            if (themeToggleBtn) on(themeToggleBtn, 'click', syncReducedMotionTheme);

            resize();
            if (reducedMotionQuery.matches) renderStatic();
            else { renderFrostLayer(true); startLoop(); }
        })();
    `;

function escapeHtml(text: string): string {
  return Bun.escapeHTML(text);
}

const SCRIPT_SENTINEL = "globalThis.__BLANK_MOTTOS__";

async function compileStaticAssets(): Promise<{
  styleText: string;
  styleHash: string;
  scriptPrefix: string;
  scriptSuffix: string;
}> {
  const [cssOut, jsOut] = await Promise.all([
    Bun.build({
      entrypoints: ["/style.css"],
      files: { "/style.css": RAW_STYLE_CONTENT },
      minify: true,
    }),
    Bun.build({
      entrypoints: ["/client.js"],
      files: { "/client.js": `((MOTTOS)=>{${SCRIPT_BODY}})(${SCRIPT_SENTINEL});` },
      minify: true,
      target: "browser",
    }),
  ]);

  if (!cssOut.success || !cssOut.outputs[0]) {
    throw new Error("内联 CSS 压缩失败");
  }
  if (!jsOut.success || !jsOut.outputs[0]) {
    throw new Error("内联 JS 压缩混淆失败");
  }

  const styleText = (await cssOut.outputs[0].text()).trim();
  const styleHash = new Bun.CryptoHasher("sha256").update(styleText).digest("base64");
  const bundledJs = (await jsOut.outputs[0].text()).trim();
  const sentinelIdx = bundledJs.indexOf(SCRIPT_SENTINEL);
  if (sentinelIdx === -1) {
    throw new Error("内联 JS 压缩后缺失 MOTTOS 注入点");
  }

  return {
    styleText,
    styleHash,
    scriptPrefix: bundledJs.slice(0, sentinelIdx),
    scriptSuffix: bundledJs.slice(sentinelIdx + SCRIPT_SENTINEL.length),
  };
}

// 启动期一次性完成 CSS/JS 压缩混淆与样式摘要，运行期保持零额外构建开销
const COMPILED_ASSETS = await compileStaticAssets();

/**
 * 生成空白占位页 HTML 及其严格 CSP 所需的内联样式、脚本 SHA-256 摘要。
 */
export function buildBlankPage(
  year: number = new Date().getFullYear(),
  mottos: readonly string[] = SITE_MOTTOS,
): BlankPageArtifact {
  const activeMottos = mottos.length > 0 ? mottos : SITE_MOTTOS;
  const serializedMottos = JSON.stringify(activeMottos).replace(/</g, "\\u003c");
  const scriptContent = `${COMPILED_ASSETS.scriptPrefix}${serializedMottos}${COMPILED_ASSETS.scriptSuffix}`;
  const fallbackMotto = escapeHtml(activeMottos[0] ?? "");

  const styleHash = COMPILED_ASSETS.styleHash;
  const scriptHash = new Bun.CryptoHasher("sha256").update(scriptContent).digest("base64");

  const html =
    `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` +
    `<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">` +
    `<meta name="theme-color" content="#1a1a1a" media="(prefers-color-scheme: dark)">` +
    `<title>iYoWei</title><style>${COMPILED_ASSETS.styleText}</style></head>` +
    `<body><canvas id="ambient-canvas" class="ambient-canvas" aria-hidden="true"></canvas>` +
    `<canvas id="frost-canvas" class="frost-canvas" aria-hidden="true"></canvas>` +
    `<button type="button" class="theme-toggle" id="theme-toggle" aria-label="切换主题" title="切换主题"><span id="theme-icon">🌙</span></button>` +
    `<div class="footer"><span class="footer-meta">` +
    `<a href="https://beian.miit.gov.cn" target="_blank" rel="noopener noreferrer">苏ICP备2025206024号</a>` +
    `<span class="footer-sep" aria-hidden="true">｜</span>` +
    `<a class="badge-link" href="https://http3.wcode.net/?q=qipao.world" target="_blank" rel="noopener noreferrer" aria-label="本站支持 HTTP/3">` +
    `<svg class="http3-badge" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 129 20" width="96.75" height="15" aria-hidden="true">` +
    `<linearGradient id="http3-badge-grad" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>` +
    `<mask id="http3-badge-mask"><rect width="129" height="20" rx="3" fill="#fff"/></mask>` +
    `<g mask="url(#http3-badge-mask)"><rect width="38" height="20" fill="#555"/><rect x="38" width="91" height="20" fill="#44cc11"/><rect width="129" height="20" fill="url(#http3-badge-grad)"/></g>` +
    `<g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">` +
    `<text x="20" y="15" fill="#010101" fill-opacity=".3">HTTP</text><text x="20" y="14">HTTP</text>` +
    `<text x="82.5" y="15" fill="#010101" fill-opacity=".3">本站支持HTTP/3</text><text x="82.5" y="14">本站支持HTTP/3</text>` +
    `</g></svg></a></span>` +
    `<span class="footer-copy"><span class="footer-owner">© <span id="copyright-year">${year}</span> iYoWei<span class="footer-dot">。</span></span>` +
    `<span id="site-motto">${fallbackMotto}</span></span></div><script>${scriptContent}</script></body></html>`;

  return { html, styleHash, scriptHash };
}
