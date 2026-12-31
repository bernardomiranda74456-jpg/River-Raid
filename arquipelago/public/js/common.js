// Código compartilhado entre o tabuleiro e a carteira.
import { T, setTheme } from '../shared/themes.js';
import { SPACES, GROUPS, RULES, PLAYER_STYLES, money, groupIdx } from '../shared/data.js';

export const $ = (sel, el = document) => el.querySelector(sel);
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const styleOf = (p) => PLAYER_STYLES[p.style] || PLAYER_STYLES[0];
export const roomCode = () => (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Conexão WebSocket que se refaz sozinha (celular bloqueado, Wi-Fi oscilando). */
export function connect(code, params, onMsg, onStatus = () => {}) {
  let ws, tries = 0, ping;
  const open = () => {
    const q = new URLSearchParams(params()).toString();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/ws?${q}`);
    ws.onopen = () => { tries = 0; onStatus(true); ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000); };
    ws.onmessage = (e) => { if (e.data !== 'pong') onMsg(JSON.parse(e.data)); };
    ws.onclose = () => { clearInterval(ping); onStatus(false); setTimeout(open, Math.min(4000, 300 * 2 ** tries++)); };
  };
  open();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws.readyState === 1) ws.send('ping'); });
  return { send: (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); return ws.readyState === 1; } };
}

/** Confere a sala e carrega o mapa dela. */
export async function openRoom(code) {
  if (code.length !== 4) return false;
  try { const r = await fetch(`/api/rooms/${code}/info`);
    if (r.ok) setTheme((await r.json()).map);
    return r.ok;
  } catch { return false; }
}

/** Ilustração de uma casa (ou do 'centro'); a versão de um arquivo só traz as imagens embutidas. */
export const artURL = (k) => (typeof ART_DATA === 'undefined' ? `/img/${T.id}/${k}.webp` : ART_DATA[k]);
export const hasArt = (i) => T.art && !!SPACES[i].price;

/** Conteúdo da janela que explica uma jogada. `me` muda o texto na carteira de quem paga ou recebe. */
export function noticeHTML(f, s, me = null) {
  const sp = SPACES[f.idx], who = s.players.find((p) => p.id === f.pid), to = f.to && s.players.find((p) => p.id === f.to);
  const n = (p) => `<b style="color:color-mix(in srgb, ${styleOf(p).color} 80%, #000)">${esc(p.name)}</b>`;
  const chip = (p) => `<span class="nt-who" style="--pc:${styleOf(p).color}"><em>${styleOf(p).token}</em>${esc(p.name)}</span>`;
  let title, big = '', text = '';
  if (f.kind === 'rent') {
    title = me === f.to ? 'Você recebe aluguel' : me === f.pid ? 'Você paga aluguel' : 'Aluguel';
    big = `<div class="nt-flow">${chip(who)}<div class="nt-amt">${money(f.amount)}<i>➜</i></div>${chip(to)}</div>`;
    text = `${n(who)} parou em <b>${esc(sp.name)}</b>, que é de ${n(to)}. ${f.why}`;
    if (f.short) text += ` <strong>Faltam ${money(f.short)}: é preciso vender ou hipotecar para pagar.</strong>`;
  } else if (f.kind === 'tax') {
    title = 'Imposto'; big = `<div class="nt-flow">${chip(who)}<div class="nt-amt">${money(f.amount)}<i>➜</i></div><span class="nt-who bank"><em>🏦</em>Banco</span></div>`;
    text = `${n(who)} parou em <b>${esc(sp.name)}</b> e paga ao banco.`;
    if (f.short) text += ` <strong>Faltam ${money(f.short)}: é preciso vender ou hipotecar para pagar.</strong>`;
  } else if (f.kind === 'mort') { title = 'Hipotecada: não paga'; text = `${n(who)} parou em <b>${esc(sp.name)}</b>, de ${n(to)}. Propriedade hipotecada não cobra aluguel.`;
  } else if (f.kind === 'own') { title = 'Está em casa'; text = `<b>${esc(sp.name)}</b> já é de ${n(who)}. Não paga nada.`;
  } else if (f.kind === 'free') { title = 'Sem dono'; text = `${n(who)} parou em <b>${esc(sp.name)}</b> e não paga aluguel. Pode comprar por <b>${money(sp.price)}</b>; se não quiser, vai a leilão entre todos.`;
  } else if (f.kind === 'gojail') { title = `Direto ${T.toJail}`; text = `${n(who)} parou em <b>${esc(sp.name)}</b>: vai ${T.toJail} sem receber o salário.`;
  } else if (f.kind === 'jail') { title = 'Só de visita'; text = `${n(who)} parou em <b>${esc(sp.name)}</b>, mas não está preso. Não paga nada.`;
  } else if (f.kind === 'start') { title = 'Ponto de partida'; text = `${n(who)} parou em <b>${esc(sp.name)}</b> e recebeu o salário de <b>${money(RULES.salary)}</b>.`;
  } else { title = 'Descanso'; text = `${n(who)} parou em <b>${esc(sp.name)}</b>. Não paga e não recebe nada.`; }
  return `<div class="notice k-${f.kind}">${hasArt(f.idx) ? `<div class="nt-art" style="background-image:url(${artURL(f.idx)})"></div>` : ''}<h3>${title}</h3>${big}<p>${text}</p></div>`;
}

const LEVELS = ['Terreno', '1 quiosque', '2 quiosques', '3 quiosques', '4 quiosques', 'Resort'];

/** Escritura de uma casa do tabuleiro, com a tabela de aluguéis. */
export function deedHTML(idx, s) {
  const sp = SPACES[idx], pr = s && s.props[idx];
  const owner = pr && pr.owner ? s.players.find((p) => p.id === pr.owner) : null;
  const color = sp.type === 'prop' ? GROUPS[sp.group].color : sp.type === 'port' ? '#35505c' : '#c58a12';
  let rows = '';
  if (sp.type === 'prop') {
    rows = RULES.rentMult.map((m, l) => `<tr class="${pr && pr.owner && pr.level === l ? 'on' : ''}"><td>${LEVELS[l]}</td><td>${money(sp.rent * m)}</td></tr>`).join('')
      + `<tr class="sub"><td>Cor completa, sem construção</td><td>${money(sp.rent * 2)}</td></tr>`
      + `<tr class="sub"><td>Cada quiosque ou resort</td><td>${money(GROUPS[sp.group].cost)}</td></tr>`;
  } else if (sp.type === 'port') {
    rows = RULES.portRent.map((r, i) => `<tr><td>${i + 1} ${T.port[i ? 1 : 0]}</td><td>${money(r)}</td></tr>`).join('');
  } else {
    rows = `<tr><td>1 ${T.util[0]}</td><td>${RULES.utilMult[0]}× os dados</td></tr><tr><td>2 ${T.util[1]}</td><td>${RULES.utilMult[1]}× os dados</td></tr>`;
  }
  return `<div class="deed">
    ${hasArt(idx) ? `<div class="deed-art" style="background-image:url(${artURL(idx)})"></div>` : ''}
    <div class="deed-head" style="background:${color}">
      <small>${sp.type === 'prop' ? 'Grupo ' + GROUPS[sp.group].name : sp.type === 'port' ? T.port[0] : T.util[0]}</small>
      <b>${sp.icon && !hasArt(idx) ? sp.icon + ' ' : ''}${esc(sp.name)}</b>
    </div>
    <div class="deed-body">
      <div class="deed-price">Preço <b>${money(sp.price)}</b> · Hipoteca <b>${money(sp.price / 2)}</b></div>
      <table>${rows}</table>
      <div class="deed-owner">${owner ? `<i style="background:${styleOf(owner).color}"></i> ${esc(owner.name)}${pr.mort ? ' · hipotecada' : ''}` : 'Sem dono'}</div>
    </div>
  </div>`;
}

export const owned = (s, pid) => Object.keys(s.props).map(Number).filter((i) => s.props[i].owner === pid);
export const netWorth = (s, p) => p.cash + owned(s, p.id).reduce((n, i) => {
  const sp = SPACES[i], pr = s.props[i];
  return n + (pr.mort ? sp.price / 2 : sp.price) + (sp.type === 'prop' ? pr.level * GROUPS[sp.group].cost : 0);
}, 0);
export { T, SPACES, GROUPS, RULES, PLAYER_STYLES, money, groupIdx };
