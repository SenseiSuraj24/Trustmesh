import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import './styles.css';
import { GLOSSARY } from './content';
import { mountExplore } from './explore';
import { architecture, esc, home, learn, results, verify } from './pages';

const main = document.getElementById('main')!;
const drawer = document.getElementById('drawer')!;
let cleanup: (() => void) | null = null;

// ---- theme (stored if storage is allowed)
const html = document.documentElement; const themeBtn = document.getElementById('theme')!;
const store = { get: () => { try { return localStorage.getItem('tm-theme'); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem('tm-theme', v); } catch { /* ignore */ } } };
const setTheme = (t: string) => { html.dataset.theme = t; themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); store.set(t); };
setTheme(store.get() ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
themeBtn.addEventListener('click', () => setTheme(html.dataset.theme === 'dark' ? 'light' : 'dark'));
const menu = document.getElementById('menu')!, nav = document.getElementById('nav')!;
menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', String(o)); });

// ---- glossary drawer
export function openGlossary(term: string) {
  const g = GLOSSARY.find((x) => x.term.toLowerCase() === term.toLowerCase()); if (!g) return;
  document.getElementById('dt')!.textContent = g.term;
  document.getElementById('db')!.innerHTML = `<p class="gs">${esc(g.short)}</p><p>${esc(g.def)}</p><p class="here"><b>In this chip:</b> ${esc(g.here)}</p><a href="#learn">Open the full glossary</a>`;
  drawer.hidden = false; (document.getElementById('dc') as HTMLElement).focus();
}
document.getElementById('dc')!.addEventListener('click', () => (drawer.hidden = true));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') drawer.hidden = true; });

// ---- router
const TITLES: Record<string, string> = { '': 'Hardware attestation you can verify', explore: 'Chip explorer', verify: 'Verify it yourself', architecture: 'Architecture', results: 'Results', learn: 'Learn' };
function route() {
  cleanup?.(); cleanup = null; drawer.hidden = true; nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false');
  const raw = (location.hash.replace(/^#\/?/, '') || '').split('?')[0]; const parts = raw.startsWith('explore-') ? ['explore', raw.slice(8)] : raw.split('/'); const [path, ...rest] = parts; const r = path === 'home' ? '' : path || '';
  main.innerHTML = ''; main.className = 'route-' + (r || 'home');
  document.querySelectorAll<HTMLElement>('#nav a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.route === r));
  document.title = `${TITLES[r] ?? 'Not found'} · TrustMesh`;
  switch (r) {
    case '': cleanup = home(main) ?? null; break;
    case 'explore': { const ex = mountExplore(main, rest[0] || 'normal', openGlossary); cleanup = () => ex.destroy(); (window as any).__ex = ex; break; }
    case 'verify': verify(main); break; case 'architecture': architecture(main); break; case 'results': results(main); break;
    case 'learn': learn(main, openGlossary); break;
    default: main.innerHTML = '<div class="wrap page"><h1>Not found</h1><p><a href="#home">Back to the start</a></p></div>';
  }
  if (!window.__noFocus) { window.scrollTo(0, 0); }
}
declare global { interface Window { __noFocus?: boolean; __ex?: unknown } }
window.addEventListener('hashchange', route); route();
// delegated: guided demo links start playback
document.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest('a[data-guided]'); if (a) setTimeout(() => (window.__ex as any)?.play?.(), 50); });
