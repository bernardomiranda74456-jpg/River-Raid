'use strict';
// Who the players look like: the two athletes the menu offers, the kit
// colours, the default pick, and the cast around the human. The renderer
// turns these names into sprites and paint; the match hands them to each
// player.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();

PB.Looks = (function () {
  // The athletes on offer: a man and a woman, each filmed as a set of sprite
  // animations. You pick one; the other plays beside you.
  const ATHLETE = ['homem', 'mulher'];
  // How the drawn figure dresses each of them, for the day the sprites are
  // switched off or have not loaded: skin, hair, hair style and garment.
  const ATHLETES = {
    homem: { skin: 'dourado', hair: 'castanho', style: 'curto', garment: 'short' },
    mulher: { skin: 'escuro', hair: 'preto', style: 'rabo', garment: 'saia' },
  };
  // skin, light to dark: fair, golden, brown, dark
  const SKIN = { claro: '#f3d3b4', dourado: '#e3b382', moreno: '#b3784b', escuro: '#6b4228' };
  const HAIR = { loiro: '#d9b35a', castanho: '#6a4222', preto: '#1b130e' };
  // The shirt is the human's alone: the partner keeps the team's yellow and
  // the rivals always wear their coral, so the away team is never mistaken.
  // None of these is close to that coral.
  const SHIRT = { amarelo: '#ffd24a', azul: '#3b9cff', verde: '#3ddc84', branco: '#f2f5f8' };
  const SHIRT_ORDER = ['amarelo', 'azul', 'verde', 'branco'];
  // The skirt or the shorts, in one of these colours; navy is the team's own.
  const BOTTOM = { marinho: '#1b2634', branco: '#f2f5f8', azul: '#2f6fd6', vermelho: '#c8323a' };
  const BOTTOM_ORDER = ['marinho', 'branco', 'azul', 'vermelho'];
  const DEFAULT_ATHLETE = 'homem';
  const DEFAULT_SHIRT = 'amarelo';
  const DEFAULT_BOTTOM = 'marinho';

  function person(athlete) { return Object.assign({ athlete }, ATHLETES[athlete]); }
  const DEFAULT = person(DEFAULT_ATHLETE);

  // The cast around the human. The partner is whichever athlete was not
  // picked; the rivals are a light-skinned man and a dark-skinned woman, each
  // with a sprite set of their own, filmed from the front.
  function mate(athlete) { return person(athlete === 'mulher' ? 'homem' : 'mulher'); }
  const CAST = {
    rivals: [
      { sprite: 'rival-homem', skin: 'claro', hair: 'loiro', style: 'curto', garment: 'short' },
      { sprite: 'rival-mulher', skin: 'escuro', hair: 'castanho', style: 'rabo', garment: 'saia' },
    ],
  };

  // A look read from storage, or from anywhere else, is trusted key by key:
  // whatever is not on offer falls back to the default. A shirt that is not
  // on offer is no shirt at all (null), which means the team's own kit.
  function normalize(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    // a look saved before the athletes existed chose hair and garment freely:
    // the ponytail or the skirt is read as the woman
    const athlete = ATHLETE.indexOf(r.athlete) >= 0 ? r.athlete
      : (r.style === 'rabo' || r.garment === 'saia') ? 'mulher' : DEFAULT_ATHLETE;
    const l = person(athlete);
    l.shirt = SHIRT[r.shirt] ? r.shirt : null;
    l.bottom = BOTTOM[r.bottom] ? r.bottom : null;
    return l;
  }

  return { ATHLETE, ATHLETES, SKIN, HAIR, SHIRT, SHIRT_ORDER, BOTTOM, BOTTOM_ORDER,
           DEFAULT, DEFAULT_ATHLETE, DEFAULT_SHIRT, DEFAULT_BOTTOM, CAST, mate, normalize };
})();
