# Versões

Cada versão implementada vira um arquivo único jogável com o número no nome,
`pickleball-v<N>.html`, e uma etiqueta `v<N>` na tela de título. O número vive
num lugar só, a constante `VERSION` em `build-single.js`: mudar ela renomeia o
arquivo e carimba a tela. Cada versão também ganha uma tag no git.

## App para iPhone (o jogo continua na v63)

`PickleballForever.swiftpm` embala a página do jogo num app nativo: uma
`WKWebView` em tela cheia, som liberado sem toque, sem rolagem nem zoom, tela
sempre acesa, ícone feito da logo. `build-single.js` passa a gravar a página
também em `Sources/Resources/index.html`, então o app é sempre a build testada.
O porte antigo em SpriteKit (`Pickleball.swiftpm`), parado desde o começo e
nunca compilado, saiu. Como compilar e publicar: `COMO-PUBLICAR-NO-IPHONE.md`.

## v63

Marca nova da 3EMP em todo o jogo.

- **O desenho.** A versão plana: vermelho chapado, sem sombra nem degradê. A
  regra da marca continua a mesma, um caractere só: o "3" espelhado é o E,
  deitado é o M e cortado é o P. As quatro letras se encostam numa silhueta
  única, separadas por cortes finos.
- **Onde aparece.** Na tela de entrada, em vermelho; nas duas placas do muro
  e atrás da linha de fundo, em branco; na cozinha de quem joga, em vermelho
  escuro, para o quique da bola continuar visível.
- **Dois arquivos, uma arte.** `tools/logo/build.py` lê a arte em
  `tools/logo/src/3emp.png` e grava `img/3emp.png` (a marca em vermelho, com o
  dobro da resolução anterior) e a silhueta branca embutida em `js/logos.js`.
  Na silhueta da quadra os cortes entre as letras são abertos um pouco: a
  marca no muro tem uns 40 pontos de altura e, com os cortes do tamanho
  desenhado, as letras se fundiam numa barra.
- **Proporção.** A marca nova é mais larga e baixa (3,18 para 1, antes 2,76),
  então as medidas na quadra foram ajustadas para ela ocupar o mesmo espaço.

## v62

Câmera nova, quadra de torneio, torcida filmada e árbitra realista.

- **Câmera.** Com o celular deitado, a câmera desce de 7,3 m para 3,8 m e fica
  a 10 m da linha de fundo: a sua dupla aparece grande em primeiro plano, a
  adversária joga contra o muro, e a linha de fundo de quem joga fica a 90% da
  altura da tela. Em pé a câmera desce de 14,6 m para 12 m, o quanto dá sem a
  quadra virar uma tira (`RIG` em `js/render.js`).
- **Cenário.** O fundo deixou de ser alambrado com arquibancada distante. Agora
  há um muro azul de 2,3 m atrás da linha de fundo, com as marcas do
  patrocinador, a arquibancada de cinco fileiras subindo do topo dele, uma
  cobertura branca sobre postes, corrimão, escadas e uma faixa de copas de
  árvores atrás (imagem gerada no vidIQ, `tools/scenery/trees.py`). Piso e
  cozinhas ganharam as cores da referência.
- **Torcida filmada.** Oito torcedores gerados e animados por vídeo no vidIQ,
  em três tomadas cada. `tools/crowd/build.py` recorta 376 quadros. Cada
  cadeira reage por conta própria a cada ponto: entra em tempos diferentes,
  aplaude ou levanta os braços, e para aos poucos. As mãos sobem e descem em
  quadros filmados.
- **Árbitra filmada.** Uma árbitra em oito tomadas, 131 quadros
  (`tools/umpire/build.py`): acompanha a bola com a cabeça e os ombros, ergue
  o braço antes do saque e faz um gesto para cada chamada (ponto, fora,
  segundo sacador, troca de saque).
- **Recorte.** O gerador de vídeo não mantém a cor do fundo: uma tomada abre
  magenta e vira amarela, verde, branca ou preta. O recorte mede o fundo em
  cada quadro, descarta os quadros em que o fundo chega perto da roupa da
  pessoa e usa a paleta da própria pessoa para separar borrão de movimento de
  tecido.
- **Jogadores.** Os quadros dos quatro atletas não mudaram: no ângulo novo
  eles aparecem com cerca de 205 px de altura num iPhone deitado, abaixo dos
  240 px dos atlas.

## v61

Palmas da torcida refeitas, para soarem como uma plateia de verdade.

- **Por que a antiga soava artificial.** O jogo tocava 1,3 a 1,8 s do meio de
  uma ovação longa, com entrada e saída feitas à mão, a partir de um arquivo
  mono de 22 kHz a 48 kbps: um sopro de chiado sem começo nem fim, cortado em
  0,2 s.
- **A reação agora é mixada em camadas** (`js/audio.js`, `cheer`), a cada
  ponto, a partir de gravações separadas (`js/applause.js`):
  - `dense`: uma plateia grande aplaudindo, em estéreo, até o seu próprio fim.
    O jogo toca um trecho sorteado do corpo e cruza para o último segundo da
    gravação, onde aquela plateia parou de bater palma. O fim é dela, não um
    fade.
  - `near1` e `near2`: palmas soltas sobre um murmúrio, as pessoas sentadas
    perto. Começam na hora e ainda batem quando o resto parou.
  - `cheer1` e `cheer2`: gritos, só em rali de 7 golpes ou mais, e nunca o
    mesmo duas vezes seguidas.
  - `ovation`: gritos e palmas que levam oito segundos para morrer, no fim da
    partida.
- **O tamanho do rali manda.** Um ace recebe 0,65 s de corpo a 62% do volume;
  um rali de 12 golpes, 1,25 s a 98%, com gritos. O trecho, a velocidade (97 a
  104%) e a camada de perto mudam a cada ponto, então dois pontos não soam
  iguais.
- **Cabe na pausa entre pontos, como na v16.** O corpo das palmas termina até
  1,8 s depois do ponto. O que sobra são palmas soltas 20 dB abaixo, e quando o
  próximo saque sai a plateia inteira baixa (`PB.Audio.hush`).
- **A plateia entra por baixo da voz do árbitro.** O atraso de 0,38 s que o
  jogo pedia para as palmas nunca tinha sido aplicado. Agora as palmas de
  perto começam na hora e a massa cresce em 0,43 s.
- **Origem** (`tools/audio/crowd.py`, que corta, nivela e grava as camadas):
  quatro gravações da biblioteca de efeitos do vidIQ e duas tomadas geradas no
  ElevenLabs. As fontes estão em `tools/audio/src/`. Foram descartadas as
  gravações da biblioteca em que as palmas batiam em compasso (autocorrelação
  de 0,45 contra 0,17 da escolhida).
- O arquivo do jogo passa de 8,4 MB para 8,7 MB.
- 108 testes. Gravado no navegador a partir da build real: nenhuma amostra
  acima de -1,5 dB.

## v60

Os quatro jogadores em quadra são atletas realistas, e a tela "Seu jogador"
passa a oferecer atletas prontos.

- **Parceira e adversários por vídeo.** Mais 30 clipes do vidIQ (MiniMax H3,
  480p, 4 s, 12 créditos cada), dez por atleta: a parceira vista de costas, o
  adversário e a adversária vistos de frente. Com os do seu jogador são 40
  clipes, 726 quadros e 40 atlas, 5,2 MB. O arquivo do jogo passa de 3,4 MB
  para 8,4 MB. Os clipes de origem ficam em `tools/sprites/clips/`.
- **Tela "Seu jogador".** Você escolhe **Jogador** ou **Jogadora**, a cor da
  camisa e a cor do short ou da saia. Quem não foi escolhido joga ao seu lado.
  As opções de cabelo, cor do cabelo e tom de pele saíram: valiam para o
  boneco, não para um atleta filmado. Uma escolha guardada em versão anterior
  é lida assim: rabo de cavalo ou saia vira Jogadora, o resto vira Jogador, e
  as cores de camisa e de short ou saia são mantidas.
- **Cor da roupa sem manchas** (`tools/sprites/kit.py`). Recolorir pela cor do
  pixel deixava manchas pretas no short branco e douradas na camisa branca,
  porque a dobra funda do marinho é preta e o amarelo na sombra fica da cor da
  pele. Agora a camisa e o short ou saia são separados na montagem dos atlas,
  por cor e por forma, e gravados cada um num matiz exato. O jogo recolore por
  esses dois matizes em 30 a 50 ms por atlas, antes de 50 a 130 ms, e faz isso
  enquanto o menu está na tela. Só um uniforme fica na memória por vez.
