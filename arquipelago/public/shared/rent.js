// Cálculo de aluguel, usado pelo servidor e pelas telas.
import { SPACES, RULES, groupIdx } from './data.js';
import { T } from './themes.js';

export const ownsGroup = (s, pid, g) => groupIdx(g).every((i) => s.props[i].owner === pid);

/** Explica em uma frase por que o aluguel tem aquele valor. */
export function rentWhy(s, idx, diceSum) {
  const sp = SPACES[idx], pr = s.props[idx];
  if (sp.type === 'prop') {
    if (pr.level === 5) return 'Tem um resort: aluguel máximo.';
    if (pr.level > 0) return `Tem ${pr.level} ${pr.level > 1 ? 'quiosques' : 'quiosque'}: o aluguel sobe.`;
    return ownsGroup(s, pr.owner, sp.group) ? 'O dono tem o grupo de cor completo: aluguel em dobro.' : 'Aluguel básico, sem construções.';
  }
  const same = SPACES.reduce((n, x, i) => n + (x.type === sp.type && s.props[i].owner === pr.owner ? 1 : 0), 0);
  const [one, many] = sp.type === 'port' ? T.port : T.util;
  const has = `O dono tem ${same} ${same > 1 ? many : one}`;
  return sp.type === 'port' ? `${has}.` : `${has}: ${RULES.utilMult[same - 1]} × ${diceSum} dos dados.`;
}

export function rentOf(s, idx, diceSum = 7) {
  const sp = SPACES[idx], pr = s.props[idx];
  if (!pr || !pr.owner || pr.mort) return 0;
  if (sp.type === 'prop') {
    if (pr.level > 0) return sp.rent * RULES.rentMult[pr.level];
    return ownsGroup(s, pr.owner, sp.group) ? sp.rent * 2 : sp.rent;
  }
  const same = SPACES.reduce((n, x, i) => n + (x.type === sp.type && s.props[i].owner === pr.owner ? 1 : 0), 0);
  if (sp.type === 'port') return RULES.portRent[same - 1];
  return diceSum * RULES.utilMult[same - 1];
}
