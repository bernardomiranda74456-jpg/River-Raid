// Tela do tabuleiro (tablet): só mostra o jogo; todas as ações vêm dos celulares.
import { $, esc, styleOf, roomCode, connect, openRoom, sleep, deedHTML, noticeHTML, artURL, hasArt, owned, netWorth, T, SPACES, GROUPS, RULES, money } from './common.js';
import { N, JAIL, isBuyable, noticeMs } from '../shared/data.js';

const code = roomCode();
const frame = $('#frame'), tokensEl = $('#tokens');
const tiles = [];
let S = null, online = [], shown = {}, lastSeq = -1;
const queue = [];
let busy = false;

// ---------- montagem do tabuleiro ----------
function cellOf(i) {
  if (i === 0) return [10, 10, 'corner'];
  if (i < 9) return [10, 10 - i, 'bottom'];
  if (i === 9) return [10, 1, 'corner'];
  if (i < 18) return [10 - (i - 9), 1, 'left'];
  if (i === 18) return [1, 1, 'corner'];
  if (i < 27) return [1, i - 17, 'top'];
  if (i === 27) return [1, 10, 'corner'];
  return [i - 26, 10, 'right'];
}

function applyTheme() {
  document.body.classList.add('map-' + T.id);
  document.title = `${T.game} — Tabuleiro`;
  $('.title').innerHTML = `<small>${T.title[0]}</small><b>${T.title[1]}</b>`;
  if (T.art) $('#center').style.backgroundImage = `url(${artURL('centro')})`;
  for (const d of ['mare', 'correio']) $('.deck.' + d).innerHTML = `<div><span>${T.decks[d][1]}</span>${T.decks[d][0].toUpperCase()}</div>`;
}

// altura do recorte nas casas laterais, que mostram só uma faixa da ilustração
const ART_Y = { 13: 30, 14: 38, 17: 60, 28: 62, 30: 22, 31: 22, 32: 30, 34: 38, 35: 22 };

function buildBoard() {
  applyTheme();
  SPACES.forEach((sp, i) => {
    const [r, c, side] = cellOf(i);
    const el = document.createElement('div');
    el.className = `tile ${side} t-${sp.type} ${sp.deck || ''} ${side === 'corner' ? 'c-' + sp.type : ''}`;
    el.style.gridRow = r; el.style.gridColumn = c;
    if (sp.type === 'prop') el.style.setProperty('--g', GROUPS[sp.group].color);
    const art = hasArt(i), at = side === 'left' || side === 'right' ? ART_Y[i] ?? 45 : 50;
    if (art) el.classList.add('has-art');
    const sub = sp.type === 'start' ? `Receba ${money(RULES.salary)}` : T.subs[sp.type] ? T.subs[sp.type] : sp.type === 'tax' ? `Pague ${money(sp.amount)}` : sp.price ? money(sp.price) : '';
    el.innerHTML = (art ? `<div class="art" style="background-image:url(${artURL(i)});background-position:50% ${at}%"></div>` : '')
      + (sp.type === 'prop' ? '<div class="band"></div>' : '')
      + `<div class="body">${sp.icon && !art ? `<div class="ic">${sp.icon}</div>` : ''}<div class="nm">${esc(sp.name)}</div>${sub ? `<div class="pr">${sub}</div>` : ''}</div><div class="own"></div>`;
    if (isBuyable(sp)) el.addEventListener('click', () => showDeed(i));
    frame.appendChild(el);
    tiles.push(el);
  });
  const tray = $('#tray');
  const pips = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  for (let d = 0; d < 2; d++) {
    const faces = [1, 2, 3, 4, 5, 6].map((n) => `<div class="face f${n}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => (pips[n].includes(k) ? '<i></i>' : '<b></b>')).join('')}</div>`).join('');
    tray.insertAdjacentHTML('beforeend', `<div class="die-wrap"><div class="die">${faces}</div></div>`);
  }
  setDice([5, 3], false);
}

