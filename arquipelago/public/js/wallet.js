// Carteira (celular de cada jogador): saldo, ações do turno, terrenos, trocas e banco.
import { $, esc, styleOf, roomCode, connect, openRoom, sleep, deedHTML, noticeHTML, owned, netWorth, T, SPACES, GROUPS, RULES, PLAYER_STYLES, money, groupIdx } from './common.js';
import { rentPreview } from './rent.js';
import { noticeMs } from '../shared/data.js';

const code = roomCode();
// Jogador sem celular: a carteira abre dentro do tabuleiro (iPad), com identidade própria por lugar.
const seat = (new URLSearchParams(location.search).get('lugar') || '').replace(/[^a-z0-9]/g, '').slice(0, 8);
const KEY = 'arq-' + code + (seat && '-' + seat);
if (seat) document.documentElement.classList.add('embed');
const app = $('#app'), nav = $('#nav'), toastEl = $('#toast');
let cred = JSON.parse(localStorage.getItem(KEY) || 'null') || {};
let chain = Promise.resolve();
let S = null, online = [], me = null, live = false, pendingRender = false, lastCash = null;
const ui = { tab: 'home', open: null, name: (!seat && localStorage.getItem('arq-name')) || '', style: null, payTo: '', payAmt: '', bid: '', bankTo: '', bankAmt: '',
  trade: { to: '', give: [], want: [], giveCash: '', wantCash: '', giveCards: 0, wantCards: 0 } };

const net = { send: () => false };
const send = (a, extra = {}) => { if (!net.send({ a, ...extra })) toast('Sem conexão. Tentando reconectar…'); };
let toastTimer;
function toast(t) { toastEl.textContent = t; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200); }

let popTimer;
function popup(f) {
  const el = $('#pop');
  el.innerHTML = noticeHTML(f, S, me).replace(/<\/div>$/, '<button class="btn gold" data-a="popOk">Entendi</button></div>');
  el.hidden = false;
  clearTimeout(popTimer); popTimer = setTimeout(() => { el.hidden = true; }, 12000);
}