- **Recorte mais firme** (`prep.py`). Um segmentador de pessoas recupera a
  figura nos quadros em que o fundo do clipe muda de cor, sombras e manchas do
  chão saem, e bolinhas soltas e faixas na borda do quadro também. O modelo
  usado, `u2net_human_seg.onnx`, não fica no repositório: o caminho vai em
  `SPR_SEG`. Na montagem, o resto de magenta do fundo sai do cabelo e das meias.
- **Passo lateral no lugar.** Nos três atletas novos o passo lateral vai e
  volta sem sair do lugar. Cada quadro agora pende do próprio quadril. Preso a
  uma linha reta, o corpo balançava até 17 pixels e saltava ao voltar à pose
  de espera.
- **Troca de movimento.** A passagem entre parado e correndo espera o novo
  estado durar 0,07 s para começar e 0,16 s para parar, em vez de piscar a cada
  ajuste de posição. A fusão virou uma dissolução de 90 ms feita fora da tela:
  antes, por um quadro, apareciam dois atletas inteiros.
- **Tela deitada.** O cartão "Seu jogador" cabe inteiro com o celular deitado,
  com os dois botões lado a lado.
- **Corrigido:** um toque nas opções do jogador gravava um campo sem nome na
  configuração guardada.
- **Limites conhecidos.** O modelo de vídeo desenha uma bolinha na mão ou na
  raquete em alguns quadros de saque e de contato. O encontro da raquete com a
  bola do jogo é aproximado. Cada atleta de perto ocupa cerca de 35 MB de
  memória depois de decodificado, e cada adversário cerca de 20 MB.
- 108 testes. A auditoria de regras segue limpa.

## v59

O seu jogador vira um atleta realista, animado por vídeo. Prévia: a parceira
e os adversários continuam bonecos até a v60.

- **Cada movimento é um clipe.** A partir de uma imagem só do atleta em
  posição de espera, visto de costas, o modelo de vídeo do vidIQ (MiniMax H3,
  480p, 4 s, 12 créditos por clipe) gerou dez movimentos: espera, corrida
  lateral, corrida para a rede, recuo, forehand, backhand, smash, saque e os
  dois dinks. Todo clipe parte da mesma pose e volta a ela, então um movimento
  emenda no outro sem salto.
- **Do clipe ao jogo** (`tools/sprites/`): `prep.py` recorta o atleta do fundo
  quadro a quadro, medindo a cor do fundo em cada quadro, e tira a bolinha que
  o modelo insiste em desenhar; `build.py` acha a passada inteira das corridas,
  reamostra os golpes em volta do quadro de contato, ancora tudo entre os pés
  e grava um atlas WebP por movimento em `img/spr/`, com a tabela em
  `js/sprites.js`. São 164 quadros e 1,5 MB.
- **No jogo,** o estado do jogador escolhe a tira e o quadro: a armação do
  golpe acompanha a aproximação da bola, o contato cai a um terço do golpe,
  as corridas andam no mesmo passo que o boneco usava, e a troca de um
  movimento para outro é fundida em 60 ms. Sombra e anel continuam os do
  jogo. Sem as imagens, ou com `PB.Renderer.FLAGS.sprites = false`, volta o
  boneco.
- **A preparação escolhe um lado e fica nele.** A previsão da bola muda um
  pouco a cada quadro, e o corpo trocava de forehand para backhand no meio da
  armação.
- **Limite desta prévia:** a tela "Seu jogador" ainda mostra as opções do
  boneco, que não valem para o atleta realista. A v60 troca a tela por
  atletas prontos, com a cor da roupa à escolha.

## v58

Torcida de verdade, menor e viva; bonecos menos "Wii".

- **A foto da arquibancada sai.** Era estática e, balançando inteira na
  comemoração, parecia um terremoto. No lugar, oito torcedores gerados no
  vidIQ (GPT Image 2.6, quatro painéis de 12 créditos), cada um em três
  poses com o mesmo corpo e roupa: sentado, aplaudindo e de braços para o
  alto. Recortados em `img/crowd.webp` (191 KB) com a tabela de quadros em
  `js/crowd.js`.
- **Arquibancada menor,** desenhada: duas camadas de assentos azuis (cinco
  fileiras embaixo, quatro em cima) na inclinação de um estádio, muro de
  concurso com trilho entre elas, duas escadas, cobertura branca com sombra
  e um céu de verão acima. A fileira da frente nasce logo acima do painel de
  patrocínio em qualquer orientação.
- **Cada cadeira tem seu torcedor,** espelhado ou não, com relógio próprio:
  balanço lento com a bola em jogo, uma ou outra cadeira aplaudindo a
  qualquer momento, e depois de um ponto uma onda de braços para o alto que
  percorre a arquibancada, cada um pulando no seu compasso; quanto maior o
  ponto, mais gente entra. As fileiras de trás são pintadas antes, para as da
  frente ficarem por cima.
- **Desempenho:** a estrutura é uma camada fixa; as pessoas são repintadas
  quadro sim, quadro não, enquanto só balançam, e todo quadro na
  comemoração. 24,5 ms parado e 26,4 comemorando em pé no Chromium por
  software, o mesmo da v57.
- **Bonecos:** cabeça menor (raio 0,56 ft em vez de 0,70), ombros mais
  largos, braços e coxas com perfil muscular, pescoço, gola de polo (V de
  frente, faixa de costas), filete escuro contornando o tronco, olhos menores,
  nariz, e brilho no alto do cabelo. Mesmo rig, mesma animação, mesma
  personalização.
- Folha de teste de um jogador gerado no vidIQ (12 créditos), visto de costas
  como a câmera vê a dupla de perto, em seis poses: o mesmo atleta nas seis,
  com transparência. Fica como estudo para a troca do rig por sprites, que
  não entrou nesta versão.
- App do iPhone: a mesma página, `bundleVersion` 58.

Créditos do vidIQ gastos nesta versão: 60, todos na segunda conta.

## v57

Remasterização visual, com arte gerada no vidIQ.

- **Arquibancada fotográfica.** A arquibancada procedural (fileiras de
  bonequinhos) sai. No lugar, uma fotografia gerada no vidIQ (GPT Image 2.6,
  12 créditos): estádio lotado de duas camadas, cobertura branca, céu azul e
  sol vindo da esquerda, a mesma luz que os bonecos já usavam. Ela é
  desenhada como um painel vertical atrás do painel de patrocínio, em faixas
  projetadas uma a uma, então a inclinação da câmera deforma a foto como
  deformaria uma parede de verdade, e é dimensionada para cobrir a tela da
  base ao topo em pé e deitado. Numa comemoração ela balança alguns
  centímetros. Embutida na página como WebP (`img/stadium.webp`, 237 KB).
- **Logo novo** (`img/logo.webp`, vidIQ, 12 créditos): "PICKLEBALL" em 3D
  amarelo-limão com bisel azul-marinho, "FOREVER" em branco espaçado, bola
  furada e raquete de carbono, fundo transparente de verdade.
- **Arte de capa** (`img/keyart.webp`, vidIQ, 12 créditos): quadra azul com
  cozinhas vermelhas num estádio em hora dourada, bola e raquete em primeiro
  plano. É o fundo de todos os menus; na tela de título fica quase inteira,
  com o logo sobre o céu e os botões sobre a quadra escurecida; na tela de
  entrada fica bem escura atrás da marca da 3EMP.
- **Quadra:** grão acrílico (uma folha de ruído fino com manchas de desgaste
  junto da cozinha e das linhas de fundo, desenhada em perspectiva por cima
  da tinta), sombra da rede no chão, painel de patrocínio azul com trilho
  iluminado e sombra própria, lavagem de luz do sol (mais clara do lado do
  sol, mais escura no canto oposto), névoa de profundidade onde a quadra
  encontra a arquibancada, e vinheta nos cantos.
- **Sombras de sol** nos jogadores e na bola: a altura de cada um deitada no
  chão para longe do sol, em perspectiva, mais a mancha de contato sob os
  pés; a sombra da bola se afasta dela conforme sobe.
- **Rede:** postes redondos com tampa, fita sombreada com fio de luz na
  borda, cinta central puxando a fita.
- **Bonecos:** meias brancas e mangas sobre os ombros.
- **Menus:** cartões de vidro fosco sobre a arte, botões em gradiente limão
  com tipografia condensada em caixa alta, opções em vidro, placar com filete
  limão e fundo de vidro.
- **Desempenho:** a foto da arquibancada, a luz e a vinheta são pintadas uma
  vez em camadas do tamanho da tela e carimbadas a cada quadro; o quadro
  volta a custar o mesmo que antes (24 ms em pé no Chromium por software,
  contra 23 na v56; sem as camadas ficava em 45). `PB.Renderer.FLAGS` desliga
  cada efeito, para medir ou para um aparelho fraco.
