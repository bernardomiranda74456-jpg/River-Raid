import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, act, rentOf } from '../src/engine.js';
import { THEMES } from '../public/shared/themes.js';
import { SPACES, RULES, N, JAIL, idxOf, groupIdx } from '../public/shared/data.js';

// rng que entrega os dados pedidos: dice(3,4) -> próximos dois lançamentos
function rig() {
  const q = [];
  const rng = () => (q.length ? q.shift() : 0.5);
  rng.dice = (...d) => d.forEach((v) => q.push((v - 1) / 6 + 0.01));
  return rng;
}
function setup(n = 2) {
  const s = newGame('TEST'), rng = rig();
  for (let i = 0; i < n; i++) assert.ok(act(s, null, { a: 'join', name: 'J' + i }).ok);
  s.players.sort((a, b) => a.id.localeCompare(b.id));
  const realShuffle = () => 0.999; // mantém a ordem
  assert.ok(act(s, 'p1', { a: 'start' }, realShuffle).ok);
  return { s, rng, do: (pid, a) => act(s, pid, a, rng) };
}
const total = (s) => s.players.reduce((n, p) => n + p.cash, 0);

test('tabuleiro tem 36 casas e 21 terrenos em 7 grupos de 3', () => {
  assert.equal(N, 36);
  for (let g = 0; g < 7; g++) assert.equal(groupIdx(g).length, 3);
  assert.equal(SPACES.filter((x) => x.type === 'port').length, 4);
});

test('mapa do Rio: completo, sem repetição e com destinos de cartas válidos', () => {
  const { names, icons, cards, groups } = THEMES.rio;
  assert.equal(names.length, N); assert.equal(groups.length, 7);
  SPACES.forEach((sp, i) => { if (sp.type !== 'prop') assert.ok(icons[i], names[i]); });
  const places = names.filter((_, i) => SPACES[i].type !== 'card');
  assert.equal(new Set(places).size, places.length);
  for (const c of [...cards.mare, ...cards.correio]) if (c.goto) assert.ok(names.includes(c.goto), c.goto);
});

test('salas com mapas diferentes não se misturam', () => {
  const r = newGame('R', 'rio'), q = newGame('Q');
  for (const s of [r, q]) { act(s, null, { a: 'join', name: 'A' }); act(s, null, { a: 'join', name: 'B' }); act(s, 'p1', { a: 'start' }); }
  for (const s of [r, q, r]) { s.turn.pid = 'p1'; s.turn.stage = 'roll'; s.turn.rolled = false; s.turn.buyIdx = null; const p = s.players.find((x) => x.id === 'p1'); p.pos = N - 3; p.inJail = false; s.debts = []; act(s, 'p1', { a: 'roll' }, () => 0.4); }
  assert.ok(r.log.some((l) => l.t.includes('Central do Brasil'))); assert.ok(!r.log.some((l) => l.t.includes('Cais')));
  assert.ok(q.log.some((l) => l.t.includes('Cais')));
  assert.equal(newGame('X', '__proto__').map, 'arquipelago');
});

test('sala: nomes únicos, mínimo de 2, só o banqueiro inicia', () => {
  const s = newGame('X');
  assert.ok(act(s, null, { a: 'join', name: 'Ana' }).ok);
  assert.equal(act(s, null, { a: 'join', name: 'ana' }).ok, false);
  assert.equal(act(s, 'p1', { a: 'start' }).ok, false);
  act(s, null, { a: 'join', name: 'Bia' });
  assert.equal(act(s, 'p2', { a: 'start' }).ok, false);
  assert.ok(act(s, 'p1', { a: 'start' }).ok);
  assert.equal(s.players[0].cash, RULES.startCash);
});

