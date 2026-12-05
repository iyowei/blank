// 样式定义模块：整合 normalize.css、亮/暗主题变量、iOS PWA 独立模式安全区与零闪烁过渡规则
import { NORMALIZE_CSS } from "./normalize.ts";

export const RAW_STYLE_CONTENT = `
${NORMALIZE_CSS}
        :root {
            color-scheme: light dark;
            --sat: env(safe-area-inset-top, 0px);
            --sab: env(safe-area-inset-bottom, 0px);
            --bg: #fff;
            --fg: #333;
            --mt: #6b7687;
            --cb: rgba(250, 252, 255, .74);
            --ct: #222a36;
            --bd: rgba(114, 152, 196, .28);
            --bd2: rgba(94, 138, 188, .44);
            --sh: rgba(76, 112, 156, .15);
            --in: rgba(255, 255, 255, .88);
            --gl: rgba(255, 255, 255, .72);
            --pb: rgba(114, 152, 196, .1);
            --ph: rgba(114, 152, 196, .18);
            --tb: #1e2633;
            --tf: #f4f8ff;
            --ts: rgba(30, 38, 51, .22);
        }

        @media (prefers-color-scheme: dark) {
            :root:not([data-theme]) {
                color-scheme: dark;
                --bg: #1a1a1a;
                --fg: #e0e0e0;
                --mt: #939aa6;
                --cb: rgba(18, 20, 25, .78);
                --ct: #d7dde8;
                --bd: rgba(255, 255, 255, .13);
                --bd2: rgba(206, 230, 255, .24);
                --sh: rgba(0, 0, 0, .48);
                --in: rgba(255, 255, 255, .09);
                --gl: rgba(188, 220, 255, .12);
                --pb: rgba(255, 255, 255, .06);
                --ph: rgba(255, 255, 255, .12);
                --tb: #f1f5fc;
                --tf: #151820;
                --ts: rgba(220, 236, 255, .22);
            }
        }

        [data-theme="dark"] {
            color-scheme: dark;
            --bg: #1a1a1a;
            --fg: #e0e0e0;
            --mt: #939aa6;
            --cb: rgba(18, 20, 25, .78);
            --ct: #d7dde8;
            --bd: rgba(255, 255, 255, .13);
            --bd2: rgba(206, 230, 255, .24);
            --sh: rgba(0, 0, 0, .48);
            --in: rgba(255, 255, 255, .09);
            --gl: rgba(188, 220, 255, .12);
            --pb: rgba(255, 255, 255, .06);
            --ph: rgba(255, 255, 255, .12);
            --tb: #f1f5fc;
            --tf: #151820;
            --ts: rgba(220, 236, 255, .22);
        }

        [data-theme="light"] {
            color-scheme: light;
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
            touch-action: none;
            -webkit-text-size-adjust: 100%;
            background: var(--bg);
        }

        /* iOS 桌面独立应用模式（PWA standalone）：head 同步标记 data-pwa="1" 与媒体查询双重命中，冷启动未落稳前将画布与底部卡片一并隐藏，待 59pt 灵动岛视口与安全区稳定后原地同步淡入 */
        [data-pwa="1"],
        [data-pwa="1"] body {
            height: 100%;
        }

        [data-pwa="1"]:not([data-ready="1"]) .footer,
        [data-pwa="1"]:not([data-ready="1"]) canvas {
            opacity: 0;
        }

        [data-pwa="1"][data-ready="1"] .footer,
        [data-pwa="1"][data-ready="1"] canvas {
            opacity: 1;
            transition: opacity .24s ease-out;
        }

        @media (display-mode: standalone) {
            html,
            body {
                height: 100%;
            }
            html:not([data-ready="1"]) .footer,
            html:not([data-ready="1"]) canvas {
                opacity: 0;
            }
            [data-ready="1"] .footer,
            [data-ready="1"] canvas {
                opacity: 1;
                transition: opacity .24s ease-out;
            }
        }

        /* 仅在首屏绘制就绪后开启主题平滑过渡，彻底杜绝首屏切换闪烁 */
        [data-ready="1"],
        [data-ready="1"] body {
            transition: background-color .3s, color .3s;
        }

        body {
            position: relative;
            display: flex;
            flex-direction: column;
            color: var(--fg);
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            user-select: none;
            -webkit-user-select: none;
        }

        .ambient-canvas,
        .front-canvas,
        .frost-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
        }

        /* 首绘前隐藏前景与桌面裙边画布，零合成层与 mask-image 开销，WebGL2 接管同帧显现 */
        .front-canvas,
        .frost-canvas {
            display: none;
        }

        [data-gl="1"] .front-canvas,
        [data-gl="1"] .frost-canvas {
            display: block;
        }

        .front-canvas {
            -webkit-mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px);
            mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px);
        }

        .ambient-canvas {
            z-index: 0;
        }

        .front-canvas {
            z-index: 2;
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

        button,
        a {
            touch-action: manipulation;
        }

        .footer {
            position: relative;
            z-index: 1;
            margin-top: auto;
            width: 100%;
            box-sizing: border-box;
            padding: 16px max(16px, env(safe-area-inset-right, 0px)) max(22px, calc(env(safe-area-inset-bottom, 0px) + 12px)) max(16px, env(safe-area-inset-left, 0px));
            display: flex;
            justify-content: center;
            pointer-events: none;
        }

        .footer-card {
            position: relative;
            width: min(100%, 700px);
            box-sizing: border-box;
            border-radius: 22px;
            overflow: hidden;
            isolation: isolate;
            pointer-events: auto;
            background: var(--cb);
            border: 1px solid var(--bd);
            box-shadow: 0 14px 36px var(--sh), inset 0 1px 0 var(--in);
        }

        /* 无 WebGL2 降级环境启用 CSS backdrop-filter 兜底毛玻璃；WebGL2 环境免除首帧全屏高斯模糊带宽浪费 */
        [data-gl="0"] .footer-card {
            backdrop-filter: blur(18px) saturate(1.25);
            -webkit-backdrop-filter: blur(18px) saturate(1.25);
        }

        @media (max-width: 780px) {
            .front-canvas {
                -webkit-mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px, #000 calc(100% - 44px), rgba(0, 0, 0, .35) calc(100% - 14px), transparent 100%);
                mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px, #000 calc(100% - 44px), rgba(0, 0, 0, .35) calc(100% - 14px), transparent 100%);
            }
            .footer {
                padding: 14px max(14px, env(safe-area-inset-right, 0px)) max(26px, calc(env(safe-area-inset-bottom, 0px) + 16px)) max(14px, env(safe-area-inset-left, 0px));
            }
            [data-pwa="1"] .footer {
                padding-bottom: max(50px, calc(env(safe-area-inset-bottom, 34px) + 16px));
            }
            .footer-card {
                box-shadow: 0 6px 18px var(--sh), inset 0 1px 0 var(--in);
            }
        }

        /* iOS PWA 独立模式首帧预留 50px（34px Home 指示条 + 16px），杜绝 env(safe-area-inset-bottom) 异步解析引起卡片向上滑入 */
        @media (display-mode: standalone) and (max-width: 780px) {
            .footer {
                padding-bottom: max(50px, calc(env(safe-area-inset-bottom, 34px) + 16px));
            }
        }

        [data-ready="1"] .footer-card {
            transition: background-color .35s, border-color .6s, box-shadow .6s;
        }

        [data-snow="deep"] .footer-card {
            border-color: var(--bd2);
            box-shadow: 0 14px 36px var(--sh), 0 0 24px var(--gl), inset 0 1px 0 var(--in);
        }

        /* WebGL2 接管卡片 GPU 毛玻璃、Wasm DLA 冰晶折射与底边无裁切投影，免除耗电 CSS backdrop-filter */
        [data-gl="1"] .footer-card {
            background: transparent;
            border-color: transparent;
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
        }

        .card-body {
            position: relative;
            z-index: 1;
            padding: 18px 16px 14px 22px;
            display: flex;
            flex-direction: column;
            gap: 16px;
        }

        .card-motto {
            margin: 0;
            padding-right: 6px;
            font-size: 15px;
            line-height: 1.55;
            letter-spacing: .01em;
            color: var(--ct);
            text-align: left;
        }

        .card-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        }

        .card-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 3px 7px;
            min-width: 0;
            font-size: 12.5px;
            line-height: 1.35;
            color: var(--mt);
        }

        .card-meta a {
            color: inherit;
            text-decoration: none;
            transition: color .25s;
        }

        .card-meta a:hover {
            color: var(--ct);
            text-decoration: underline;
            text-underline-offset: 3px;
        }

        .footer-sep {
            opacity: .55;
            line-height: 1;
        }

        .card-actions {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            flex-shrink: 0;
        }

        .http3-pill,
        .update-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 30px;
            padding: 0 11px;
            border-radius: 999px;
            background: var(--pb);
            border: 1px solid var(--bd);
            color: var(--ct);
            font-family: inherit;
            font-size: 12px;
            font-weight: 500;
            letter-spacing: .02em;
            line-height: 1;
            text-decoration: none;
            white-space: nowrap;
            transition: background-color .25s, border-color .25s;
        }

        .update-pill {
            cursor: pointer;
            appearance: none;
            -webkit-appearance: none;
            touch-action: manipulation;
        }

        .update-pill[hidden] {
            display: none;
        }

        .http3-pill:hover,
        .update-pill:hover {
            background: var(--ph);
            border-color: var(--bd2);
        }

        .http3-dot,
        .update-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            flex-shrink: 0;
        }

        .http3-dot {
            background: #22c55e;
            box-shadow: 0 0 8px rgba(34, 197, 94, .65);
        }

        .update-dot {
            background: #38bdf8;
            box-shadow: 0 0 8px rgba(56, 189, 248, .75);
        }

        .theme-toggle {
            position: relative;
            flex-shrink: 0;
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
            background: var(--tb);
            border: 0;
            border-radius: 50%;
            width: 34px;
            height: 34px;
            padding: 0;
            color: var(--tf);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 10px var(--ts);
            transition: background-color .25s, color .25s, transform .2s, filter .2s;
        }

        .theme-toggle:hover {
            filter: brightness(1.08);
            transform: translateZ(0) scale(1.05);
        }

        .theme-toggle:active {
            transform: translateZ(0) scale(.95);
        }

        .theme-toggle svg {
            width: 16px;
            height: 16px;
        }

        .icon-moon {
            display: block;
        }

        .icon-sun {
            display: none;
        }

        @media (prefers-color-scheme: dark) {
            :root:not([data-theme]) .icon-sun {
                display: block;
            }
            :root:not([data-theme]) .icon-moon {
                display: none;
            }
        }

        [data-theme="dark"] .icon-sun {
            display: block;
        }

        [data-theme="dark"] .icon-moon {
            display: none;
        }

        /* 严禁将 Firefox 专属 :-moz-focusring 混入标准伪类列表，否则 Chrome/Safari 会丢弃整条规则 */
        .theme-toggle:active,
        .theme-toggle:focus,
        .theme-toggle:focus-visible,
        .theme-toggle:focus-within {
            outline: 0;
            outline-style: none;
            -webkit-tap-highlight-color: transparent;
        }

        .theme-toggle:-moz-focusring {
            outline: none;
        }

        .theme-toggle::-moz-focus-inner {
            border: 0;
            padding: 0;
        }

        @media (max-width: 560px) {
            .footer-card {
                border-radius: 20px;
            }
            .card-body {
                padding: 14px 12px 12px 16px;
                gap: 12px;
            }
            .card-motto {
                font-size: 13.5px;
            }
            .card-bar {
                align-items: flex-end;
                gap: 8px;
            }
            .card-meta {
                flex-direction: column;
                align-items: flex-start;
                font-size: 11.5px;
            }
            .footer-sep {
                display: none;
            }
            .http3-pill,
            .update-pill {
                height: 28px;
                padding: 0 9px;
                font-size: 11px;
            }
            .theme-toggle {
                width: 32px;
                height: 32px;
            }
        }
`;
