// 样式定义模块：整合 normalize.css、亮/暗主题变量、iOS PWA 独立模式安全区与零闪烁过渡规则
import { NORMALIZE_CSS } from "./normalize.ts";

export const RAW_STYLE_CONTENT = `
${NORMALIZE_CSS}
        :root {
            color-scheme: light dark;
            --sat: env(safe-area-inset-top, 0px);
            --sab: env(safe-area-inset-bottom, 0px);
            --bg: #fff;
            --bg0: #fff;
            --mt: rgba(54, 68, 88, .62);
            --cb: rgba(250, 252, 255, .74);
            --ct: rgba(22, 28, 38, .90);
            --bd: rgba(114, 152, 196, .28);
            --div: rgba(114, 152, 196, .16);
            --sh: rgba(76, 112, 156, .15);
            --in: rgba(255, 255, 255, .88);
            --pb: rgba(15, 23, 42, .055);
            --ph: rgba(15, 23, 42, .10);
            --ub: rgba(0, 122, 255, .11);
            --uc: #007aff;
        }

        @media (prefers-color-scheme: dark) {
            :root:not([data-theme]) {
                color-scheme: dark;
                --bg: #1a1a1a;
                --bg0: #000;
                --mt: rgba(235, 235, 245, .52);
                --cb: rgba(18, 20, 25, .78);
                --ct: rgba(255, 255, 255, .92);
                --bd: rgba(255, 255, 255, .13);
                --div: rgba(255, 255, 255, .075);
                --sh: rgba(0, 0, 0, .48);
                --in: rgba(255, 255, 255, .09);
                --pb: rgba(255, 255, 255, .08);
                --ph: rgba(255, 255, 255, .14);
                --ub: rgba(10, 132, 255, .20);
                --uc: #64d2ff;
            }
        }

        [data-theme="dark"] {
            color-scheme: dark;
            --bg: #1a1a1a;
            --bg0: #000;
            --mt: rgba(235, 235, 245, .52);
            --cb: rgba(18, 20, 25, .78);
            --ct: rgba(255, 255, 255, .92);
            --bd: rgba(255, 255, 255, .13);
            --div: rgba(255, 255, 255, .075);
            --sh: rgba(0, 0, 0, .48);
            --in: rgba(255, 255, 255, .09);
            --pb: rgba(255, 255, 255, .08);
            --ph: rgba(255, 255, 255, .14);
            --ub: rgba(10, 132, 255, .20);
            --uc: #64d2ff;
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

        /* iOS 桌面独立应用模式（PWA standalone）：暗色冷启动先以 --bg0（#000）承接原生启动黑屏防跳闪，并隐藏画布、题签与按钮，落稳后 480ms 呼吸渐入 --bg（#1a1a1a）与画面 */
        [data-pwa="1"],
        [data-pwa="1"] body {
            height: 100%;
        }

        [data-pwa="1"]:not([data-ready="1"]),
        [data-pwa="1"]:not([data-ready="1"]) body {
            background: var(--bg0);
        }

        [data-pwa="1"]:not([data-ready="1"]) .footer,
        [data-pwa="1"]:not([data-ready="1"]) canvas {
            opacity: 0;
        }

        [data-pwa="1"][data-ready="1"] .footer,
        [data-pwa="1"][data-ready="1"] canvas {
            opacity: 1;
            transition: opacity .42s ease-out;
        }

        @media (display-mode: standalone) {
            html,
            body {
                height: 100%;
            }
        }

        /* 仅在首屏绘制就绪后开启主题平滑过渡，彻底杜绝首屏切换闪烁；PWA 下拉长背景渐入节奏匹配黑屏融出 */
        [data-ready="1"],
        [data-ready="1"] body {
            transition: background-color .48s ease-out, color .3s;
        }

        body {
            position: relative;
            display: flex;
            flex-direction: column;
            color: var(--ct);
            font-family: -apple-system, BlinkMacSystemFont, sans-serif;
            -webkit-font-smoothing: antialiased;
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
            width: min(100%, 540px);
            box-sizing: border-box;
            border-radius: 24px;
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

        @media (max-width: 1024px), (hover: none), (pointer: coarse) {
            .front-canvas {
                -webkit-mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px, #000 calc(100% - 44px), rgba(0, 0, 0, .35) calc(100% - 14px), transparent 100%);
                mask-image: linear-gradient(to bottom, transparent 0px, rgba(0, 0, 0, .35) 20px, #000 56px, #000 calc(100% - 44px), rgba(0, 0, 0, .35) calc(100% - 14px), transparent 100%);
            }
            .footer {
                padding: 14px max(16px, env(safe-area-inset-right, 0px)) max(26px, calc(env(safe-area-inset-bottom, 0px) + 16px)) max(16px, env(safe-area-inset-left, 0px));
            }
            [data-pwa="1"] .footer {
                padding-bottom: max(50px, calc(env(safe-area-inset-bottom, 34px) + 16px));
            }
            .footer-card {
                box-shadow: 0 6px 18px var(--sh), inset 0 1px 0 var(--in);
            }
        }

        @media (display-mode: standalone) and (max-width: 1024px),
            (display-mode: standalone) and (hover: none),
            (display-mode: standalone) and (pointer: coarse) {
            .footer {
                padding-bottom: max(50px, calc(env(safe-area-inset-bottom, 34px) + 16px));
            }
        }

        [data-ready="1"] .footer-card {
            transition: background-color .35s, border-color .6s, box-shadow .6s;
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
            padding: 20px 22px 16px;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        .card-head {
            display: flex;
            align-items: flex-start;
            gap: 8px;
        }

        .card-motto {
            margin: 0 auto 0 0;
            padding-right: 8px;
            font-size: 15.5px;
            font-weight: 500;
            line-height: 1.55;
            letter-spacing: .01em;
            text-wrap: balance;
            color: var(--ct);
        }

        .card-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding-top: 12px;
            border-top: 1px solid var(--div);
        }

        .card-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 2px 7px;
            min-width: 0;
            font-size: 11.5px;
            line-height: 1.45;
            color: var(--mt);
        }

        .card-meta a {
            color: inherit;
            text-decoration: none;
            transition: color .2s;
        }

        .card-meta a:hover {
            color: var(--ct);
            text-decoration: underline;
            text-underline-offset: 3px;
        }

        .footer-sep {
            opacity: .45;
            line-height: 1;
        }

        .card-actions {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            flex-shrink: 0;
        }

        .http3-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 24px;
            color: var(--mt);
            font-size: 11.5px;
            font-weight: 500;
            letter-spacing: .02em;
            line-height: 1;
            text-decoration: none;
            white-space: nowrap;
            transition: color .2s;
        }

        .http3-pill:hover {
            color: var(--ct);
        }

        .update-pill {
            box-sizing: border-box;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 24px;
            padding: 0 10px;
            border-radius: 999px;
            background: var(--ub);
            border: 0;
            color: var(--uc);
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 500;
            letter-spacing: .01em;
            line-height: 1;
            white-space: nowrap;
            cursor: pointer;
            appearance: none;
            -webkit-appearance: none;
            touch-action: manipulation;
            transition: filter .2s, transform .2s;
        }

        .theme-toggle[hidden],
        .update-pill[hidden] {
            display: none;
        }

        .update-pill:hover {
            filter: brightness(1.12);
        }

        .update-pill:active {
            transform: scale(.96);
        }

        .http3-dot,
        .update-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            flex-shrink: 0;
        }

        .http3-dot {
            background: #30d158;
            box-shadow: 0 0 6px rgba(48, 209, 88, .55);
        }

        .update-dot {
            width: 5px;
            height: 5px;
            background: currentColor;
        }

        .theme-toggle {
            position: relative;
            flex-shrink: 0;
            box-sizing: border-box;
            appearance: none;
            -webkit-appearance: none;
            touch-action: manipulation;
            outline: 0;
            outline-style: none;
            overflow: hidden;
            clip-path: circle(50%);
            isolation: isolate;
            transform: translateZ(0);
            background: var(--pb);
            border: 0;
            border-radius: 50%;
            width: 32px;
            height: 32px;
            margin-top: -3px;
            padding: 0;
            color: var(--ct);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: background-color .2s, transform .2s, opacity .22s;
        }

        .theme-toggle:disabled {
            opacity: 0;
            transform: translateZ(0) scale(.84);
            pointer-events: none;
        }

        .theme-toggle:hover {
            background: var(--ph);
            transform: translateZ(0) scale(1.05);
        }

        .theme-toggle:active {
            transform: translateZ(0) scale(.94);
        }

        .theme-toggle svg {
            width: 15px;
            height: 15px;
            fill: none;
            stroke: currentColor;
            stroke-width: 1.8;
            stroke-linecap: round;
            stroke-linejoin: round;
            opacity: .86;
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
                border-radius: 26px;
            }
            .card-body {
                padding: 18px 20px 15px;
                gap: 12px;
            }
            .card-motto {
                padding-right: 4px;
                font-size: 14.5px;
            }
            .card-bar {
                align-items: flex-end;
                padding-top: 11px;
            }
            .card-meta {
                flex-direction: column;
                align-items: flex-start;
                gap: 1px;
                font-size: 11px;
            }
            .footer-sep {
                display: none;
            }
            .theme-toggle {
                width: 30px;
                height: 30px;
                margin-top: -2px;
            }
        }
`;