test('comprar, pagar aluguel e dobrar com o grupo completo', () => {
  const g = setup();
  g.rng.dice(1, 2);
  assert.ok(g.do('p1', { a: 'roll' }).ok); // casa 3
  assert.equal(g.s.turn.stage, 'buy');
  assert.equal(g.do('p2', { a: 'buy' }).ok, false);
  assert.ok(g.do('p1', { a: 'buy' }).ok);
  assert.equal(g.s.props[3].owner, 'p1');
  assert.equal(g.s.players[0].cash, RULES.startCash - 80);
  assert.ok(g.do('p1', { a: 'endTurn' }).ok);
  g.rng.dice(1, 2);
  g.do('p2', { a: 'roll' });
  assert.equal(g.s.players[1].cash, RULES.startCash - 6);
  assert.equal(g.s.turn.stage, 'end');
  g.s.props[1].owner = 'p1'; g.s.props[4].owner = 'p1';
  assert.equal(rentOf(g.s, 3), 12);
});

test('dupla joga de novo; três duplas levam à Ilha Deserta', () => {
  const g = setup();
  g.rng.dice(1, 1);
  g.do('p1', { a: 'roll' }); // casa 2: correio (carta)
  g.s.turn.buyIdx = null; g.s.debts = []; g.s.turn.stage = 'roll'; g.s.players[0].pos = 0; g.s.players[0].inJail = false;
  g.s.turn.doubles = 2; g.s.turn.again = true;
  g.rng.dice(2, 2);
  g.do('p1', { a: 'roll' });
  assert.equal(g.s.players[0].inJail, true);
  assert.equal(g.s.players[0].pos, JAIL);
  assert.equal(g.s.turn.stage, 'end');
});

test('Ilha Deserta: dupla liberta, terceira falha cobra o resgate', () => {
  const g = setup();
  const p = g.s.players[0];
  p.inJail = true; p.pos = JAIL;
  g.rng.dice(1, 2); g.do('p1', { a: 'roll' });
  assert.equal(p.inJail, true); assert.equal(g.s.turn.stage, 'end');
  g.do('p1', { a: 'endTurn' }); g.s.turn.pid = 'p1'; g.s.turn.stage = 'roll';
  p.jailTurns = 2;
  const before = p.cash;
  g.s.props[JAIL + 3].owner = 'p1';
  g.rng.dice(1, 2); g.do('p1', { a: 'roll' });
  assert.equal(p.inJail, false);
  assert.equal(p.pos, JAIL + 3);
  assert.equal(p.cash, before - RULES.jailFee);
});

test('leilão: maior lance leva; todos passam e fica sem dono', () => {
  const g = setup(3);
  g.rng.dice(1, 2); g.do('p1', { a: 'roll' });
  assert.ok(g.do('p1', { a: 'auction' }).ok);
  assert.equal(g.s.turn.stage, 'auction');
  assert.equal(g.do('p2', { a: 'bid', amount: 5 }).ok, false);
  assert.ok(g.do('p2', { a: 'bid', amount: 50 }).ok);
  assert.equal(g.do('p3', { a: 'bid', amount: 50 }).ok, false);
  assert.ok(g.do('p3', { a: 'bid', amount: 70 }).ok);
  assert.ok(g.do('p1', { a: 'pass' }).ok);
  assert.equal(g.do('p3', { a: 'pass' }).ok, false);
  assert.ok(g.do('p2', { a: 'pass' }).ok);
  assert.equal(g.s.auction, null);
  assert.equal(g.s.props[3].owner, 'p3');
  assert.equal(g.s.players[2].cash, RULES.startCash - 70);
  assert.equal(g.s.turn.stage, 'end');
});