// ---------- dados 3D ----------
const FACE_ROT = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };
const spin = [[0, 0], [0, 0]];
function setDice(d, animate = true) {
  document.querySelectorAll('.die-wrap').forEach((wrap, k) => {
    const die = wrap.firstElementChild, [rx, ry] = FACE_ROT[d[k]];
    // soma voltas inteiras para o cubo girar sempre para a frente antes de parar na face certa
    const turnsX = animate ? 2 + Math.floor(Math.random() * 2) : 0, turnsY = animate ? 2 + Math.floor(Math.random() * 2) : 0;
    spin[k][0] += turnsX * 360; spin[k][1] += turnsY * 360;
    die.style.transition = animate ? '' : 'none';
    die.style.transform = `rotateX(${spin[k][0] + rx - 14}deg) rotateY(${spin[k][1] + ry + (k ? -18 : 16)}deg)`;
    if (animate) { wrap.classList.remove('rolling'); void wrap.offsetWidth; wrap.classList.add('rolling'); }
  });
}

// ---------- peões ----------
function center(i, slot, count) {
  const b = frame.getBoundingClientRect(), r = tiles[i].getBoundingClientRect();
  let x = (r.left + r.width / 2 - b.left) / b.width * 100, y = (r.top + r.height / 2 - b.top) / b.height * 100;
  // peões ficam na borda externa da casa, para não cobrir o nome
  const side = ['bottom', 'top', 'left', 'right'].find((c) => tiles[i].classList.contains(c));
  const vertical = side === 'bottom' || side === 'top';
  if (side) {
    const off = vertical ? 4.4 : 5;
    if (vertical) y += side === 'bottom' ? off : -off; else x += side === 'right' ? off : -off;
    if (count > 1) {
      const d = (slot - (count - 1) / 2) * Math.min(3.2, 6.4 / (count - 1));
      if (vertical) x += d; else y += d;
    }
  } else if (count > 1) {
    const a = (slot / count) * Math.PI * 2 - Math.PI / 2, rad = count > 4 ? 2.5 : 2.1;
    x += Math.cos(a) * rad; y += Math.sin(a) * rad;
  }
  return [x, y];
}
function placeTokens() {
  if (!S) return;
  const groups = {};
  S.players.forEach((p) => { if (!p.bankrupt) (groups[shown[p.id] ?? p.pos] ||= []).push(p.id); });
  S.players.forEach((p) => {
    let el = document.getElementById('tk-' + p.id);
    if (!el) {
      el = document.createElement('div'); el.id = 'tk-' + p.id; el.className = 'token';
      tokensEl.appendChild(el);
    }
    el.textContent = styleOf(p).token;
    el.style.setProperty('--pc', styleOf(p).color);
    el.classList.toggle('out', p.bankrupt || S.phase === 'lobby');
    const pos = shown[p.id] ?? p.pos, g = groups[pos] || [p.id];
    const [x, y] = center(pos, g.indexOf(p.id), g.length);
    el.style.left = x + '%'; el.style.top = y + '%';
    el.classList.toggle('active', S.phase === 'playing' && S.turn.pid === p.id && !busy);
    el.classList.toggle('jailed', p.inJail && pos === JAIL);
  });
  [...tokensEl.children].forEach((el) => { if (!S.players.some((p) => 'tk-' + p.id === el.id)) el.remove(); });
}
window.addEventListener('resize', placeTokens);