const P = (id) => S.players.find((p) => p.id === id);
const colorOf = (i) => (SPACES[i].type === 'prop' ? GROUPS[SPACES[i].group].color : SPACES[i].type === 'port' ? '#6d8891' : '#e0b21c');
const others = () => S.players.filter((p) => p.id !== me && !p.bankrupt);
const playerOptions = (sel) => `<option value="">Escolha o jogador</option>` + others().map((p) => `<option value="${p.id}" ${sel === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');

// ---------- telas ----------
function viewJoin() {
  if (S.phase !== 'lobby') return `<h1>Partida em andamento</h1><p class="lead">A sala ${S.code} já começou e não aceita novos jogadores. Se você já estava jogando, abra este endereço no mesmo celular e navegador de antes.</p><a class="btn ghost" href="/">Voltar ao início</a>`;
  const taken = S.players.map((p) => p.style);
  if (ui.style == null || taken.includes(ui.style)) ui.style = PLAYER_STYLES.findIndex((_, i) => !taken.includes(i));
  return `<h1>Sala ${S.code}</h1><p class="lead">${seat ? 'Você vai jogar neste iPad.' : 'Este celular será a sua carteira.'} Escolha um nome e um peão.</p>
    <input class="field" data-bind="name" maxlength="14" placeholder="Seu nome" value="${esc(ui.name)}" autocomplete="off">
    <div class="styles">${PLAYER_STYLES.map((st, i) => `<button data-a="pickStyle" data-v="${i}" style="--c:${st.color}" class="${ui.style === i ? 'sel' : ''}" ${taken.includes(i) ? 'disabled' : ''}>${st.token}</button>`).join('')}</div>
    <button class="btn big gold" data-a="join">Entrar na sala</button>`;
}

function people(extra = () => '') {
  return `<div class="people">${S.players.map((p) => `<div class="person ${p.bankrupt ? 'outp' : ''}" style="--c:${styleOf(p).color}"><div class="tk">${styleOf(p).token}</div>
    <div class="n">${esc(p.name)}${p.id === me ? ' (você)' : ''}<small>${p.id === S.hostId ? 'banqueiro · ' : ''}${p.bankrupt ? 'faliu' : online.includes(p.id) ? 'conectado' : 'offline'}</small></div>${extra(p)}</div>`).join('')}</div>`;
}

function viewLobby() {
  const p = P(me), taken = S.players.filter((x) => x.id !== me).map((x) => x.style), host = S.hostId === me;
  return header() + `<div class="box"><h2>Seu peão</h2>
    <div class="styles">${PLAYER_STYLES.map((st, i) => `<button data-a="style" data-v="${i}" style="--c:${st.color}" class="${p.style === i ? 'sel' : ''}" ${taken.includes(i) ? 'disabled' : ''}>${st.token}</button>`).join('')}</div></div>
    <div class="box"><h2>Na sala (${S.players.length}/${RULES.maxPlayers})</h2>${people((x) => (host && x.id !== me ? `<button class="btn sm bad" style="flex:none" data-a="remove" data-v="${x.id}">Tirar</button>` : ''))}</div>
    ${host ? `<button class="btn big go" data-a="start" ${S.players.length < 2 ? 'disabled' : ''}>Começar a partida</button><p class="lead">Você é o banqueiro: além da sua carteira, você controla o banco.</p>`
      : `<p class="lead">Aguardando ${esc(P(S.hostId).name)} (banqueiro) começar a partida…</p>`}`;
}

function header() {
  const p = P(me), st = styleOf(p);
  return `<div class="top"><div class="tk">${st.token}</div><div class="nm">${esc(p.name)}<small>SALA ${S.code}${S.hostId === me ? ' · BANQUEIRO' : ''}</small></div><span class="dot ${live ? 'on' : ''}"></span></div>`;
}

function walletCard() {
  const p = P(me);
  return `<div class="wallet" id="wallet"><div class="bank"><span>${T.bank.toUpperCase()}</span><span>${S.code}</span></div>
    <div class="lbl" style="margin-top:26px">SALDO</div><div class="amt">${money(p.cash)}</div>
    <div class="meta"><span>📍 ${esc(SPACES[p.pos].name)}</span><span>💼 patrimônio ${money(netWorth(S, p))}</span>${p.jailCards.length ? `<span>${T.passIcon} ${p.jailCards.length} ${p.jailCards.length > 1 ? T.passes : T.pass}</span>` : ''}${p.inJail ? `<span>${T.stuckIcon} ${T.stuck}</span>` : ''}</div></div>`;
}

function actionBox() {
  const p = P(me), t = S.turn, cp = P(t.pid), mine = t.pid === me;
  const dice = t.dice ? `<div class="dice"><b>${t.dice[0]}</b><b>${t.dice[1]}</b><span>= ${t.dice[0] + t.dice[1]}</span></div>` : '';
  const debt = S.debts.find((d) => d.pid === me);
  if (ui.rolling) return `<div class="act"><h3>🎲 Dados rolando…</h3><p>Olhe para o tabuleiro.</p></div>`;
  if (p.bankrupt) return `<div class="act"><h3>Você faliu</h3><p>Acompanhe o restante da partida pelo tabuleiro.</p></div>`;
  if (debt) {
    const to = debt.to ? P(debt.to).name : 'o banco';
    return `<div class="act mine"><h3>Você deve ${money(debt.amount)}</h3><p>Para ${esc(to)} (${esc(debt.why)}). Faltam ${money(debt.amount - p.cash)}: venda construções ou hipoteque terrenos na aba Terrenos. O pagamento sai sozinho quando o saldo alcançar.</p>
      <button class="btn gold" data-a="tab" data-v="lots">Ir para Terrenos</button><button class="btn bad" data-a="bankrupt">Declarar falência</button></div>`;
  }
  if (S.auction) {
    const au = S.auction, sp = SPACES[au.idx], hi = au.high && P(au.high), inIt = au.active.includes(me);
    const base = au.amount;
    const bids = [10, 50, 100].map((inc) => `<button class="btn sm gold" data-a="bid" data-v="${base + inc}" ${base + inc > p.cash ? 'disabled' : ''}>${money(base + inc)}</button>`).join('');
    return `<div class="act ${inIt && au.high !== me ? 'mine' : ''}"><h2 style="color:#b9770e">Leilão</h2><h3>${sp.icon || ''} ${esc(sp.name)}</h3>
      <div class="bidbig">${au.high ? money(au.amount) : 'sem lances'}</div><p>${hi ? (au.high === me ? 'Você tem o maior lance.' : `Maior lance: ${esc(hi.name)}.`) : `Preço de tabela: ${money(sp.price)}.`}</p>
      ${!inIt ? '<p>Você saiu deste leilão.</p>' : au.high === me ? '<p>Aguardando os outros jogadores…</p>' : `<div class="row">${bids}</div>
        <div class="row"><input class="field" data-bind="bid" inputmode="numeric" placeholder="Outro valor" value="${esc(ui.bid)}"><button class="btn sm gold" data-a="bidCustom">Dar lance</button></div>
        <button class="btn ghost" data-a="pass">Passar</button>`}</div>`;
  }
  if (!mine) {
    const why = { roll: 'vai lançar os dados', buy: 'decide se compra', debt: 'aguarda um pagamento', end: 'vai encerrar o turno', auction: '' }[t.stage];
    const waiting = S.debts.length ? `Aguardando ${esc(P(S.debts[0].pid).name)} levantar dinheiro.` : `${esc(cp.name)} ${why}.`;
    return `<div class="act"><h3>Vez de ${esc(cp.name)}</h3><p>${waiting}</p>${dice}</div>`;
  }
  if (t.stage === 'debt') return `<div class="act"><h3>Aguardando pagamento</h3><p>${esc(P(S.debts[0].pid).name)} precisa levantar dinheiro para continuar.</p></div>`;
  if (t.stage === 'roll') {
    if (p.inJail) return `<div class="act mine"><h3>Você está ${T.inJail}</h3><p>Tentativa ${p.jailTurns + 1} de 3. Tire uma dupla, pague o resgate ou use um ${T.pass}.</p>
      <button class="btn big gold" data-a="roll">🎲 Tentar uma dupla</button>
      <div class="row"><button class="btn sm" data-a="payJail" ${p.cash < RULES.jailFee ? 'disabled' : ''}>Pagar ${money(RULES.jailFee)}</button>${p.jailCards.length ? `<button class="btn sm" data-a="useJailCard">${T.passIcon} Usar ${T.pass}</button>` : ''}</div></div>`;
    return `<div class="act mine"><h3>${t.dice ? 'Dupla! Jogue de novo' : 'É a sua vez'}</h3>${dice}<button class="btn big gold" data-a="roll">🎲 Lançar dados</button></div>`;
  }
  if (t.stage === 'buy') {
    const sp = SPACES[t.buyIdx];
    return `<div class="act mine">${dice}${deedHTML(t.buyIdx, S)}
      <button class="btn big go" data-a="buy" ${p.cash < sp.price ? 'disabled' : ''}>Comprar por ${money(sp.price)}</button>
      ${p.cash < sp.price ? '<p>Saldo insuficiente: hipoteque algo na aba Terrenos ou leve a leilão.</p>' : ''}
      <button class="btn ghost" data-a="auction">Não comprar (vai a leilão)</button></div>`;
  }
  return `<div class="act mine"><h3>Jogada concluída</h3>${dice}<p>Você pode construir ou negociar antes de passar a vez.</p><button class="btn big gold" data-a="endTurn">Encerrar turno</button></div>`;
}

/** Este jogador precisa agir agora? */
function needsMe() {
  if (ui.rolling || S.phase !== 'playing' || P(me).bankrupt) return false;
  if (S.debts.some((d) => d.pid === me)) return true;
  if (S.auction) return S.auction.active.includes(me) && S.auction.high !== me;
  return S.turn.pid === me && S.turn.stage !== 'debt';
}
const callout = () => (ui.tab !== 'home' && needsMe() ? `<button class="btn gold" id="callout" data-a="tab" data-v="home">${S.auction ? '🔨 Leilão: dê seu lance' : S.debts.length ? '💸 Você tem uma dívida' : '🎲 É a sua vez: ir para a Carteira'}</button>` : '');

function viewHome() {
  return walletCard() + actionBox() + (P(me).bankrupt ? '' : `<div class="box"><h2>Transferir</h2>
      <select class="field" data-bind="payTo">${playerOptions(ui.payTo)}</select>
      <div class="row"><input class="field" data-bind="payAmt" inputmode="numeric" placeholder="Valor em D$" value="${esc(ui.payAmt)}"><button class="btn sm gold" data-a="transfer">Enviar</button></div></div>`)
    + `<div class="box"><h2>Últimos lances</h2><div class="log">${S.log.slice(-7).reverse().map((l) => `<div>${esc(l.t)}</div>`).join('')}</div></div>`;
}

function viewLots() {
  const mine = owned(S, me);
  if (!mine.length) return walletCard() + `<div class="empty">Você ainda não tem terrenos.<br>Pare em um terreno sem dono para comprar.</div>`;
  return walletCard() + mine.map((i) => {
    const sp = SPACES[i], pr = S.props[i], g = sp.type === 'prop' ? GROUPS[sp.group] : null;
    const state = pr.mort ? 'hipotecada' : pr.level === 5 ? '🏨 resort' : pr.level ? `<span class="pips">${'🛖'.repeat(pr.level)}</span>` : g ? `grupo ${g.name}` : sp.type === 'port' ? T.port[0] : T.util[0];
    let x = '';
    if (ui.open === i) {
      const btns = [];
      if (pr.mort) btns.push(`<button class="btn gold" data-a="unmortgage" data-v="${i}">Resgatar hipoteca (${money(Math.round(sp.price / 2 * 1.1))})</button>`);
      else {
        if (g && pr.level < 5) btns.push(`<button class="btn go" data-a="build" data-v="${i}">Construir ${pr.level === 4 ? 'resort' : 'quiosque'} (${money(g.cost)})</button>`);
        if (pr.level) btns.push(`<button class="btn ghost" data-a="sell" data-v="${i}">Vender construção (+${money(g.cost / 2)})</button>`);
        else btns.push(`<button class="btn ghost" data-a="mortgage" data-v="${i}">Hipotecar (+${money(sp.price / 2)})</button>`);
      }
      x = `<div class="x">${deedHTML(i, S)}${btns.join('')}</div>`;
    }
    return `<div class="lot ${pr.mort ? 'm' : ''}"><div class="h" data-a="open" data-v="${i}"><i style="--g:${colorOf(i)}"></i><div class="n">${esc(sp.name)}<small>${state}</small></div><div class="r">${pr.mort ? '—' : rentPreview(S, i)}<small>aluguel</small></div></div>${x}</div>`;
  }).join('');
}

const sideText = (side) => [...side.props.map((i) => esc(SPACES[i].name)), side.cash ? money(side.cash) : '', side.cards ? `${side.cards} ${side.cards > 1 ? T.passes : T.pass}` : ''].filter(Boolean).join('<br>') || 'nada';
function viewTrade() {
  const tr = ui.trade, p = P(me);
  if (p.bankrupt) return `<div class="empty">Você está fora da partida.</div>`;
  const incoming = S.trades.filter((t) => t.to === me), outgoing = S.trades.filter((t) => t.from === me);
  const offers = incoming.map((t) => `<div class="offer"><b>${esc(P(t.from).name)} propõe:</b><div class="cols"><div><small>VOCÊ RECEBE</small>${sideText(t.give)}</div><div><small>VOCÊ ENTREGA</small>${sideText(t.want)}</div></div>
      <div class="row"><button class="btn sm go" data-a="answer" data-v="${t.id}" data-ok="1">Aceitar</button><button class="btn sm bad" data-a="answer" data-v="${t.id}">Recusar</button></div></div>`).join('')
    + outgoing.map((t) => `<div class="offer"><b>Sua proposta para ${esc(P(t.to).name)}:</b><div class="cols"><div><small>VOCÊ ENTREGA</small>${sideText(t.give)}</div><div><small>VOCÊ RECEBE</small>${sideText(t.want)}</div></div>
      <button class="btn sm ghost" style="background:#e9e0cb;color:#14323d" data-a="answer" data-v="${t.id}">Retirar proposta</button></div>`).join('');
  if (tr.to && !others().some((o) => o.id === tr.to)) tr.to = '';
  const lots = (pid, key) => {
    const list = owned(S, pid);
    tr[key] = tr[key].filter((i) => list.includes(i));
    return list.length ? `<div class="pick">${list.map((i) => `<button data-a="pick" data-k="${key}" data-v="${i}" class="${tr[key].includes(i) ? 'sel' : ''}"><i style="--g:${colorOf(i)}"></i>${esc(SPACES[i].name)}</button>`).join('')}</div>` : '<p class="lead" style="font-size:14px">Nenhum terreno.</p>';
  };
  const target = tr.to && P(tr.to);
  return offers + `<div class="box"><h2>Nova proposta</h2><select class="field" data-bind="trade.to" data-rerender="1">${playerOptions(tr.to)}</select>
    ${target ? `<h2>Você entrega</h2>${lots(me, 'give')}
      <div class="row"><input class="field" data-bind="trade.giveCash" inputmode="numeric" placeholder="D$ que você paga" value="${esc(tr.giveCash)}">${p.jailCards.length ? `<button class="btn sm ghost" data-a="card" data-k="giveCards">${T.passIcon} ${tr.giveCards}/${p.jailCards.length}</button>` : ''}</div>
      <h2>Você recebe de ${esc(target.name)}</h2>${lots(tr.to, 'want')}
      <div class="row"><input class="field" data-bind="trade.wantCash" inputmode="numeric" placeholder="D$ que você recebe" value="${esc(tr.wantCash)}">${target.jailCards.length ? `<button class="btn sm ghost" data-a="card" data-k="wantCards">${T.passIcon} ${tr.wantCards}/${target.jailCards.length}</button>` : ''}</div>
      <button class="btn gold" data-a="propose">Enviar proposta</button>` : `<p class="lead" style="font-size:14px">Troque terrenos, dinheiro e ${T.passes} com outro jogador.</p>`}</div>`;
}

function viewBank() {
  const host = S.hostId === me;
  const rank = [...S.players].sort((a, b) => netWorth(S, b) - netWorth(S, a));
  let out = `<div class="box"><h2>${T.bank}</h2><div class="row"><div class="person"><div class="n">Quiosques<small>no banco</small></div><div class="v">${S.bank.kiosks}</div></div><div class="person"><div class="n">Resorts<small>no banco</small></div><div class="v">${S.bank.resorts}</div></div></div></div>
    <div class="box"><h2>Placar</h2><div class="people">${rank.map((p, k) => `<div class="person ${p.bankrupt ? 'outp' : ''}" style="--c:${styleOf(p).color}"><div class="tk">${styleOf(p).token}</div>
      <div class="n">${k + 1}º ${esc(p.name)}<small>${p.bankrupt ? 'faliu' : owned(S, p.id).length + ' terrenos' + (online.includes(p.id) ? '' : ' · offline')}</small></div><div class="v">${money(netWorth(S, p))}<small>saldo ${money(p.cash)}</small></div></div>`).join('')}</div></div>`;
  if (host && S.phase === 'playing') {
    out += `<div class="box"><h2>Caixa do banqueiro</h2><p class="lead" style="font-size:14px">O banco paga e cobra sozinho. Use o caixa só para corrigir algo ou aplicar uma regra da casa.</p>
      <select class="field" data-bind="bankTo">${`<option value="">Escolha o jogador</option>` + S.players.filter((p) => !p.bankrupt).map((p) => `<option value="${p.id}" ${ui.bankTo === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <input class="field" data-bind="bankAmt" inputmode="numeric" placeholder="Valor em D$" value="${esc(ui.bankAmt)}">
      <div class="row"><button class="btn sm go" data-a="bankPay">Banco paga</button><button class="btn sm bad" data-a="bankCharge">Banco cobra</button></div>
      ${S.auction ? '<button class="btn ghost" data-a="endAuction">Encerrar o leilão agora</button>' : ''}
      <button class="btn ghost" data-a="kick">Tirar jogador da partida</button></div>`;
  }
  return out;
}

function viewEnded() {
  const w = P(S.winner);
  return header() + `<div class="act"><h3>${w ? (w.id === me ? '🏆 Você venceu!' : `🏆 ${esc(w.name)} venceu!`) : 'Fim de jogo'}</h3><p>Obrigado por jogar ${T.game}.</p>
    ${S.hostId === me ? '<button class="btn big gold" data-a="rematch">Jogar de novo</button>' : '<p>O banqueiro pode começar uma nova partida.</p>'}</div>` + viewBank();
}

// ---------- desenho ----------
function render() {
  if (!S) return;
  if (touching) { pendingRender = true; return; } // redesenhar no meio de um toque faria o toque se perder
  const ae = document.activeElement;
  if (ae && app.contains(ae) && /INPUT|SELECT/.test(ae.tagName)) { pendingRender = true; return; }
  pendingRender = false;
  const p = me && P(me);
  document.documentElement.style.setProperty('--pc', p ? styleOf(p).color : '#1392a6');
  let html, showNav = false;
  if (!p) html = viewJoin();
  else if (S.phase === 'lobby') html = viewLobby();
  else if (S.phase === 'ended') html = viewEnded();
  else {
    showNav = true;
    html = header() + callout() + (ui.tab === 'lots' ? viewLots() : ui.tab === 'trade' ? viewTrade() : ui.tab === 'bank' ? viewBank() : viewHome());
  }
  app.innerHTML = html;
  nav.hidden = !showNav;
  if (showNav) {
    const inc = S.trades.filter((t) => t.to === me).length;
    nav.innerHTML = '<div>' + [['home', '👛', 'Carteira'], ['lots', '🏘️', 'Terrenos'], ['trade', '🤝', 'Negociar'], ['bank', '🏦', S.hostId === me ? 'Banco' : 'Placar']]
      .map(([k, ic, lb]) => `<button data-a="tab" data-v="${k}" class="${ui.tab === k ? 'on' : ''}"><span>${ic}</span>${lb}${k === 'trade' && inc ? `<em>${inc}</em>` : ''}</button>`).join('') + '</div>';
  }
  if (p && lastCash != null && lastCash !== p.cash) { const w = $('#wallet'); if (w) w.classList.add('flash'); }
  if (p) lastCash = p.cash;
  if (seat) report();
}

/** Avisa o tabuleiro de quem é este lugar e se há algo a fazer; e mantém a jogada à vista na gaveta. */
let lastAct = '';
function report() {
  const box = $('.act.mine'), h = box && box.querySelector('h3, .deed-head b');
  window.parent.postMessage({ arq: 'lugar', seat, pid: me, act: !!(box || $('#callout')), busy: !!ui.rolling, trade: S.trades.some((t) => t.to === me) }, location.origin);
  const key = h ? h.textContent + box.offsetHeight : '';
  if (key === lastAct) return;
  lastAct = key;
  if (box) window.scrollTo(0, box.offsetTop + box.offsetHeight + 90 > window.innerHeight ? box.offsetTop - 10 : 0);
}

const num = (v) => parseInt(String(v).replace(/\D/g, ''), 10) || 0;
const HANDLERS = {
  popOk: () => { clearTimeout(popTimer); $('#pop').hidden = true; },
  tab: (v) => { ui.tab = v; ui.open = null; window.scrollTo(0, 0); },
  pickStyle: (v) => { ui.style = +v; },
  join: () => { const name = ui.name.trim(); if (!name) return toast('Digite um nome.'); if (!seat) localStorage.setItem('arq-name', name); send('join', { name, style: ui.style }); },
  style: (v) => send('style', { style: +v }),
  start: () => send('start'),
  rematch: () => send('rematch'),
  remove: (v) => { if (confirm('Tirar este jogador da sala?')) send('remove', { pid: v }); },
  roll: () => send('roll'), payJail: () => send('payJail'), useJailCard: () => send('useJailCard'),
  buy: () => send('buy'), auction: () => send('auction'), endTurn: () => send('endTurn'), pass: () => send('pass'),
  bid: (v) => send('bid', { amount: +v }),
  bidCustom: () => { send('bid', { amount: num(ui.bid) }); ui.bid = ''; },
  bankrupt: () => { if (confirm('Declarar falência? Você sai da partida e entrega tudo ao credor.')) send('bankrupt'); },
  open: (v) => { ui.open = ui.open === +v ? null : +v; },
  build: (v) => send('build', { idx: +v }), sell: (v) => send('sell', { idx: +v }),
  mortgage: (v) => send('mortgage', { idx: +v }), unmortgage: (v) => send('unmortgage', { idx: +v }),
  transfer: () => { if (!ui.payTo) return toast('Escolha o jogador.'); send('transfer', { to: ui.payTo, amount: num(ui.payAmt) }); ui.payAmt = ''; },
  pick: (v, el) => { const list = ui.trade[el.dataset.k], i = +v; ui.trade[el.dataset.k] = list.includes(i) ? list.filter((x) => x !== i) : [...list, i]; },
  card: (_v, el) => { const k = el.dataset.k, max = (k === 'giveCards' ? P(me) : P(ui.trade.to)).jailCards.length; ui.trade[k] = (ui.trade[k] + 1) % (max + 1); },
  propose: () => {
    const t = ui.trade;
    send('propose', { to: t.to, give: { props: t.give, cash: num(t.giveCash), cards: t.giveCards }, want: { props: t.want, cash: num(t.wantCash), cards: t.wantCards } });
    ui.trade = { to: '', give: [], want: [], giveCash: '', wantCash: '', giveCards: 0, wantCards: 0 };
  },
  answer: (v, el) => send('answer', { id: v, accept: !!el.dataset.ok }),
  bankPay: () => { if (!ui.bankTo) return toast('Escolha o jogador.'); send('bankAdjust', { pid: ui.bankTo, amount: num(ui.bankAmt) }); ui.bankAmt = ''; },
  bankCharge: () => { if (!ui.bankTo) return toast('Escolha o jogador.'); send('bankAdjust', { pid: ui.bankTo, amount: -num(ui.bankAmt) }); ui.bankAmt = ''; },
  endAuction: () => send('endAuction'),
  kick: () => { if (!ui.bankTo) return toast('Escolha o jogador.'); if (confirm(`Tirar ${P(ui.bankTo).name} da partida? Os terrenos voltam ao banco.`)) send('remove', { pid: ui.bankTo }); },
};
let touching = false;
document.addEventListener('pointerdown', () => { touching = true; });
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => setTimeout(() => { touching = false; if (pendingRender) render(); }, 30));
document.addEventListener('click', (e) => {
  touching = false;
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  HANDLERS[el.dataset.a](el.dataset.v, el);
  render();
});
function bind(e) {
  const k = e.target.dataset && e.target.dataset.bind;
  if (!k) return;
  if (k.startsWith('trade.')) ui.trade[k.slice(6)] = e.target.value; else ui[k] = e.target.value;
  if (e.target.dataset.rerender) { e.target.blur(); render(); }
}
app.addEventListener('input', bind);
app.addEventListener('change', bind);
app.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) render(); }, 60));

