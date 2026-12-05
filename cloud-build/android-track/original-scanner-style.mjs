export const originalScannerStyles = `
.ct-original-scan:not([open]){display:none}
.ct-original-scan[open]{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:0;background:#000;color:#fff;display:flex;flex-direction:column}
.ct-original-scan::backdrop{background:#000}
.ct-original-scan .os-top,.ct-original-scan .os-bottom{background:#071a21;padding:10px 13px;display:flex;justify-content:space-between;align-items:center;gap:10px}
.ct-original-scan .os-top{padding-top:calc(10px + var(--zs-safe-top, env(safe-area-inset-top)))}
.ct-original-scan .os-top small{display:block;margin-top:4px;color:#c4d6db}
.ct-original-scan .os-bottom{padding-bottom:calc(10px + var(--zs-safe-bottom, env(safe-area-inset-bottom)))}
.ct-original-scan button{min-height:44px;padding:8px 14px;border-radius:8px;border:1px solid #54717b;background:#102d36;color:#fff;font:inherit}
.ct-original-scan button:disabled{opacity:.6}
.ct-original-scan .os-stage{position:relative;flex:1;min-height:0;display:flex;justify-content:center;align-items:center;overflow:hidden}
.ct-original-scan video{width:auto;height:auto;max-width:100%;max-height:100%;object-fit:contain}
.ct-original-scan .os-frame{position:absolute;border:2px solid #1dc8aa;border-radius:16px;box-shadow:0 0 0 9999px #0009;pointer-events:none}
.ct-original-scan .os-frame.hit{border-color:#50ebcb}
.ct-original-scan .os-frame i{position:absolute;left:3%;right:3%;height:2px;top:12%;background:linear-gradient(90deg,transparent,#50ebcb,transparent);animation:ct-original-scanline 1.6s linear infinite}
.ct-original-scan .os-status{position:absolute;left:12px;right:12px;bottom:12px;padding:12px;border-radius:14px;background:#041116e0;color:#fff;text-align:center}
@keyframes ct-original-scanline{0%,100%{top:10%}50%{top:88%}}
@media(prefers-reduced-motion:reduce){.ct-original-scan .os-frame i{animation:none}}
`;