test('construção por igual, hipoteca e resgate com 10%', () => {
  const g = setup();
  const [a, b, c] = groupIdx(0);
  [a, b, c].forEach((i) => { g.s.props[i].owner = 'p1'; });
  assert.ok(g.do('p1', { a: 'build', idx: a }).ok);
  assert.equal(g.do('p1', { a: 'build', idx: a }).ok, false, 'tem de construir por igual');
  assert.equal(g.do('p1', { a: 'mortgage', idx: b }).ok, false, 'grupo com construção');
  assert.ok(g.do('p1', { a: 'sell', idx: a }).ok);
  assert.equal(g.s.players[0].cash, RULES.startCash - 30);
  assert.ok(g.do('p1', { a: 'mortgage', idx: b }).ok);
  assert.equal(g.do('p1', { a: 'build', idx: a }).ok, false);
  assert.equal(rentOf(g.s, b), 0);
  const cash = g.s.players[0].cash;
  assert.ok(g.do('p1', { a: 'unmortgage', idx: b }).ok);
  assert.equal(g.s.players[0].cash, cash - 44);
  for (let k = 0; k < 15; k++) g.do('p1', { a: 'build', idx: [a, b, c][k % 3] });
  assert.deepEqual([a, b, c].map((i) => g.s.props[i].level), [5, 5, 5]);
  assert.equal(g.s.bank.resorts, RULES.resorts - 3);
  assert.equal(g.s.bank.kiosks, RULES.kiosks);
});

test('dívida trava o turno até hipotecar; falência entrega tudo ao credor', () => {
  const g = setup(3);
  const [p1, p2] = g.s.players;
  const top = idxOf('Costa Dourada');
  g.s.props[top].owner = 'p2'; g.s.props[top].level = 5;
  g.s.props[1].owner = 'p1';
  p1.cash = 100; p1.pos = top - 3;
  g.rng.dice(1, 2); g.do('p1', { a: 'roll' });
  assert.equal(g.s.turn.stage, 'debt');
  assert.equal(g.s.debts[0].amount, 40 * 45);
  assert.equal(g.do('p1', { a: 'endTurn' }).ok, false);
  g.do('p1', { a: 'mortgage', idx: 1 });
  assert.equal(g.s.turn.stage, 'debt');
  const before = g.s.players[1].cash;
  assert.ok(g.do('p1', { a: 'bankrupt' }).ok);
  assert.equal(g.s.players[0].bankrupt, true);
  assert.equal(g.s.players[1].cash, before + 140);
  assert.equal(g.s.props[1].owner, 'p2');
  assert.equal(g.s.turn.pid, 'p2');
  assert.equal(g.s.phase, 'playing');
  g.do('p3', { a: 'bankrupt' });
  assert.equal(g.s.phase, 'ended');
  assert.equal(g.s.winner, 'p2');
});

test('troca entre jogadores e transferência', () => {
  const g = setup();
  g.s.props[1].owner = 'p1'; g.s.props[5].owner = 'p2';
  assert.ok(g.do('p1', { a: 'propose', to: 'p2', give: { props: [1], cash: 100 }, want: { props: [5] } }).ok);
  assert.equal(g.do('p1', { a: 'propose', to: 'p2', give: { props: [5] }, want: {} }).ok, false);
  const id = g.s.trades[0].id;
  assert.ok(g.do('p2', { a: 'answer', id, accept: true }).ok);
  assert.equal(g.s.props[1].owner, 'p2'); assert.equal(g.s.props[5].owner, 'p1');
  assert.equal(g.s.players[0].cash, RULES.startCash - 100);
  assert.ok(g.do('p2', { a: 'transfer', to: 'p1', amount: 100 }).ok);
  assert.equal(total(g.s), RULES.startCash * 2);
});