// ---------- desenho do estado ----------
function render() {
  const s = S;
  $('#room').textContent = 'SALA ' + s.code;
  SPACES.forEach((sp, i) => {
    const pr = s.props[i], el = tiles[i];
    if (!pr) return;
    const o = pr.owner && s.players.find((p) => p.id === pr.owner);
    el.classList.toggle('owned', !!o); el.classList.toggle('mort', !!pr.mort);
    if (o) el.style.setProperty('--o', styleOf(o).color); else el.style.removeProperty('--o');
    if (sp.type === 'prop') $('.band', el).innerHTML = pr.level === 5 ? '<i class="resort"></i>' : '<i class="kiosk"></i>'.repeat(pr.level);
  });
  tiles.forEach((el, i) => el.classList.toggle('here', s.phase === 'playing' && !busy && (shown[s.turn.pid] ?? -1) === i));

  const rank = [...s.players].sort((a, b) => netWorth(s, b) - netWorth(s, a));
  $('#players').innerHTML = s.players.map((p) => {
    const st = styleOf(p), mine = owned(s, p.id);
    const tag = p.bankrupt ? '<small>faliu</small>' : !online.includes(p.id) ? '<small class="off">offline</small>' : p.inJail ? `<small>${T.stuckIcon} ${T.stuck}</small>` : p.id === s.hostId ? '<small>banqueiro</small>' : '';
    return `<div class="pl ${s.phase === 'playing' && s.turn.pid === p.id ? 'turn' : ''} ${p.bankrupt ? 'outp' : ''}" id="pl-${p.id}" style="--pc:${st.color}">
      <div class="tk">${st.token}</div><div class="n">${esc(p.name)}${tag}</div><div class="c">${s.phase === 'lobby' ? '' : money(p.cash)}</div>
      <div class="lots">${mine.map((i) => `<i class="${s.props[i].mort ? 'm' : ''}" style="--g:${SPACES[i].type === 'prop' ? GROUPS[SPACES[i].group].color : SPACES[i].type === 'port' ? '#9fb3ba' : '#f4d35e'}"></i>`).join('')}
      ${s.phase === 'playing' && rank[0] === p && mine.length ? '<i style="--g:transparent;box-shadow:none;width:auto;font-style:normal;font-size:11px">👑</i>' : ''}</div></div>`;
  }).join('');
  $('#bank').innerHTML = s.phase === 'lobby' ? '' : `<span>🏦 Banco</span><span>${s.bank.kiosks} quiosques</span><span>${s.bank.resorts} resorts</span>`;
  $('#log').innerHTML = s.log.slice(-14).reverse().map((l) => {
    const p = l.pid && s.players.find((x) => x.id === l.pid);
    return `<div style="${p ? '--pc:' + styleOf(p).color : ''}">${esc(l.t)}</div>`;
  }).join('');

  // centro
  const t = s.turn, cp = t && s.players.find((p) => p.id === t.pid);
  $('#turn').innerHTML = s.phase === 'playing' ? `<span class="turn-pill" style="--pc:${styleOf(cp).color}"><em>${styleOf(cp).token}</em>Vez de ${esc(cp.name)}</span>` : '';
  const hint = { roll: cp && cp.inJail ? `tente sair ${T.ofJail}` : 'lance os dados na sua carteira', buy: 'comprar ou leiloar?', auction: 'leilão em andamento', debt: 'alguém precisa levantar dinheiro', end: 'encerre o turno na carteira' };
  $('#msg').textContent = s.phase === 'playing' ? hint[t.stage] : '';

  renderLobby(); renderAuction(); renderWin(); followSeats();
  placeTokens();
}

