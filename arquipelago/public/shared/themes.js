// Mapas do jogo. Todos têm a mesma estrutura (casas, preços, aluguéis); mudam nomes, cartas e visual.
import { SPACES, GROUPS, CARDS } from './data.js';

const base = {
  names: SPACES.map((s) => s.name), icons: SPACES.map((s) => s.icon), groups: GROUPS.map((g) => g.name), cards: { ...CARDS },
};

export const THEMES = {
  arquipelago: {
    ...base,
    terms: {
      id: 'arquipelago', art: false, label: 'Arquipélago', title: ['MAGNATAS DO', 'ARQUIPÉLAGO'], game: 'Magnatas do Arquipélago', bank: 'Banco do Arquipélago', emoji: '🏝️',
      passStart: 'pelo Cais', inJail: 'na Ilha Deserta', ofJail: 'da Ilha Deserta', toJail: 'para a Ilha Deserta', stuck: 'ilhado', stuckIcon: '🏝️',
      pass: 'bote salva-vidas', passes: 'botes salva-vidas', passIcon: '🛟',
      port: ['porto', 'portos'], util: ['usina', 'usinas'],
      decks: { mare: ['Maré', '🌊'], correio: ['Correio', '✉️'] },
      subs: { jail: 'só de passagem', free: 'descanse', gojail: 'vá para a ilha' },
    },
  },
  rio: {
    names: [
      'Central do Brasil', 'Madureira', 'Saara', 'Méier', 'Penha', 'Rodoviária Novo Rio', 'Vila Isabel', 'Posto 9', 'Grajaú',
      'Paquetá', 'Tijuca', 'Sambódromo', 'Cinelândia', 'Largo da Carioca', 'Píer Mauá', 'Lapa', 'Saara', 'Santa Teresa',
      'Quinta da Boa Vista', 'Cosme Velho', 'Alto da Boa Vista', 'Posto 9', 'Flamengo', 'Santos Dumont', 'Botafogo', 'Urca', 'Maracanã',
      'Praça XV', 'Recreio', 'Barra da Tijuca', 'São Conrado', 'Galeão', 'Copacabana', 'Pedágio da Linha Amarela', 'Ipanema', 'Leblon',
    ],
    icons: { 0: '🚉', 2: '🛍️', 5: '🚌', 7: '⛱️', 9: '🚲', 11: '🥁', 14: '🛳️', 16: '🛍️', 18: '🌳', 21: '⛱️', 23: '🛩️', 26: '🏟️', 27: '⛴️', 31: '✈️', 33: '🚧' },
    groups: ['Subúrbio', 'Grande Tijuca', 'Centro', 'Floresta', 'Baía', 'Zona Oeste', 'Orla da Zona Sul'],
    terms: {
      id: 'rio', art: true, label: 'Rio de Janeiro', title: ['MAGNATAS DO', 'RIO'], game: 'Magnatas do Rio', bank: 'Banco Carioca', emoji: '🌅',
      passStart: 'pela Central do Brasil', inJail: 'em Paquetá', ofJail: 'de Paquetá', toJail: 'para Paquetá', stuck: 'em Paquetá', stuckIcon: '🚲',
      pass: 'bilhete da barca', passes: 'bilhetes da barca', passIcon: '🎫',
      port: ['terminal', 'terminais'], util: ['arena', 'arenas'],
      decks: { mare: ['Posto 9', '⛱️'], correio: ['Saara', '🛍️'] },
      subs: { jail: 'só passeando', free: 'faça um piquenique', gojail: 'barca para Paquetá' },
    },
    cards: {
      mare: [
        { text: 'O trem está no horário! Vá até a Central do Brasil e receba o salário.', goto: 'Central do Brasil' },
        { text: 'Pôr do sol imperdível: avance até o Leblon.', goto: 'Leblon' },
        { text: 'Trânsito parado na orla: recue 3 casas.', back: 3 },
        { text: 'Sua barraca de praia lotou no feriado. Receba D$ 150.', money: 150 },
        { text: 'A ressaca levou suas cadeiras de praia. Pague D$ 100.', money: -100 },
        { text: 'Hora de viajar: siga até o terminal mais próximo.', nearest: 'port' },
        { text: 'Você cochilou na barca e acordou em Paquetá. Vá direto para lá.', jail: true },
        { text: 'Bilhete da barca: guarde esta carta para sair de Paquetá.', jailcard: true },
        { text: 'Você organizou o luau da turma: receba D$ 40 de cada jogador.', each: 40 },
        { text: 'Maresia nas fachadas: pague D$ 30 por quiosque e D$ 120 por resort.', repairs: [30, 120] },
        { text: 'Você ganhou o torneio de altinha. Receba D$ 80.', money: 80 },
        { text: 'Estacionou em local proibido na orla. Pague D$ 60.', money: -60 },
        { text: 'Encontro com os amigos: siga até o Flamengo.', goto: 'Flamengo' },
      ],
      correio: [
        { text: 'Suas fantasias esgotaram antes do Carnaval. Receba D$ 200.', money: 200 },
        { text: 'Você pechinchou bem. Receba D$ 60.', money: 60 },
        { text: 'Comprou guarda-sol demais. Pague D$ 70.', money: -70 },
        { text: 'Seu bloco venceu o concurso de rua. Receba D$ 100.', money: 100 },
        { text: 'É seu aniversário! Receba D$ 30 de cada jogador.', each: 30 },
        { text: 'Rodada de mate por sua conta: pague D$ 25 a cada jogador.', each: -25 },
        { text: 'Entrega urgente em Paquetá. Vá direto para lá.', jail: true },
        { text: 'Bilhete da barca: guarde esta carta para sair de Paquetá.', jailcard: true },
        { text: 'Sua banca de artesanato rendeu D$ 90.', money: 90 },
        { text: 'Reforma dos telhados: pague D$ 25 por quiosque e D$ 100 por resort.', repairs: [25, 100] },
        { text: 'Pegue o metrô até a Central do Brasil e receba o salário.', goto: 'Central do Brasil' },
        { text: 'Choveu e o estoque molhou. Pague D$ 50.', money: -50 },
        { text: 'Vendas de fim de ano. Receba D$ 120.', money: 120 },
      ],
    },
  },
};

/** Textos do mapa em uso. */
export const T = {};

/** Aplica um mapa às tabelas compartilhadas. O servidor chama antes de cada ação, pois atende várias salas. */
export function setTheme(id) {
  const th = Object.hasOwn(THEMES, id || '') ? THEMES[id] : THEMES.arquipelago;
  if (T.id === th.terms.id) return;
  SPACES.forEach((s, i) => { s.name = th.names[i]; s.icon = th.icons[i]; });
  GROUPS.forEach((g, i) => { g.name = th.groups[i]; });
  Object.assign(CARDS, th.cards);
  Object.assign(T, th.terms);
}
setTheme('arquipelago');
