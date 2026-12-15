import { ID_SLOT, SLOT_XY, type Attestation, type Ev, type ScenarioData } from './data';

export const K1 = 0.32;     // seconds of screen time per simulated cycle while packets are moving
export const K2 = 0.0025;   // seconds per idle cycle (long quiet stretches are compressed)
export const BURST = 8;     // gaps up to this many cycles are shown at full resolution

/** Maps simulated cycles to screen time and back, compressing idle gaps so a 9,000-cycle run plays in about a minute. */
export class Timeline {
  private c: number[] = [0]; private v: number[] = [0];
  constructor(public data: ScenarioData) {
    const set = new Set<number>([0, data.cycles]);
    for (const e of data.events) { set.add(e.t); set.add(e.t + 1); }
    const cs = [...set].filter((x) => x <= data.cycles).sort((a, b) => a - b);
    for (let i = 1; i < cs.length; i++) { this.c.push(cs[i]); this.v.push(this.v[i - 1] + Timeline.span(cs[i] - cs[i - 1])); }
  }
  private static span(d: number) { return d <= BURST ? d * K1 : BURST * K1 + (d - BURST) * K2; }
  private static unspan(s: number) { return s <= BURST * K1 ? s / K1 : BURST + (s - BURST * K1) / K2; }
  get total() { return this.v[this.v.length - 1]; }
  toVisual(cycle: number): number {
    if (cycle <= 0) return 0; if (cycle >= this.c[this.c.length - 1]) return this.total;
    let lo = 0, hi = this.c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.c[m] <= cycle) lo = m; else hi = m; }
    return this.v[lo] + Timeline.span(cycle - this.c[lo]);
  }
  toCycle(vis: number): number {
    if (vis <= 0) return 0; if (vis >= this.total) return this.c[this.c.length - 1];
    let lo = 0, hi = this.v.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.v[m] <= vis) lo = m; else hi = m; }
    return this.c[lo] + Timeline.unspan(vis - this.v[lo]);
  }
}

// ------------------------------------------------------------------------------------------------ packets
export interface Seg { from: string; to: string; t0: number; t1: number }
export interface Packet { id: number; ty: number; src: number; dst: number; seq: number; aux: number; data: string; segs: Seg[]; born: number; end: number }
const NB = (slot: number, port: number): number | null => {
  const [x, y] = SLOT_XY(slot);
  const [nx, ny] = port === 1 ? [x, y - 1] : port === 2 ? [x + 1, y] : port === 3 ? [x, y + 1] : port === 4 ? [x - 1, y] : [x, y];
  return nx < 0 || nx > 2 || ny < 0 || ny > 1 ? null : ny * 3 + nx;
};

/** Rebuilds each packet's journey (tile -> router -> ... -> router -> tile) from the RTL's inject / hop events. */
export function buildPackets(events: Ev[]): Packet[] {
  const pk: Packet[] = []; const waiting = new Map<string, Packet[]>();
  const key = (e: Ev, loc: string) => `${loc}|${e.ty}|${e.src}|${e.dst}|${e.seq}|${e.aux}|${e.data}`;
  for (const e of events) {
    if (e.k === 'inject') {
      const p: Packet = { id: pk.length, ty: e.ty, src: e.src, dst: e.dst, seq: e.seq, aux: e.aux, data: e.data, segs: [{ from: `T${e.r}`, to: `R${e.r}`, t0: e.t - 1, t1: e.t }], born: e.t - 1, end: e.t + 1 };
      pk.push(p); const k = key(e, `R${e.r}`); (waiting.get(k) ?? waiting.set(k, []).get(k)!).push(p);
    } else if (e.k === 'hop') {
      const k = key(e, `R${e.r}`); const q = waiting.get(k); const p = q?.shift(); if (!p) continue;
      if (e.o === 0) { p.segs.push({ from: `R${e.r}`, to: `T${e.r}`, t0: e.t, t1: e.t + 1 }); p.end = e.t + 2; }
      else { const n = NB(e.r, e.o); if (n === null) { p.end = e.t + 1; continue; } p.segs.push({ from: `R${e.r}`, to: `R${n}`, t0: e.t, t1: e.t + 1 }); p.end = e.t + 2;
        const k2 = key(e, `R${n}`); (waiting.get(k2) ?? waiting.set(k2, []).get(k2)!).push(p); }
    }
  }
  return pk;
}

