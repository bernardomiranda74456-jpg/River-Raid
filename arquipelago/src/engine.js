// Motor de regras de "Magnatas".
// Funções puras sobre um objeto de estado serializável; o servidor é a única autoridade.

import { SPACES, GROUPS, CARDS, RULES, PLAYER_STYLES, N, JAIL, idxOf, isBuyable, groupIdx, money } from '../public/shared/data.js';
import { rentOf, ownsGroup, rentWhy } from '../public/shared/rent.js';
import { T, THEMES, setTheme } from '../public/shared/themes.js';
export { rentOf };

export function newGame(code, map = 'arquipelago') {
  const props = {};
  SPACES.forEach((sp, i) => { if (isBuyable(sp)) props[i] = { owner: null, level: 0, mort: false }; });
  return {
    code, map: Object.hasOwn(THEMES, map) ? map : 'arquipelago', phase: 'lobby', players: [], hostId: null, props,
    turn: null, debts: [], auction: null, trades: [],
    decks: { mare: [], correio: [] },
    bank: { kiosks: RULES.kiosks, resorts: RULES.resorts },
    log: [], winner: null, nextId: 1, seq: 0,
  };
}

class GameError extends Error {}
const fail = (m) => { throw new GameError(m); };

/** Aplica uma ação. Devolve { ok, error, fx } e altera `s` somente se ok. */
export function act(s, pid, a, rng = Math.random) {
  setTheme(s.map);
  const snapshot = JSON.stringify(s);
  const ctx = { s, fx: [], rng };
  try {
    const fn = ACTIONS[a && a.a];
    if (!fn) fail('Ação desconhecida.');
    fn(ctx, pid, a);
    s.seq++;
    return { ok: true, fx: ctx.fx, newId: ctx.newId, removedId: ctx.removedId };
  } catch (e) {
    Object.assign(s, JSON.parse(snapshot));
    if (e instanceof GameError) return { ok: false, error: e.message, fx: [] };
    throw e;
  }
}

// ---------- utilidades ----------
const P = (s, id) => s.players.find((p) => p.id === id);
const alive = (s) => s.players.filter((p) => !p.bankrupt);
const cur = (s) => (s.turn ? P(s, s.turn.pid) : null);
const say = (ctx, t, pid = null) => { ctx.s.log.push({ t, pid }); if (ctx.s.log.length > 60) ctx.s.log.shift(); };
const int = (v) => (Number.isFinite(+v) ? Math.floor(+v) : NaN);
const debtOf = (s, pid) => s.debts.find((d) => d.pid === pid);

