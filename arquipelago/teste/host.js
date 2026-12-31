// Versão de teste em um só aparelho: o "servidor" roda na própria página.
import { newGame, act } from '../src/engine.js';
import { THEMES } from '../public/shared/themes.js';
import { PLAYER_STYLES } from '../public/shared/data.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NAMES = ['Ana', 'Beto', 'Caio', 'Duda', 'Edu', 'Fabi'];
let map = 'rio', count = 3, S = null, active = null, waiting = '';
const socks = new Set(), hosts = {};

// ---------- servidor local ----------
function broadcast(fx) {
  const msg = JSON.stringify({ t: 'state', s: S, fx, online: S.players.map((p) => p.id), board: true });
  for (const w of socks) w.push(msg);
}
class LocalSocket {
  constructor(url) {
    const q = new URL(url).searchParams;
    this.pid = q.get('pid'); this.readyState = 0;
    setTimeout(() => {
      this.readyState = 1; socks.add(this); this.onopen && this.onopen();
      if (q.get('role') === 'player') this.push(JSON.stringify({ t: 'you', id: this.pid, token: 'local' }));
      this.push(JSON.stringify({ t: 'state', s: S, fx: [], online: S.players.map((p) => p.id), board: true }));
    });
  }
  push(data) { setTimeout(() => this.onmessage && this.onmessage({ data })); }
  send(raw) {
    if (raw === 'ping') return;
    const r = act(S, this.pid, JSON.parse(raw));
    if (!r.ok) return this.push(JSON.stringify({ t: 'err', m: r.error }));
    if (S.phase === 'lobby') act(S, S.hostId, { a: 'start' }); // revanche: não há sala de espera no teste
    broadcast(r.fx);
  }
}
const fakeLocation = { search: '?sala=TEST', protocol: 'https:', host: 'local', origin: 'https://local', replace() {} };
const fakeFetch = async () => ({ ok: true, json: async () => ({ map }) });
const storage = (init = {}) => ({ getItem: (k) => init[k] ?? null, setItem: (k, v) => { init[k] = v; }, removeItem: (k) => { delete init[k]; } });

let noteTimer;
function note(t) { const n = $('#note'); n.textContent = t; n.classList.add('show'); clearTimeout(noteTimer); noteTimer = setTimeout(() => n.classList.remove('show'), 3500); }
let asked = '', askedAt = 0;
function confirmTwice(msg) {
  if (asked === msg && Date.now() - askedAt < 4000) { asked = ''; return true; }
  asked = msg; askedAt = Date.now(); note(msg + ' Toque de novo para confirmar.');
  return false;
}

// ---------- carteiras ----------
function mountWallet(p) {
  const host = document.createElement('div');
  host.className = 'phone'; host.hidden = true;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${WALLET_CSS}</style><div class="page">${WALLET_HTML}</div>`;
  $('#phones').appendChild(host);
  const doc = {
    querySelector: (s) => root.querySelector(s),
    // soltar o dedo fora da carteira também precisa encerrar o toque
    addEventListener: (t, f) => (/^pointer(up|cancel)$/.test(t) ? window : t === 'visibilitychange' ? document : root).addEventListener(t, f),
    get activeElement() { return root.activeElement; }, get hidden() { return document.hidden; },
    documentElement: host, title: '',
  };
  runWallet(doc, fakeLocation, storage({ 'arq-TEST': JSON.stringify({ id: p.id, token: 'local' }) }), LocalSocket, fakeFetch,
    { scrollTo: () => { root.querySelector('.page').scrollTop = 0; } }, confirmTwice);
  hosts[p.id] = { host, root };
}
function show(pid) {
  active = pid;
  for (const [id, h] of Object.entries(hosts)) h.host.hidden = id !== pid;
  tabs();
}
const wants = (id) => !!hosts[id].root.querySelector('.act.mine, #callout');
let tabsHTML = '';
function tabs() {
  const html = S.players.map((p) => {
    const st = PLAYER_STYLES[p.style], h = hosts[p.id];
    const flag = !p.bankrupt && (wants(p.id) || h.root.querySelector('nav em'));
    return `<button data-pid="${p.id}" style="--c:${st.color}" class="${active === p.id ? 'on' : ''} ${p.bankrupt ? 'outp' : ''}"><i>${st.token}</i>${esc(p.name)}${flag ? '<em></em>' : ''}</button>`;
  }).join('');
  if (html !== tabsHTML) { tabsHTML = html; $('#tabs').innerHTML = html; }
}
// quando a jogada muda, mostra o quadro de ação inteiro (ou volta ao topo, se couber)
let lastAct = '';
function reveal() {
  const page = hosts[active].root.querySelector('.page'), box = page.querySelector('.act.mine'), h = box && box.querySelector('h3, .deed-head b');
  const key = active + (h ? h.textContent + box.offsetHeight : '');
  if (key === lastAct) return;
  lastAct = key;
  if (!box) return;
  const top = box.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
  page.scrollTop = top + box.offsetHeight + 90 > page.clientHeight ? top - 12 : 0;
}
function follow() {
  const who = S.players.filter((p) => wants(p.id)).map((p) => p.id);
  // troca de carteira só quando muda quem pode agir, para não atrapalhar quem está olhando outra
  const now = who.join();
  if (now !== waiting && who.length && !who.includes(active)) show(who[0]);
  waiting = now;
  reveal();
  tabs();
}

// ---------- início ----------
$('#setup').style.backgroundImage = `linear-gradient(rgba(5, 37, 50, .3), rgba(5, 37, 50, .85) 62%), url(${ART_DATA.centro})`;
function setup() {
  $('#maps').innerHTML = ['rio', 'arquipelago'].map((id) => `<button data-map="${id}" class="${map === id ? 'on' : ''}">${THEMES[id].terms.emoji} ${THEMES[id].terms.label}</button>`).join('');
  $('#counts').innerHTML = [2, 3, 4, 5, 6].map((n) => `<button data-n="${n}" class="${count === n ? 'on' : ''}">${n}</button>`).join('');
}
$('#setup').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.map) map = b.dataset.map;
  if (b.dataset.n) count = +b.dataset.n;
  if (b.id === 'go') return begin();
  setup();
});
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.pid); });
$('#again').addEventListener('click', () => { if (confirmTwice('Encerrar esta partida e escolher outro mapa?')) location.reload(); });

function begin() {
  S = newGame('TEST', map);
  for (let i = 0; i < count; i++) act(S, null, { a: 'join', name: NAMES[i], style: i });
  act(S, S.hostId, { a: 'start' });
  $('#setup').remove(); $('#stage').hidden = false;
  S.players.forEach(mountWallet);
  show(S.turn.pid);
  runBoard(document, fakeLocation, storage(), LocalSocket, fakeFetch, window, confirmTwice);
  setInterval(follow, 200);
}
setup();
