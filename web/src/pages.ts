import { mountScene } from './scene';
import { buildFacts as F, meta, scenarioOrder, scenarios, synthesis, synthHistory, type Attestation } from './data';
import { GLOSSARY, NODES } from './content';
import { hex, leBytes, macTag, sha3hex, unhex, verifyMl } from './crypto';
import { buildPackets, stateAt, Timeline } from './engine';
import { View2D } from './view2d';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const short = (h: string, n = 10) => (h.length > n * 2 + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h);
const badge = (kind: 'sim' | 'synth' | 'none' | 'test', text?: string) => `<span class="badge b-${kind}">${text ?? { sim: 'RTL simulation', synth: 'Post-synthesis estimate', none: 'Not measured', test: 'Automated test' }[kind]}</span>`;
const normal = scenarios.normal, att0 = normal.attestations[0];

// ============================================================================================ HOME
export function home(root: HTMLElement) {
  const lat = normal.latency; const sb = synthesis.blocks;
  root.innerHTML = `
  <section class="scene-host" id="scene-host"></section>
  <section class="hero" id="overview"><div class="hero-text">
    <p class="eyebrow">Hardware root of trust · RISC-V · network-on-chip · post-quantum verifier</p>
    <h1>Silicon that can prove <em>what it is running</em>.</h1>
    <p class="lede">TrustMesh is a complete, verified prototype: a six-tile RISC-V mesh whose hardware root of trust challenges each processor, measures its firmware, and only then lets it touch shared memory. A post-quantum verifier signs the result. Every figure on this site was produced by the toolchain, and your browser can check the cryptography itself.</p>
    <div class="cta"><a class="btn primary" href="#explore-normal" data-guided>▶ Watch the demo</a><a class="btn" href="#explore-normal">Open the chip explorer</a><a class="btn ghost" href="#verify">Verify it yourself</a></div>
    <ul class="proof"><li><b>${fmt(att0.challenge_to_decision_cycles)}</b> cycles from challenge to decision</li><li><b>1 bit</b> flipped in dormant memory is caught</li><li><b>${meta.verifier.alg}</b> signed tokens, verified in your browser</li></ul>
  </div><div class="hero-card" aria-label="Live replay of the boot-and-attest scenario"><div id="hero-view"></div><p class="hero-cap" id="hero-cap">Live replay from the RTL simulation</p></div></section>

  <section class="band"><div class="wrap">
    <h2>The idea in three moves</h2>
    <div class="steps3">
      <article><span class="n">1</span><h3>Challenge</h3><p>The root of trust draws a fresh 128-bit nonce and sends it to a processor. A fresh number means yesterday’s answer is worthless.</p></article>
      <article><span class="n">2</span><h3>Measure</h3><p>The processor’s attestation agent hashes <b>all ${fmt(F.imem_bytes)} bytes</b> of its instruction memory with SHA-3, then binds the hash, the nonce and a device secret into a tag.</p></article>
      <article><span class="n">3</span><h3>Gate</h3><p>If the hash is the approved one and the tag verifies, the root of trust tells the memory gate to open. Otherwise it stays shut. Fail closed, always.</p></article>
    </div></div></section>

  <section class="wrap"><h2>Four scenarios, all replayed from real simulation</h2>
    <div class="cards4">${scenarioOrder.map((id) => { const s = scenarios[id]; return `<a class="card-link" href="#explore-${id}"><span class="kicker">${fmt(s.cycles)} cycles · ${fmt(s.events.length)} events</span><h3>${esc(s.title)}</h3><p>${esc(s.summary)}</p><span class="go">Explore →</span></a>`; }).join('')}</div></section>

  <section class="band"><div class="wrap"><h2>By the numbers ${badge('sim', 'measured')}</h2>
    <div class="stats">
      <div><b>${fmt(att0.challenge_to_decision_cycles)}</b><span>cycles, challenge → grant<br><small>hash of 2 KB + MAC + 8 evidence packets</small></span></div>
      <div><b>${lat['1'] ? fmt(lat['1'].median) : '—'} / ${lat['4'] ? fmt(lat['4'].median) : '—'}</b><span>cycles, memory round trip<br><small>CPU A (1 hop) / CPU B (3 hops)</small></span></div>
      <div><b>${sb.soc_top?.lut ? fmt(sb.soc_top.lut) : '—'}</b><span>LUTs, whole SoC<br><small>Yosys, 7-series, post-synthesis</small></span></div>
      <div><b>${F.pytest_count + F.sha3_vectors + 4 + 1}</b><span>automated checks<br><small>${F.pytest_count} pytest · ${F.sha3_vectors} SHA-3 vectors · mesh scoreboard · 4 co-sim runs</small></span></div>
    </div></div></section>

  <section class="wrap"><h2>Three layers, one story</h2>
    <div class="layers">
      <a href="#architecture"><span class="kicker">Silicon</span><h3>RTL you can read</h3><p>Keccak/SHA-3 engine, XY mesh router, RV32I core, memory gate, root-of-trust FSM. ${fmt(F.rtl_lines)} lines of Verilog, simulated with Icarus and synthesised with Yosys.</p></a>
      <a href="#verify"><span class="kicker">Verifier</span><h3>Post-quantum signatures</h3><p>ML-DSA-65 signed manifest and tokens, ML-KEM-768 key wrapping, replay protection, revocation, an HTTP API, and a browser that re-checks it all.</p></a>
      <a href="#results"><span class="kicker">Evidence</span><h3>Numbers with provenance</h3><p>Every result is badged with how it was obtained: simulation, post-synthesis estimate, automated test, or honestly “not measured”.</p></a>
    </div></section>

  <section class="band"><div class="wrap"><h2>Built to be checked, not believed</h2>
    <ul class="checks">
      <li>${badge('test')} Verilog SHA3-256 matches Python’s <code>hashlib</code> on ${F.sha3_vectors} message lengths, including every rate-block boundary.</li>
      <li>${badge('test')} Mesh scoreboard: ${fmt(F.mesh_flits)} random flits sent, all delivered once, to the right tile, intact.</li>
      <li>${badge('test')} Co-simulation: on every run the RTL’s MAC is recomputed in Python and must match bit for bit.</li>
      <li>${badge('test')} Replay, forgery, expiry, manifest tampering, wrong-key and revocation cases all have tests (${F.pytest_count} pytest).</li>
      <li>${badge('none')} Not yet: place-and-route, board bring-up, formal proof, a hardware TRNG.</li>
    </ul></div></section>`;
  // ambient live replay
  const offScene = mountScene(root.querySelector<HTMLElement>('#scene-host')!);
  const host = root.querySelector<HTMLElement>('#hero-view')!; const v = new View2D(host, () => {});
  const tl = new Timeline(normal), pk = buildPackets(normal.events); let t = 0, raf = 0, last = performance.now(); const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = () => { const c = tl.toCycle(t); const s = stateAt(normal, c); const b = normal.beats[Math.max(0, s.beatIndex)]; v.render(s, pk, null, b.focus); const cap = document.getElementById('hero-cap'); if (cap) cap.textContent = `cycle ${fmt(c)} · ${b.title}`; };
  const loop = (n: number) => { const dt = Math.min(0.1, (n - last) / 1000); last = n; t += dt * 2.2; if (t > tl.total + 1.5) t = 0; draw(); raf = requestAnimationFrame(loop); };
  if (reduce) { t = tl.toVisual(att0.t_decision + 400); draw(); } else raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); offScene(); };
}

