import { profile } from './profile';

/*
 * Landing scene: an original, illustrated cleanroom (no photos, no third-party marks).
 * Room geometry is projected from 3D coordinates (metres) with a pinhole camera, so walls,
 * ceiling panels, benches, the cart and the lithography tool share one vanishing point.
 */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const VW = 1600, VH = 900, F = 820, CX = 760, CY = 360, FLOOR = -1.6, CEIL = 1.5;
const P = (x: number, y: number, z: number): [number, number] => [CX + (F * x) / z, CY - (F * y) / z];
const pt = (x: number, y: number, z: number) => P(x, y, z).map((v) => v.toFixed(1)).join(',');
const poly = (pts: [number, number, number][], attrs: string) => `<polygon points="${pts.map((p) => pt(...p)).join(' ')}" ${attrs}/>`;
/** Draws the faces of an axis-aligned box that the camera can see. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: { front: string; top?: string; side?: string; stroke?: string }) {
  const st = f.stroke ? ` stroke="${f.stroke}" stroke-width="1"` : '';
  let s = '';
  if (y1 < 0 && f.top) s += poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], `fill="${f.top}"${st}`);
  if (x0 > 0 && f.side) s += poly([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], `fill="${f.side}"${st}`);
  if (x1 < 0 && f.side) s += poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], `fill="${f.side}"${st}`);
  s += poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], `fill="${f.front}"${st}`);
  return s;
}
const R = (() => { let x = 11; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; })();

function room() {
  let s = '';
  // ceiling + floor + walls
  s += `<rect width="${VW}" height="${CY}" fill="url(#ceil)"/><rect y="${CY}" width="${VW}" height="${VH - CY}" fill="url(#floor)"/>`;
  s += poly([[-7.5, FLOOR, 17], [8.5, FLOOR, 17], [8.5, CEIL, 17], [-7.5, CEIL, 17]], 'fill="url(#backwall)"');
  s += poly([[-7.5, FLOOR, 0.6], [-7.5, FLOOR, 17], [-7.5, CEIL, 17], [-7.5, CEIL, 0.6]], 'fill="url(#leftwall)"');
  // left-wall windows with soft exterior greenery
  for (let z = 3.2; z < 15.5; z += 1.55) {
    s += poly([[-7.49, -0.35, z], [-7.49, -0.35, z + 1.35], [-7.49, 1.05, z + 1.35], [-7.49, 1.05, z]], 'fill="url(#outside)"');
    s += poly([[-7.48, -0.35, z], [-7.48, -0.35, z + 1.35], [-7.48, -0.3, z + 1.35], [-7.48, -0.3, z]], 'fill="#9aa3ad"');
  }
  // back wall: glazed partition and a doorway
  for (let x = -6.6; x < 7.8; x += 1.6) s += poly([[x, -0.9, 16.98], [x + 1.4, -0.9, 16.98], [x + 1.4, 0.95, 16.98], [x, 0.95, 16.98]], 'fill="#e8ecef" stroke="#c3cad2" stroke-width="1.2"');
  s += poly([[-1.2, FLOOR, 16.97], [0.2, FLOOR, 16.97], [0.2, 0.6, 16.97], [-1.2, 0.6, 16.97]], 'fill="#cdd3da" stroke="#aeb6c0"');
  // ceiling: lay-in light panels and grey return-air vents
  for (let z = 2.2; z < 17; z += 1.75) for (let x = -6.8; x < 8; x += 2.5) {
    const light = (Math.round(z * 10) + Math.round(x * 10)) % 3 !== 0;
    const [w, d] = light ? [1.2, 0.6] : [0.6, 0.6];
    s += poly([[x, CEIL - 0.001, z], [x + w, CEIL - 0.001, z], [x + w, CEIL - 0.001, z + d], [x, CEIL - 0.001, z + d]], light ? 'fill="#fdfefe" filter="url(#glow)"' : 'fill="#b9c0c8"');
    if (light) s += poly([[x, FLOOR - (CEIL - FLOOR) - 0.0, z], [x + w, FLOOR - (CEIL - FLOOR), z], [x + w, FLOOR - (CEIL - FLOOR), z + d], [x, FLOOR - (CEIL - FLOOR), z + d]], 'fill="#ffffff" opacity=".28" filter="url(#soft)"');
  }
  // columns
  for (const [x, z] of [[-3.4, 9.2], [-0.9, 14.6]]) s += box(x, x + 0.45, FLOOR, CEIL, z, z + 0.45, { front: 'url(#col)', side: '#c9cfd6' }) + poly([[x, FLOOR - 0.01, z], [x + 0.45, FLOOR - 0.01, z], [x + 0.45, FLOOR - 1.2, z], [x, FLOOR - 1.2, z]], 'fill="#e6e9ec" opacity=".35" filter="url(#soft)"');
  // benches along the left wall, with instruments
  for (const [z0, z1] of [[3.0, 6.2], [6.8, 10.4], [11, 14.5]]) {
    s += box(-7.3, -6.1, -0.72, -0.66, z0, z1, { front: '#eef1f3', top: '#f6f8f9', side: '#dfe3e7' });
    s += box(-7.3, -6.1, -1.45, -0.72, z0, z1, { front: '#e2e6ea', side: '#d4d9de' });
    s += box(-6.35, -6.15, FLOOR, -1.45, z0 + 0.1, z0 + 0.3, { front: '#a9b1ba', side: '#9aa3ad' });
    for (let k = 0; k < 2; k++) { const zz = z0 + 0.6 + k * 1.5; const h = 0.35 + R() * 0.4;
      s += box(-7.1, -6.4, -0.66, -0.66 + h, zz, zz + 0.7, { front: '#f4f6f8', top: '#ffffff', side: '#d9dee3', stroke: '#c6ccd3' });
      s += poly([[-6.39, -0.66 + h * 0.45, zz + 0.12], [-6.39, -0.66 + h * 0.45, zz + 0.4], [-6.39, -0.66 + h * 0.85, zz + 0.4], [-6.39, -0.66 + h * 0.85, zz + 0.12]], 'fill="#2b3c4a"');
      s += poly([[-6.39, -0.66 + h * 0.5, zz + 0.16], [-6.39, -0.66 + h * 0.5, zz + 0.36], [-6.39, -0.66 + h * 0.8, zz + 0.36], [-6.39, -0.66 + h * 0.8, zz + 0.16]], 'fill="#5fa8c9" opacity=".8"');
    }
  }
  // mid-floor glass enclosures and equipment frames
  for (const [x0, x1, z0, z1, h] of [[-4.6, -2.6, 11.5, 13.5, 1.9], [-1.9, -0.2, 12.2, 14, 2.1], [-5.6, -4.4, 6.5, 8, 1.2]] as const) {
    s += box(x0, x1, FLOOR, FLOOR + 0.25, z0, z1, { front: '#c9cfd6', side: '#bcc3cb', top: '#d6dbe0' });
    s += box(x0, x1, FLOOR + 0.25, FLOOR + h, z0, z1, { front: 'rgba(205,224,232,.35)', side: 'rgba(190,210,220,.3)', stroke: '#9fa9b4' });
    s += box(x0 + 0.3, x0 + 0.9, FLOOR + 0.25, FLOOR + h * 0.55, z0 + 0.3, z0 + 0.9, { front: '#d9dee3', side: '#c5ccd3', top: '#e8ebee' });
    const [mx, my] = P(x1 - 0.5, FLOOR + h * 0.7, z0); s += `<rect x="${mx}" y="${my}" width="${(F * 0.38) / z0}" height="${(F * 0.26) / z0}" fill="#203040" stroke="#9fa9b4"/><rect x="${mx + 2}" y="${my + 2}" width="${(F * 0.38) / z0 - 4}" height="${(F * 0.26) / z0 - 4}" fill="#3c87a8" opacity=".55"/>`;
    for (const [lx, ly] of [[x1 - 0.12, FLOOR + h + 0.35]]) { const [ax, ay] = P(lx, ly, z0 + 0.1); s += `<rect x="${ax - 2}" y="${ay}" width="4" height="${(F * 0.35) / z0}" fill="#7d8792"/><circle cx="${ax}" cy="${ay}" r="2.6" fill="#ff5a4e"/><circle cx="${ax}" cy="${ay + 5}" r="2.6" fill="#ffc24a"/><circle cx="${ax}" cy="${ay + 10}" r="2.6" fill="#45d17f"/>`; }
  }
  return s;
}

function tool() {
  // lithography-class tool: generic, unbranded; front face is a true rectangle in this projection
  const X0 = 1.3, X1 = 6.6, Y0 = FLOOR, Y1 = 2.3, Z0 = 6.2, Z1 = 10.5;
  let s = box(X0, X1, Y0, Y1, Z0, Z1, { front: 'url(#toolfront)', side: 'url(#toolside)' });
  // side face seams
  for (const z of [7.3, 8.4, 9.5]) s += `<line x1="${P(X0, Y0, z)[0]}" y1="${P(X0, Y0, z)[1]}" x2="${P(X0, Y1, z)[0]}" y2="${P(X0, Y1, z)[1]}" stroke="#aab2bc" stroke-width="1.4"/>`;
  s += poly([[X0, 0.9, Z0], [X0, 0.9, Z1]].concat([[X0, 0.92, Z1], [X0, 0.92, Z0]]) as [number, number, number][], 'fill="#b5bdc6"');
  const [fx0, fy0] = P(X0, Y1, Z0), [fx1, fy1] = P(X1, Y0, Z0); const W = fx1 - fx0, H = fy1 - fy0;
  const X = (u: number) => fx0 + u * W, Y = (v: number) => fy0 + v * H;
  // panel seams and header
  s += `<g stroke="#b9c0c9" stroke-width="1.5" fill="none">${[0.12, 0.22, 0.78, 0.9].map((u) => `<line x1="${X(u)}" y1="${Y(0)}" x2="${X(u)}" y2="${Y(1)}"/>`).join('')}<line x1="${X(0)}" y1="${Y(0.26)}" x2="${X(1)}" y2="${Y(0.26)}"/><line x1="${X(0)}" y1="${Y(0.88)}" x2="${X(1)}" y2="${Y(0.88)}"/><line x1="${X(0.22)}" y1="${Y(0.12)}" x2="${X(0.78)}" y2="${Y(0.12)}"/></g>`;
  s += `<rect x="${X(0)}" y="${Y(0.955)}" width="${W}" height="${H * 0.045}" fill="#9aa3ad"/>`;
  s += `<text x="${X(0.25)}" y="${Y(0.205)}" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="46" fill="#1f2f5a" letter-spacing="1">LITHO·07</text>`;
  s += `<text x="${X(0.25)}" y="${Y(0.205) + 26}" font-family="Inter,Arial,sans-serif" font-weight="600" font-size="15" fill="#44517a" letter-spacing="2">EUV-CLASS SCANNER · BAY 3</text>`;
  // glass window with the illuminated machine inside
  const gx = X(0.235), gy = Y(0.29), gw = X(0.77) - gx, gh = Y(0.86) - gy;
  s += `<g><rect x="${gx - 8}" y="${gy - 8}" width="${gw + 16}" height="${gh + 16}" fill="#8f98a3"/><rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="url(#interior)"/>
    <clipPath id="glass"><rect x="${gx}" y="${gy}" width="${gw}" height="${gh}"/></clipPath><g clip-path="url(#glass)">
    ${[0.12, 0.3, 0.7, 0.88].map((u) => `<rect x="${gx + u * gw - 9}" y="${gy}" width="18" height="${gh}" fill="url(#rod)" opacity=".85"/>`).join('')}
    <rect x="${gx + gw * 0.42}" y="${gy}" width="${gw * 0.16}" height="${gh * 0.62}" fill="url(#rod)"/>
    ${[0.16, 0.3, 0.44].map((v, i) => `<ellipse cx="${gx + gw / 2}" cy="${gy + v * gh}" rx="${gw * (0.22 - i * 0.03)}" ry="${12 - i * 2}" fill="#56607a" stroke="#8a93a8" stroke-width="2"/>`).join('')}
    <rect x="${gx + gw * 0.2}" y="${gy + gh * 0.74}" width="${gw * 0.6}" height="${gh * 0.08}" fill="#4b5266" stroke="#7b84a0"/>
    <ellipse cx="${gx + gw / 2}" cy="${gy + gh * 0.73}" rx="${gw * 0.26}" ry="14" fill="#c79bff" opacity=".85" filter="url(#bloom)"/>
    <polygon points="${gx + gw * 0.47},${gy + gh * 0.6} ${gx + gw * 0.53},${gy + gh * 0.6} ${gx + gw * 0.6},${gy + gh * 0.74} ${gx + gw * 0.4},${gy + gh * 0.74}" fill="#d9b8ff" opacity=".7" filter="url(#bloom)"/>
    <ellipse cx="${gx + gw / 2}" cy="${gy + gh * 0.55}" rx="${gw * 0.55}" ry="${gh * 0.45}" fill="url(#purple)"/>
    ${Array.from({ length: 14 }, () => { const x = gx + R() * gw, y = gy + R() * gh * 0.7; return `<rect x="${x}" y="${y}" width="${4 + R() * 26}" height="${3 + R() * 8}" fill="#8b94ab" opacity=".55"/>`; }).join('')}
    <polygon points="${gx + gw * 0.05},${gy} ${gx + gw * 0.22},${gy} ${gx + gw * 0.02},${gy + gh} ${gx - gw * 0.15},${gy + gh}" fill="#fff" opacity=".1"/>
    <polygon points="${gx + gw * 0.55},${gy} ${gx + gw * 0.62},${gy} ${gx + gw * 0.42},${gy + gh} ${gx + gw * 0.35},${gy + gh}" fill="#fff" opacity=".07"/></g>
    <line x1="${gx + gw / 2}" y1="${gy}" x2="${gx + gw / 2}" y2="${gy + gh}" stroke="#8f98a3" stroke-width="4"/></g>`;
  // stack light on top
  const [lx, ly] = P(X1 - 0.35, Y1, Z0 + 0.2); s += `<rect x="${lx - 3}" y="${ly - 6}" width="6" height="16" fill="#6c7580"/>${['#e04a3f', '#f2b134', '#3cc172'].map((c, i) => `<rect x="${lx - 9}" y="${ly - 66 + i * 20}" width="18" height="19" rx="3" fill="${c}"/>`).join('')}<rect x="${lx - 10}" y="${ly - 72}" width="20" height="7" rx="2" fill="#4a525d"/>`;
  // floor reflection of the tool (soft)
  s += `<rect x="${X(0)}" y="${Y(1)}" width="${W}" height="70" fill="url(#toolrefl)" opacity=".55"/>`;
  return s;
}

function consoleStand() {
  const z = 5.0, x0 = 4.75, x1 = 5.7; const [ax, ay] = P(x0, 0.72, z), [bx, by] = P(x1, -0.06, z); const w = bx - ax, h = by - ay;
  let s = box(x0 + 0.38, x0 + 0.52, FLOOR, -0.3, z + 0.1, z + 0.24, { front: '#cfd5dc', side: '#b4bcc5' });
  s += box(x0 + 0.1, x1 - 0.1, FLOOR, FLOOR + 0.05, z - 0.2, z + 0.5, { front: '#bcc3cb', top: '#d9dee3' });
  s += box(x0 - 0.05, x1 + 0.05, -0.34, -0.28, z - 0.35, z + 0.05, { front: '#dfe3e7', top: '#eef1f3', side: '#c9cfd6' });
  const [kx, ky] = P(x0 + 0.1, -0.28, z - 0.25); s += `<rect x="${kx}" y="${ky - 7}" width="${w * 0.72}" height="9" rx="2" fill="#3a4049"/>`;
  s += `<rect x="${ax - 10}" y="${ay - 10}" width="${w + 20}" height="${h + 34}" rx="6" fill="#eef1f4" stroke="#b9c0c9"/><rect x="${ax}" y="${ay}" width="${w}" height="${h}" fill="#1a2b45"/>`;
  const cx = ax + w * 0.42, cy = ay + h * 0.52, r = h * 0.4; s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#2f5fb3" stroke="#8fb6ff" stroke-width="1.5"/>`;
  for (let i = -6; i <= 6; i++) s += `<line x1="${cx + (i * r) / 6.5}" y1="${cy - Math.sqrt(Math.max(0, r * r - ((i * r) / 6.5) ** 2))}" x2="${cx + (i * r) / 6.5}" y2="${cy + Math.sqrt(Math.max(0, r * r - ((i * r) / 6.5) ** 2))}" stroke="#7fa7f0" stroke-width=".7"/><line y1="${cy + (i * r) / 6.5}" x1="${cx - Math.sqrt(Math.max(0, r * r - ((i * r) / 6.5) ** 2))}" y2="${cy + (i * r) / 6.5}" x2="${cx + Math.sqrt(Math.max(0, r * r - ((i * r) / 6.5) ** 2))}" stroke="#7fa7f0" stroke-width=".7"/>`;
  for (let i = 0; i < 6; i++) s += `<rect x="${ax + w * 0.8}" y="${ay + 10 + i * 12}" width="${w * 0.14}" height="5" fill="#5f86c6"/>`;
  s += `<circle cx="${ax + w * 0.5}" cy="${ay + h + 14}" r="6" fill="#d23a3a" stroke="#8a1f1f"/>`;
  return s;
}

function cart() {
  const x0 = -0.4, x1 = 1.65, z0 = 3.3, z1 = 4.1, yt = -0.55, ys = -1.3; let s = '';
  // shadow
  s += `<ellipse cx="${P((x0 + x1) / 2, FLOOR, 3.7)[0]}" cy="${P(0, FLOOR, 3.75)[1]}" rx="${(P(x1, 0, 3.7)[0] - P(x0, 0, 3.7)[0]) * 0.62}" ry="34" fill="#4a5360" opacity=".22" filter="url(#soft)"/>`;
  const post = (x: number, z: number, w: number) => { const [a, b] = P(x, yt, z), [, d] = P(x, FLOOR + 0.12, z); return `<rect x="${a - w / 2}" y="${b}" width="${w}" height="${d - b}" fill="url(#tube)"/>`; };
  s += post(x0 + 0.05, z1 - 0.05, 9) + post(x1 - 0.05, z1 - 0.05, 9);
  // lower perforated shelf
  s += poly([[x0, ys, z0], [x1, ys, z0], [x1, ys, z1], [x0, ys, z1]], 'fill="url(#perf)" stroke="#8b949f"');
  s += box(x0, x1, ys - 0.05, ys, z0, z1, { front: 'url(#steelh)' });
  // top tray
  s += poly([[x0, yt, z0], [x1, yt, z0], [x1, yt, z1], [x0, yt, z1]], 'fill="url(#traytop)" stroke="#8b949f"');
  s += box(x0, x1, yt - 0.06, yt, z0, z1, { front: 'url(#steelh)' });
  // tubular rails at the ends
  for (const x of [x0 + 0.03, x1 - 0.03]) { const [a, b] = P(x, yt + 0.12, z0 + 0.02), [c, d] = P(x, yt + 0.12, z1 - 0.02), [e, f2] = P(x, yt, z0 + 0.02), [g, h] = P(x, yt, z1 - 0.02);
    s += `<path d="M${e},${f2} L${a},${b + 6} Q${a},${b} ${a + (c - a) * 0.1},${b + (d - b) * 0.1} L${c},${d} L${g},${h}" fill="none" stroke="url(#tubeh)" stroke-width="8" stroke-linecap="round"/>`; }
  s += post(x0 + 0.05, z0 + 0.04, 12) + post(x1 - 0.05, z0 + 0.04, 12);
  // casters
  for (const [x, z, r] of [[x0 + 0.05, z0 + 0.04, 13], [x1 - 0.05, z0 + 0.04, 13], [x0 + 0.05, z1 - 0.05, 10], [x1 - 0.05, z1 - 0.05, 10]] as const) { const [a, b] = P(x, FLOOR + 0.08, z); s += `<rect x="${a - 7}" y="${b - 12}" width="14" height="10" fill="#9aa3ad"/><circle cx="${a}" cy="${b + 2}" r="${r}" fill="#2f353c"/><circle cx="${a}" cy="${b + 2}" r="${r * 0.4}" fill="#8b949f"/>`; }
  // items: small parts box
  s += box(-0.32, -0.05, yt, yt + 0.12, 3.62, 3.92, { front: 'rgba(225,235,242,.55)', top: 'rgba(240,246,250,.6)', stroke: '#c8d1da' });
  // chip display case: an inclined black wedge with foam, the package, and an open acrylic lid
  const cx0 = 0.02, cx1 = 1.04, cz0 = 3.4, cz1 = 3.95, yb = yt + 0.05, rise = 0.4;
  const T = (x: number, t: number): [number, number, number] => [x, yb + t * rise, cz0 + t * (cz1 - cz0)];
  const tq = (xa: number, xb: number, ta: number, tb: number, attrs: string, lift = 0) => poly([T(xa, ta), T(xb, ta), T(xb, tb), T(xa, tb)].map(([x, y, z]) => [x, y + lift, z - lift * 0.4] as [number, number, number]), attrs);
  s += poly([[cx0, yt, cz0], [cx0, yb, cz0], T(cx0, 1), [cx0, yt, cz1]], 'fill="#121418"');
  s += poly([[cx0, yt, cz0], [cx1, yt, cz0], [cx1, yb, cz0], [cx0, yb, cz0]], 'fill="#1a1d22"');
  s += tq(cx0, cx1, 0, 1, 'fill="#23272d"') + tq(cx0 + 0.04, cx1 - 0.04, 0.04, 0.96, 'fill="#30353c"', 0.001);
  // --- miniature of the 3D board, using the explorer's own layout (board units: X across, Z toward the viewer)
  const MX = (X: number) => 0.1 + ((X + 35) / 70) * 0.86, MT = (Z: number) => 0.08 + ((25.5 - Z) / 48) * 0.84, K = 0.0017;
  const LT = (X: number, Z: number, h: number): [number, number, number] => { const [x, y, z] = T(MX(X), MT(Z)); return [x, y + h * K, z - h * K * 0.4]; };
  const top = (X0: number, X1: number, Z0: number, Z1: number, h: number, attrs: string) => poly([LT(X0, Z1, h), LT(X1, Z1, h), LT(X1, Z0, h), LT(X0, Z0, h)], attrs);
  const blk = (cx: number, cz: number, w: number, d: number, h: number, fill: string, side: string, extra = '') => {
    const X0 = cx - w / 2, X1 = cx + w / 2, Z0 = cz - d / 2, Z1 = cz + d / 2;
    return poly([LT(X0, Z1, 0), LT(X1, Z1, 0), LT(X1, Z1, h), LT(X0, Z1, h)], `fill="${side}"`) + top(X0, X1, Z0, Z1, h, `fill="${fill}"${extra}`);
  };
  const ln = (a: [number, number], b: [number, number], h: number, attrs: string) => { const [x1, y1] = P(...LT(a[0], a[1], h)), [x2, y2] = P(...LT(b[0], b[1], h)); return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" ${attrs}/>`; };
  // package substrate: olive, white outline, gold corner dots, white edge pads
  s += poly([LT(-35, 25.5, 0), LT(35, 25.5, 0), LT(35, 25.5, 1.6), LT(-35, 25.5, 1.6)], 'fill="#3e4530"');
  s += top(-35, 35, -22.5, 25.5, 1.6, 'fill="#59603f"') + top(-34, 34, -21.5, 24.5, 1.61, 'fill="none" stroke="#ece6d4" stroke-width="1"');
  for (const [X, Z] of [[-32.6, -20], [32.6, -20], [-32.6, 23]]) { const [a2, b2] = P(...LT(X, Z, 1.62)); s += `<circle cx="${a2}" cy="${b2}" r="1.6" fill="#caa85c"/>`; }
  for (let i = 0; i < 8; i++) for (const Z of [-21.4, 24.4]) s += blk(-26 + i * 7.4, Z, 1.8, 0.8, 1.9, '#f1ede3', '#c9c3b4');
  for (let i = 0; i < 5; i++) for (const X of [-32.4, 32.4]) s += blk(X, -12.5 + i * 7, 0.8, 1.8, 1.9, '#f1ede3', '#c9c3b4');
  // die cavity: dark green with a raised gold double frame
  s += top(-27.4, 27.4, -16.6, 19.6, 1.65, 'fill="#e3d6ad"') + top(-26.6, 26.6, -15.8, 18.8, 1.66, 'fill="#3c3a2c"') + top(-26, 26, -15.2, 18.2, 1.67, 'fill="#1f2d2a"');
  s += top(-25.8, 25.8, -15.1, 18.1, 2.0, 'fill="none" stroke="#d8bd78" stroke-width="1.3"');
  // network: routers on a 3 x 2 grid, gold buses between them and to each tile's interface
  const cell = (sl: number): [number, number] => [(sl % 3 - 1) * 15.5 - 1.3, (Math.floor(sl / 3) - 0.5) * 14.5 + 1.5];
  const rp = (sl: number): [number, number] => { const [cx, cz] = cell(sl); return [cx - 6.6, cz - 5.8]; };
  const tp = (sl: number): [number, number] => { const [cx, cz] = cell(sl); return [cx + 1.3, cz + 1.4]; };
  const bus = (a: [number, number], b: [number, number], n: number) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), px = -dz / L, pz = dx / L; let o = '';
    for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 0.55; o += ln([a[0] + px * off, a[1] + pz * off], [b[0] + px * off, b[1] + pz * off], 1.75, 'stroke="#d6b867" stroke-width=".75"'); } return o; };
  for (let sl = 0; sl < 6; sl++) { const [x, y] = [sl % 3, Math.floor(sl / 3)]; if (x < 2) s += bus(rp(sl), rp(sl + 1), 5); if (y < 1) s += bus(rp(sl), rp(sl + 3), 5); const t2 = tp(sl); s += bus(rp(sl), [t2[0] - 4.2, t2[1] - 4.2], 3); }
  const ID = [0, 1, 2, 4, 5, 6];
  for (let sl = 0; sl < 6; sl++) {
    const id = ID[sl], [cx, cz] = tp(sl);
    s += top(cx - 5.1, cx + 5.1, cz - 5.1, cz + 5.1, 1.72, 'fill="none" stroke="#e9e5d8" stroke-width=".9" stroke-dasharray="1.2 1.8"');
    if (id === 1 || id === 4) {
      s += top(cx - 5.7, cx + 5.7, cz - 5.7, cz + 5.7, 1.73, 'fill="none" stroke="#5b8cff" stroke-width="1.2"');
      s += blk(cx, cz, 9.9, 9.9, 1.8, '#c7cbd2', '#8e949c') + blk(cx, cz, 9.2, 9.2, 2.2, '#1c2b45', '#121c2e');
      for (let i = 0; i < 4; i++) s += blk(cx + (i % 2 ? 2.15 : -2.15), cz + (i < 2 ? -2.15 : 2.15), 3.8, 3.8, 2.9, '#2a3039', '#171b21');
    } else if (id === 0) {
      s += blk(cx, cz, 9.8, 9.8, 1.8, '#e7e2d4', '#bdb7a8') + blk(cx, cz, 9, 9, 2.7, '#efe9da', '#cfc8b6') + blk(cx, cz, 6.8, 6.8, 3.2, '#c8a457', '#9c7f3c');
      s += top(cx - 2.6, cx + 2.6, cz - 0.9, cz - 0.3, 3.21, 'fill="#4a3810" opacity=".55"') + top(cx - 1.8, cx + 1.8, cz + 0.4, cz + 0.8, 3.21, 'fill="#4a3810" opacity=".35"');
    } else if (id === 2) {
      s += blk(cx, cz - 1.9, 7.9, 5.5, 1.8, '#c9ccd2', '#8e949c') + blk(cx, cz - 1.9, 7.2, 4.8, 2.6, '#2b2f36', '#191c21');
      s += top(cx - 2.4, cx + 2.4, cz - 2.4, cz - 1.8, 2.61, 'fill="#d5dbe4" opacity=".6"');
      s += blk(cx, cz + 2.9, 6.4, 2.8, 2.4, '#efe9da', '#cfc8b6');
    } else if (id === 6) {
      s += blk(cx, cz + 1.6, 7.4, 3, 3.2, '#16181b', '#0b0c0e');
      for (let i = 0; i < 6; i++) s += blk(cx - 2.6 + i * 1.04, cz + 1.6, 0.55, 2.2, 3.5, '#d8b968', '#a88a3e');
      s += blk(cx, cz - 2.7, 5, 3, 2.3, '#2a2326', '#171316') + top(cx - 1.8, cx + 1.8, cz - 3.1, cz - 2.6, 2.31, 'fill="#ff9d9d" opacity=".55"');
    } else {
      s += blk(cx, cz, 3.4, 3.4, 2.2, '#1f252c', '#12161a');
    }
  }
  for (let sl = 0; sl < 6; sl++) { const [rx, rz] = rp(sl); s += blk(rx, rz, 4.4, 4.4, 1.85, '#cfd2d8', '#8e949c') + blk(rx, rz, 3.6, 3.6, 2.6, '#353a42', '#1e2227'); }
  s += poly([T(0.08, 0.06), T(0.34, 0.06), T(0.62, 0.94), T(0.4, 0.94)], 'fill="#ffffff" opacity=".07"');
  { const [gx2, gy2] = P(...T(0.6, 0.45)); s += `<ellipse cx="${gx2}" cy="${gy2}" rx="60" ry="22" fill="#fff" opacity=".12" filter="url(#soft)"/>`; }
  // lid, hinged at the back edge, opened up and back
  const hb = T(0, 1)[1], hz = cz1;
  s += poly([[cx0, hb, hz], [cx1, hb, hz], [cx1, hb + 0.4, hz + 0.18], [cx0, hb + 0.4, hz + 0.18]], 'fill="rgba(235,244,250,.14)" stroke="rgba(255,255,255,.85)" stroke-width="2"');
  s += poly([[cx0 + 0.12, hb + 0.04, hz + 0.02], [cx0 + 0.32, hb + 0.04, hz + 0.02], [cx0 + 0.2, hb + 0.37, hz + 0.17], [cx0 + 0.04, hb + 0.37, hz + 0.17]], 'fill="#fff" opacity=".16"');
  // wash bottle
  { const [bx, by] = P(1.2, yt, 3.72); const h = (F * 0.27) / 3.72, r = 13;
    s += `<path d="M${bx - r},${by} L${bx - r},${by - h * 0.7} Q${bx - r},${by - h * 0.82} ${bx - 5},${by - h * 0.86} L${bx - 4},${by - h} L${bx + 4},${by - h} L${bx + 5},${by - h * 0.86} Q${bx + r},${by - h * 0.82} ${bx + r},${by - h * 0.7} L${bx + r},${by} Z" fill="rgba(245,248,250,.92)" stroke="#c4ccd4"/>
      <ellipse cx="${bx}" cy="${by}" rx="${r}" ry="3.5" fill="#d7dde3"/><path d="M${bx},${by - h} L${bx},${by - h - 26} Q${bx},${by - h - 34} ${bx + 8},${by - h - 32} L${bx + 28},${by - h - 22}" fill="none" stroke="#f3f5f7" stroke-width="3.2" stroke-linecap="round"/>
      <rect x="${bx - r + 2}" y="${by - h * 0.55}" width="${r * 2 - 4}" height="${h * 0.2}" fill="#dbe7f3"/>`; }
  // wafer carrier stack
  { const [wx, wy] = P(1.43, yt, 3.62); for (let i = 0; i < 11; i++) s += `<ellipse cx="${wx}" cy="${wy - i * 3.1}" rx="44" ry="11" fill="${i % 2 ? 'rgba(220,232,242,.55)' : 'rgba(200,214,228,.6)'}" stroke="rgba(150,165,180,.8)" stroke-width=".8"/>`;
    s += `<ellipse cx="${wx}" cy="${wy - 34}" rx="44" ry="11" fill="rgba(232,240,248,.7)" stroke="#aeb9c5"/><ellipse cx="${wx}" cy="${wy - 34}" rx="30" ry="7" fill="none" stroke="rgba(255,255,255,.7)"/>`; }
  // tweezers
  { const [a, b] = P(0.92, yt, 3.36), [c, d] = P(1.18, yt, 3.5); s += `<line x1="${a}" y1="${b}" x2="${c}" y2="${d - 6}" stroke="#c5ccd4" stroke-width="2.4" stroke-linecap="round"/><line x1="${a + 5}" y1="${b + 2}" x2="${c + 5}" y2="${d - 4}" stroke="#9aa3ad" stroke-width="2.4" stroke-linecap="round"/>`; }
  return s;
}

/** The engineer, drawn in a local 260 x 600 box (feet at y = 600), then placed in the room. */
function engineer() {
  const suit = 'url(#suit)', line = 'rgba(70,82,96,.16)';
  const body = `
  <ellipse cx="130" cy="598" rx="120" ry="16" fill="#3f4752" opacity=".28" filter="url(#soft)"/>
  <!-- legs -->
  <path d="M54 350 L48 548 C64 556 110 556 124 548 L128 388 L130 372 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M206 350 L212 548 C196 556 150 556 136 548 L132 388 L130 372 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M62 430 C80 440 100 438 118 428 M60 470 C82 480 104 476 120 466 M142 440 C160 448 184 446 202 436 M142 486 C164 494 186 490 206 480" fill="none" stroke="${line}" stroke-width="2"/>
  <!-- boot covers with ankle straps -->
  <path d="M46 520 C42 556 40 578 30 592 C48 602 114 602 128 593 C126 568 126 544 125 520 Z" fill="#f3f5f7" stroke="#c3cad2"/>
  <path d="M214 520 C218 556 220 578 230 592 C212 602 146 602 132 593 C134 568 134 544 135 520 Z" fill="#f3f5f7" stroke="#c3cad2"/>
  <path d="M44 560 L127 552 M40 578 L127 572 M216 560 L133 552 M220 578 L133 572" stroke="#4a3b33" stroke-width="5" stroke-linecap="round"/>
  <path d="M38 590 C60 596 108 596 128 590 M222 590 C200 596 152 596 132 590" stroke="#c3cad2" stroke-width="2" fill="none"/>
  <!-- torso -->
  <path d="M70 148 C58 152 48 158 44 174 L40 292 L50 364 L210 364 L220 292 L216 174 C212 158 202 152 190 148 C168 160 92 160 70 148 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M130 156 L130 360" stroke="#c7ced6" stroke-width="2.2"/><path d="M134 156 L134 360" stroke="rgba(255,255,255,.7)" stroke-width="1"/>
  <path d="M58 300 C90 312 170 312 202 300 M70 236 C88 248 100 250 112 246 M150 246 C164 252 178 246 192 236 M60 340 C96 350 164 350 200 340" fill="none" stroke="${line}" stroke-width="2"/>
  <!-- arms -->
  <path d="M46 168 C30 176 26 204 24 244 L18 330 C18 340 46 344 49 334 L58 252 L62 204 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M214 168 C230 176 234 204 236 244 L242 330 C242 340 214 344 211 334 L202 252 L198 204 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M28 250 C36 256 48 256 56 250 M24 292 C34 300 46 300 54 292 M232 250 C224 256 212 256 204 250 M236 292 C226 300 214 300 206 292" fill="none" stroke="${line}" stroke-width="2"/>
  <path d="M18 326 L49 330 L48 342 L17 339 Z M242 326 L211 330 L212 342 L243 339 Z" fill="#23272c"/>
  <!-- gloves -->
  <path d="M17 339 C13 362 15 384 23 395 C30 402 43 402 47 391 C51 374 51 354 48 342 Z" fill="url(#glove)" stroke="#2b5fa8"/>
  <path d="M46 354 C55 358 56 372 49 377" fill="none" stroke="#2b5fa8" stroke-width="2.5"/>
  <path d="M243 339 C247 362 245 384 237 395 C230 402 217 402 213 391 C209 374 209 354 212 342 Z" fill="url(#glove)" stroke="#2b5fa8"/>
  <path d="M214 354 C205 358 204 372 211 377" fill="none" stroke="#2b5fa8" stroke-width="2.5"/>
  <!-- hood with shoulder drape -->
  <path d="M72 132 C94 152 166 152 188 132 L196 160 C162 176 98 176 64 160 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M88 62 C86 16 174 16 172 62 C176 92 178 116 186 140 C160 154 100 154 74 140 C82 116 84 92 88 62 Z" fill="${suit}" stroke="#c3cad2"/>
  <path d="M96 100 C100 124 112 136 130 138 C148 136 160 124 164 100" fill="none" stroke="${line}" stroke-width="2"/>
  <!-- face opening: brows and eyes -->
  <path d="M104 58 C104 44 156 44 156 58 L157 78 C148 82 112 82 103 78 Z" fill="#d6b096" stroke="#b9c1ca"/>
  <path d="M104 58 C110 48 150 48 156 58 L156 62 C148 54 112 54 104 62 Z" fill="#e8ecf0"/>
  <path d="M111 63 Q118 60 125 63 M135 63 Q142 60 149 63" stroke="#3b2c25" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <ellipse cx="118" cy="69" rx="4.2" ry="2.6" fill="#2a211c"/><ellipse cx="142" cy="69" rx="4.2" ry="2.6" fill="#2a211c"/>
  <path d="M128 66 L127 77" stroke="#b78f77" stroke-width="1.6"/>
  <!-- face mask -->
  <path d="M100 76 C112 71 148 71 160 76 L162 100 C152 118 108 118 98 100 Z" fill="#eef1f4" stroke="#c3cad2"/>
  <path d="M104 86 C120 90 140 90 156 86 M104 96 C120 100 140 100 156 96" stroke="${line}" stroke-width="1.6" fill="none"/>
  <!-- side light: soft shade on the right side of the figure -->
  <path d="M190 150 C212 160 220 180 220 292 L210 364 L206 548 C212 556 220 560 222 548 L222 292 C222 200 214 160 190 150 Z" fill="#6c7886" opacity=".1"/>`;
  return `<g transform="translate(232 305)">${body}</g>`;
}