- `build-single.js` passa a embutir também as imagens citadas no CSS
  (`url(img/...)`), via uma variável `--keyart` definida uma vez.
- App do iPhone: a mesma página, `bundleVersion` 57.

Créditos do vidIQ gastos nesta versão: 36 (três imagens de 12), um na conta
principal e dois na segunda conta.

## v56

Saia ou short vira escolha própria, antes da cor.

- **Grupo novo "Saia ou short"** na tela do jogador, entre a camisa e a cor
  da saia ou do short, que passa a vir logo depois dele. A escolha não
  depende mais do cabelo: cabelo comprido pode vestir short e cabelo curto
  pode vestir saia. Uma escolha guardada antes desta versão, sem esse campo,
  continua lendo como antes (comprido de saia, curto de short).
- O elenco diz o que veste: a parceira e a rival de saia, o rival de short.
- App do iPhone: a mesma página, `bundleVersion` 56.

## v55

Saia e short, com a cor à escolha.

- **A parte de baixo da roupa passa a existir.** Cabelo comprido veste
  **saia**: cai da cintura um pouco acima do quadril, abre até uma barra que
  balança um pouco abaixo dos cantos, com duas pregas. Cabelo curto veste
  **short** até o meio da coxa, com o recorte entre as pernas. A camisa agora
  termina logo abaixo do cós, em vez de descer até o quadril. Vale para todo
  mundo: a parceira e a rival de saia, o rival de short.
- **Cor da saia ou do short** na tela do jogador: marinho (a do time),
  branco, azul ou vermelho. Só para o seu boneco; o rótulo diz "Cor da saia"
  ou "Cor do short" conforme o cabelo escolhido. O grupo "Roupa" passa a se
  chamar "Camisa".
- App do iPhone: a mesma página, `bundleVersion` 55.

## v54

Os logos da cozinha: o do lado adversário sai, o do seu lado escurece.

- **Cozinha adversária sem logo.** Só a cozinha do lado do jogador carrega a
  marca, no mesmo lugar deslocado para a direita.
- **Marca em vermelho escuro** em vez de branco: a marca branca escondia o
  disco branco que mostra onde a bola quicou, e um quique sobre o logo não se
  via. A arte branca é multiplicada pela cor (`#6e1f12`, mais escura que a
  faixa vermelha), com as sombras cinzas entre as letras saindo um tom mais
  escuro ainda, então as letras continuam separadas. Alfa 0,82.
- App do iPhone: a mesma página, `bundleVersion` 54.

## v53

Conserto da tela do jogador no iPhone, e a cor da camisa.

- **O zoom sem fim.** No Safari, o canvas da pré-visualização tinha altura
  em porcentagem dentro de uma caixa cuja altura vinha do esticamento do
  flex; a cada quadro o jogo lia a altura do próprio canvas, gravava o dobro
  nos pixels, e o Safari usava esse tamanho como altura do elemento, e tudo
  crescia e subia. Agora o canvas fica fora do fluxo (absoluto dentro da
  caixa), o jogo mede a caixa e não o canvas, e o tamanho em pixels só muda
  quando a caixa muda.
- **Cor da camisa:** amarela, azul, verde ou branca, só para o seu boneco. A
  parceira continua de amarelo e os adversários sempre de rosa, para os
  times continuarem distintos; nenhuma das quatro chega perto do rosa. O
  laço do rabo de cavalo e a sola do tênis seguem a cor escolhida.
- App do iPhone: a mesma página, `bundleVersion` 53.

## v52

Escolha do jogador, e um elenco fixo em volta dele.

- **Tela nova depois do formato da partida:** "Seu jogador", com o boneco
  desenhado ao vivo pelo rig do próprio jogo, de frente, na camisa amarela,
  piscando como em quadra. Três escolhas: **cabelo** curto ou comprido com
  rabo de cavalo; **cor do cabelo** loiro, castanho ou preto; **tom de pele**
  claro, dourado, moreno ou escuro. Cor e tom são amostras redondas pintadas
  da mesma tabela que o renderizador lê (`js/looks.js`), e o rótulo diz o nome
  do que está escolhido. A escolha fica guardada no aparelho junto com o
  resto da configuração, chave por chave, e qualquer valor desconhecido cai
  no padrão (curto, castanho, dourado).
- **Rabo de cavalo de verdade.** De costas, o rabo cai da coroa por cima do
  cabelo até o meio das costas, com o laço na cor do detalhe do time; de
  frente, ele aparece ao lado do pescoço, do lado da mão livre. O antigo
  "estilo 1" riscava o rosto quando visto de frente e saiu.
- **Elenco:** a parceira é uma mulher de pele escura (cabelo preto). A dupla
  adversária é um homem de pele clara (loiro) e uma mulher de pele escura
  (castanha). O humano veste o que escolheu.
- O botão do menu de formato vira PRÓXIMO; COMEÇAR fica na tela do jogador.
  Reiniciar e revanche usam a mesma escolha sem passar pela tela.
- A regra de CSS que esticava qualquer `canvas` à tela inteira passou a valer
  só para o canvas do jogo, para a pré-visualização ter o tamanho da caixa.
- App do iPhone: a mesma página, e o pacote passa a `bundleVersion` 52.

## v51

Tutorial redesenhado e placar sem a linha de chamada.

- **Quadra do tutorial como a do jogo:** entorno azul-escuro, quadra azul,
  cozinhas vermelhas dos dois lados da rede, linhas brancas, rede com malha,
  fita branca e postes fora das laterais. Os cantos ficaram nos mesmos lugares,
  então as setas e os traços dos outros passos continuam alinhados. Quando um
  passo fala da cozinha, ela acende com um contorno claro.
- **Passo 1 novo, "Mover: o polegar direito":** o boneco amarelo fica na
  quadra de perto com as quatro direções marcadas e desliza para os lados,
  para a rede e para o fundo, acompanhando um polegar que arrasta à direita,
  no mesmo ritmo. A zona de golpe aparece apagada à esquerda. O passo da zona
  vira o segundo; o tutorial passa a dez passos.
- **Placar sem o rodapé** "CHAMADA 0-0-2": as bolinhas ao lado do nome já
  dizem quem saca, e o rodapé só repetia o placar. O painel fica 15 pontos
  mais baixo. O mini placar do tutorial perdeu a mesma linha.

## v50

A zona de golpe desce em pé e ganha a etiqueta alinhada à esquerda.

- **Mais baixa.** Em pé o bloco vai de 55% a 84% da altura da tela, antes de
  46% a 75%: a mão esquerda estava alta demais. O tamanho é o mesmo
  (117 × 245 pontos num iPhone comum) e a faixa livre embaixo fica com 135
  pontos. Deitado não muda.
- **GOLPE à esquerda, raquete embaixo**, as duas com 12 pontos de margem, em
  vez de centradas. Mesmo arranjo no desenho do tutorial.

## v49

Calibração da zona de golpe, depois do primeiro teste no celular.

- **Régua mais calma.** Um deslize que percorre a zona inteira, de baixo a
  cima ou de lado a lado, agora vale 0,70 de força: rosa, a bola pintando a
  linha de fundo. Antes valia 1,0 e o percurso completo saía fora com
  frequência. Só um deslize que passa da zona vai para fora (vermelho a partir
  de 0,78, ou seja, 11% além da borda). O gradiente lateral continua 2,1 vezes
  o vertical em pé, só que ambos 30% mais brandos.
- **Zona sem borda** e com o fundo quase transparente (13% de preto, antes
  28%). Ficam só a etiqueta GOLPE e a raquete para marcar o lugar.
- Mesmo ajuste no desenho do tutorial e nos textos.

Medido na build, em pé: meia altura reta dá 0,35 (antes 0,50); sair 120
pontos acima da zona dá 0,94 (antes saturava em 1,15); o C para a esquerda lê
lob com 0,51 e lateral −0,75.

## v48

Uma **zona de golpe** no lugar da divisão da tela ao meio, e jogadores que
piscam.

- **Zona:** um retângulo translúcido à esquerda, com a etiqueta GOLPE e uma
  raquete. Em pé ele tem 30% da largura, começa em 46% da altura e termina em
  75%, deixando o quarto de baixo da tela livre para o dedo que move; deitado
  tem 26% da largura por 66% da altura e encosta na base. Em um iPhone comum
  isso dá 117 × 245 pontos em pé e 219 × 257 deitado.
