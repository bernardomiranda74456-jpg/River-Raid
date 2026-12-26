// Gera e valida as 50 fases de Hora do Banho.
// Para cada fase procura uma semente em que o robô (que cava a solução planejada)
// enche a banheira sem lama e molha os 3 barquinhos, em três variações de pincel.
// Uso: node hora-do-banho-fases.js          (só mostra)
//      node hora-do-banho-fases.js --write  (grava a tabela no HTML)
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'hora-do-banho.html');
let html = fs.readFileSync(file, 'utf8');
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const HB = new Function(core + '; return HB;')();

const table = [];
for (let idx = 0; idx < 50; idx++) {
  const f = 0.55 + 0.3 * idx / 49;
  let found = null, tries = 0;
  for (let seed = 1; seed < 400 && !found; seed++) {
    tries++;
    const lv = HB.gen(seed, idx);
    if (!lv) continue;
    let min = Infinity, ok = true;
    for (const [s, br] of [[1, 2.5], [2, 2.2], [3, 3.0]]) {
      const r = HB.solve(HB.gen(seed, idx), s, br);
      if (r.muddy || r.got !== 3 || r.tub < 150) { ok = false; break; }
      min = Math.min(min, r.tub);
    }
    if (ok) found = [seed, Math.floor(min * f), lv.feat];
  }
  if (!found) { console.error('fase', idx + 1, 'sem semente válida'); process.exit(1); }
  const ft = Object.keys(found[2]).filter(k => found[2][k]).join(',');
  console.log(`fase ${idx + 1}: semente ${found[0]} (tentativas ${tries}), água ${found[1]}, ${ft}`);
  table.push([found[0], found[1]]);
}
if (process.argv.includes('--write')) {
  html = html.replace(/\/\*LEVELS\*\/[\s\S]*?\/\*END\*\//, '/*LEVELS*/const LEVELS = ' + JSON.stringify(table) + ';/*END*/');
  fs.writeFileSync(file, html);
  console.log('tabela gravada');
}