// ============================================================================================ VERIFY
export function verify(root: HTMLElement) {
  const all: { label: string; sid: string; a: Attestation }[] = [];
  for (const sid of scenarioOrder) scenarios[sid].attestations.forEach((a, i) => all.push({ label: `${scenarios[sid].title}${scenarios[sid].attestations.length > 1 ? ` (#${i + 1})` : ''}`, sid, a }));
  root.innerHTML = `<div class="wrap page"><p class="eyebrow">Verify</p><h1>Don’t trust this page. Check it.</h1>
    <p class="lede">Pick an attestation recorded from the simulation. Your browser recomputes the SHA-3 tag from the evidence and verifies the ML-DSA-65 signatures itself, with no server involved. Then try to break it.</p>
    <div class="vctl"><label>Recorded attestation <select id="vsel">${all.map((x, i) => `<option value="${i}">${esc(x.label)} · ${x.a.hw_decision === 'pass' ? 'granted' : 'refused'}</option>`).join('')}</select></label>
      <button type="button" id="v-flip" class="ghost">Flip one bit of the measurement</button><button type="button" id="v-reset" class="ghost">Reset</button><button type="button" id="v-claim" class="ghost">Edit the signed token</button></div>
    <div id="vout"></div></div>`;
  const sel = root.querySelector<HTMLSelectElement>('#vsel')!; let flipped = false, claimEdited = false;
  const draw = () => {
    const { sid, a } = all[+sel.value]; const d = scenarios[sid]; const key = unhex(a.demo_device_key as string);
    let m = leBytes(a.measurement); const nonce = leBytes(a.nonce), tag = leBytes(a.tag), golden = unhex(a.golden_measurement as string);
    if (flipped) { m = m.slice(); m[0] ^= 1; }
    const t0 = performance.now(); const recomputed = macTag(key, nonce, a.tile, m); const tMac = performance.now() - t0;
    const macOk = hex(recomputed) === hex(tag); const measOk = hex(m) === hex(golden);
    const mf = d.manifest; const t1 = performance.now(); const manOk = verifyMl(mf.vendor_public_key, mf.signed_message, mf.signature); const tMan = performance.now() - t1;
    const tok = a.verifier.token; let tokOk = false, tTok = 0, msg = '';
    if (tok) { msg = tok.signed_message; if (claimEdited) msg = msg.replace('"status":"' + (tok.claims.status as string) + '"', '"status":"trusted"').replace('"status":"untrusted"', '"status":"trusted"'); if (claimEdited && msg === tok.signed_message) msg = msg.replace(/"iat":\d+/, '"iat":1'); const t2 = performance.now(); tokOk = verifyMl(d.verifier_public_key, msg, tok.signature); tTok = performance.now() - t2; }
    const row = (ok: boolean, title: string, body: string, sub: string) => `<li class="chk ${ok ? 'ok' : 'fail'}"><span class="ic" aria-hidden="true">${ok ? '✓' : '✕'}</span><div><b>${title}</b><p>${body}</p><small>${sub}</small></div></li>`;
    root.querySelector('#vout')!.innerHTML = `
    <div class="vgrid"><section class="panel"><h2>Evidence from the chip</h2><dl class="kv">
        <dt>Tile</dt><dd>${esc(NODES[a.tile].name)} (id ${a.tile})</dd><dt>Nonce (128-bit)</dt><dd class="mono">${esc(hex(nonce))}</dd>
        <dt>Measurement SHA3-256${flipped ? ' <span class="warn">1 bit flipped here</span>' : ''}</dt><dd class="mono">${esc(hex(m))}</dd><dt>Tag from the chip</dt><dd class="mono">${esc(hex(tag))}</dd>
        <dt>Golden measurement (manifest)</dt><dd class="mono">${esc(hex(golden))}</dd><dt>Hardware decision</dt><dd><b class="${a.hw_decision === 'pass' ? 'ok' : 'fail'}">${a.hw_decision === 'pass' ? 'GRANT' : 'REVOKE (fail closed)'}</b> after ${fmt(a.challenge_to_decision_cycles)} cycles</dd></dl></section>
      <section class="panel"><h2>Checks run in your browser</h2><ul class="chklist">
        ${row(macOk, 'MAC tag recomputed', `SHA3-256(key ‖ nonce ‖ id ‖ measurement) ${macOk ? 'equals' : 'does NOT equal'} the tag the chip sent.`, `${tMac.toFixed(2)} ms · @noble/hashes. The demo device key is derived from a public seed and is not secret.`)}
        ${row(measOk, 'Measurement matches golden', measOk ? 'The firmware image is the approved one.' : 'The firmware measurement differs from the approved value.', 'Compared with the value in the signed manifest.')}
        ${row(manOk, 'Manifest signature (ML-DSA-65)', `The reference-measurement manifest verifies under the vendor key ${esc(mf.key_id)}.`, `${tMan.toFixed(1)} ms · ${fmt(mf.signature_bytes)}-byte signature`)}
        ${tok ? row(tokOk, claimEdited ? 'Token signature: edited claim' : 'Attestation token signature (ML-DSA-65)', tokOk ? `Token for ${esc(String(tok.claims.sub))}, status <b>${esc(String(tok.claims.status))}</b>, verifies under verifier key ${esc(String(tok.claims.manifest_key_id).slice(0, 0))}${esc(meta.verifier.verifier_key_id)}.` : 'The signature does not match these claims: the token was altered.', `${tTok.toFixed(1)} ms · ${fmt(tok.signature_bytes)}-byte signature`) : row(false, 'No token issued', `The verifier returned “${esc(a.verifier.status)}” and issued no token.`, a.verifier.reasons.join(' '))}
        ${row(a.verifier.replay_status === 'stale_nonce', 'Replay rejected', 'Offering the same evidence a second time to the verifier returned “' + esc(a.verifier.replay_status) + '”.', 'The nonce is single-use.')}
      </ul></section></div>
    ${tok ? `<section class="panel"><h2>Signed claims</h2><pre class="code">${esc(JSON.stringify(tok.claims, null, 2))}</pre></section>` : ''}
    <section class="panel note"><h2>Where the post-quantum part is, honestly</h2><p>The chip’s own proof is symmetric: <b>SHA-3 hashing and a keyed MAC</b>, which quantum computers do not break at these sizes. Public-key cryptography appears on the software side: <b>ML-DSA-65</b> (FIPS 204) signs the manifest and each token (a ${fmt(tok?.signature_bytes ?? 3309)}-byte signature, versus 64 bytes for Ed25519), and <b>ML-KEM-768</b> (FIPS 203) wraps device keys during provisioning. ML-DSA and ML-KEM are <b>not</b> implemented in the RTL, and the Python reference libraries are not constant-time.</p></section>`;
  };
  sel.addEventListener('change', () => { flipped = claimEdited = false; draw(); });
  root.querySelector('#v-flip')!.addEventListener('click', () => { flipped = true; draw(); });
  root.querySelector('#v-claim')!.addEventListener('click', () => { claimEdited = true; draw(); });
  root.querySelector('#v-reset')!.addEventListener('click', () => { flipped = claimEdited = false; draw(); });
  draw();
}

// ============================================================================================ ARCHITECTURE
export function architecture(root: HTMLElement) {
  const fields = [['type', 4, '95:92', 'what the packet is'], ['src', 4, '91:88', 'stamped by the sender’s hardware'], ['dst', 4, '87:84', 'x = dst[1:0], y = dst[3:2]'], ['seq', 4, '83:80', 'part number'], ['aux', 16, '79:64', 'word address or target'], ['data', 64, '63:0', 'payload']];
  const types = scenarios.normal.types;
  root.innerHTML = `<div class="wrap page"><p class="eyebrow">Architecture</p><h1>How the pieces fit</h1>
  <p class="lede">A 3×2 mesh. Six tiles. One rule at the heart of it: the memory gate trusts exactly one source for permission changes, and that source proves each processor before it speaks.</p>
  <h2>System</h2><div class="sysdiag">
    <div class="lay lay-v"><h3>Off-chip · software</h3><ul><li>Vendor key signs the <b>reference manifest</b> (ML-DSA-65)</li><li><b>Verifier</b> appraises evidence, issues signed tokens, tracks nonces and revocation</li><li><b>Provisioning</b> wraps device keys with ML-KEM-768</li></ul></div>
    <div class="arrow" aria-hidden="true">evidence ↑ · nonce ↓</div>
    <div class="lay lay-s"><h3>On-chip · hardware</h3><div class="mini">${[0, 1, 2, 4, 5, 6].map((id) => `<span class="mt ${NODES[id].key}"><b>${esc(NODES[id].name)}</b><small>(${(id & 3)}, ${id >> 2})</small></span>`).join('')}</div>
      <p class="mono small">3×2 mesh · XY routing · 2-entry input buffers · one 96-bit flit per packet</p></div></div>

  <h2>Packet format</h2><p>Every packet is a single 96-bit flit, so there is no wormhole state and XY routing is deadlock-free by construction.</p>
  <div class="bits" role="img" aria-label="Flit fields">${fields.map(([n, w, r, d]) => `<div style="flex:${Math.max(w as number, 6)}"><b>${n}</b><span>${w} bits</span><small>[${r}]</small></div>`).join('')}</div>
  <table class="tbl"><thead><tr><th>Type</th><th>Name</th><th>Carries</th></tr></thead><tbody>
    ${Object.entries(types).filter(([k]) => +k > 0).map(([k, n]) => `<tr><td class="mono">${k}</td><td>${n}</td><td>${{ 1: 'aux = word address', 2: 'aux = word address, data[31:0] = value', 3: 'aux[0] = refused, data[31:0] = read value', 4: 'two packets: nonce[63:0], nonce[127:64]', 5: 'eight packets: measurement ×4, MAC tag ×4', 6: 'aux = tile to authorize (root of trust only)', 7: 'aux = tile to de-authorize (root of trust only)' }[+k as 1]}</td></tr>`).join('')}</tbody></table>

  <h2>Attestation sequence</h2>
  <svg class="seq" viewBox="0 0 900 360" role="img" aria-label="Sequence: challenge, evidence, verification, grant"><defs><marker id="ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8Z" fill="currentColor"/></marker></defs>
    ${[['Root of trust', 90], ['CPU A agent', 330], ['Memory gate', 570], ['Off-chip verifier', 810]].map(([n, x]) => `<g><rect x="${(x as number) - 70}" y="8" width="140" height="34" rx="8" class="lane-h"/><text x="${x}" y="30" text-anchor="middle">${n}</text><line x1="${x}" y1="42" x2="${x}" y2="350" class="lane"/></g>`).join('')}
    ${[[90, 330, 80, 'CHALLENGE (nonce, 2 packets)'], [330, 330, 118, 'SHA3-256 over 2 KB IMEM → M  (~1,400 cycles)'], [330, 330, 150, 'tag = SHA3(key ‖ nonce ‖ id ‖ M)'], [330, 90, 186, 'EVIDENCE (M, tag, 8 packets)'], [90, 90, 222, 'verify M = golden, recompute tag'], [90, 570, 258, 'GRANT(CPU A)  or  REVOKE (fail closed)'], [90, 810, 294, 'evidence + nonce (forwarded)'], [810, 810, 328, 'ML-DSA-65 signed token']].map(([a, b, y, t]) => (a === b ? `<text x="${(a as number) + 12}" y="${y}" class="self">${t}</text>` : `<g><line x1="${a}" y1="${y}" x2="${b}" y2="${y}" class="msg" marker-end="url(#ar)"/><text x="${((a as number) + (b as number)) / 2}" y="${(y as number) - 6}" text-anchor="middle">${t}</text></g>`)).join('')}</svg>

  <h2>Threat model at a glance</h2><table class="tbl"><thead><tr><th>Threat</th><th>Defence</th><th>Evidence</th></tr></thead><tbody>
    <tr><td>Modified firmware</td><td>Measurement of all of IMEM must equal the golden value</td><td>${badge('test')} tamper scenario: 1-bit flip at byte 800 refused</td></tr>
    <tr><td>Replay of an old answer</td><td>Tag binds a single-use 128-bit nonce</td><td>${badge('test')} replay rejected by verifier</td></tr>
    <tr><td>Forged GRANT from an outside device</td><td>Port stamps true source; gate accepts control only from the root of trust</td><td>${badge('sim')} forged scenario: dropped</td></tr>
    <tr><td>Software lying about its identity</td><td>Source ID is stamped by hardware, not software</td><td>${badge('sim')} by construction in the network interface</td></tr>
    <tr><td>No answer, wrong MAC, wrong hash</td><td>Fail closed: REVOKE is sent, never GRANT</td><td>${badge('sim')} timeout and mismatch paths in the RoT FSM</td></tr>
    <tr><td>Future quantum attacker on signatures</td><td>ML-DSA-65 / ML-KEM-768 on the software side; symmetric SHA-3 on chip</td><td>${badge('test')} verifier tests</td></tr>
    <tr><td>Physical attacks, fault injection, side channels</td><td colspan="2"><b>Out of scope.</b> This is a logical-attack model.</td></tr></tbody></table></div>`;
}

// ============================================================================================ RESULTS
export function results(root: HTMLElement) {
  const sb = synthesis.blocks; const lat = normal.latency; const rows = Object.entries(sb).filter(([, b]) => b.lut > 0); const max = Math.max(...rows.map(([, b]) => b.lut), 1);
  const soc = sb.soc_top;
  root.innerHTML = `<div class="wrap page"><p class="eyebrow">Results</p><h1>What was built, and how it was measured</h1>
  <p class="lede">Each number carries a badge that says how it was obtained. Where something has not been measured, it says so instead of guessing.</p>
  <div class="stats big">
    <div><b>${fmt(att0.challenge_to_decision_cycles)}</b><span>cycles: challenge → decision</span>${badge('sim')}</div>
    <div><b>${soc?.lut ? fmt(soc.lut) : '—'}</b><span>LUTs, whole SoC (${soc?.ff ? fmt(soc.ff) : '—'} flip-flops)</span>${badge('synth')}</div>
    <div><b>${lat['1'] ? lat['1'].median : '—'} → ${lat['4'] ? lat['4'].median : '—'}</b><span>cycle round trip, 1 hop → 3 hops</span>${badge('sim')}</div>
    <div><b>0</b><span>mismatches between RTL and Python reference</span>${badge('test')}</div></div>

  <h2>Area by block</h2><p class="small">${esc(synthesis.tool)} · ${esc(synthesis.target)}. LUT counts are post-synthesis estimates with logic optimisation across the block, <b>not</b> place-and-route results; there is no timing (Fmax) figure because the design has not been placed and routed.</p>
  <div class="bars">${rows.map(([k, b]) => `<div class="bar"><span class="bl">${esc(b.label)}</span><span class="bt"><i style="width:${(b.lut / max) * 100}%"></i></span><span class="bn mono">${fmt(b.lut)} LUT · ${fmt(b.ff)} FF${b.bram ? ' · ' + b.bram + ' BRAM' : ''}</span></div>`).join('')}</div>
  <p class="small">The IMEM is modelled as an initialised ROM (no write port in this prototype), so its contents are not counted as RAM here. On an FPGA it would map to block RAM.</p>

  <h2>Two designs that were too big, and what fixed them</h2>
  <table class="tbl"><thead><tr><th>Block</th><th>First version</th><th>After</th><th>What was wrong, and the fix</th></tr></thead><tbody>
    ${(['sha3_256', 'noc_router'] as const).map((k) => { const h = synthHistory[k] as { before_lut: number; cause: string; fix: string }; const a = sb[k]?.lut; return `<tr><td>${esc(sb[k]?.label ?? k)}</td><td class="mono">${fmt(h.before_lut)} LUT</td><td class="mono">${a ? fmt(a) + ' LUT' : '—'}${a ? `<br><small>${(h.before_lut / a).toFixed(1)}× smaller</small>` : ''}</td><td>${esc(h.cause)}. Fix: ${esc(h.fix)}.</td></tr>`; }).join('')}</tbody></table>
  <p class="small">Both rewrites were re-verified with the SHA-3 vectors and the mesh scoreboard before the numbers were accepted.</p>

  <h2>Memory latency ${badge('sim')}</h2>
  <table class="tbl"><thead><tr><th>Requester</th><th>Route</th><th>Samples</th><th>Min</th><th>Median</th><th>Max</th></tr></thead><tbody>
    ${[['1', 'CPU A (1,0) → Memory (2,0)', '1 hop east'], ['4', 'CPU B (0,1) → Memory (2,0)', '3 hops: east, east, north']].map(([k, r, h]) => lat[k] ? `<tr><td>${esc(NODES[+k].name)}</td><td>${r}<br><small>${h}</small></td><td>${lat[k].samples}</td><td>${lat[k].min}</td><td>${lat[k].median}</td><td>${lat[k].max}</td></tr>` : '').join('')}</tbody></table>
  <p class="small">Cycles from the requester injecting a request until the response is delivered, measured from the packet trace in the boot-and-attest scenario. A refused request takes the same path and the same time as an accepted one.</p>

  <h2>Verification</h2>
  <table class="tbl"><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>
    <tr><td>SHA3-256 RTL vs <code>hashlib</code></td><td>${F.sha3_vectors} message lengths, all equal ${badge('test')}</td></tr>
    <tr><td>Mesh random-traffic scoreboard</td><td>${fmt(F.mesh_flits)} flits sent, ${fmt(F.mesh_flits)} delivered, ${F.mesh_errors} errors ${badge('test')}</td></tr>
    <tr><td>RTL ↔ software reference, every attestation</td><td>${F.all_hw_sw_agree ? 'all agree' : 'MISMATCH'} across ${F.scenarios} scenarios ${badge('test')}</td></tr>
    <tr><td>Verifier, API, crypto and co-simulation tests</td><td>${F.pytest_count} pytest, ${F.pytest_pass ? 'all pass' : 'FAILING'} ${badge('test')}</td></tr>
    <tr><td>Formal proof</td><td>none ${badge('none')}</td></tr><tr><td>Place and route, Fmax, power</td><td>not done ${badge('none')}</td></tr><tr><td>Running on a board</td><td>not done ${badge('none')}</td></tr></tbody></table></div>`;
}

// ============================================================================================ LEARN
export function learn(root: HTMLElement, openGlossary: (t: string) => void) {
  root.innerHTML = `<div class="wrap page"><p class="eyebrow">Learn</p><h1>Every term, in plain words</h1><p class="lede">No background assumed. Each entry says what the idea is and where it appears in this chip.</p>
    <input id="gq" type="search" placeholder="Search: nonce, router, signature…" aria-label="Search the glossary" autocomplete="off"><div class="gloss" id="gl"></div></div>`;
  const gl = root.querySelector('#gl')!, q = root.querySelector<HTMLInputElement>('#gq')!;
  const draw = () => { const s = q.value.toLowerCase(); gl.innerHTML = GLOSSARY.filter((g) => !s || (g.term + g.short + g.def + g.here).toLowerCase().includes(s)).map((g) => `<article class="g"><h3>${esc(g.term)}</h3><p class="gs">${esc(g.short)}</p><p>${esc(g.def)}</p><p class="here"><b>In this chip:</b> ${esc(g.here)}</p></article>`).join('') || '<p>No match.</p>'; };
  q.addEventListener('input', draw); draw();
}

// ============================================================================================ SCOPE
