// Gera ../magnatas-teste.html: o jogo inteiro em um único arquivo, para testar em um só aparelho.
import { build } from 'esbuild';
import { readdirSync, readFileSync as read, writeFileSync as write } from 'node:fs';

const js = async (f) => (await build({ entryPoints: [f], bundle: true, minify: true, format: 'iife', write: false, target: 'safari16.4', charset: 'utf8' })).outputFiles[0].text;
const body = (f) => read(f, 'utf8').match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, '');
const walletCss = read('public/css/wallet.css', 'utf8').replace(':root {', ':host {').replace(/^html \{.*\}$/m, '')
  .replace(/^body \{ min-height: 100dvh;/m, '.page { position: absolute; inset: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;').replace('background-attachment: fixed;', '')
  + '@media (orientation: portrait) { .act .deed tr:nth-child(n + 2), .act .deed-owner, .act .deed-art, .act .dice:has(+ .deed) { display: none; } .act { padding: 12px; gap: 9px; } .act .deed-head, .act .deed-body { padding: 8px 12px; } .act .deed ~ .btn { padding: 12px; font-size: 17px; border-radius: 14px; } #app { padding-top: 10px; } nav { padding: 4px 8px; } nav button { padding: 5px 2px; } }';
if (/^(html|body|:root)\b/m.test(walletCss)) throw new Error('Há regras globais na carteira que não foram isoladas.');
const args = 'document,location,localStorage,WebSocket,fetch,window,confirm';
const art = Object.fromEntries(readdirSync('public/img/rio').map((f) => [f.replace('.webp', ''), `data:image/webp;base64,${read('public/img/rio/' + f, 'base64')}`]));
const script = `const ART_DATA=${JSON.stringify(art)};
const WALLET_CSS=${JSON.stringify(walletCss)},WALLET_HTML=${JSON.stringify(body('public/carteira.html'))};
function runWallet(${args}){${await js('public/js/wallet.js')}}
function runBoard(${args}){${await js('public/js/board.js')}}
${await js('teste/host.js')}`.replace(/<\/script/gi, '<\\/script');
write('../magnatas-teste.html', `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Magnatas</title>
<meta name="claude:search" content="Jogo de tabuleiro de compra, aluguel e troca de propriedades, em português, para 2 a 6 jogadores no mesmo aparelho. Tem dados 3D, peões animados, cartas, leilões e uma carteira para cada jogador. Dois mapas: Rio de Janeiro e Arquipélago.">
<style>${read('public/css/board.css', 'utf8')}${read('teste/host.css', 'utf8')}</style></head><body>
<div id="note" role="status"></div>
<div id="setup"><div><h1>MAGNATAS</h1><p>Versão de teste: o tabuleiro e as carteiras de todos os jogadores ficam neste aparelho.</p>
<h2>Mapa</h2><div class="opts" id="maps"></div><h2>Jogadores</h2><div class="opts" id="counts"></div><button id="go">Começar a partida</button></div></div>
<div id="stage" hidden>${body('public/tabuleiro.html')}<section id="pocket"><div id="tabs"></div><div id="phones"></div><button id="again">Nova partida</button></section></div>
<script>${script}</script></body></html>
`);