const DEFS = `<defs>
  <linearGradient id="ceil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8dde2"/><stop offset="1" stop-color="#eceff1"/></linearGradient>
  <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4d9de"/><stop offset=".45" stop-color="#e5e8eb"/><stop offset="1" stop-color="#f1f3f4"/></linearGradient>
  <linearGradient id="backwall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3e7ea"/><stop offset="1" stop-color="#d6dbe0"/></linearGradient>
  <linearGradient id="leftwall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe3e7"/><stop offset="1" stop-color="#e7eaed"/></linearGradient>
  <linearGradient id="outside" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef3f2"/><stop offset=".45" stop-color="#c9d8c8"/><stop offset=".75" stop-color="#9fb59a"/><stop offset="1" stop-color="#c6cfc4"/></linearGradient>
  <linearGradient id="col" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e9ecef"/><stop offset="1" stop-color="#d4d9de"/></linearGradient>
  <linearGradient id="toolfront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef0f2"/><stop offset=".6" stop-color="#e2e5e8"/><stop offset="1" stop-color="#d2d6db"/></linearGradient>
  <linearGradient id="toolside" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c3c9d0"/><stop offset="1" stop-color="#d7dbe0"/></linearGradient>
  <linearGradient id="toolrefl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9ced4"/><stop offset="1" stop-color="#c9ced4" stop-opacity="0"/></linearGradient>
  <linearGradient id="interior" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2d3c"/><stop offset=".6" stop-color="#2b2640"/><stop offset="1" stop-color="#3a3157"/></linearGradient>
  <radialGradient id="purple" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#b48cff" stop-opacity=".55"/><stop offset="1" stop-color="#6b4bd6" stop-opacity="0"/></radialGradient>
  <linearGradient id="rod" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6b7388"/><stop offset=".5" stop-color="#b3bacb"/><stop offset="1" stop-color="#5d6579"/></linearGradient>
  <linearGradient id="tube" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d96a1"/><stop offset=".45" stop-color="#f4f6f8"/><stop offset="1" stop-color="#7f8893"/></linearGradient>
  <linearGradient id="tubeh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset="1" stop-color="#8d96a1"/></linearGradient>
  <linearGradient id="steelh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1f3f5"/><stop offset="1" stop-color="#a2abb5"/></linearGradient>
  <linearGradient id="traytop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfd5db"/><stop offset=".5" stop-color="#eef1f3"/><stop offset="1" stop-color="#c3cad1"/></linearGradient>
  <pattern id="perf" width="9" height="6" patternUnits="userSpaceOnUse"><rect width="9" height="6" fill="#c9cfd5"/><circle cx="4.5" cy="3" r="1.6" fill="#7d8691"/></pattern>
  <linearGradient id="suit" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9dee4"/><stop offset=".35" stop-color="#f7f8fa"/><stop offset=".6" stop-color="#ffffff"/><stop offset="1" stop-color="#d3d9df"/></linearGradient>
  <linearGradient id="glove" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b9ae6"/><stop offset="1" stop-color="#2f6fc0"/></linearGradient>
  <radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient>
  <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#05080d" stop-opacity="0"/><stop offset="1" stop-color="#05080d" stop-opacity=".55"/></linearGradient>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="bloom" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="dof"><feGaussianBlur stdDeviation="1.3"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0"/></filter>
</defs>`;

