# Magnatas

Jogo de tabuleiro original de compra, aluguel e troca de propriedades, para 2 a 6 jogadores.
O tablet é o tabuleiro e cada celular é a carteira de um jogador. Nada precisa ser instalado.

Há dois mapas com as mesmas regras e preços: **Rio de Janeiro** (só lugares da cidade) e **Arquipélago** (lugares fictícios).

## Publicar no Cloudflare (pelo navegador, sem computador)

1. Crie uma conta gratuita em <https://dash.cloudflare.com>.
2. Em **Workers & Pages**, crie um Worker importando um repositório do GitHub e autorize o acesso a este repositório.
3. Preencha:
   - **Nome do Worker:** `magnatas-do-arquipelago` (precisa ser igual ao `name` de `wrangler.jsonc`)
   - **Branch de produção:** a branch em que está esta pasta
   - **Diretório raiz:** `arquipelago`
   - **Comando de build:** vazio
   - **Comando de deploy:** `npx wrangler deploy`
4. Publique e abra o endereço `https://magnatas-do-arquipelago.<sua-conta>.workers.dev`.

## Testar sem publicar

Abra `magnatas-teste.html` (na raiz do repositório) no navegador: tabuleiro e carteiras ficam no mesmo aparelho. É gerado por `npm run build:teste`.

## Jogar

1. No tablet, abra o endereço e escolha o mapa.
2. Cada jogador escolhe nome e peão, entrando pelo QR code, pelo código da sala, por link ou, sem celular, em **Jogar neste iPad** (a carteira abre ao lado do tabuleiro na vez da pessoa). O primeiro a entrar é o banqueiro.
3. O banqueiro toca em **Começar a partida**.

O banco paga e cobra sozinho; o banqueiro tem um caixa manual para correções e regras da casa.
Se um celular ou o tablet cair, basta reabrir a página: a partida fica guardada por 48 horas após a última jogada.

## Regras

A cada jogada, uma janela no centro do tabuleiro explica o que vale naquela casa e quem paga quanto a quem.

- Saldo inicial D$ 2.000; passar pelo ponto de partida rende D$ 250.
- Terreno sem dono: compre ou ele vai a leilão entre todos.
- Com os três terrenos de uma cor o aluguel dobra e você pode construir por igual: até 4 quiosques, depois um resort.
- Hipoteca rende metade do preço; o resgate custa 10% a mais.
- Ilha Deserta (no Rio, Paquetá): saia com dupla (até 3 tentativas), pagando D$ 60 ou usando um bote salva-vidas (no Rio, o bilhete da barca).
- Dupla joga de novo; três seguidas levam à Ilha Deserta.
- Quem não consegue pagar uma dívida vai à falência. Vence o último que restar.

## Desenvolvimento

`npm install`, `npm test` (regras) e `npm run dev` (servidor local).

- `src/engine.js`: regras · `src/worker.js`: servidor e salas · `public/shared/`: tabuleiro, mapas (`themes.js`), cartas e aluguel · `public/`: telas
- `public/vendor/qrcode.js`: QR Code Generator, © Kazuhiko Arase, licença MIT

## Imagens

`public/img/rio/` tem o cenário central (`centro.webp`) e uma ilustração por lote (número da casa em `SPACES`), geradas por IA no vidIQ para este jogo.

## No ar

https://magnatas-do-arquipelago.thrny62vbf-676.workers.dev (publicado pelo Cloudflare a cada envio para a branch de produção).
