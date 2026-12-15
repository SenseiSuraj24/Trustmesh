import { ID_SLOT, SLOT_ID, SLOT_XY, type Ev } from './data';
import { NODES } from './content';
import type { Packet, SimState } from './engine';
import { TYPE_CLASS } from './engine';

const NS = 'http://www.w3.org/2000/svg';
const CW = 300, CH = 250, OX = 16, OY = 18;
const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); parent?.appendChild(e); return e;
};
const router = (s: number): [number, number] => { const [x, y] = SLOT_XY(s); return [OX + x * CW + 40, OY + y * CH + 40]; };
const tilePt = (s: number): [number, number] => { const [x, y] = SLOT_XY(s); return [OX + x * CW + 110, OY + y * CH + 66]; };
const TYPE_LABEL: Record<number, string> = { 1: 'READ', 2: 'WRITE', 3: 'RESP', 4: 'CHALLENGE', 5: 'EVIDENCE', 6: 'GRANT', 7: 'REVOKE' };
export const pktLabel = (ty: number, seq: number) => (ty === 5 ? `EVID ${seq + 1}/8` : ty === 4 ? `CHAL ${seq + 1}/2` : TYPE_LABEL[ty] ?? 'PKT');

interface CardRefs { g: SVGGElement; rect: SVGRectElement; status: SVGTextElement; l1: SVGTextElement; l2: SVGTextElement; l3: SVGTextElement; badge: SVGTextElement; flash: SVGRectElement }