// ------------------------------------------------------------------------------------------------ state at a cycle
export interface SimState {
  cycle: number; auth: Set<number>; uart: Record<number, string[]>; cpu: Record<number, 'OK' | 'DENIED' | 'RUNNING'>;
  rot: string; agent: Record<number, string>; tampered: boolean; gateFlash: { t: number; src: number; ok: boolean } | null;
  stats: { accepted: number; refused: number; dropped: number }; attest: Attestation | null; beatIndex: number; recent: Ev[];
  ctlFlash: { t: number; kind: 'drop' | 'grant' | 'revoke'; target: number } | null;
}
export function stateAt(data: ScenarioData, cycle: number): SimState {
  const s: SimState = { cycle, auth: new Set(), uart: { 1: [], 4: [] }, cpu: { 1: 'RUNNING', 4: 'RUNNING' }, rot: 'Booting', agent: { 1: 'Idle', 4: 'Idle' }, tampered: false, gateFlash: null,
    stats: { accepted: 0, refused: 0, dropped: 0 }, attest: null, beatIndex: -1, recent: [], ctlFlash: null };
  for (const e of data.events) {
    if (e.t > cycle) break;
    switch (e.k) {
      case 'auth': if (e.op === 'grant') s.auth.add(e.target); else s.auth.delete(e.target); s.ctlFlash = { t: e.t, kind: e.op, target: e.target }; break;
      case 'gate': e.ok ? s.stats.accepted++ : s.stats.refused++; s.gateFlash = { t: e.t, src: e.src, ok: !!e.ok }; break;
      case 'ctl_drop': s.stats.dropped++; s.ctlFlash = { t: e.t, kind: 'drop', target: e.target }; break;
      case 'tamper': s.tampered = true; break;
      case 'rot': s.rot = e.ph === 'challenge' ? 'Challenging tile ' + e.tgt : e.ph === 'evidence' ? 'Verifying evidence' : e.ph === 'pass' ? 'Granted tile ' + e.tgt : e.ph === 'fail' ? 'Refused tile ' + e.tgt : e.ph === 'revoke_cmd' ? 'Revoked tile ' + e.tgt : s.rot; break;
      case 'agent': s.agent[e.tile] = e.ph === 'measure_start' ? 'hashing IMEM' : e.ph === 'measure_done' ? 'computing MAC' : 'sending evidence'; break;
    }
  }
  for (const a of data.attestations) { if (a.t_decision <= cycle) s.attest = a; if (a.t_evidence <= cycle) s.agent[a.tile] = 'Idle'; }
  for (const [tile, lines] of Object.entries(data.uart)) for (const l of lines) if (l.t <= cycle) { s.uart[+tile].push(l.text); s.cpu[+tile] = l.text.endsWith('OK') ? 'OK' : 'DENIED'; }
  data.beats.forEach((b, i) => { if (b.t <= cycle) s.beatIndex = i; });
  s.recent = data.events.filter((e) => e.t <= cycle && (e.k === 'inject' || e.k === 'gate' || e.k === 'auth' || e.k === 'rot' || e.k === 'ctl_drop' || e.k === 'ext_inject')).slice(-14);
  return s;
}

export const nodeSlot = (id: number) => ID_SLOT[id];
export const TYPE_CLASS: Record<number, 'mem' | 'attest' | 'ctl'> = { 1: 'mem', 2: 'mem', 3: 'mem', 4: 'attest', 5: 'attest', 6: 'ctl', 7: 'ctl' };