let SVG = '';
function svg() {
  if (SVG) return SVG;
  SVG = `<svg class="scene-svg" viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration: an engineer in a white cleanroom suit stands beside a lithography tool and a steel cart holding the TrustMesh chip in an open carrier.">${DEFS}
    <g filter="url(#dof)">${room()}</g>${tool()}${consoleStand()}${cart()}${engineer()}
    <rect width="${VW}" height="${VH}" fill="#0d1524" opacity=".1"/><rect width="${VW}" height="${VH}" fill="url(#vig)"/><rect width="${VW}" height="${VH}" fill="url(#shade)"/><rect width="${VW}" height="${VH}" filter="url(#grain)" opacity=".07"/></svg>`;
  return SVG;
}

// hotspot anchors, in scene coordinates
const CHIP = P(0.53, -0.3, 3.7), CHIP_TAG: [number, number] = [P(0.53, -0.55, 3.3)[0], P(0.53, -0.55, 3.3)[1] + 46], ENG: [number, number] = [232 + 130, 305 + 205];

export function mountScene(host: HTMLElement) {
  const initials = profile.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  host.innerHTML = `
  <div class="scene" id="scene">
    <div class="scene-stage" id="stage">${svg()}
      <button class="hot" id="hot-eng" type="button" aria-haspopup="dialog"><i></i>Meet the engineer</button>
      <button class="hot" id="hot-chip" type="button"><i></i>Explore the chip <span aria-hidden="true">↗</span></button>
    </div>
    <div class="scene-fade" id="scene-fade"></div>
    <div class="scene-intro"><p class="eyebrow">TrustMesh · hardware root of trust</p><p class="scene-title">Step into the fab. <span>Open the chip.</span></p><p>A six-tile RISC-V network-on-chip that proves what it runs before it may touch memory. Click the chip on the cart to explore it.</p></div>
    <a class="scene-scroll" href="#overview" id="scene-scroll">Overview <span aria-hidden="true">↓</span></a>
    <aside class="eng-panel" id="eng-panel" hidden role="dialog" aria-modal="false" aria-labelledby="eng-name">
      <button class="x" id="eng-x" type="button" aria-label="Close">×</button>
      <div class="eng-top"><span class="av" aria-hidden="true">${esc(initials)}</span><div><h3 id="eng-name">${esc(profile.name)}</h3><p class="role">${esc(profile.role)}</p></div></div>
      <p>${esc(profile.bio)}</p>
      <p class="links">${profile.links.map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</p>
    </aside>
  </div>`;
  const scene = host.querySelector<HTMLElement>('#scene')!, stage = host.querySelector<HTMLElement>('#stage')!, svgEl = stage.querySelector('svg')!;
  const panel = host.querySelector<HTMLElement>('#eng-panel')!, hotChip = host.querySelector<HTMLElement>('#hot-chip')!, hotEng = host.querySelector<HTMLElement>('#hot-eng')!;
  let vb = [0, 0, VW, VH];
  const layout = () => {
    const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
    vb = W / H < 1.3 ? [110, 0, 1000, VH] : [0, 0, VW, VH]; svgEl.setAttribute('viewBox', vb.join(' '));
    const s = Math.max(W / vb[2], H / vb[3]), ox = (W - vb[2] * s) / 2, oy = (H - vb[3] * s) / 2;
    const put = (el: HTMLElement, [x, y]: [number, number]) => { const hw = el.offsetWidth / 2 + 8; el.style.left = `${Math.min(W - hw, Math.max(hw, ox + (x - vb[0]) * s))}px`; el.style.top = `${oy + (y - vb[1]) * s}px`; };
    put(hotChip, CHIP_TAG); put(hotEng, ENG);
    stage.style.setProperty('--ox', `${ox + (CHIP[0] - vb[0]) * s}px`); stage.style.setProperty('--oy', `${oy + (CHIP[1] - vb[1]) * s}px`);
  };
  const ro = new ResizeObserver(layout); ro.observe(stage); layout();
  const go = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { location.hash = '#explore-normal'; return; }
    scene.classList.add('zooming'); setTimeout(() => { try { sessionStorage.setItem('tm-from-scene', '1'); } catch { /* storage blocked */ } location.hash = '#explore-normal'; }, 720);
  };
  hotChip.addEventListener('click', go);
  hotEng.addEventListener('click', () => { panel.hidden = !panel.hidden; hotEng.setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden) (panel.querySelector('.x') as HTMLElement).focus(); });
  host.querySelector('#eng-x')!.addEventListener('click', () => { panel.hidden = true; hotEng.setAttribute('aria-expanded', 'false'); hotEng.focus(); });
  host.querySelector('#scene-scroll')!.addEventListener('click', (e) => { e.preventDefault(); document.getElementById('overview')?.scrollIntoView({ behavior: 'smooth' }); });
  scene.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; hotEng.focus(); } });
  return () => ro.disconnect();
}