test('partidas aleatórias inteiras nunca quebram as invariantes', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let x = seed * 7919;
    const rng = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
    const s = newGame('SIM', seed % 2 ? 'rio' : 'arquipelago');
    const n = 2 + (seed % 5);
    for (let i = 0; i < n; i++) act(s, null, { a: 'join', name: 'J' + i }, rng);
    act(s, s.hostId, { a: 'start' }, rng);
    for (let step = 0; step < 6000 && s.phase === 'playing'; step++) {
      const t = s.turn, me = t.pid;
      let r;
      if (t.stage === 'roll') {
        const p = s.players.find((q) => q.id === me);
        for (const [i, pr] of Object.entries(s.props)) if (pr.owner === me && rng() < 0.3) act(s, me, { a: 'build', idx: +i }, rng);
        r = act(s, me, p.inJail && rng() < 0.3 ? { a: 'payJail' } : { a: 'roll' }, rng);
        if (!r.ok) r = act(s, me, { a: 'roll' }, rng);
      } else if (t.stage === 'buy') {
        r = act(s, me, { a: rng() < 0.75 ? 'buy' : 'auction' }, rng);
        if (!r.ok) r = act(s, me, { a: 'auction' }, rng);
      } else if (t.stage === 'auction') {
        const au = s.auction, who = au.active.find((id) => id !== au.high) ?? au.active[0];
        const p = s.players.find((q) => q.id === who);
        r = act(s, who, rng() < 0.4 && p.cash > au.amount + 10 ? { a: 'bid', amount: au.amount + 10 } : { a: 'pass' }, rng);
        if (!r.ok) r = act(s, who, { a: 'pass' }, rng);
      } else if (t.stage === 'debt') {
        const d = s.debts[0];
        const mine = Object.entries(s.props).filter(([, pr]) => pr.owner === d.pid);
        const built = mine.filter(([, pr]) => pr.level).sort((a, b) => b[1].level - a[1].level)[0];
        const free = mine.find(([, pr]) => !pr.mort && !pr.level);
        r = built ? act(s, d.pid, { a: 'sell', idx: +built[0] }, rng) : { ok: false };
        if (!r.ok) r = free ? act(s, d.pid, { a: 'mortgage', idx: +free[0] }, rng) : { ok: false };
        if (!r.ok) r = act(s, d.pid, { a: 'bankrupt' }, rng);
      } else r = act(s, me, { a: 'endTurn' }, rng);
      assert.ok(r.ok, `seed ${seed} etapa ${t.stage}: ${r.error}`);
      for (const p of s.players) assert.ok(p.cash >= 0 && Number.isInteger(p.cash), `saldo inválido seed ${seed}`);
      let k = 0, h = 0;
      for (const pr of Object.values(s.props)) { if (pr.level === 5) h++; else k += pr.level; assert.ok(!(pr.level && pr.mort)); }
      assert.equal(k + s.bank.kiosks, RULES.kiosks);
      assert.equal(h + s.bank.resorts, RULES.resorts);
    }
  }
});

test('toda parada gera a janela que explica a jogada, e a de aluguel bate com a cobrança', () => {
  let rents = 0;
  for (let n = 0; n < 40; n++) {
    const s = newGame('TEST', 'rio');
    for (const name of ['A', 'B', 'C']) act(s, null, { a: 'join', name });
    act(s, s.hostId, { a: 'start' });
    for (let k = 0; k < 200 && s.phase === 'playing'; k++) {
      const t = s.turn;
      if (t.stage === 'auction') { act(s, s.auction.active.find((x) => x !== s.auction.high), { a: 'pass' }); continue; }
      if (t.stage === 'debt') { act(s, s.debts[0].pid, { a: 'bankrupt' }); continue; }
      if (t.stage === 'buy') { if (!act(s, t.pid, { a: 'buy' }).ok) act(s, t.pid, { a: 'auction' }); continue; }
      const r = act(s, t.pid, { a: t.stage === 'roll' ? 'roll' : 'endTurn' });
      const moved = r.ok && r.fx.some((f) => f.t === 'move'), notice = r.ok && r.fx.find((f) => f.t === 'notice');
      if (moved) assert.ok(notice || r.fx.some((f) => f.t === 'card'));
      if (notice && notice.kind === 'rent' && !notice.short) {
        rents++;
        assert.ok(notice.why);
        assert.ok(r.fx.some((f) => f.t === 'pay' && f.from === notice.pid && f.to === notice.to && f.amount === notice.amount));
      }
    }
  }
  assert.ok(rents > 100);
});
