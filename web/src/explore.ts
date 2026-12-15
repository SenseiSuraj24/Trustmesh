import { scenarioOrder, scenarios, synthesis, type Ev, type ScenarioData } from './data';
import { GLOSSARY, NODES } from './content';
import { buildPackets, stateAt, Timeline, type Packet, type SimState } from './engine';
import { View2D, pktLabel } from './view2d';
import type { View3D } from './view3d';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const KIND_ICON: Record<string, string> = { info: '●', ok: '✓', fail: '✕', pq: '◆' };
const KIND_LABEL: Record<string, string> = { info: 'Step', ok: 'Accepted', fail: 'Refused', pq: 'Post-quantum layer' };

/** Highlights glossary terms inside prose so a newcomer can click for a definition. */
function glossify(text: string): string {
  let out = esc(text);
  for (const g of GLOSSARY) { const re = new RegExp(`\\b(${g.term.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/ \\\/ /g, '|')})\\b`, 'i'); out = out.replace(re, (m) => `<button type="button" class="term" data-term="${esc(g.term)}">${m}</button>`); }
  return out;
}

export function mountExplore(root: HTMLElement, initial: string, openGlossary: (term: string) => void) {
  let sid = scenarioOrder.includes(initial) ? initial : 'normal';
  let data: ScenarioData = scenarios[sid]; let tl = new Timeline(data); let pkts: Packet[] = buildPackets(data.events);
  let vnow = 0, playing = false, speed = 1, guided = true, mode: 'presentation' | 'learning' = 'learning', view: '2d' | '3d' = new URLSearchParams(location.search).get('view') === '2d' ? '2d' : '3d';
  let selected: number | null = null, hold = 0, lastBeat = -1, raf = 0, last = performance.now(), tab: 'story' | 'packets' | 'inspect' = 'story';
  let walk = false; let v2: View2D | null = null, v3: View3D | null = null, v3Loading = false, st: SimState = stateAt(data, 0);

  root.innerHTML = `
  <div class="ex mode-learning" id="ex">
    <header class="ex-head">
      <div><h1>Chip explorer</h1><p class="lede">Follow attestation and memory traffic across the six-tile RISC-V network, replayed packet by packet from the RTL simulation.</p></div>
      <div class="ex-controls">
        <div class="seg" role="group" aria-label="Mode"><button type="button" data-mode="presentation" aria-pressed="false">Presentation</button><button type="button" data-mode="learning" aria-pressed="true">Learning</button></div>
        <button type="button" class="btn-demo" id="b-demo">Watch the demo</button>
        <button type="button" class="btn-walk" id="b-walk">Full walkthrough</button>
      </div>
    </header>
    <div class="ex-bar">
      <div class="scn-tabs" role="tablist" aria-label="Scenario">${scenarioOrder.map((id, i) => `<button role="tab" type="button" data-scn="${id}" aria-selected="${id === sid}"><span class="n">${i + 1}</span><b>${esc(scenarios[id].title)}</b></button>`).join('')}</div>
      <div class="ex-tools">
        <button type="button" class="tool" id="b-view" data-view="${view === '3d' ? '2d' : '3d'}">${view === '3d' ? '2D network' : '3D chip'}</button>
        <div class="cam3d" id="cam3d" hidden role="group" aria-label="3D camera">
          <button type="button" class="tool" data-cam="top">Top</button><button type="button" class="tool" data-cam="angled">Angled</button><button type="button" class="tool" data-cam="reset">Reset</button>
          <button type="button" class="tool" id="b-vopt" aria-expanded="false" aria-controls="vopt"><span class="car" aria-hidden="true">▶</span> View options</button>
          <div class="vopt" id="vopt" hidden>
            <label class="vsel"><span class="sr">Camera</span><select id="v-preset"><option value="angled">Angled</option><option value="top">Top</option><option value="front">Front</option><option value="side">Side</option></select></label>
            <button type="button" class="tool sq" data-pan="-1,0" aria-label="Pan left">←</button><button type="button" class="tool sq" data-pan="1,0" aria-label="Pan right">→</button>
            <button type="button" class="tool sq" data-pan="0,1" aria-label="Pan forward">↑</button><button type="button" class="tool sq" data-pan="0,-1" aria-label="Pan back">↓</button>
            <button type="button" class="tool sq" data-zoom="0.85" aria-label="Zoom in">+</button><button type="button" class="tool sq" data-zoom="1.18" aria-label="Zoom out">−</button>
            <button type="button" class="tool on" id="v-labels" aria-pressed="true">Labels</button>
          </div>
        </div>
      </div>
    </div>
    <div class="stage" id="stage"><div class="stage-inner" id="stage-inner"></div>
      <div class="sel-card" id="sel-card" hidden></div>
      <div class="legend" aria-label="Packet legend"><span><i class="sh c mem"></i>memory access</span><span><i class="sh d att"></i>attestation</span><span><i class="sh s ctl"></i>control (grant / revoke)</span><span><i class="sh c ref"></i>refused response</span></div></div>
    <section class="caption" aria-live="polite" aria-atomic="true"><div class="cap-meta"><span class="cap-kind" id="cap-kind"></span><span id="cap-step"></span><span id="cap-cycle"></span><span id="cap-walk"></span></div><h2 id="cap-title"></h2><p id="cap-text"></p><p class="cap-tags" id="cap-tags"></p></section>
    <p class="ex-note">Conceptual drawing: tiles, routers and links follow the RTL; sizes and positions are illustrative, not a place-and-route floorplan. Area figures are in Results.</p>
    <section class="transport" aria-label="Playback">
      <div class="tr-btns"><button type="button" id="b-prev" aria-label="Previous step">⏮</button><button type="button" id="b-play" class="primary" aria-label="Play">▶ Play</button><button type="button" id="b-next" aria-label="Next step">⏭</button><button type="button" id="b-restart" aria-label="Restart">↺</button>
        <label class="sel">Speed <select id="speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
        <label class="chk"><input type="checkbox" id="guided" checked> Pause at each step</label></div>
      <div class="scrub"><input type="range" id="scrub" min="0" max="1000" value="0" aria-label="Position in the simulation"><div class="marks" id="marks" aria-hidden="true"></div></div>
    </section>
    <div class="ex-grid learning-only">
      <aside class="side" aria-label="Details">
        <div class="tabs" role="tablist"><button role="tab" data-tab="story" aria-selected="true">Story</button><button role="tab" data-tab="packets" aria-selected="false">Packets</button><button role="tab" data-tab="inspect" aria-selected="false">Inspect</button></div>
        <div class="tabpanel" id="tp-story"></div><div class="tabpanel" id="tp-packets" hidden></div><div class="tabpanel" id="tp-inspect" hidden></div>
      </aside>
      <section class="consoles" aria-label="UART output"><div class="term-box"><h3>CPU A · UART</h3><pre id="u1" tabindex="0">—</pre></div><div class="term-box"><h3>CPU B · UART</h3><pre id="u4" tabindex="0">—</pre></div></section>
    </div>
  </div>`;
  const $ = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  try { if (sessionStorage.getItem('tm-from-scene')) { sessionStorage.removeItem('tm-from-scene'); $('#ex').classList.add('from-scene'); } } catch { /* storage blocked */ }
  const ex = $('#ex'), inner = $('#stage-inner'), scrub = $<HTMLInputElement>('#scrub');

  const select = (id: number | null) => { selected = id; if (id !== null) setTab('inspect'); renderInspect(); draw(); };
  v2 = new View2D(inner, select);

  // ---------------------------------------------------------------- views
  async function setView(v: '2d' | '3d') {
    view = v; const vb = $('#b-view'); vb.dataset.view = v === '3d' ? '2d' : '3d'; vb.textContent = v === '3d' ? '2D network' : '3D chip';
    if (v === '3d') {
      if (!v3 && !v3Loading) { v3Loading = true; const { View3D: V } = await import('./view3d'); v3Loading = false; const inst = new V(inner, select); if (!inst.ok) { view = '2d'; (inner.querySelector('.view-note') ?? inner.appendChild(Object.assign(document.createElement('p'), { className: 'view-note', textContent: 'WebGL is not available here, so the 2D network view stays on.' }))); return setView('2d'); } v3 = inst; }
    }
    v2!.svg.style.display = v === '2d' ? '' : 'none'; (v3?.['r']?.domElement as HTMLElement | undefined)?.style.setProperty('display', v === '3d' ? '' : 'none');
    inner.querySelector('.v3d-labels')?.setAttribute('style', v === '3d' ? '' : 'display:none'); $('#cam3d').hidden = v !== '3d'; if (v !== '3d') { $('#vopt').hidden = true; $('#b-vopt').setAttribute('aria-expanded', 'false'); } ex.classList.toggle('is3d', v === '3d'); v3?.resize(); draw();
  }

  function startDemo() {
    vnow = 0; lastBeat = -1; hold = 0; guided = true; ($('#guided') as HTMLInputElement).checked = true; playing = true; last = performance.now(); updatePlayBtn(); draw();
    $('#stage').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }
  // ---------------------------------------------------------------- scenario
  function loadScenario(id: string) {
    sid = id; data = scenarios[id]; tl = new Timeline(data); pkts = buildPackets(data.events); vnow = 0; hold = 0; lastBeat = -1; playing = false; st = stateAt(data, 0);
    root.querySelectorAll<HTMLElement>('[data-scn]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.scn === id)));
    buildMarks(); renderStory(); renderPackets(); try { history.replaceState(null, '', `#explore-${id}`); } catch { /* sandboxed frame */ } draw(); updatePlayBtn();
  }
  function buildMarks() { $('#marks').innerHTML = data.beats.map((b, i) => `<i class="${b.kind}" style="left:${(tl.toVisual(b.t) / tl.total) * 100}%" title="${esc(b.title)}"></i>`).join('') + data.attestations.map((a) => `<u class="${a.hw_decision}" style="left:${(tl.toVisual(a.t_challenge) / tl.total) * 100}%;width:${((tl.toVisual(a.t_decision) - tl.toVisual(a.t_challenge)) / tl.total) * 100}%"></u>`).join(''); }

  // ---------------------------------------------------------------- panels
  function renderStory() {
    $('#tp-story').innerHTML = `<p class="summary">${esc(data.summary)}</p><ol class="beats">${data.beats.map((b, i) => `<li><button type="button" class="beat ${b.kind}" data-beat="${i}" aria-current="false"><span class="b-ic" aria-hidden="true">${KIND_ICON[b.kind]}</span><span class="b-t"><b>${esc(b.title)}</b><small>cycle ${fmt(b.t)} · ${KIND_LABEL[b.kind]}</small></span></button></li>`).join('')}</ol>`;
  }
  function renderPackets() { $('#tp-packets').innerHTML = `<p class="hint">The most recent events up to the current cycle, straight from the simulation trace.</p><ol class="plog" id="plog"></ol>`; }
  const nid = (n: number) => NODES[n]?.name ?? `node ${n}`;
  function describe(e: Ev): string {
    switch (e.k) {
      case 'inject': return `<b>${pktLabel(e.ty, e.seq)}</b> ${esc(nid(e.src))} → ${esc(nid(e.dst))}${e.ty === 1 || e.ty === 2 ? ` · word ${e.aux & 255}` : e.ty === 6 || e.ty === 7 ? ` · target ${esc(nid(e.aux & 15))}` : ''}`;
      case 'gate': return `<b>Gate</b> ${esc(nid(e.src))} ${e.op === 'wr' ? 'write' : 'read'} <span class="${e.ok ? 'ok' : 'fail'}">${e.ok ? 'accepted' : 'refused'}</span>`;
      case 'auth': return `<b>Gate</b> ${e.op === 'grant' ? 'granted' : 'revoked'} ${esc(nid(e.target))}`;
      case 'rot': return `<b>Root of trust</b> ${esc(e.ph)}${e.tgt !== undefined ? ' · ' + esc(nid(e.tgt)) : ''}`;
      case 'ctl_drop': return `<b>Gate</b> <span class="fail">dropped forged ${esc(e.op)}</span> from ${esc(nid(e.src))}`;
      case 'ext_inject': return `<b>Untrusted port</b> sent a packet claiming source ${e.claimed_src}; stamped as ${e.stamped_src}`;
      default: return esc(e.k);
    }
  }
  function renderInspect() {
    const el = $('#tp-inspect');
    if (selected === null) { el.innerHTML = `<p class="hint">Select a tile in the diagram (click or press Enter) to see what it is, what is inside it and what it would mean if it were compromised.</p><ul class="pick">${Object.values(NODES).map((n) => `<li><button type="button" data-pick="${n.id}">${esc(n.name)}<small>${esc(n.role)}</small></button></li>`).join('')}</ul>`; return; }
    const n = NODES[selected]; const sb = synthesis.blocks; const area = selected === 1 || selected === 4 ? sb.tile_cpu : selected === 0 ? sb.tile_rot : selected === 2 ? sb.tile_mem : selected === 6 ? sb.tile_ext : sb.noc_router;
    el.innerHTML = `<h3>${esc(n.name)}</h3><p class="role">${esc(n.role)}</p><p>${glossify(n.blurb)}</p>
      <h4>Inside</h4><ul>${n.blocks.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      <h4>Analogy</h4><p>${esc(n.learn)}</p><h4>If it were compromised</h4><p>${esc(n.compromised)}</p>
      ${area && area.lut ? `<h4>Measured size</h4><p class="mono">${fmt(area.lut)} LUT · ${fmt(area.ff)} FF${area.bram ? ' · ' + area.bram + ' BRAM' : ''}<br><small>Yosys, Xilinx 7-series, post-synthesis estimate. Includes the whole tile.</small></p>` : ''}
      <button type="button" class="ghost" data-pick="-1">Back to all tiles</button>`;
  }
  function setTab(t: typeof tab) { tab = t; root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t))); (['story', 'packets', 'inspect'] as const).forEach((x) => (($(`#tp-${x}`).hidden = x !== t))); }

  // ---------------------------------------------------------------- draw
  function curBeat() { return st.beatIndex >= 0 ? data.beats[st.beatIndex] : data.beats[0]; }
  function draw() {
    const cycle = tl.toCycle(vnow); st = stateAt(data, cycle); const b = curBeat(); const focus = b?.focus ?? [];
    if (view === '2d') v2!.render(st, pkts, selected, focus); else v3?.render(st, pkts, selected, focus);
    $('#cap-kind').textContent = `${KIND_ICON[b.kind]} ${KIND_LABEL[b.kind]}`; $('#cap-kind').className = 'cap-kind ' + b.kind; $('#cap-step').textContent = `Step ${Math.max(st.beatIndex, 0) + 1} of ${data.beats.length}`;
    $('#cap-cycle').textContent = `cycle ${fmt(cycle)} / ${fmt(data.cycles)}`; $('#cap-title').textContent = b.title; $('#cap-text').innerHTML = mode === 'learning' ? glossify(b.text) : esc(b.text);
    const fnames = focus.map((k) => Object.values(NODES).find((n) => n.key === k)?.name).filter(Boolean);
    $('#cap-tags').textContent = `${data.title}${fnames.length ? ' · ' + fnames.join(' · ') : ''}`; $('#cap-walk').textContent = walk ? `Walkthrough ${scenarioOrder.indexOf(sid) + 1} of ${scenarioOrder.length}` : '';
    const sc = $('#sel-card'); if (selected === null || view !== '3d') sc.hidden = true; else { const n = NODES[selected]; sc.hidden = false; sc.innerHTML = `<b>N${n.id} · ${esc(n.name)}</b><span>${esc(n.role)}</span><button type="button" data-tab="inspect" class="lnk">Details ↓</button>`; }
    scrub.value = String(Math.round((vnow / tl.total) * 1000));
    root.querySelectorAll<HTMLElement>('.beat').forEach((x, i) => { const on = i === st.beatIndex; x.classList.toggle('current', on); x.setAttribute('aria-current', String(on)); });
    for (const t of [1, 4]) $('#u' + t).textContent = st.uart[t].length ? st.uart[t].map((l) => '> ' + l).join('\n') : '—';
    if (tab === 'packets') $('#plog').innerHTML = [...st.recent].reverse().map((e) => `<li><span class="c">${fmt(e.t)}</span><span>${describe(e)}</span></li>`).join('');
  }
  function updatePlayBtn() { const b = $('#b-play'); b.innerHTML = playing ? '⏸ Pause' : st.cycle >= data.cycles - 1 ? '↺ Replay' : '▶ Play'; b.setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
  function seekBeat(i: number) { const b = data.beats[Math.max(0, Math.min(data.beats.length - 1, i))]; vnow = tl.toVisual(b.t); lastBeat = data.beats.indexOf(b); hold = 0; playing = false; updatePlayBtn(); draw(); }
  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      if (hold > 0) hold -= dt;
      else {
        vnow += dt * speed;
        if (guided) { const nb = data.beats.findIndex((b, i) => i > lastBeat && tl.toVisual(b.t) <= vnow); if (nb >= 0) { lastBeat = nb; vnow = tl.toVisual(data.beats[nb].t); hold = Math.min(6, 1.4 + data.beats[nb].text.length * 0.03) / speed; } }
        if (vnow >= tl.total) { vnow = tl.total; playing = false; updatePlayBtn();
          const nx = scenarioOrder.indexOf(sid) + 1; if (walk && nx < scenarioOrder.length) { loadScenario(scenarioOrder[nx]); startDemo(); } else walk = false; }
      }
      draw();
    } else if (view === '3d') draw();
    raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- events
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const q = (s: string) => t.closest<HTMLElement>(s);
    const scn = q('[data-scn]'); if (scn) { walk = false; return loadScenario(scn.dataset.scn!); }
    const md = q('[data-mode]'); if (md) { mode = md.dataset.mode as typeof mode; ex.classList.toggle('mode-learning', mode === 'learning'); ex.classList.toggle('mode-presentation', mode === 'presentation'); root.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.mode === mode))); draw(); return; }
    const vw = q('[data-view]'); if (vw) return void setView(vw.dataset.view as '2d' | '3d');
    const cam = q('[data-cam]'); if (cam) { const c = cam.dataset.cam!; if (c === 'reset') v3?.reset(); else v3?.preset(c); ($('#v-preset') as HTMLSelectElement).value = c === 'reset' ? 'angled' : c; return; }
    if (q('#b-vopt')) { const o = $('#vopt'); o.hidden = !o.hidden; $('#b-vopt').setAttribute('aria-expanded', String(!o.hidden)); return; }
    const pn = q('[data-pan]'); if (pn) { const [dx, dz] = pn.dataset.pan!.split(',').map(Number); return v3?.pan(dx, dz); }
    const zm = q('[data-zoom]'); if (zm) return v3?.zoom(+zm.dataset.zoom!);
    if (q('#v-labels')) { const b = $('#v-labels'); const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); v3?.setLabels(on); return; }
    if (q('#b-demo')) { walk = false; startDemo(); return; }
    if (q('#b-walk')) { walk = true; if (sid !== scenarioOrder[0]) loadScenario(scenarioOrder[0]); startDemo(); return; }
    const tb = q('[data-tab]'); if (tb) { setTab(tb.dataset.tab as typeof tab); if (tb.classList.contains('lnk')) root.querySelector('.side')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); return; }
    const bt = q('[data-beat]'); if (bt) return seekBeat(+bt.dataset.beat!);
    const pk = q('[data-pick]'); if (pk) { const n = +pk.dataset.pick!; selected = n < 0 ? null : n; renderInspect(); draw(); return; }
    const term = q('[data-term]'); if (term) return openGlossary(term.dataset.term!);
    if (q('#b-play')) { if (!playing && st.cycle >= data.cycles - 1) { vnow = 0; lastBeat = -1; } playing = !playing; hold = 0; last = performance.now(); updatePlayBtn(); return; }
    if (q('#b-next')) return seekBeat(Math.max(0, st.beatIndex) + 1); if (q('#b-prev')) return seekBeat(Math.max(0, st.beatIndex) - 1);
    if (q('#b-restart')) { vnow = 0; lastBeat = -1; hold = 0; playing = true; updatePlayBtn(); draw(); }
  });
  scrub.addEventListener('input', () => { vnow = (+scrub.value / 1000) * tl.total; lastBeat = data.beats.reduce((a, b, i) => (tl.toVisual(b.t) <= vnow ? i : a), -1); hold = 0; draw(); });
  $<HTMLSelectElement>('#speed').addEventListener('change', (e) => (speed = +(e.target as HTMLSelectElement).value));
  $<HTMLSelectElement>('#v-preset').addEventListener('change', (e) => v3?.preset((e.target as HTMLSelectElement).value));
  $<HTMLInputElement>('#guided').addEventListener('change', (e) => (guided = (e.target as HTMLInputElement).checked));
  const key = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,select,textarea')) return;
    if (e.key === ' ' && !(e.target as HTMLElement).closest('button,[role=button]')) { e.preventDefault(); ($('#b-play') as HTMLElement).click(); }
    if (e.key === 'ArrowRight' && !(e.target as HTMLElement).closest('svg,canvas')) seekBeat(Math.max(0, st.beatIndex) + 1); if (e.key === 'ArrowLeft' && !(e.target as HTMLElement).closest('svg,canvas')) seekBeat(Math.max(0, st.beatIndex) - 1);
  };
  document.addEventListener('keydown', key);

  buildMarks(); renderStory(); renderPackets(); renderInspect(); setTab('story'); draw(); updatePlayBtn();
  if (view === '3d') void setView('3d');
  last = performance.now(); raf = requestAnimationFrame(frame);
  if (!reduceMotion && new URLSearchParams(location.search).get('autoplay') === '1') { playing = true; updatePlayBtn(); }
  return {
    play() { playing = true; updatePlayBtn(); }, loadScenario, setView,
    destroy() { cancelAnimationFrame(raf); document.removeEventListener('keydown', key); v2?.destroy(); v3?.destroy(); root.innerHTML = ''; },
    api: { get cycle() { return st.cycle; }, get playing() { return playing; } }
  };
}
