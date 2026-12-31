// Dados do tabuleiro de "Magnatas do Arquipélago".
// Usado pelo servidor (regras) e pelos navegadores (desenho).

export const RULES = {
  startCash: 2000,
  salary: 250,
  jailFee: 60,
  kiosks: 30,
  resorts: 10,
  maxPlayers: 6,
  minBid: 10,
  portRent: [30, 60, 120, 240],
  utilMult: [5, 12],
  rentMult: [1, 4, 11, 28, 36, 45], // terreno, 1-4 quiosques, resort
};

/** Tempo (ms) da janela que explica cada jogada; a carteira espera o mesmo tempo. */
export const noticeMs = (kind) => (kind === 'rent' ? 4800 : kind === 'tax' || kind === 'mort' ? 3600 : 2400);

export const PLAYER_STYLES = [
  { color: '#e5484d', name: 'Vermelho', token: '⛵' },
  { color: '#3b82f6', name: 'Azul', token: '🐬' },
  { color: '#22a559', name: 'Verde', token: '🐢' },
  { color: '#f5b301', name: 'Amarelo', token: '🦜' },
  { color: '#a855f7', name: 'Roxo', token: '🐙' },
  { color: '#ec4899', name: 'Rosa', token: '🦀' },
];

export const GROUPS = [
  { name: 'Mangue', color: '#a8794a', cost: 60 },
  { name: 'Enseada', color: '#22b3c2', cost: 80 },
  { name: 'Coral', color: '#f0708f', cost: 120 },
  { name: 'Mata', color: '#3fa860', cost: 150 },
  { name: 'Sol', color: '#f28c28', cost: 180 },
  { name: 'Marina', color: '#8a5cd0', cost: 200 },
  { name: 'Tesouro', color: '#1d4f91', cost: 250 },
];

const prop = (name, group, price, rent) => ({ type: 'prop', name, group, price, rent });
const port = (name) => ({ type: 'port', name, price: 200, icon: '⚓' });
const util = (name, icon) => ({ type: 'util', name, price: 160, icon });
const card = (deck) => ({ type: 'card', deck, name: deck === 'mare' ? 'Maré' : 'Correio', icon: deck === 'mare' ? '🌊' : '✉️' });

export const SPACES = [
  { type: 'start', name: 'Cais', icon: '🛟' },
  prop('Vila do Mangue', 0, 80, 6),
  card('correio'),
  prop('Beco das Canoas', 0, 80, 6),
  prop('Rua dos Pescadores', 0, 100, 8),
  port('Porto do Sul'),
  prop('Enseada Azul', 1, 140, 10),
  card('mare'),
  prop('Prainha do Sossego', 1, 140, 10),
  { type: 'jail', name: 'Ilha Deserta', icon: '🏝️' },
  prop('Ponta das Tartarugas', 1, 160, 12),
  util('Usina Solar', '☀️'),
  prop('Largo do Coral', 2, 200, 16),
  prop('Travessa das Conchas', 2, 200, 16),
  port('Porto do Oeste'),
  prop('Mirante do Recife', 2, 220, 18),
  card('correio'),
  prop('Bosque das Bromélias', 3, 260, 20),
  { type: 'free', name: 'Praia Livre', icon: '🏖️' },
  prop('Trilha do Tucano', 3, 260, 20),
  prop('Alto da Cachoeira', 3, 280, 22),
  card('mare'),
  prop('Feira do Sol', 4, 320, 26),
  port('Porto do Norte'),
  prop('Calçadão das Palmeiras', 4, 320, 26),
  prop('Praça do Farol', 4, 340, 28),
  util('Parque Eólico', '🌬️'),
  { type: 'gojail', name: 'Naufrágio', icon: '🌀' },
  prop('Marina Real', 5, 380, 30),
  prop('Baía das Orquídeas', 5, 380, 30),
  prop('Jardim dos Corais', 5, 400, 32),
  port('Porto do Leste'),
  prop('Ilha do Tesouro', 6, 450, 36),
  { type: 'tax', name: 'Taxa do Farol', amount: 150, icon: '🧾' },
  prop('Palácio das Marés', 6, 450, 36),
  prop('Costa Dourada', 6, 500, 40),
];

export const N = SPACES.length;
export const JAIL = SPACES.findIndex((s) => s.type === 'jail');
export const idxOf = (name) => SPACES.findIndex((s) => s.name === name);
export const isBuyable = (sp) => sp.type === 'prop' || sp.type === 'port' || sp.type === 'util';
export const groupIdx = (g) => SPACES.map((s, i) => (s.type === 'prop' && s.group === g ? i : -1)).filter((i) => i >= 0);

export const CARDS = {
  mare: [
    { text: 'A maré alta leva você de volta ao Cais. Receba o salário.', goto: 'Cais' },
    { text: 'Vento a favor! Avance até a Costa Dourada.', goto: 'Costa Dourada' },
    { text: 'Tempestade tropical: recue 3 casas.', back: 3 },
    { text: 'Você achou uma garrafa com um mapa do tesouro. Receba D$ 150.', money: 150 },
    { text: 'Seu barco precisa de reparos. Pague D$ 100.', money: -100 },
    { text: 'Navegue até o porto mais próximo.', nearest: 'port' },
    { text: 'Naufrágio! Vá direto para a Ilha Deserta.', jail: true },
    { text: 'Bote salva-vidas: guarde esta carta para sair da Ilha Deserta.', jailcard: true },
    { text: 'Festival de verão na sua praia: receba D$ 40 de cada jogador.', each: 40 },
    { text: 'A ressaca destruiu os decks: pague D$ 30 por quiosque e D$ 120 por resort.', repairs: [30, 120] },
    { text: 'Pescaria farta! Receba D$ 80.', money: 80 },
    { text: 'Multa por ancorar em local proibido. Pague D$ 60.', money: -60 },
    { text: 'Siga a correnteza até a Feira do Sol.', goto: 'Feira do Sol' },
  ],
  correio: [
    { text: 'Herança de um tio marinheiro. Receba D$ 200.', money: 200 },
    { text: 'Restituição de imposto. Receba D$ 60.', money: 60 },
    { text: 'Conta do veterinário do papagaio. Pague D$ 70.', money: -70 },
    { text: 'Você venceu o concurso de castelos de areia. Receba D$ 100.', money: 100 },
    { text: 'É seu aniversário! Receba D$ 30 de cada jogador.', each: 30 },
    { text: 'Rodada de água de coco por sua conta: pague D$ 25 a cada jogador.', each: -25 },
    { text: 'Carta registrada: apresente-se na Ilha Deserta.', jail: true },
    { text: 'Bote salva-vidas: guarde esta carta para sair da Ilha Deserta.', jailcard: true },
    { text: 'Sua barraca de artesanato rendeu D$ 90.', money: 90 },
    { text: 'Reforma dos telhados: pague D$ 25 por quiosque e D$ 100 por resort.', repairs: [25, 100] },
    { text: 'Convite do capitão: avance até o Cais e receba o salário.', goto: 'Cais' },
    { text: 'Taxa de coleta de lixo. Pague D$ 50.', money: -50 },
    { text: 'Juros da poupança. Receba D$ 120.', money: 120 },
  ],
};

export const money = (n) => 'D$ ' + Math.round(n).toLocaleString('pt-BR');