export class View2D {
  readonly svg: SVGSVGElement; private cards = new Map<number, CardRefs>(); private routers = new Map<number, SVGCircleElement>();
  private links: { a: number; b: number; line: SVGLineElement }[] = []; private pktLayer: SVGGElement; private pool = new Map<number, SVGGElement>();
  constructor(host: HTMLElement, private onSelect: (id: number | null) => void) {
    this.svg = el('svg', { viewBox: '0 0 932 536', role: 'group', 'aria-label': '2D network view: six tiles in a 3 by 2 mesh', class: 'v2d' });
    host.appendChild(this.svg);
    const defs = el('defs', {}, this.svg);
    defs.innerHTML = `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    const gl = el('g', {}, this.svg);
    for (let s = 0; s < 6; s++) { const [x, y] = SLOT_XY(s);
      if (x < 2) this.links.push({ a: s, b: s + 1, line: this.link(gl, s, s + 1) });
      if (y < 1) this.links.push({ a: s, b: s + 3, line: this.link(gl, s, s + 3) }); }
    for (let s = 0; s < 6; s++) this.buildTile(s);
    this.pktLayer = el('g', { 'aria-hidden': 'true' }, this.svg);
    this.svg.addEventListener('click', (e) => { if (e.target === this.svg) this.onSelect(null); });
  }
  private link(parent: Element, a: number, b: number) { const [x1, y1] = router(a), [x2, y2] = router(b); return el('line', { x1, y1, x2, y2, class: 'lnk' }, parent); }
  private buildTile(s: number) {
    const id = SLOT_ID[s], info = NODES[id]; const [x, y] = SLOT_XY(s); const ox = OX + x * CW, oy = OY + y * CH;
    const [rx, ry] = router(s), [tx, ty] = tilePt(s);
    el('line', { x1: rx, y1: ry, x2: tx, y2: ty, class: 'stub' }, this.svg);
    const g = el('g', { class: 'card', tabindex: 0, role: 'button', 'aria-label': `${info.name}. ${info.role}. Press Enter to inspect.`, 'data-node': id }, this.svg) as SVGGElement;
    const rect = el('rect', { x: ox + 70, y: oy + 62, width: 206, height: 150, rx: 14, class: 'card-bg' }, g) as SVGRectElement;
    const flash = el('rect', { x: ox + 70, y: oy + 62, width: 206, height: 150, rx: 14, class: 'card-flash' }, g) as SVGRectElement;
    el('text', { x: ox + 86, y: oy + 88, class: 'card-name' }, g).textContent = info.name;
    el('text', { x: ox + 86, y: oy + 106, class: 'card-role' }, g).textContent = info.role;
    const badge = el('text', { x: ox + 262, y: oy + 88, class: 'card-badge', 'text-anchor': 'end' }, g) as SVGTextElement;
    const status = el('text', { x: ox + 86, y: oy + 138, class: 'card-status' }, g) as SVGTextElement;
    const l1 = el('text', { x: ox + 86, y: oy + 160, class: 'card-line' }, g) as SVGTextElement;
    const l2 = el('text', { x: ox + 86, y: oy + 178, class: 'card-line' }, g) as SVGTextElement;
    const l3 = el('text', { x: ox + 86, y: oy + 196, class: 'card-line' }, g) as SVGTextElement;
    g.addEventListener('click', (e) => { e.stopPropagation(); this.onSelect(id); });
    g.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') { e.preventDefault(); this.onSelect(id); } });
    this.cards.set(id, { g, rect, status, l1, l2, l3, badge, flash });
    const c = el('circle', { cx: rx, cy: ry, r: 15, class: 'rtr' }, this.svg) as SVGCircleElement; this.routers.set(s, c);
    el('text', { x: rx, y: ry + 4, class: 'rtr-t', 'text-anchor': 'middle' }, this.svg).textContent = `R${id}`;
  }

  private pos(loc: string): [number, number] { const s = +loc.slice(1); return loc[0] === 'R' ? router(s) : tilePt(s); }

  render(st: SimState, pkts: Packet[], selected: number | null, focus: string[]) {
    const c = st.cycle;
    // card text
    const ok = (b: boolean) => (b ? '✓' : '✕');
    const set = (id: number, status: string, l1 = '', l2 = '', l3 = '', cls = '', badge = '') => { const r = this.cards.get(id)!; r.status.textContent = status; r.l1.textContent = l1; r.l2.textContent = l2; r.l3.textContent = l3;
      r.g.setAttribute('data-state', cls); r.badge.textContent = badge; };
    set(0, st.rot, `nonce draws: ${st.attest || /Challeng|Verif|Grant|Refus/.test(st.rot) ? '≥ 1' : '0'}`, st.attest ? `last: ${st.attest.hw_decision === 'pass' ? 'trusted' : 'untrusted'} (${st.attest.challenge_to_decision_cycles} cycles)` : 'no attestation yet', '', /Refus|Revok/.test(st.rot) ? 'fail' : /Grant/.test(st.rot) ? 'ok' : /Challeng|Verif/.test(st.rot) ? 'busy' : 'idle');
    for (const id of [1, 4]) {
      const cpu = st.cpu[id], ag = st.agent[id]; const last = st.uart[id].at(-1) ?? '(no output yet)';
      set(id, cpu === 'OK' ? '✓ memory access OK' : cpu === 'DENIED' ? '✕ memory access refused' : 'running…', ag !== 'Idle' ? `⟳ ${ag}` : `UART: ${last}`, id === 1 && st.tampered ? '⚠ firmware bit flipped' : '', '', ag !== 'Idle' ? 'busy' : cpu === 'OK' ? 'ok' : cpu === 'DENIED' ? 'fail' : 'idle',
        ag !== 'Idle' ? 'MEASURING' : id === 1 ? 'ENROLLED' : 'NOT ENROLLED');
    }
    const rr = (id: number) => st.auth.has(id);
    set(2, 'Access gate', `permit  A ${ok(rr(1))}   B ${ok(rr(4))}   ext ${ok(rr(6))}`, `accepted ${st.stats.accepted}  ·  refused ${st.stats.refused}`, `forged control dropped ${st.stats.dropped}`, st.gateFlash && c - st.gateFlash.t < 3 ? (st.gateFlash.ok ? 'ok' : 'fail') : 'idle');
    set(6, 'Outside the trust boundary', 'stamps its own source ID', '', '', st.ctlFlash?.kind === 'drop' && c - st.ctlFlash.t < 4 ? 'fail' : 'idle');
    set(5, 'Router only', 'no endpoint', '', '', 'idle');
    // flashes
    const fl = (id: number, on: boolean, ok: boolean) => this.cards.get(id)!.flash.setAttribute('class', 'card-flash' + (on ? (ok ? ' on-ok' : ' on-fail') : ''));
    fl(2, !!st.gateFlash && c - st.gateFlash.t < 2.5, !!st.gateFlash?.ok);
    for (const [id, card] of this.cards) { card.g.classList.toggle('selected', id === selected); const key = NODES[id].key; card.g.classList.toggle('focus', focus.includes(key)); }
    // active links / routers
    const hot = new Set<string>(); const hotR = new Set<number>();
    const live: Packet[] = [];
    for (const p of pkts) { if (c < p.born || c > p.end) continue; live.push(p); }
    for (const p of live) for (const sg of p.segs) if (c >= sg.t0 && c <= sg.t1 + 0.25) { if (sg.from[0] === 'R' && sg.to[0] === 'R') hot.add(`${Math.min(+sg.from.slice(1), +sg.to.slice(1))}-${Math.max(+sg.from.slice(1), +sg.to.slice(1))}`); if (sg.to[0] === 'R') hotR.add(+sg.to.slice(1)); }
    for (const l of this.links) l.line.classList.toggle('hot', hot.has(`${l.a}-${l.b}`));
    for (const [s, circ] of this.routers) circ.classList.toggle('hot', hotR.has(s));
    // packets
    const seen = new Set<number>();
    for (const p of live) {
      let from = p.segs[0].from, to = p.segs[0].from, f = 0;
      for (const sg of p.segs) { if (c >= sg.t0 && c <= sg.t1) { from = sg.from; to = sg.to; f = (c - sg.t0) / (sg.t1 - sg.t0); break; } if (c > sg.t1) { from = sg.to; to = sg.to; f = 0; } }
      if (c < p.segs[0].t0) continue;
      const [x1, y1] = this.pos(from), [x2, y2] = this.pos(to); const x = x1 + (x2 - x1) * f, y = y1 + (y2 - y1) * f;
      let g = this.pool.get(p.id);
      if (!g) { g = this.makePacket(p); this.pool.set(p.id, g); }
      g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); seen.add(p.id);
    }
    for (const [id, g] of this.pool) if (!seen.has(id)) { g.remove(); this.pool.delete(id); }
  }
  private makePacket(p: Packet) {
    const cls = TYPE_CLASS[p.ty] ?? 'mem'; const g = el('g', { class: `pkt pkt-${cls}${p.ty === 3 && p.aux & 1 ? ' pkt-refused' : ''}` }, this.pktLayer) as SVGGElement;
    if (cls === 'attest') el('path', { d: 'M0 -9 L9 0 L0 9 L-9 0 Z', class: 'pkt-shape' }, g);
    else if (cls === 'ctl') el('rect', { x: -7, y: -7, width: 14, height: 14, rx: 2, class: 'pkt-shape' }, g);
    else el('circle', { r: 6.5, class: 'pkt-shape' }, g);
    const t = el('text', { x: 12, y: -10, class: 'pkt-label' }, g); t.textContent = p.ty === 3 && p.aux & 1 ? 'REFUSED' : pktLabel(p.ty, p.seq);
    return g;
  }
  destroy() { this.svg.remove(); }
}
export type { Ev };