let qrFor = '';
function renderLobby() {
  const ov = $('#ov-lobby'), s = S;
  ov.hidden = s.phase !== 'lobby';
  if (ov.hidden) return;
  const url = `${location.origin}/carteira?sala=${s.code}`;
  if (qrFor !== url) {
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    ov.innerHTML = `<div class="panel lobby"><div class="qr">${qr.createSvgTag({ scalable: true, margin: 0 })}</div>
      <div><h2>Aponte a câmera do celular</h2><p>Sem câmera? Abra no celular <b class="url">${esc(location.host)}</b> e digite a sala:</p>
      <div class="code">${s.code}</div>
      <div class="ways"><button data-way="link">🔗 Enviar link</button><button data-way="seat">👛 Jogar neste iPad</button></div>
      <div class="joined" id="joined"></div><p id="lobby-hint"></p></div></div>`;
    qrFor = url;
  }
  $('#joined').innerHTML = s.players.map((p) => `<span class="chip" style="--pc:${styleOf(p).color}"><em>${styleOf(p).token}</em>${esc(p.name)}</span>`).join('');
  const host = s.players.find((p) => p.id === s.hostId);
  $('[data-way=seat]').disabled = s.players.length >= RULES.maxPlayers;
  $('#lobby-hint').textContent = !s.players.length ? 'Quem entrar primeiro será o banqueiro.' : s.players.length < 2 ? 'Aguardando mais jogadores (mínimo 2)…' : `${host.name} (banqueiro) inicia a partida na carteira.`;
}
async function shareLink() {
  const url = `${location.origin}/carteira?sala=${S.code}`, btn = $('[data-way=link]');
  if (navigator.share) { navigator.share({ title: T.game, text: `Entre na sala ${S.code}`, url }).catch(() => {}); return; }
  try { await navigator.clipboard.writeText(url); btn.textContent = '✓ Link copiado'; } catch { btn.textContent = `Digite a sala ${S.code}`; }
  setTimeout(() => { btn.textContent = '🔗 Enviar link'; }, 2500);
}
$('#ov-lobby').addEventListener('click', (e) => {
  const b = e.target.closest('[data-way]');
  if (b) b.dataset.way === 'seat' ? newSeat() : shareLink();
});

// ---------- jogadores sem celular (carteira neste aparelho) ----------
const SEATS = 'arq-lugares-' + code;
const seats = new Map(); // lugar -> { frame, pid, act, busy, trade }
let openSeat = null, auto = false, started = false, seatTimer;
const saveSeats = () => localStorage.setItem(SEATS, JSON.stringify([...seats.keys()]));
function addSeat(id) {
  const frame = document.createElement('iframe');
  frame.src = `/carteira?sala=${code}&lugar=${id}`; frame.title = 'Carteira'; frame.hidden = true;
  $('#dframes').appendChild(frame);
  seats.set(id, { frame, pid: null, act: false });
  saveSeats();
}
function dropSeat(id) {
  seats.get(id).frame.remove(); seats.delete(id); saveSeats();
  localStorage.removeItem(`arq-${code}-${id}`);
  if (openSeat === id) showSeat(null);
}
function newSeat() {
  const empty = [...seats].find(([, s]) => !s.pid);
  const id = empty ? empty[0] : Math.random().toString(36).slice(2, 8);
  if (!empty) addSeat(id);
  showSeat(id);
}
function showSeat(id, byItself = false) {
  const left = openSeat;
  openSeat = id; auto = byItself;
  for (const [k, s] of seats) s.frame.hidden = k !== id;
  $('#drawer').hidden = !id;
  if (left && left !== id && seats.has(left) && !seats.get(left).pid) dropSeat(left); // desistiu antes de entrar
  renderSeats();
}
function renderSeats() {
  document.body.classList.toggle('has-seats', seats.size > 0);
  const btns = S ? [...seats].map(([id, s]) => {
    const p = S.players.find((x) => x.id === s.pid);
    return p ? `<button data-seat="${id}" style="--pc:${styleOf(p).color}" class="${id === openSeat ? 'on' : ''}"><i>${styleOf(p).token}</i><span>${esc(p.name)}</span>${s.act || s.trade ? '<em></em>' : ''}</button>` : '';
  }).join('') : '';
  $('#dtabs').innerHTML = btns || '<b>Novo jogador</b>';
  $('#seats').innerHTML = btns ? `<small>Carteiras neste iPad</small>${btns}` : '';
}
/** Abre a carteira de quem precisa jogar neste aparelho e devolve o placar quando a vez passa adiante. */
function followSeats() {
  const cur = openSeat && seats.get(openSeat);
  if (S && S.phase === 'playing' && !started) { started = true; auto = true; } // saiu da sala de espera: a gaveta passa a seguir a vez
  if (S && S.phase === 'playing') for (const [id, s] of [...seats]) if (s.known && !s.pid) dropSeat(id);
  if (cur && (!cur.pid || cur.act || cur.busy)) return renderSeats();
  const next = [...seats].find(([, s]) => s.act);
  if (next && S.phase === 'playing') showSeat(next[0], true);
  else if (cur && auto) showSeat(null);
  else renderSeats();
}
window.addEventListener('message', (e) => {
  const m = e.data;
  if (e.origin !== location.origin || !m || m.arq !== 'lugar' || !seats.has(m.seat)) return;
  const s = seats.get(m.seat);
  Object.assign(s, { pid: m.pid, act: m.act, busy: m.busy, trade: m.trade, known: true });
  if (!m.pid && openSeat !== m.seat) return dropSeat(m.seat), renderSeats();
  clearTimeout(seatTimer); seatTimer = setTimeout(followSeats, 250);
});
for (const box of ['#seats', '#dtabs']) $(box).addEventListener('click', (e) => { const b = e.target.closest('[data-seat]'); if (b) showSeat(b.dataset.seat); });
$('#dclose').addEventListener('click', () => showSeat(null));