- **Quem decide é onde o toque começa:** dentro da zona é golpe, mesmo que o
  dedo saia dela no caminho; em qualquer outro ponto da tela é movimento. Nada
  continua sendo lido como as duas coisas.
- **A régua é a zona, um eixo por vez.** Puxar até a borda de cima é força
  máxima (1,0) e puxar até a borda do lado também. Em pé a zona é 2,1 vezes
  mais alta que larga, então os mesmos pixels valem 2,1 vezes mais força de
  lado; deitado a razão é 1,2. Girar o celular gira a zona e a régua junto, e
  por isso o ajuste de força por orientação deixou de ser uma conta à parte.
- **Os gestos ficaram os mesmos:** arco para cima é lob (C para a esquerda vai
  para a esquerda), para baixo é slice, a inclinação do dedo é a direção. A
  direção sai do ângulo real do dedo, não da régua.
- **Piscar:** cada jogador pisca a cada 2,4 a 5,5 s, por 0,14 s, com relógio
  próprio, então nunca em sincronia. As pálpebras descem sobre o olho e, no
  meio do piscar, viram um traço.
- Tutorial: o passo 1 passa a mostrar a zona e explica a régua. README
  atualizado.

Medido na build, em pé: meia altura reta dá 0,50 de força; sair da zona por
cima satura em 1,15; para baixo e à esquerda lê slice com lateral −0,36; um
C para a esquerda lê lob com lateral −0,75. Toques fora da zona, inclusive na
faixa livre embaixo dela, viram corrida e nunca golpe. Os jogadores passam
3,0% dos quadros de olho fechado, o esperado para esse ritmo.

## v47

Os patrocínios viram a marca da 3EMP, em branco, e em menor número.

- **Fundo:** uma na faixa da grade, no centro, e duas na parede de patrocínio.
- **Quadra:** uma em cada cozinha, nos mesmos lugares deslocados de antes, e uma
  atrás da linha de fundo de quem está perto da câmera.
- Os quatro logos de teste (Varig, Telerj, Oi, Bank) saíram do jogo.

A marca em branco puro fundiria as letras que se sobrepõem; por isso o vermelho
cheio vira branco e as sombras entre as letras viram um cinza claro, e o 3, o
E, o M e o P continuam separados sobre a quadra azul, a cozinha e a parede.

## v46

A juíza anuncia **Match point** e **Set point**, na mesma voz das outras falas.

Antes de cada saque em que o time que vai sacar está a um ponto de fechar o
jogo, ela fala. Só quem saca pontua, então só esse time pode estar no match
point. "Set point" é quando esse ponto fecharia um set sem fechar a partida, e
por isso só existe na melhor de 3; na melhor de 1, todo fim de jogo é match
point. Se o ponto não sai e o time continua sacando ali, ela repete. Quando é a
CPU que saca, ela espera a fala terminar antes de sacar.

## v45

Placar por sets na melhor de 3, como na TV.

O set em andamento continua no quadrado colorido da ponta direita. Cada set
terminado vira uma coluna estreita à esquerda dele e fica até o fim da partida,
com o número de quem venceu em branco forte e o de quem perdeu apagado. Na faixa
de cima, os rótulos S1, S2 e S3 ficam sobre as colunas, com o set em jogo em
amarelo; o "SET 2 · 1-0" do título saiu, porque as colunas já dizem isso. Na
partida de um set só o placar é o mesmo de antes, pixel por pixel.

## v44

A música entra no fim da logo também no iPhone.

Todo navegador no iPhone (Safari, Edge, Chrome) proíbe som antes de um toque na
tela, e isso não se contorna por código: na v43 a logo fechava sozinha e o menu
aparecia em silêncio até o primeiro toque. Agora, onde o som está bloqueado, a
logo fica o mesmo tempo de sempre e, no fim, mostra um discreto "Toque para
entrar". Esse toque fecha a logo e solta a música no mesmo instante. Onde o som
é permitido, a logo continua fechando sozinha e a música entra com ela.

O toque é lido no clique, o evento que o iOS aceita para liberar som, e cai na
própria logo, nunca num botão do menu que estivesse embaixo do dedo.

## v43

A música do menu entra quando a logo da empresa fecha. A logo fica em silêncio.

O áudio passa a nascer na abertura do jogo, e não no primeiro toque, então o
tema já está decodificado e pronto quando a logo termina. Onde o navegador deixa
uma página tocar antes de qualquer toque, ele entra ali mesmo, sozinho. O iPhone
não deixa nenhuma página tocar som antes do primeiro toque na tela: lá o tema
fica engatilhado quando a logo fecha e começa do início no primeiro toque.

## v42

Força igual com o celular deitado, som que volta sozinho, e música.

- **Força na horizontal.** O deslize era medido como fração da altura da tela;
  deitado a altura cai de 844 para 390 px, e o mesmo gesto saía 2,17× mais
  forte (150 px: meio da quadra em pé, vermelho deitado). Agora a régua é o lado
  comprido do aparelho, igual nas duas posições, limitada a 1,75 alturas de tela
  para toda a régua de cores caber na tela deitada. Em pé nada mudou; deitado o
  mesmo gesto sai 1,24× em vez de 2,17×.
- **Som que volta.** Depois do primeiro toque o jogo nunca mais tentava religar
  o áudio, e só tentava quando o estado era "suspended". No iPhone uma
  interrupção deixa o áudio "interrupted", e ele só volta dentro de um toque
  (click ou fim de toque, não o começo). Agora todo toque confere e religa, e a
  rotação tenta retomar. Com as regras do iOS emuladas: v41 ficava mudo para
  sempre depois de uma interrupção; agora o próximo toque traz o som de volta.
- **Música.** Três faixas geradas para o jogo (vidIQ): um tema animado que toca
  inteiro e em loop nas telas de menu, tutorial e configuração, desde o primeiro
  toque; uma vinheta alegre de 9 s na vitória e uma triste de 9,5 s na derrota.
  A partida em si fica sem música, com o som da bola e da torcida. O botão de
  som desliga a música junto, e ela para quando o app vai para segundo plano.
  Mono, 22 kHz, 40 kbps: 244 KB as três.

## v41

Gesto novo para a bola curta: **deslizar para baixo**, como um slice.

- Deslize para baixo e a bola vai **sempre curta, para a cozinha** do
  adversário: da rede sai um dink, do fundo um drop (o terceiro golpe clássico).
- **Para baixo e à esquerda manda para a esquerda; para baixo e à direita, para a
  direita**, com a mesma regra de largura da v40.
- O comprimento escolhe onde cai dentro da cozinha: um toque curto morre junto da
  rede (3 ft), o deslize comprido cai perto da linha (6,2 ft).
- O traço do slice aparece inteiro em verde claro, porque não há força para
  medir. Um deslize para baixo nunca vira lob, mesmo curvado; lob continua sendo
  arco para cima.
- No saque, o slice manda o saque suave (como o toque) para o lado do deslize.
- Tutorial com um passo novo, "Bola curta: deslize para baixo", com o gesto
  desenhado e a mão animada; o verde da régua de força passa a dizer "meia
  quadra", porque a bola na cozinha agora é o slice.

Medido no motor, slice de 30 a 240 px: **100% na cozinha com golpe limpo**, da
rede e do fundo; com contato médio ou ruim, o slice mais comprido às vezes passa
da linha (61–85%), e o curtíssimo às vezes para na rede (até 6%).

## v40

Três correções de jogabilidade no Pro.

- **A reação também segura a raquete.** O tempo de reação da CPU só atrasava o
  deslocamento: se a bola entrava no alcance, ela rebatia na hora, mesmo sem
  ter reagido. Agora, enquanto ela ainda está lendo a bola, só existe reflexo:
  bola no corpo às vezes volta num bloqueio mole (e atacável); bola a um braço
  de distância passa. Se a bola ainda estiver ao alcance quando a leitura
  termina, ela joga normal. Bolas disparadas contra a CPU Pro na cozinha:
  smash (chega em 0,32 s) devolvido 100% → ~48%. Speedup (0,56 s), drive e dink
  seguem devolvidos, porque chegam depois do teto de reação do Pro (0,50 s).
- **A inclinação escolhe o ponto na largura, não um ângulo.** O ângulo dava
  pouca largura à bola curta e mandava a longa para fora. Agora a mesma
  inclinação cai no mesmo lugar da largura, fraca ou forte: 20° → 2,9 ft,
  35° → 4,8, 50° → 6,5, deitado → 8,0 ft (2 ft para dentro da lateral). Bola
  forte toda aberta com erro de contato: 28–30% fora → 1–3%.