// ---------- início ----------
async function main() {
  if (!(await openRoom(code))) { location.replace('/?erro=sala'); return; }
  document.title = `${T.game} — Carteira`;
  Object.assign(net, connect(code, () => ({ role: 'player', pid: cred.id || '', token: cred.token || '' }), (m) => {
    if (m.t === 'you') {
      me = m.id;
      if (m.id) { cred = { id: m.id, token: m.token }; localStorage.setItem(KEY, JSON.stringify(cred)); }
      else if (cred.id) { cred = {}; localStorage.removeItem(KEY); }
    } else if (m.t === 'state') {
      // com o tabuleiro ligado, espera a animação dos dados e do peão antes de revelar o resultado
      chain = chain.then(async () => {
        if (S && m.board && m.fx.some((f) => f.t === 'dice')) {
          ui.rolling = true; render();
          const steps = m.fx.reduce((n, f) => n + (f.t === 'move' ? Math.abs(f.steps) : 0), 0);
          await sleep(1800 + steps * 190 + m.fx.reduce((n, f) => n + (f.t === 'card' ? 4000 : f.t === 'notice' ? noticeMs(f.kind) : 0), 0));
          ui.rolling = false;
        }
        S = m.s; online = m.online; render();
        // no iPad a janela já aparece no tabuleiro ao lado
        const f = !seat && m.fx.find((x) => x.t === 'notice' && ['rent', 'tax', 'mort'].includes(x.kind) && (x.pid === me || x.to === me));
        if (f) popup(f);
      });
      return;
    } else if (m.t === 'err') toast(m.m);
    render();
  }, (on) => { live = on; render(); }));
}
main();
