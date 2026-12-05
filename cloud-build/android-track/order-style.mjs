export const orderStyles = `
#containerTrackView .ct-stack{display:grid;gap:12px;min-width:0}
#containerTrackView .ct-order-shell>.ph{display:none}
#containerTrackView .ct-order-shell>.body{display:grid;gap:16px}
#containerTrackView .ct-hero{padding:clamp(16px,4vw,26px);background:var(--rail);color:#fff;border-radius:14px;min-width:0}
#containerTrackView .ct-eyebrow{display:block;font-size:.72rem;font-weight:700;letter-spacing:.11em;text-transform:uppercase;color:inherit;opacity:.85}
#containerTrackView .ct-hero h3{margin:4px 0 6px;color:inherit;font-size:clamp(1.45rem,6vw,2rem);line-height:1.1;overflow-wrap:anywhere}
#containerTrackView .ct-customer{margin:0;color:#d5ebe1;overflow-wrap:anywhere}
#containerTrackView .ct-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:16px 0 0;padding-top:12px;border-top:1px solid #ffffff38;gap:8px}
#containerTrackView .ct-stats div{display:grid;gap:3px}
#containerTrackView .ct-stats dt{font-size:.72rem;color:#d5ebe1;overflow-wrap:anywhere}
#containerTrackView .ct-stats dd{order:-1;margin:0;font-size:1.2rem;font-weight:750;font-variant-numeric:tabular-nums}
#containerTrackView .ct-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#containerTrackView .ct-top .btn{min-height:44px}
#containerTrackView .ct-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#containerTrackView .ct-actions .btn{width:100%;min-height:44px;white-space:normal}
#containerTrackView .ct-orders{display:grid;gap:8px;margin-top:12px}
#containerTrackView .ct-row.btn{width:100%;min-height:56px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;text-align:left;padding:10px 12px;white-space:normal;background:var(--p);border:1px solid var(--line);border-radius:11px}
#containerTrackView .ct-row:hover{border-color:var(--brand);background:var(--p2)}
#containerTrackView .ct-row:focus-visible,#containerTrackView .ct-fold>summary:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
#containerTrackView .ct-title,#containerTrackView .ct-meta{display:block;overflow-wrap:anywhere}
#containerTrackView .ct-title{font-weight:720;color:var(--txt)}
#containerTrackView .ct-meta{margin-top:3px;font-size:.79rem;font-weight:500;color:var(--muted);line-height:1.4}
#containerTrackView .ct-side{display:flex;gap:6px;align-items:center;color:var(--brand)}
#containerTrackView .ct-chip{display:inline-flex;font-size:.72rem;line-height:1.3;font-weight:690;color:var(--txt);background:var(--p2);border:1px solid var(--line);border-radius:999px;padding:4px 8px}
#containerTrackView .ct-chip[data-state="done"]{color:var(--brand)}
#containerTrackView .ct-section{min-width:0;border:1px solid var(--line);border-radius:12px;background:var(--p)}
#containerTrackView .ct-section h4,#containerTrackView .ct-fold>summary{margin:0;padding:11px 12px;font-size:.93rem;font-weight:730}
#containerTrackView .ct-fold>summary{min-height:44px;cursor:pointer;overflow-wrap:anywhere}
#containerTrackView .ct-count{margin-inline-start:7px;color:var(--muted);font-size:.8rem;font-weight:600}
#containerTrackView .ct-content{display:grid;gap:8px;padding:0 12px 12px}
#containerTrackView .ct-content .note{margin:0}
#containerTrackView .ct-fact{padding:7px 0;border-bottom:1px solid var(--line);min-width:0}
#containerTrackView .ct-fact:last-child{border-bottom:0}
@media(max-width:365px){#containerTrackView .ct-actions{grid-template-columns:minmax(0,1fr)}}
`;