- **O lob vai para o lado do arco.** A direção vinha da linha entre o começo e
  o fim do deslize; num arco em C essas pontas ficam alinhadas e o lob ia reto.
  Agora a barriga do arco dá o lado (C → esquerda, C invertido → direita), como
  o tutorial já dizia; medido: −5,4 ft e +5,9 ft.

## v39

O menu de partida fica com três escolhas.

- **Só duplas.** O formato saiu do menu; o motor ainda joga simples porque os
  testes de regra usam esse caso, mas o jogo abre sempre duplas.
- **Dois níveis: Fácil e Pro.** Pro é o antigo Normal, com os mesmos números
  (`SKILL.pro`). O Difícil saiu; as regras sem perdão que ele ligava
  continuam no motor como `assist: false`, que só os testes usam.
- **Até 5 ou 11 pontos.** A opção de 15 saiu.
- **Melhor de 1 ou melhor de 3.** Um set é um jogo até 5 ou 11 com dois de
  vantagem. Na melhor de 3, o set seguinte começa do zero, em 0-0-2, com o
  outro time abrindo o saque; uma faixa mostra "Set para …" e o placar de sets
  enquanto o saque é esperado, e sai quando a bola entra em jogo. O título do
  HUD passa a trazer "SET 2 · 1-0". A tela final mostra os sets em grande e os
  jogos embaixo (11-3, 11-7). Os lados não trocam na tela: o jogador sempre
  olha a quadra da própria linha de fundo.

Uma escolha antiga guardada no aparelho (Normal, Difícil, 15 pontos, simples)
cai no padrão: Pro, 11 pontos, melhor de 1.

## v38

Patrocínio no piso só nas cozinhas. Os dois logos que ficavam na parte azul
da quadra, onde a bola cai, saíram. Os das cozinhas se deslocaram para os
lados, de forma simétrica vista da câmera: o de cima (atrás da rede) 4 ft
para a esquerda, o de baixo 4 ft para a direita, os dois ainda inteiros
dentro dos 20 ft da faixa.

## v37

A CPU ganha corpo: reação com piso humano, duas marchas e velocidade por
direção. E o anel de quique para de mudar de cor no ar.

- **Reação.** A cada golpe do adversário a CPU levava de 0,04 a 0,36 s para ler
  a bola (a difícil, 0,04–0,16 s: mais rápida que qualquer humano). Agora o
  piso é **0,25 s** para todas, e o teto é o que muda com a dificuldade:
  fácil 0,70 s, normal 0,50 s, difícil 0,40 s (`ai.js`, `REACT_MIN`;
  `match.js`, `SKILL.react`). Medido em partida: mín 0,23 · mediana
  0,48 / 0,36 / 0,31 · máx 0,68 / 0,48 / 0,38 s.
- **Duas marchas.** Reposicionar é um deslize a 60% da velocidade máxima; só
  uma bola para jogar liga o sprint (`p.chasing`, `cpuPace`).
- **Direção.** A CPU está sempre de frente para a rede: para a frente 100%,
  de lado 80%, de costas 65%. Só a CPU; o polegar do jogador não mudou.
  Medido (difícil): corrida frente 12,9 · lado 11,0 · costas 8,9 ft/s.
- **Anel de quique.** O ponto previsto era recalculado a cada quadro por uma
  amostragem grossa (1/120 s) que derivava em polegadas ao longo do voo; perto
  de uma linha o anel piscava entre branco e vermelho. Agora o quique é
  calculado uma vez por voo, com o passo do próprio motor (1/300 s), e fica
  fixo até a bola quicar ou tocar a rede. Em 3.424 voos: 5 trocas antes, todas
  a menos de 6 in da linha; zero depois.

**Efeito na dificuldade**, medido com um jogador substituto fixo (anda pelo
alvo da IA, reage na hora, golpe automático), 12 partidas por linha:

| | Simples antes → depois | Duplas antes → depois |
|---|---|---|
| Fácil | 62% → 88% | 62% → 64% |
| Normal | 51% → 79% | 49% → 54% |
| Difícil | 18% → 51% | 30% → 30% |

Em duplas quase não muda. Em simples fica bem mais fácil, porque uma CPU
sozinha cobre a quadra inteira e as três mudanças se somam: com o deslize a
75% ou 90% fica em 75/63/40 e 77/68/36. A calibração da dificuldade de simples
é uma decisão à parte.

## v36

A rede e a bola passam a ser desenhadas **em pé, na escala do chão**, como os
bonecos e o juiz já eram.

Medindo o jogo contra uma foto de transmissão: as dimensões da quadra estão
exatas e os bonecos têm 30% da largura da quadra onde pisam, como um homem de
6 ft (a foto dá 31%). O que estava fora era a rede em retrato: 0,099 da largura
da quadra em vez de 2,83 ÷ 20 = 0,142, porque ela era projetada pela câmera
inclinada (43° olhando para baixo) enquanto os bonecos eram desenhados na
altura cheia — a rede batia no joelho do juiz.

- `Cam.up(x, h, z)`: o ponto no chão pela câmera, e a altura em pés vezes a
  escala desse ponto. Rede, fita, malha, postes, bola, rastro e a bola na mão
  do sacador usam isso agora.
- Rede ÷ largura da quadra: **0,142** em retrato e deitado.
- Rede ÷ juiz ao lado dela: 0,527 (real 2,83 ÷ 5,64 = 0,50).
- Uma bola a 2,5 ft aparece abaixo da fita e a 3,3 ft acima, nas duas
  orientações.

A câmera não mudou: baixá-la ao ângulo da TV faria a metade da quadra virar uma
faixa de 100 px num celular em pé.

## v35

Quatro ajustes pedidos de uma vez.

- **Um desenho só.** O jogo não pergunta mais como os jogadores são desenhados:
  fica o boneco estilo Wii. Com isso saiu do renderizador a segunda figura
  inteira — pernas, braços, tronco, cabeça e cabelo da versão atlética, mais os
  corpos que ninguém desenhava. São 357 linhas a menos e 16 KB a menos no
  arquivo único. Seis quadros de uma partida de duplas e seis de simples, com o
  mesmo sorteio e o mesmo relógio, saíram **pixel por pixel idênticos** antes e
  depois, que é a prova de que só caiu código que não era mais alcançado.
- **Partida até 5 pontos** no lugar da de 7, com os mesmos dois de vantagem.
- **O segundo saque agora tem torcida.** Antes o juiz falava "second serve" no
  silêncio; agora as palmas respondem, como em qualquer outra bola.
- **A marca 3EMP fica dois segundos a mais.** A subida continua em 1,3 s e a
  parada passou de 1 s para 3 s, então a marca sai do ar aos 4,3 s.

Quem já tinha jogado com 7 pontos guardados no aparelho cai no padrão de 11; o
formato e a dificuldade que ele escolheu continuam como estavam.

## v34

Uma tela de entrada com a marca **3EMP** antes do menu.

- O logo nasce apagado e **sobe até o brilho cheio em 1,3 s**, com uma curva
  simétrica: começa devagar, cresce no meio e assenta no fim. Não há fade out —
  o menu entra com a marca no auge.
- Depois de 1 s parada a tela dá lugar ao menu principal. Quem já viu pode
  tocar em qualquer ponto e ir direto.
- Em aparelhos com "reduzir movimento" ligado a marca aparece inteira, sem
  animação.

O fundo é o mesmo gradiente escuro do resto do jogo, então o vermelho da marca
fica com contraste sem precisar de um cartão branco no meio do caminho.

## v33

Duas chamadas novas na voz do juiz: **Out** e **Net**. Elas entram no lugar de
Point, porque um juiz nomeia o que aconteceu antes de alguém pensar no placar.

- **Out** quando o rali acaba com a bola fora, no golpe ou no saque.
- **Net** quando a bola morre na fita. Só vale quando ela encostou mesmo na
  rede: uma bola que morre antes de chegar lá continua sendo Point, porque o
  juiz não cantaria "net" nesse caso.
- Qualquer outra falta, como dois quiques ou voleio na cozinha, continua sendo
  Point.

A troca vale só para o Point. Se quem sacava é que errou, o saque muda de mão e
a chamada continua sendo Second Serve ou Side Out, que é o que importa naquele
momento.

As duas falas somam 8 KB embutidos, na mesma voz das outras três.

## v32

Três mudanças no patrocínio.

**Tudo em branco.** Cada marca virou uma silhueta branca com fundo transparente
e os vazados abertos por dentro: o quadrado do TELERJ, as letras do Oi, as
colunas do BANK. Assim um arquivo só funciona no azul da quadra, no vermelho da
cozinha e no escuro do tapume, e nenhum logo fica numa plaquinha da própria cor.
De quebra ficaram menores: os quatro somam 25 KB, contra 36 KB coloridos.