function renderAuction() {
  const ov = $('#ov-auction'), au = S.auction;
  ov.hidden = !au || busy;
  if (ov.hidden) return;
  const hi = au.high && S.players.find((p) => p.id === au.high);
  ov.innerHTML = `<div class="panel auction">${hasArt(au.idx) ? `<div class="lot-art" style="background-image:url(${artURL(au.idx)})"></div>` : ''}<h3>LEILÃO</h3><div class="lot">${(!hasArt(au.idx) && SPACES[au.idx].icon) || ''} ${esc(SPACES[au.idx].name)}</div>
    <div class="bid">${au.high ? money(au.amount) : 'sem lances'}</div>
    <div class="by">${hi ? `maior lance: <span style="color:${styleOf(hi).color}">${esc(hi.name)}</span>` : `preço de tabela ${money(SPACES[au.idx].price)}`}</div>
    <div class="in">${S.players.filter((p) => !p.bankrupt).map((p) => `<span class="chip ${au.active.includes(p.id) ? '' : 'outb'}" style="--pc:${styleOf(p).color}"><em>${styleOf(p).token}</em>${esc(p.name)}</span>`).join('')}</div></div>`;
}
function renderWin() {
  const ov = $('#ov-win');
  ov.hidden = S.phase !== 'ended';
  if (ov.hidden || ov.dataset.seq === String(S.seq)) return;
  ov.dataset.seq = S.seq;
  const w = S.players.find((p) => p.id === S.winner);
  const colors = ['#f4b83a', '#ff6b5e', '#6fd3de', '#57b86f', '#a855f7', '#fff'];
  ov.innerHTML = `<div class="confetti">${Array.from({ length: 60 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${colors[i % 6]};animation-duration:${2.5 + Math.random() * 3}s;animation-delay:${-Math.random() * 5}s"></i>`).join('')}</div>
    <div class="panel win"><div class="tk">${w ? styleOf(w).token : T.emoji}</div><h2>${w ? esc(w.name) + ' venceu!' : 'Fim de jogo'}</h2><p>O banqueiro pode começar uma nova partida.</p></div>`;
}
let deedTimer;
function showDeed(i) {
  const ov = $('#ov-deed');
  ov.innerHTML = deedHTML(i, S); ov.hidden = false;
  clearTimeout(deedTimer); deedTimer = setTimeout(() => { ov.hidden = true; }, 7000);
}
$('#ov-deed').addEventListener('click', () => { $('#ov-deed').hidden = true; });

// ---------- animações ----------
function delta(pid, amount) {
  const row = document.getElementById('pl-' + pid);
  if (!row) return;
  const d = document.createElement('div');
  d.className = 'delta ' + (amount > 0 ? 'plus' : 'minus');
  d.textContent = (amount > 0 ? '+ ' : '− ') + money(Math.abs(amount));
  row.appendChild(d);
  setTimeout(() => d.remove(), 2000);
}
async function play(f, s, fast) {
  const k = fast ? 0.35 : 1;
  const who = f.pid && s.players.find((p) => p.id === f.pid);
  if (f.t === 'dice') {
    $('#msg').textContent = `${who.name} lança os dados…`;
    setDice(f.d);
    await sleep(1300 * k);
    $('#msg').textContent = `${f.d[0]} + ${f.d[1]} = ${f.d[0] + f.d[1]}${f.d[0] === f.d[1] ? ' — dupla!' : ''}`;
    await sleep(450 * k);
  } else if (f.t === 'move') {
    const el = document.getElementById('tk-' + f.pid), dir = Math.sign(f.steps);
    let pos = f.from;
    for (let i = 0; i < Math.abs(f.steps); i++) {
      pos = (pos + dir + N) % N;
      shown[f.pid] = pos;
      el.classList.add('hop'); placeTokens();
      await sleep(95 * k); el.classList.remove('hop'); await sleep(95 * k);
    }
    await sleep(250 * k);
  } else if (f.t === 'jail') {
    const el = document.getElementById('tk-' + f.pid);
    el.classList.add('fly'); shown[f.pid] = JAIL; placeTokens();
    $('#msg').textContent = `${who.name} vai ${T.toJail}!`;
    await sleep(900 * k); el.classList.remove('fly');
  } else if (f.t === 'card') {
    const ov = $('#ov-card');
    ov.innerHTML = `<div class="cardview ${f.deck}"><div class="k">${T.decks[f.deck][0].toUpperCase()}</div><div class="ico">${T.decks[f.deck][1]}</div><div class="tx">${esc(f.text)}</div><div class="who">${esc(who.name)}</div></div>`;
    ov.hidden = false;
    await sleep(3400 * k); ov.hidden = true;
  } else if (f.t === 'notice') {
    const ov = $('#ov-notice');
    ov.innerHTML = noticeHTML(f, s); ov.hidden = false;
    // fecha sozinha ou com um toque
    await Promise.race([sleep(noticeMs(f.kind)), new Promise((r) => { ov.onclick = r; })]);
    ov.hidden = true; ov.onclick = null;
  } else if (f.t === 'pay') {
    if (f.from) delta(f.from, -f.amount);
    if (f.to) delta(f.to, f.amount);
    await sleep(120);
  } else if (f.t === 'buy' || f.t === 'build') {
    const el = tiles[f.idx];
    setTimeout(() => { el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 2100); }, 60);
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const m = queue.shift();
    online = m.online;
    if (m.s.seq === lastSeq && S) { S = m.s; continue; } // só mudou quem está conectado
    const prev = S;
    if (m.fx.length && prev) {
      prev.players.forEach((p) => { if (shown[p.id] == null) shown[p.id] = p.pos; });
      document.querySelectorAll('.token.active').forEach((e) => e.classList.remove('active'));
      tiles.forEach((el) => el.classList.remove('here'));
      $('#ov-auction').hidden = true;
      for (const f of m.fx) await play(f, m.s, queue.length > 1);
    }
    S = m.s; lastSeq = S.seq;
    shown = {}; S.players.forEach((p) => { shown[p.id] = p.pos; });
    busy = queue.length > 0;
    render();
  }
  busy = false;
  if (S) render();
}

// ---------- início ----------
async function main() {
  if (!(await openRoom(code))) { location.replace('/'); return; }
  localStorage.setItem('arq-board', code);
  buildBoard();
  for (const id of JSON.parse(localStorage.getItem(SEATS) || '[]')) addSeat(id);
  connect(code, () => ({ role: 'board' }), (m) => { if (m.t === 'state') { queue.push(m); pump(); } },
    (on) => { const n = $('#net'); n.textContent = on ? 'conectado' : 'reconectando…'; n.classList.toggle('on', on); });
  // mantém a tela do tablet acesa durante a partida
  const wake = () => navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {});
  wake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}
main();