function needPlayer(ctx, pid) {
  const p = P(ctx.s, pid);
  if (!p) fail('Você não está nesta partida.');
  return p;
}
function needPlaying(ctx, pid) {
  if (ctx.s.phase !== 'playing') fail('A partida não está em andamento.');
  const p = needPlayer(ctx, pid);
  if (p.bankrupt) fail('Você está fora da partida.');
  return p;
}
function needTurn(ctx, pid, stage) {
  const p = needPlaying(ctx, pid);
  if (ctx.s.turn.pid !== pid) fail('Não é a sua vez.');
  if (stage && ctx.s.turn.stage !== stage) fail('Essa ação não está disponível agora.');
  return p;
}
function needHost(ctx, pid) {
  if (ctx.s.hostId !== pid) fail('Só o banqueiro (quem criou a sala) pode fazer isso.');
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- dinheiro ----------
function gain(ctx, p, amount, why) {
  p.cash += amount;
  ctx.fx.push({ t: 'pay', from: null, to: p.id, amount, why });
}

/** Cobra `amount` de `p`. Se faltar dinheiro, vira dívida e o jogo espera. */
function charge(ctx, p, amount, to, why) {
  if (amount <= 0) return;
  if (p.cash >= amount) {
    p.cash -= amount;
    const cred = to && P(ctx.s, to);
    if (cred && !cred.bankrupt) cred.cash += amount;
    ctx.fx.push({ t: 'pay', from: p.id, to: to || null, amount, why });
  } else {
    ctx.s.debts.push({ pid: p.id, amount, to: to || null, why });
    say(ctx, `${p.name} precisa levantar ${money(amount)} (${why}).`, p.id);
  }
}

function settle(ctx) {
  const s = ctx.s;
  for (const d of [...s.debts]) {
    const p = P(s, d.pid);
    if (p.cash >= d.amount) {
      s.debts.splice(s.debts.indexOf(d), 1);
      charge(ctx, p, d.amount, d.to, d.why);
    }
  }
}

/** Decide a próxima etapa do turno depois de qualquer resolução. */
function finish(ctx) {
  const s = ctx.s;
  if (s.phase !== 'playing') return;
  settle(ctx);
  const t = s.turn;
  if (s.auction) t.stage = 'auction';
  else if (s.debts.length) t.stage = 'debt';
  else if (t.buyIdx != null) t.stage = 'buy';
  else if (!t.rolled) t.stage = 'roll';
  else t.stage = t.again ? 'roll' : 'end';
}

// ---------- propriedades ----------

const mortValue = (idx) => SPACES[idx].price / 2;
const unmortCost = (idx) => Math.round(mortValue(idx) * 1.1);

function needOwned(ctx, p, idx) {
  const pr = ctx.s.props[idx];
  if (!pr || pr.owner !== p.id) fail('Esse terreno não é seu.');
  return pr;
}

// ---------- movimento ----------
function sendToJail(ctx, p) {
  const t = ctx.s.turn;
  ctx.fx.push({ t: 'jail', pid: p.id, from: p.pos });
  p.pos = JAIL; p.inJail = true; p.jailTurns = 0;
  if (t.pid === p.id) { t.again = false; t.buyIdx = null; }
  say(ctx, `${p.name} foi parar ${T.inJail}.`, p.id);
}

function move(ctx, p, steps) {
  const from = p.pos;
  ctx.fx.push({ t: 'move', pid: p.id, from, steps });
  p.pos = (((from + steps) % N) + N) % N;
  if (steps > 0 && from + steps >= N) {
    gain(ctx, p, RULES.salary, 'salário');
    say(ctx, `${p.name} passou ${T.passStart} e recebeu ${money(RULES.salary)}.`, p.id);
  }
  land(ctx, p);
}

function land(ctx, p) {
  const s = ctx.s, sp = SPACES[p.pos], pr = s.props[p.pos];
  // janela que explica a jogada para todos
  const notice = (kind, extra = {}) => ctx.fx.push({ t: 'notice', kind, pid: p.id, idx: p.pos, ...extra });
  if (isBuyable(sp)) {
    if (!pr.owner) { s.turn.buyIdx = p.pos; notice('free'); return; }
    if (pr.owner === p.id) { notice('own'); return; }
    const owner = P(s, pr.owner);
    if (pr.mort) { notice('mort', { to: owner.id }); say(ctx, `${sp.name} está hipotecada: ${p.name} não paga aluguel.`, p.id); return; }
    const dice = s.turn.dice ? s.turn.dice[0] + s.turn.dice[1] : 7;
    const rent = rentOf(s, p.pos, dice);
    say(ctx, `${p.name} parou em ${sp.name} e deve ${money(rent)} a ${owner.name}.`, p.id);
    notice('rent', { to: owner.id, amount: rent, why: rentWhy(s, p.pos, dice), short: Math.max(0, rent - p.cash) });
    charge(ctx, p, rent, owner.id, `aluguel de ${sp.name}`);
  } else if (sp.type === 'tax') {
    say(ctx, `${p.name} paga a ${sp.name}: ${money(sp.amount)}.`, p.id);
    notice('tax', { amount: sp.amount, short: Math.max(0, sp.amount - p.cash) });
    charge(ctx, p, sp.amount, null, sp.name);
  } else if (sp.type === 'card') {
    draw(ctx, p, sp.deck);
  } else if (sp.type === 'gojail') {
    notice('gojail');
    sendToJail(ctx, p);
  } else {
    notice(sp.type); // partida, descanso ou só de visita
  }
}

function draw(ctx, p, deck) {
  const s = ctx.s;
  if (!s.decks[deck].length) {
    const held = s.players.some((x) => x.jailCards.includes(deck));
    s.decks[deck] = shuffle(CARDS[deck].map((_, i) => i).filter((i) => !(held && CARDS[deck][i].jailcard)), ctx.rng);
  }
  const c = CARDS[deck][s.decks[deck].shift()];
  ctx.fx.push({ t: 'card', deck, text: c.text, pid: p.id });
  say(ctx, `${p.name} tirou ${T.decks[deck][0]}: ${c.text}`, p.id);
  const others = alive(s).filter((x) => x.id !== p.id);
  if (c.money > 0) gain(ctx, p, c.money, 'carta');
  else if (c.money < 0) charge(ctx, p, -c.money, null, 'carta');
  else if (c.goto) move(ctx, p, ((idxOf(c.goto) - p.pos + N) % N) || N);
  else if (c.back) move(ctx, p, -c.back);
  else if (c.nearest) {
    let steps = 1;
    while (SPACES[(p.pos + steps) % N].type !== c.nearest) steps++;
    move(ctx, p, steps);
  } else if (c.jail) sendToJail(ctx, p);
  else if (c.jailcard) p.jailCards.push(deck);
  else if (c.each > 0) others.forEach((o) => charge(ctx, o, c.each, p.id, 'carta'));
  else if (c.each < 0) others.forEach((o) => charge(ctx, p, -c.each, o.id, 'carta'));
  else if (c.repairs) {
    let k = 0, r = 0;
    for (const pr of Object.values(s.props)) if (pr.owner === p.id) { if (pr.level === 5) r++; else k += pr.level; }
    charge(ctx, p, k * c.repairs[0] + r * c.repairs[1], null, 'reparos');
  }
}

function nextTurn(ctx) {
  const s = ctx.s;
  const order = s.players;
  let i = order.findIndex((p) => p.id === s.turn.pid);
  do { i = (i + 1) % order.length; } while (order[i].bankrupt);
  s.turn = { pid: order[i].id, stage: 'roll', doubles: 0, dice: null, again: false, rolled: false, buyIdx: null };
  ctx.fx.push({ t: 'turn', pid: order[i].id });
}

// ---------- leilão ----------
function closeAuctionIfDone(ctx) {
  const s = ctx.s, au = s.auction;
  if (!au) return;
  if (au.active.filter((id) => id !== au.high).length) return;
  const sp = SPACES[au.idx];
  s.auction = null; s.turn.buyIdx = null;
  if (au.high) {
    const w = P(s, au.high);
    s.props[au.idx].owner = w.id;
    say(ctx, `${w.name} arrematou ${sp.name} por ${money(au.amount)}.`, w.id);
    ctx.fx.push({ t: 'buy', pid: w.id, idx: au.idx });
    charge(ctx, w, au.amount, null, `leilão de ${sp.name}`);
  } else say(ctx, `Ninguém deu lance em ${sp.name}.`);
  finish(ctx);
}

// ---------- falência ----------
function bankrupt(ctx, p) {
  const s = ctx.s;
  const d = debtOf(s, p.id);
  const cred = d && d.to && P(s, d.to) && !P(s, d.to).bankrupt ? P(s, d.to) : null;
  for (const [k, pr] of Object.entries(s.props)) {
    if (pr.owner !== p.id) continue;
    if (pr.level) {
      const sp = SPACES[k];
      p.cash += (GROUPS[sp.group].cost / 2) * (pr.level === 5 ? 5 : pr.level);
      if (pr.level === 5) s.bank.resorts++; else s.bank.kiosks += pr.level;
      pr.level = 0;
    }
    if (cred) pr.owner = cred.id; else { pr.owner = null; pr.mort = false; }
  }
  if (cred) { cred.cash += p.cash; cred.jailCards.push(...p.jailCards); }
  p.cash = 0; p.jailCards = []; p.bankrupt = true; p.inJail = false;
  s.debts = s.debts.filter((x) => x.pid !== p.id);
  s.debts.forEach((x) => { if (x.to === p.id) x.to = null; });
  s.trades = s.trades.filter((x) => x.from !== p.id && x.to !== p.id);
  say(ctx, `${p.name} faliu${cred ? ` e entregou tudo a ${cred.name}` : ''}.`, p.id);
  ctx.fx.push({ t: 'bankrupt', pid: p.id });

  const left = alive(s);
  if (left.length <= 1) {
    s.phase = 'ended'; s.winner = left[0] ? left[0].id : null; s.auction = null; s.debts = [];
    if (left[0]) { say(ctx, `${left[0].name} venceu a partida!`, left[0].id); ctx.fx.push({ t: 'win', pid: left[0].id }); }
    return;
  }
  if (s.auction) {
    s.auction.active = s.auction.active.filter((id) => id !== p.id);
    if (s.auction.high === p.id) { s.auction.high = null; s.auction.amount = 0; }
  }
  if (s.turn.pid === p.id) { s.auction = null; nextTurn(ctx); finish(ctx); }
  else if (s.auction) closeAuctionIfDone(ctx);
  else finish(ctx);
}

// ---------- trocas ----------
function checkSide(s, pid, side) {
  const p = P(s, pid);
  const cash = int(side.cash || 0), cards = int(side.cards || 0);
  if (!(cash >= 0) || !(cards >= 0)) fail('Proposta inválida.');
  if (p.cash < cash) fail(`${p.name} não tem ${money(cash)}.`);
  if (p.jailCards.length < cards) fail(`${p.name} não tem tantos ${T.passes}.`);
  for (const i of side.props || []) {
    const pr = s.props[i];
    if (!pr || pr.owner !== pid) fail(`${SPACES[i] ? SPACES[i].name : 'Terreno'} não pertence a ${p.name}.`);
    const sp = SPACES[i];
    if (sp.type === 'prop' && groupIdx(sp.group).some((j) => s.props[j].level > 0)) fail(`Venda as construções do grupo ${GROUPS[sp.group].name} antes de negociar.`);
  }
  return { cash, cards, props: [...new Set(side.props || [])] };
}

// ---------- ações ----------
const ACTIONS = {
  // sala de espera
  join(ctx, _pid, a) {
    const s = ctx.s;
    if (s.phase !== 'lobby') fail('A partida já começou.');
    if (s.players.length >= RULES.maxPlayers) fail('A sala está cheia.');
    const name = String(a.name || '').trim().slice(0, 14);
    if (!name) fail('Digite um nome.');
    if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('Já existe um jogador com esse nome.');
    const taken = s.players.map((p) => p.style);
    let style = int(a.style);
    if (!(style >= 0 && style < PLAYER_STYLES.length) || taken.includes(style)) style = PLAYER_STYLES.findIndex((_, i) => !taken.includes(i));
    const id = 'p' + s.nextId++;
    s.players.push({ id, name, style, cash: 0, pos: 0, inJail: false, jailTurns: 0, jailCards: [], bankrupt: false });
    if (!s.hostId) s.hostId = id;
    ctx.newId = id;
    say(ctx, `${name} entrou na sala.`, id);
  },
  style(ctx, pid, a) {
    const s = ctx.s, p = needPlayer(ctx, pid);
    if (s.phase !== 'lobby') fail('A partida já começou.');
    const st = int(a.style);
    if (!(st >= 0 && st < PLAYER_STYLES.length)) fail('Cor inválida.');
    if (s.players.some((x) => x.id !== pid && x.style === st)) fail('Essa cor já foi escolhida.');
    p.style = st;
  },
  start(ctx, pid) {
    const s = ctx.s;
    needHost(ctx, pid);
    if (s.phase !== 'lobby') fail('A partida já começou.');
    if (s.players.length < 2) fail('São necessários pelo menos 2 jogadores.');
    shuffle(s.players, ctx.rng);
    s.players.forEach((p) => Object.assign(p, { cash: RULES.startCash, pos: 0, inJail: false, jailTurns: 0, jailCards: [], bankrupt: false }));
    s.phase = 'playing';
    s.turn = { pid: s.players[0].id, stage: 'roll', doubles: 0, dice: null, again: false, rolled: false, buyIdx: null };
    say(ctx, `A partida começou! ${s.players[0].name} joga primeiro.`);
    ctx.fx.push({ t: 'turn', pid: s.players[0].id });
  },
  rematch(ctx, pid) {
    const s = ctx.s;
    needHost(ctx, pid);
    if (s.phase !== 'ended') fail('A partida ainda não terminou.');
    const fresh = newGame(s.code, s.map);
    fresh.players = s.players.map((p) => ({ ...p, cash: 0, pos: 0, inJail: false, jailTurns: 0, jailCards: [], bankrupt: false }));
    fresh.hostId = s.hostId; fresh.nextId = s.nextId; fresh.seq = s.seq;
    Object.keys(s).forEach((k) => delete s[k]);
    Object.assign(s, fresh);
    say(ctx, 'Nova partida: aguardando o banqueiro iniciar.');
  },
  remove(ctx, pid, a) {
    const s = ctx.s;
    needHost(ctx, pid);
    const p = P(s, a.pid);
    if (!p) fail('Jogador não encontrado.');
    if (s.phase === 'lobby') {
      if (p.id === s.hostId) fail('O banqueiro não pode sair da própria sala.');
      s.players = s.players.filter((x) => x.id !== p.id);
      ctx.removedId = p.id;
      say(ctx, `${p.name} saiu da sala.`);
    } else if (s.phase === 'playing') {
      if (p.bankrupt) fail('Esse jogador já está fora.');
      s.debts.forEach((d) => { if (d.pid === p.id) d.to = null; });
      bankrupt(ctx, p);
    } else fail('A partida já terminou.');
  },

  // turno
  roll(ctx, pid) {
    const s = ctx.s, p = needTurn(ctx, pid, 'roll'), t = s.turn;
    const d = [1 + Math.floor(ctx.rng() * 6), 1 + Math.floor(ctx.rng() * 6)];
    const sum = d[0] + d[1], dbl = d[0] === d[1];
    t.dice = d; t.rolled = true;
    ctx.fx.push({ t: 'dice', pid, d });
    if (p.inJail) {
      t.again = false;
      if (dbl) {
        p.inJail = false; p.jailTurns = 0;
        say(ctx, `${p.name} tirou dupla e escapou ${T.ofJail}!`, pid);
        move(ctx, p, sum);
      } else if (++p.jailTurns >= 3) {
        p.inJail = false; p.jailTurns = 0;
        say(ctx, `${p.name} não tirou dupla em 3 tentativas e paga o resgate.`, pid);
        charge(ctx, p, RULES.jailFee, null, `resgate ${T.ofJail}`);
        move(ctx, p, sum);
      } else say(ctx, `${p.name} tirou ${d[0]} e ${d[1]}: continua ${T.inJail}.`, pid);
    } else if (dbl && ++t.doubles >= 3) {
      say(ctx, `${p.name} tirou três duplas seguidas!`, pid);
      sendToJail(ctx, p);
    } else {
      t.again = dbl;
      say(ctx, `${p.name} tirou ${d[0]} e ${d[1]}${dbl ? ' (dupla!)' : ''}.`, pid);
      move(ctx, p, sum);
    }
    finish(ctx);
  },
  payJail(ctx, pid) {
    const p = needTurn(ctx, pid, 'roll');
    if (!p.inJail) fail(`Você não está ${T.inJail}.`);
    if (p.cash < RULES.jailFee) fail('Dinheiro insuficiente para o resgate.');
    charge(ctx, p, RULES.jailFee, null, `resgate ${T.ofJail}`);
    p.inJail = false; p.jailTurns = 0;
    say(ctx, `${p.name} pagou o resgate e saiu ${T.ofJail}.`, pid);
  },
  useJailCard(ctx, pid) {
    const p = needTurn(ctx, pid, 'roll');
    if (!p.inJail) fail(`Você não está ${T.inJail}.`);
    if (!p.jailCards.length) fail(`Você não tem ${T.pass}.`);
    p.jailCards.shift();
    p.inJail = false; p.jailTurns = 0;
    say(ctx, `${p.name} usou o ${T.pass}.`, pid);
  },
  buy(ctx, pid) {
    const s = ctx.s, p = needTurn(ctx, pid, 'buy'), idx = s.turn.buyIdx, sp = SPACES[idx];
    if (p.cash < sp.price) fail('Dinheiro insuficiente. Hipoteque algo ou leiloe o terreno.');
    charge(ctx, p, sp.price, null, `compra de ${sp.name}`);
    s.props[idx].owner = pid; s.turn.buyIdx = null;
    ctx.fx.push({ t: 'buy', pid, idx });
    say(ctx, `${p.name} comprou ${sp.name} por ${money(sp.price)}.`, pid);
    finish(ctx);
  },
  auction(ctx, pid) {
    const s = ctx.s, p = needTurn(ctx, pid, 'buy');
    s.auction = { idx: s.turn.buyIdx, high: null, amount: 0, active: alive(s).map((x) => x.id) };
    say(ctx, `${p.name} não comprou ${SPACES[s.turn.buyIdx].name}: o terreno vai a leilão.`, pid);
    ctx.fx.push({ t: 'auction', idx: s.turn.buyIdx });
    finish(ctx);
  },
  bid(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), au = s.auction;
    if (!au) fail('Não há leilão em andamento.');
    if (!au.active.includes(pid)) fail('Você já saiu deste leilão.');
    const v = int(a.amount);
    if (!(v >= RULES.minBid) || v <= au.amount) fail(`O lance precisa ser maior que ${money(Math.max(au.amount, RULES.minBid - 1))}.`);
    if (v > p.cash) fail('Você não tem esse dinheiro.');
    au.high = pid; au.amount = v;
    say(ctx, `${p.name} oferece ${money(v)}.`, pid);
    closeAuctionIfDone(ctx);
  },
  pass(ctx, pid) {
    const s = ctx.s, p = needPlaying(ctx, pid), au = s.auction;
    if (!au) fail('Não há leilão em andamento.');
    if (au.high === pid) fail('Você tem o maior lance.');
    if (!au.active.includes(pid)) fail('Você já saiu deste leilão.');
    au.active = au.active.filter((id) => id !== pid);
    say(ctx, `${p.name} saiu do leilão.`, pid);
    closeAuctionIfDone(ctx);
  },
  endAuction(ctx, pid) {
    const s = ctx.s;
    needHost(ctx, pid);
    if (!s.auction) fail('Não há leilão em andamento.');
    s.auction.active = s.auction.high ? [s.auction.high] : [];
    closeAuctionIfDone(ctx);
  },
  endTurn(ctx, pid) {
    needTurn(ctx, pid, 'end');
    nextTurn(ctx);
  },

  // gestão de terrenos (a qualquer momento)
  build(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), idx = int(a.idx), pr = needOwned(ctx, p, idx), sp = SPACES[idx];
    if (sp.type !== 'prop') fail('Só é possível construir em terrenos coloridos.');
    if (debtOf(s, pid)) fail('Quite sua dívida antes de construir.');
    const g = groupIdx(sp.group);
    if (!ownsGroup(s, pid, sp.group)) fail('Você precisa de todos os terrenos da cor.');
    if (g.some((i) => s.props[i].mort)) fail('Há terreno hipotecado nesse grupo.');
    if (pr.level >= 5) fail('Esse terreno já tem um resort.');
    if (pr.level > Math.min(...g.map((i) => s.props[i].level))) fail('Construa por igual: evolua antes os outros terrenos da cor.');
    const cost = GROUPS[sp.group].cost;
    if (p.cash < cost) fail('Dinheiro insuficiente.');
    if (pr.level === 4) { if (!s.bank.resorts) fail('O banco não tem mais resorts.'); s.bank.resorts--; s.bank.kiosks += 4; }
    else { if (!s.bank.kiosks) fail('O banco não tem mais quiosques.'); s.bank.kiosks--; }
    pr.level++;
    charge(ctx, p, cost, null, 'construção');
    ctx.fx.push({ t: 'build', idx });
    say(ctx, `${p.name} construiu ${pr.level === 5 ? 'um resort' : 'um quiosque'} em ${sp.name}.`, pid);
  },
  sell(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), idx = int(a.idx), pr = needOwned(ctx, p, idx), sp = SPACES[idx];
    if (!pr.level) fail('Não há construção nesse terreno.');
    const g = groupIdx(sp.group);
    if (pr.level < Math.max(...g.map((i) => s.props[i].level))) fail('Venda por igual: desfaça antes as construções mais altas da cor.');
    if (pr.level === 5) { if (s.bank.kiosks < 4) fail('O banco não tem 4 quiosques para a troca.'); s.bank.resorts++; s.bank.kiosks -= 4; }
    else s.bank.kiosks++;
    pr.level--;
    gain(ctx, p, GROUPS[sp.group].cost / 2, 'venda de construção');
    say(ctx, `${p.name} vendeu uma construção de ${sp.name}.`, pid);
    finish(ctx);
  },
  mortgage(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), idx = int(a.idx), pr = needOwned(ctx, p, idx), sp = SPACES[idx];
    if (pr.mort) fail('Esse terreno já está hipotecado.');
    if (sp.type === 'prop' && groupIdx(sp.group).some((i) => s.props[i].level > 0)) fail('Venda antes as construções dessa cor.');
    pr.mort = true;
    gain(ctx, p, mortValue(idx), 'hipoteca');
    say(ctx, `${p.name} hipotecou ${sp.name}.`, pid);
    finish(ctx);
  },
  unmortgage(ctx, pid, a) {
    const p = needPlaying(ctx, pid), idx = int(a.idx), pr = needOwned(ctx, p, idx);
    if (!pr.mort) fail('Esse terreno não está hipotecado.');
    if (debtOf(ctx.s, pid)) fail('Quite sua dívida antes.');
    const cost = unmortCost(idx);
    if (p.cash < cost) fail('Dinheiro insuficiente.');
    pr.mort = false;
    charge(ctx, p, cost, null, 'resgate de hipoteca');
    say(ctx, `${p.name} resgatou a hipoteca de ${SPACES[idx].name}.`, pid);
  },
  bankrupt(ctx, pid) {
    const p = needPlaying(ctx, pid);
    bankrupt(ctx, p);
  },

  // carteira
  transfer(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), to = P(s, a.to), v = int(a.amount);
    if (!to || to.bankrupt || to.id === pid) fail('Escolha outro jogador.');
    if (!(v > 0)) fail('Valor inválido.');
    if (p.cash < v) fail('Saldo insuficiente.');
    if (debtOf(s, pid)) fail('Quite sua dívida antes de transferir.');
    p.cash -= v; to.cash += v;
    ctx.fx.push({ t: 'pay', from: pid, to: to.id, amount: v, why: 'transferência' });
    say(ctx, `${p.name} transferiu ${money(v)} para ${to.name}.`, pid);
    finish(ctx);
  },
  bankAdjust(ctx, pid, a) {
    const s = ctx.s;
    needHost(ctx, pid);
    if (s.phase !== 'playing') fail('A partida não está em andamento.');
    const p = P(s, a.pid), v = int(a.amount);
    if (!p || p.bankrupt) fail('Jogador não encontrado.');
    if (!v) fail('Valor inválido.');
    if (v > 0) { gain(ctx, p, v, 'banco'); say(ctx, `O banco pagou ${money(v)} a ${p.name}.`, p.id); }
    else {
      if (p.cash < -v) fail(`${p.name} não tem ${money(-v)}.`);
      charge(ctx, p, -v, null, 'banco');
      say(ctx, `O banco cobrou ${money(-v)} de ${p.name}.`, p.id);
    }
    finish(ctx);
  },

  // trocas entre jogadores
  propose(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid), to = P(s, a.to);
    if (!to || to.bankrupt || to.id === pid) fail('Escolha outro jogador.');
    if (s.auction) fail('Aguarde o fim do leilão.');
    const give = checkSide(s, pid, a.give || {}), want = checkSide(s, to.id, a.want || {});
    if (!give.cash && !give.cards && !give.props.length && !want.cash && !want.cards && !want.props.length) fail('A proposta está vazia.');
    s.trades = s.trades.filter((t) => t.from !== pid);
    s.trades.push({ id: 't' + s.nextId++, from: pid, to: to.id, give, want });
    say(ctx, `${p.name} fez uma proposta a ${to.name}.`, pid);
    ctx.fx.push({ t: 'trade', from: pid, to: to.id });
  },
  answer(ctx, pid, a) {
    const s = ctx.s, p = needPlaying(ctx, pid);
    const tr = s.trades.find((t) => t.id === a.id);
    if (!tr || (tr.to !== pid && tr.from !== pid)) fail('Proposta não encontrada.');
    s.trades = s.trades.filter((t) => t !== tr);
    if (!a.accept || tr.from === pid) {
      say(ctx, tr.from === pid ? `${p.name} retirou a proposta.` : `${p.name} recusou a proposta de ${P(s, tr.from).name}.`, pid);
      return;
    }
    if (s.auction) fail('Aguarde o fim do leilão.');
    const A = P(s, tr.from), B = p;
    const give = checkSide(s, A.id, tr.give), want = checkSide(s, B.id, tr.want);
    A.cash += want.cash - give.cash; B.cash += give.cash - want.cash;
    give.props.forEach((i) => { s.props[i].owner = B.id; });
    want.props.forEach((i) => { s.props[i].owner = A.id; });
    B.jailCards.push(...A.jailCards.splice(0, give.cards));
    A.jailCards.push(...B.jailCards.splice(0, want.cards));
    s.trades = s.trades.filter((t) => ![A.id, B.id].includes(t.from) && ![A.id, B.id].includes(t.to));
    say(ctx, `${B.name} aceitou a proposta de ${A.name}.`, pid);
    ctx.fx.push({ t: 'traded', from: A.id, to: B.id });
    finish(ctx);
  },
};

export const helpers = { mortValue, unmortCost, ownsGroup };
