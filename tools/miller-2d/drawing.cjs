// Common SVG drawing materials. Specimens use a local space of about 100 units.
const n = value => String(Math.round(value * 1000) / 1000);
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"','&quot;');
const path = (d, fill, stroke = 'none', width = 1) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd"/>`;
const line = (d, color = '#997b58', width = 1.3) => path(d, 'none', color, width);
const group = (transform, body) => `<g transform="${transform}">${body}</g>`;
const bone = (d, relief = '', cap = '') => path(d,'url(#ivory)','#503e33',1.6) + path(d,'url(#trabeculae)') +
  (relief ? line(relief,'#9a7957',1.6) : '') + (cap ? path(cap,'url(#hyaline)','#718f89',1) : '');
const flesh = d => path(d,'url(#flesh)','#612c29',1.5);
const collagen = d => path(d,'url(#collagen)','#677e80',1.1);
const defs = `<linearGradient id="ivory" x1="0" y1="0" x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fff6dd"/><stop offset=".24" stop-color="#ebd7ae"/><stop offset=".49" stop-color="#b89b71"/><stop offset=".65" stop-color="#f0dfbd"/><stop offset="1" stop-color="#aa8965"/></linearGradient>
<pattern id="trabeculae" width="18" height="15" patternUnits="userSpaceOnUse"><path d="M1 3l4 1 3-3m-3 3 2 4 4 1 2-2m-6 1-3 3m7-2 3 4 3 1" fill="none" stroke="#796047" stroke-width=".65" opacity=".42"/><path d="m2 4 3 1m3 4 3 1" stroke="#fff7d6" opacity=".7" fill="none"/></pattern>
<linearGradient id="hyaline" x2=".35" y2="1"><stop stop-color="#eef4df"/><stop offset=".48" stop-color="#bacdc4"/><stop offset="1" stop-color="#789995"/></linearGradient>
<linearGradient id="flesh" x1=".2" x2=".55" y2="1"><stop stop-color="#782f34"/><stop offset=".25" stop-color="#b55a4c"/><stop offset=".45" stop-color="#e59a7d"/><stop offset=".67" stop-color="#c76e5c"/><stop offset="1" stop-color="#78353a"/></linearGradient>
<linearGradient id="collagen" x2=".25" y2="1"><stop stop-color="#80989a"/><stop offset=".32" stop-color="#e3e5d9"/><stop offset=".49" stop-color="#fff6df"/><stop offset=".72" stop-color="#b8cac6"/><stop offset="1" stop-color="#728f8c"/></linearGradient>`;
module.exports = {n, esc, path, line, group, bone, flesh, collagen, defs};
