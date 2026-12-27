// Cálculo de aluguel, usado pelo servidor e pelas telas.
import { SPACES, RULES, groupIdx } from './data.js';

export const ownsGroup = (s, pid, g) => groupIdx(g).every((i) => s.props[i].owner === pid);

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
