import { rentOf } from '../shared/rent.js';
import { SPACES, RULES, money } from '../shared/data.js';

/** Texto do aluguel atual de um terreno (usinas dependem dos dados). */
export function rentPreview(s, idx) {
  const sp = SPACES[idx];
  if (sp.type !== 'util') return money(rentOf(s, idx));
  const n = SPACES.filter((x, i) => x.type === 'util' && s.props[i].owner === s.props[idx].owner).length;
  return RULES.utilMult[n - 1] + '× dados';
}