**A faixa do alambrado virou patrocínio.** No lugar do nome do jogo entrou uma
faixa mais alta com quatro marcas. Ela precisou subir, porque o tapume que está
na frente é mais perto da câmera e por isso sobe mais na tela do que a própria
altura dele sugere, e estava cortando a faixa pela metade. No retrato as duas
faixas aparecem uma sobre a outra; na horizontal sobra pouca altura acima da
quadra e o tapume acaba sendo a superfície principal.

**Uma marca em cada cozinha.** Branco sobre o vermelho, que é o contraste mais
forte que a quadra tem. Em meia força, para a faixa continuar lendo como
cozinha e não como cartaz.

Com as seis marcas novas o custo por quadro foi de 1,63 para 2,04 ms, num
orçamento de 16. O arquivo único encolheu de 646 para 633 KB, porque a arte
branca comprime melhor que a colorida.

## v31

A quadra ganhou patrocínio, como teste, com os quatro logos enviados.

**A parede do fundo.** Atrás da linha de fundo adversária, na frente do
alambrado, entrou um tapume escuro de 5,6 pés de altura com quatro placas.
É o que aparece na foto de jogo real: a barreira que separa a quadra da
arquibancada e carrega os patrocínios.

**As marcas no chão.** Dentro das linhas ficaram duas, bem apagadas, uma em
cada meia quadra, para nunca serem confundidas com a bola ou com uma linha.
Fora das linhas, onde não há nada em jogo, ficam quatro em força total: uma de
cada lado da quadra, uma atrás da sua linha de fundo e uma junto à parede. As
de quadra são desenhadas por baixo das linhas, como tinta de verdade.

**Como isso é desenhado.** Não há mapeamento de textura no Canvas 2D, mas
nesta câmera todo ponto à mesma profundidade divide a mesma escala. Então uma
faixa fina de um plano vira uma faixa na tela com largura constante: o desenho
fatia a arte em uma faixa a cada quatro pixels de tela, até vinte e duas, e a perspectiva sai de graça. As bordas
das faixas são calculadas uma vez e compartilhadas, porque sobrepô-las pintava
cada emenda duas vezes e isso aparecia como listras claras assim que a arte
era desenhada com transparência.

Custa 0,26 ms por quadro, de 1,37 para 1,63. Os logos vão embutidos em PNG com
fundo recortado, somando 36 KB. A posição de
cada um foi conferida contra a largura real do quadro em cada profundidade, no
retrato e na horizontal, para nenhum ficar cortado na borda da tela.

## v30

O juiz passou a falar. No fim de cada rali sai uma das três chamadas oficiais,
na voz escolhida:

- **Point**, quando quem sacava ganhou o ponto.
- **Second Serve**, quando quem sacava perdeu sendo o primeiro sacador da
  dupla, e o saque passa para o parceiro.
- **Side Out**, quando o saque passa para os adversários. Em simples só
  existem Point e Side Out, porque só há um sacador de cada lado.

A chamada não é escolhida por um caso à parte: ela sai dos mesmos três ramos
que já moviam o saque, então a voz nunca pode discordar do placar.

A ordem é a da quadra: o juiz chama e a plateia responde. A palma entra 0,38 s
depois da fala. No Second Serve não há palma nenhuma, porque ninguém pontuou.
O bipe que marcava o ponto virou reserva, e só toca se o navegador não
conseguir decodificar a fala.

As três falas vão embutidas no arquivo, em MP3 mono de 48 kbps, somando 18 KB.
Ficam em inglês nos três idiomas, que é como esses termos são chamados em
quadra no mundo todo.

## v29

O golpe de perto da rede com a bola no alto virou smash de verdade, com o
movimento de braço por cima, e a regra é a altura da bola.

Medi qual é a trajetória mais rápida que ainda passa a rede e cai dentro, para
cada altura de contato. O ângulo de saída vira de "para cima" para "para
baixo" entre 2,8 e 3,2 pés, que é a altura da rede. Abaixo disso não existe
paulada: para passar a rede a bola tem que subir, e subindo ela chega mansa.
Por isso a porta do smash abre em 3,4 pés, que é a primeira altura com folga
de verdade, e só a até 11 pés da rede.

O que muda na prática, com um golpe laranja a 3 pés da rede: com a bola a 3
pés de altura sai o golpe rasteiro de sempre, a 34 km/h, chegando em 515 ms.
Com a bola a 3,6 pés sai o smash, a 57 km/h, chegando em 300 ms. O adversário
tem quase metade do tempo.

O risco é o que você espera: o alvo continua sendo o da cor do deslize, então
puxar demais manda a bola para fora igual. E um toque leve numa bola alta
continua sendo bola curta, não vira paulada sem querer.

A CPU já tinha esse golpe e o jogador não. Agora os dois usam a mesma altura:
a da CPU subiu de 3,1 para 3,4 pés, porque a 3,1 ela ainda estava batendo numa
bola em que não dá para bater para baixo. O passo do tutorial sobre o smash foi
reescrito nos três idiomas.

## v28

O parceiro da CPU passou a julgar direito a bola que vai sair. Antes ele
voleava a bola longa com a mesma taxa de erro de um adversário, o que jogava
fora um ponto que o time já tinha ganhado. Agora, assim que a bola está
claramente fora, ele deixa passar: a partir de meio pé além da linha ele
deixa em 90% das vezes e a partir de um pé em todas. Só a bola que cai a
poucos centímetros da linha ainda o engana. Ele também não corre mais para
voleá-la, fica olhando.

O adversário continua errando essa leitura na taxa antiga, porque o erro dele
é uma chance sua de ponto.

De quebra, a chamada passou a usar o pouso exato em vez do traço compartilhado
da previsão, que é amostrado de 1/120 s e errava o quique em até três
polegadas. Justamente a faixa em que essa decisão se decide.

## v27

Correção da postura do juiz. Na v26 ele foi desenhado de frente para a câmera,
ou seja, olhando para o fundo da quadra, que não é onde um juiz fica. Agora o
corpo está de perfil, de frente para a rede, olhando para o outro lado da
quadra, como na posição real.

Com o corpo de lado, o desenho mudou inteiro: tronco em perfil, com o peito
para a frente e as costas retas, uma perna atrás da outra em tom mais escuro,
o braço do outro lado do corpo por trás, os pés apontando para a rede e a
faixa verde aparecendo só na frente do peito.

A cabeça continua seguindo a bola, mas agora ela gira a partir do perfil: com
a bola na altura da rede ele fica de perfil puro, com nariz e aba do boné
apontados para a quadra e um olho à vista; com a bola vindo para perto ele
vira o rosto para a câmera e aparecem os dois olhos; com a bola no fundo
adversário ele vira de costas e o rosto desaparece.

O braço do sinal também mudou: sobe para cima e para a frente, sobre a quadra,
em vez de subir colado ao corpo, onde a cabeça o escondia.

## v26

Entrou um juiz em quadra. Ele fica em pé ao lado do poste da rede, fora da
quadra, na linha da rede, de uniforme escuro com a faixa verde do jogo no
peito e boné.

A cabeça acompanha a bola o rali inteiro. Como ele está de lado para a câmera,
o comprimento da quadra é a esquerda e a direita dele: com a bola no fundo da
quadra adversária a cabeça vira para um lado, com a bola vindo para perto vira
para o outro, e a aba do boné gira junto. Os olhos somem quando a cabeça passa
dos três quartos de volta, como acontece de verdade. Entre os pontos, sem bola
viva, ele olha para quem vai sacar.

O sinal de início do ponto é o braço. Passado meio segundo da preparação do
saque, ele levanta o braço e segura: é a autorização para sacar. No instante
em que a bola sai o braço desce.

O juiz tem um esqueleto próprio, separado do dos jogadores: sem raquete, sem
ciclo de corrida e com uma cabeça que gira muito mais.

## v25

As CPUs ganharam peso na arrancada. Até aqui todo mundo em quadra saltava para
a velocidade máxima na mesma rampa de 0,21 s; agora a rampa da CPU depende da
dificuldade: 0,35 s no fácil, 0,29 s no normal e 0,24 s no difícil para chegar
a 90% do topo. O jogador continua exatamente como estava, em 0,21 s.

Para isso não virar um presente, o platô de cada CPU sobe na medida exata para
que uma perseguição de um segundo cubra o mesmo chão de antes: 7,4% no fácil,
3,9% no normal e 1,6% no difícil. O efeito fica todo no meio segundo inicial.
Numa bola longa, que é quando a CPU ganha ou perde o ponto por alcance, nada
mudou.

Onde o jogador sente a diferença, no nível normal, é na troca de direção: a
CPU cobre 39% menos chão nos primeiros 0,3 s de uma virada e 17% menos em
0,5 s, voltando a empatar em um segundo. Numa arrancada parada a perda é bem
menor, de 9% em 0,3 s. É o peso de quem estava indo para um lado e tem que ir
para o outro.

## v24

Na hora de sacar o jogador fica preso na faixa em que o saque é legal, em vez
de sair de lá e levar falta de pé. Enquanto espera para sacar ele só anda para
a esquerda e para a direita: o dedo empurrando para frente ou para trás não
tem efeito, a profundidade fica fixa um passo atrás da linha de fundo, e o
lado a que ele tem direito é o único onde pode andar, entre a linha do meio
(com 0,65 ft de folga, para não pisar nela) e a linha lateral.

Assim que a bola sai no saque a trava some e o jogador volta a andar em
qualquer direção. Quem está recebendo nunca é travado. A trava vale também
para a CPU, que já ficava parada, e agora não tem como derivar.

## v23

Duas mudanças grandes.

**Um jogador só.** O modo de dois no mesmo aparelho saiu inteiro: as opções
"Jogadores" e "Vocês dois vão…" sumiram da configuração, a tela dividida e o
modelo de toque de um dedo só foram removidos, e o passo do tutorial que
explicava esse modo também. O motor passou a ter um `humanIdx` em vez de dois
"slots", o que tirou um ramo de cada laço de entrada, de desenho e de nomes.
Em simples são dois jogadores em quadra, em duplas são quatro, e em ambos só
um é seu.

**Três idiomas, escolhidos por bandeira.** A tela principal ganhou três
bandeiras (Brasil, Estados Unidos e Espanha) logo abaixo dos botões. A escolha
vale para tudo: menus, tutorial, placar, avisos de regra e as chamadas de
ponto. Na primeira visita o jogo segue o idioma do próprio aparelho e cai no
inglês se for outro; depois disso vale o que foi escolhido, guardado no
aparelho.

Todo texto vive em `js/i18n.js`, uma tabela só com 114 chaves em cada idioma.
O tutorial é montado na hora a partir dela, rótulos dentro dos desenhos
inclusive, então trocar de idioma repinta os oito passos. Os testes conferem
que as três tabelas têm exatamente as mesmas chaves, sem buraco nem sobra.

## v22

O jogo agora se chama **Pickleball Forever**. A tela de entrada abre com o
logo no lugar da palavra escrita, dimensionado para caber no retrato e na
horizontal sem empurrar os botões. O título da página, a descrição, o letreiro
do fundo da quadra e o rodapé do placar seguem o novo nome.

O logo fica em `img/logo.png` (900 px de largura, fundo transparente, 212 KB)
e o montador de arquivo único passou a embutir imagens de `img/` como data
URI, então o arquivo baixado continua abrindo sozinho, sem internet.

## v21

Direção mais acentuada. A lateral do golpe deixou de ser "quantos pixels o
dedo andou para o lado" e passou a ser a inclinação do deslize: reto para
cima é zero, e um deslize deitado 70° ou mais em relação à vertical é tudo
para aquele lado, seja o deslize curto ou longo.

Na quadra, a inclinação vira o ângulo do golpe a partir de onde a bola está:
reto vai reto em frente (e não mais para o centro da quadra), e totalmente
para o lado vira a bola 30° para aquele lado, com uma curva que mantém as
inclinações pequenas suaves. O alvo para na linha lateral (9,0 ft do centro,
com 1 ft de folga), então a direção sozinha nunca põe a bola fora. O saque e
o modo cooperativo usam a mesma leitura. Tutorial atualizado.

## v20

Polegar de movimento mais sensível e mais rápido (solução 2). A velocidade do
jogador continua seguindo a velocidade do polegar, mas a resposta deixou de
ser uma reta com teto alto:

- A leitura é o arrasto acumulado no quadro misturado com uma memória curta
  (45 ms), então a corrida não gagueja com a taxa de 60 Hz do toque e o
  jogador para poucos quadros depois do dedo parar.
- A resposta é uma curva com ganho forte no deslize lento (para os ajustes
  finos ao lado da bola) e "corrida total" quando o polegar anda a 34% da
  altura da tela por segundo (era 50%). Zona morta pequena (4%) para o tremor
  de um dedo parado não mexer o boneco.
- Medido no retrato (tela de 844 px): um arrasto calmo de 80 px/s rendia
  3,3 ft/s e agora rende 5,5; a 140 px/s foi de 4,1 para 8,6; a 200 px/s de
  4,1 para 11,1. A velocidade máxima (14,52 ft/s) não mudou, então o
  equilíbrio com a CPU é o mesmo.

Correção que apareceu na medição: o polegar direito (movimento) ainda passava
pelo detector de deslize do modo cooperativo, então um arrasto rápido virava
"golpe", travava a corrida por 260 ms e, ao soltar, podia até sacar. Agora o
polegar de movimento só move.

## v19

A marca de onde a bola caiu passou a ter exatamente o raio da bola desenhada
(2,4× o raio real, com o mesmo mínimo de 3,5 px), em vez do círculo de 0,42 ft
que era maior que a bola. Assim a marca nunca cobre mais chão do que a bola
cobriu, e fica nítido se ela quicou dentro ou fora, em cima da linha inclusive.
O anel de onde a bola vai cair continua do tamanho de antes.

## v18

Bola maior. O raio desenhado passou de 1,25× para 2,4× o raio real da bola
(0,121 ft), com mínimo de 3,5 px em vez de 2 px, para ela continuar visível
quando está longe da câmera no retrato. O rastro colorido acompanha, já que é
desenhado a partir do mesmo raio, e a sombra no chão cresceu junto.

## v17

Correção de regra nas duplas: o motor só impedia o mesmo jogador de bater
duas vezes seguidas, não o parceiro. Quando um golpe saía fraco e não
atravessava, o companheiro rebatia de novo e a bola cruzava, ou seja, dois
golpes da mesma dupla enquanto a bola estava de um lado só.

Agora, depois de um golpe, ninguém da dupla pode tocar a bola até ela cruzar a
rede. A CPU deixa a bola cair e nem corre atrás dela; um humano que deslizar
para bater na bola do parceiro comete a falta "Dois golpes da mesma dupla"
(no nível difícil) ou recebe o aviso "Seu parceiro já bateu: a bola tem que
cruzar a rede!" e o golpe é descartado (regras assistidas dos níveis fácil e
normal). A bola fraca que quica no próprio campo continua sendo falta, e a
chamada agora distingue "Na rede" de "Não passou da rede".

## v16

Palmas pela metade. Num ponto comum a torcida toca de 1,3 a 1,8 s (era de
2,6 a 4,8 s), com fade de saída de 0,4 s, e cabe inteira na pausa entre
pontos: o próximo saque só pode sair 1,85 s depois do fim do ponto (1,25 s de
pausa mais 0,6 s até a CPU sacar), então as palmas sempre terminam antes.
Ralis longos já não tocam a gravação inteira; só o fim de partida recebe uma
ovação maior, de 4,8 s.

## v15

A torcida agora é uma gravação de verdade. Em vez de qualquer palma
sintetizada, o jogo toca o efeito sonoro pedido pelo autor, "[APLAUSOS] EFEITO
SONORO PARA EDIÇÃO" (canal SONORA TUBE, https://youtu.be/3sqk7dRqidY), cortado
para os 9,7 s em que há som, em mono a 22 kHz e MP3 de 48 kbps (58 KB). O
áudio vai embutido no próprio arquivo do jogo, então continua funcionando
offline e em arquivo único.

Como ele toca: num ponto comum entram entre 2,6 e 4,8 s da gravação (mais
tempo quanto maior o rali), começando de um instante levemente aleatório para
dois pontos seguidos não soarem idênticos, com um fade de saída de 0,7 s. Nos
pontos grandes (rali longo ou fim de partida) toca a gravação inteira, que já
cresce e morre sozinha. O volume acompanha a intensidade do ponto. Se o
navegador não conseguir decodificar o MP3, a torcida sintetizada da v14 entra
no lugar.

## v14

Som destravado no iPhone. O contexto de áudio era criado no toque, mas nunca era
retomado dentro de um toque, e o iOS só aceita a retomada dentro de um gesto do
usuário: o jogo ficava mudo do início ao fim. Agora todo toque na tela retoma o
áudio até ele reportar que está rodando, tocando um sample silencioso no mesmo
gesto, que é o destravamento clássico do WebKit. Voltar ao app depois de sair
também retoma o áudio.

A torcida a cada ponto ficou cheia: um rugido grave e um chiado de vozes que
sobem e descem juntos, entre 10 e 26 palmas espalhadas e, nos pontos grandes,
um ou dois assobios. O volume geral subiu de 0,5 para 0,7. A intensidade
continua crescendo com o tamanho do rali, e o fim de partida toca mais alto.

Lembrete de iOS: a chave lateral de silêncio do iPhone cala o áudio do
navegador. Com ela ligada, não há som nenhum, do jogo ou de qualquer página.

## v13

Saque de lado. O sacador gira o corpo para ficar de perfil para a rede, ombro
sem raquete à frente, pés alinhados na profundidade e não na largura, raquete
baixa atrás e a mão da bola estendida à frente. Só depois de bater na bola ele
volta a ficar de frente, na postura de espera.

A bola passou a ser ordenada em profundidade junto com os jogadores do seu lado
da rede, pela posição na quadra. Uma bola atrás de um jogador fica escondida por
ele em vez de pintada por cima. A bola na mão do sacador de perto, que está um
passo à frente dele, some atrás do corpo, como deve; a do sacador de longe, que
está de frente para a câmera, continua visível.

## v12

Postura de saque. Quem vai sacar fica como um sacador de verdade: raquete
recolhida atrás do quadril com a face para o chão, mão livre estendida à frente
segurando a bola na altura da cintura, pés em passada com o pé do lado sem
raquete à frente. A mão livre é desenhada exatamente onde a partida guarda a
bola, então a bola fica na mão e não perto dela. Vale para os dois lados da
quadra, humano ou CPU.

Se o sacador humano levar mais de três segundos, ele começa a quicar a bola na
quadra, uma vez a cada 0,8 s, com o som do quique, até sacar. A CPU saca em
menos de um segundo e por isso nunca chega a quicar.

## v11

Retrato calibrado como uso principal. A câmera do celular em pé sobe de 40 para
48 pés e chega mais perto (de 50 para 44 pés atrás), então a quadra lê mais de
cima e ocupa mais da altura da tela em vez da torcida. A largura passa a caber
três pés além de cada lateral, ajustados dois pés atrás da linha de fundo, e a
quadra fica com 73% da largura (era 82%, sem lateral nenhuma). A relação
perto/longe cai de 1,80 para 1,67. A paisagem não muda.

## v10

A v9 arruinou o retrato: o ajuste de largura com os cinco pés de folga lateral,
feito no recuo de perto, encolhia a quadra a um selo no celular em pé, e a
torcida tomava a tela. O retrato volta a ajustar a própria quadra, agora com
dois pés de folga de cada lado para a lateral aparecer sem a quadra encolher. A
paisagem continua exatamente como na v9.

## v9

A câmera sobe um pouco (de 20 para 24 pés, um pouco mais perto) para a quadra
ser vista mais de cima, e a largura passa a ser ajustada onde uma bola larga é
realmente jogada: no chão, no recuo de perto, incluindo os cinco pés além da
linha lateral. O acompanhamento lateral da câmera cai de 25% para 6% da posição
do jogador, então as laterais além da quadra ficam visíveis dos dois lados
independentemente de onde o jogador está. No iPad a quadra ocupa 59% da
largura, entre a v7 e a v8, com mais céu sobre a linha de fundo distante e mais
chão fora das linhas.

## v8

Ligeiramente mais afastada que a v7: a linha de fundo de perto passa de 60% para
56% da largura de uma tela larga. Nada mais muda.

## v7

A v6 afastou demais. Esta volta ao enquadramento da v5 e só recua um pouco: a
linha de fundo de perto passa a ocupar 60% da largura de uma tela larga, em vez
dos 66% da v5. A câmera volta a acompanhar o jogador de lado, como na v5. As
quatro quinas da quadra ficam dentro da tela em todas as proporções, mesmo com o
jogador encostado na lateral.

## v6

A câmera passou a enquadrar a **área de jogo inteira**, e não só a quadra. Um
jogador pode perseguir a bola cinco pés além da linha lateral e quatro e meio
atrás da linha de fundo, e nada disso vale se acontecer fora da tela. No iPad a
quadra passa a ocupar 56% da largura em vez de 66%.

O ponto mais largo na tela é a cabeça de um jogador no canto de perto do recuo,
e é nele que a largura é ajustada. Antes o ajuste era feito na linha de fundo,
que é mais distante e mais estreita, e por isso os extremos escapavam: no iPad os
cantos da área de jogo caíam a 44 pixels fora de cada lado.

A câmera também deixou de acompanhar o jogador de lado. Com a área inteira em
quadro, seguir alguém para o lado só empurrava o outro lado para fora. Com o
enquadramento fixo, nenhum ponto da área de jogo sai da tela em nenhuma
proporção de tela nem com o jogador em qualquer posição.

## v5

O número do sacador vira contagem de bolas: **uma bola é o primeiro sacador da
dupla, duas bolas é o segundo**. Uma contagem se lê mais rápido que um dígito, e
é a mesma bola que o jogador está prestes a bater. Em simples aparece sempre uma.
O tutorial passou a mostrar e explicar as duas bolinhas.

Também consertei um teste instável: os dois testes de força colocavam o jogador
longe da bola, então o espalhamento do contato ruim às vezes jogava para fora um
golpe laranja que deveria cair dentro. Eles passaram a medir o mapa de força sem
o espalhamento por cima.

## v4

A velocidade extra passa a ser sua, e não de todo mundo. A v3 subiu a constante
que a CPU também usa, então a quadra encolhia para os dois e a diferença entre
vocês continuava a mesma. Agora a base da CPU volta aos 13,2 pés por segundo e o
jogador humano fica nos 14,52.

No nível normal, você corre a 14,52 contra 11,83 do rival, ou seja, 23% mais
rápido. Antes da v3 a vantagem era de 12%. No difícil ela fica em 14% e no fácil
em 32%.

A conta de "quão rápido estou indo", que alimenta a passada da animação, a
inclinação do corpo e a pegada dos pés na cozinha, passou a usar o teto de cada
jogador em vez da constante comum. Correndo a fundo, todo mundo lê como a fundo.

## v3

Jogador 10% mais rápido: a velocidade de corrida sobe de 13,2 para 14,52 pés por
segundo. A CPU acompanha, porque a velocidade dela é uma fração da mesma
constante, então o equilíbrio entre vocês não muda: o que muda é que a quadra
inteira ficou menor para os dois. Medido em dez partidas simuladas, o rali
continua na casa dos quatorze golpes e os pontos que acabavam em dois quiques
caíram de 29% para 23%.

## v2

Os controles refeitos. A tela de cada jogador se divide em duas: o lado direito
corre, o lado esquerdo golpeia, e nada é lido como as duas coisas.

- O deslize esquerdo carrega força e direção juntos. O comprimento é a força e o
  quanto foi para o lado é o quanto a bola abre.
- O traçado do dedo aparece na tela e muda de cor pelo comprimento, do verde
  claro ao vermelho escuro. Laranja cai bem funda, rosa pinta a linha de fundo e
  vermelho já saiu.
- Lob é um arco acentuado. O lado do arco é o lado do lob e o tamanho do arco é a
  profundidade.
- O smash deixou de ser um acidente: ele só existe contra um lob pego no alto e
  antes do quique. Baixou, é rebatida normal.
- O saque usa o mesmo deslize, com força e direção. Um toque ainda saca fraco.
- Duas pessoas dividindo uma tela no modo "jogar juntos" continuam no esquema da
  v1, porque lá as duas metades já são os dois jogadores.

Calibrado para o nível normal. O nível fácil ainda vai ser simplificado.

## v1

Primeira versão nomeada. O jogo como ficou depois de:

- Câmera entre a transmissão de TV e o Super Tennis, com o placar reservando
  seu espaço no topo de cada viewport.
- Bonecos estilo Wii em ready position, com braços e raquete escondidos pelo
  corpo quando o jogador é visto de costas.
- Alcance dependente da altura da bola, que é o que faz o quique aparecer antes
  do golpe.
- Marca branca de onde a bola caiu, além do anel de onde ela vai cair.
- Rastro da bola na cor da família do golpe.
- Placar com o número do sacador em disco e o nome de quem saca aceso.
- Tutorial de oito passos com volta ao menu em todos eles.

Comandos desta versão: um dedo só, arrastar move e um deslize para cima golpeia,
com velocidade e comprimento escolhendo entre drive, voleio, lob e bola curta.
É justamente o que estamos redesenhando para a v2.
