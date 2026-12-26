# Onda

Jornal pessoal no celular e no iPad (PWA em português, com versão em inglês). Um robô junta notícias de mais de 130 fontes, escolhe dois destaques por dia, explica com IA gratuita e mostra o que chega ao dia a dia de quem lê. Custo zero: GitHub Actions + GitHub Pages.

## Comandos
- `npm test`: em uns 15 s, confere código, regras do robô e 15 telas em 3 tamanhos. Rode antes de todo push.
- `npm test -- fotos PASTA`: o mesmo, e guarda uma foto de cada tela.
- `npm run ver`: abre o app com uma edição inventada em http://localhost:4173.
- Precisa de Node 22 e Playwright. Não há build nem pacotes para instalar.
- O teste não cobre: IA de verdade, login do Google, sincronização, áudio e o desenho do globo (vem da internet).

## Estrutura
- `index.html`, `js/`, `css/`, `sw.js`: o app. `js/app.js` cuida de rotas e toques, `js/telas.js` do HTML, `js/aula.js` das aulas, `js/meus.js` dos dados de quem usa.
- CSS em camadas, a última vence: `estilo`, `aula`, `recortes`, `jornal`, `leitura`, `recortes2` (ordem do `index.html`).
- `coletor/`: os robôs. `coletar` (notícias), `caderno` (confere a seção de cada notícia, sem IA), `analisar` (geopolítica), `destaque-caderno`, `aprofundar` (texto principal dos destaques), `apurar` (lista de fatos com prova, em teste: `FATOS_PRIMEIRO`), `tema`, `desafio`, `revisor`, `travas` e `prova` (conferência), `cofre` (cadeado).
- `.github/workflows/`: `coletar` a cada 3 h, `analisar` de manhã, `publicar` a cada push na `main`.
- `worker/`: Cloudflare (login do Google e despertador do robô). `docs/`: visão e guia do Google Drive.
- `teste/`: o teste rápido e a edição inventada.

## Convenções
- JavaScript puro (ES modules), sem biblioteca nova. Nomes e comentários em português simples.
- Mudou o app? Suba o número de `VERSAO` em `sw.js`; arquivo novo entra em `ARQUIVOS_DO_APP`.
- Texto novo na tela precisa de português e inglês (`emIngles()` ou `t()`).
- Toda tela tem de funcionar em claro, escuro, letra muito grande a 320 px e iPad.
- Visual: o que se lê é jornal e papel recortado; o que está vivo (mapa, número, tempo) é janela digital. Nada de telas todas iguais nem "cara de IA".

## Não pode quebrar
- **Publicar:** push na `main` vai ao ar na hora. Só com o OK explícito para aquela mudança.
- **Segredos:** o repositório é público. Edições em `data/` ficam trancadas com a senha do Onda. Nunca peça a senha nem grave chave, texto destrancado ou dado pessoal no código, no commit ou no log.
- **Dados de quem usa:** ficam no Google Drive (`onda.json`) e no aparelho. A junção entre aparelhos não pode perder nada, nem com um deles na versão antiga.
- **Fonte:** o que a IA escreve tem de estar nas matérias. Sem base, a parte não aparece.
- **Falha da IA:** nunca derruba a edição do dia.
- **Textos do app:** não apague nem reescreva texto; organize e deixe mais visual.
- **Pedidos de quem usa:** os 12 cadernos ficam no Início. A fila de temas é da pessoa: não mexa.
- **IA:** use o mínimo de pedidos. Não rode os robôs com IA de verdade só para testar sem perguntar.

## Regras de trabalho
- Priorize o que a pessoa percebe ao usar. Não refatore, não adicione biblioteca e não crie documento sem necessidade clara.
- Se o pedido agregar pouco ou houver caminho mais simples, diga em uma frase antes de começar.
- Decida os detalhes técnicos. Pergunte só quando a resposta mudar o resultado, custar dinheiro ou for difícil de desfazer.
- Tarefa grande: plano curto antes. Tarefa pequena: faça direto.
- Só diga "pronto" depois de testar. Se tiver tela, abra em tamanho de celular e mande um print.
- A mesma correção falhou duas vezes? Pare, ache a causa e mude de abordagem.
- Subagentes só para partes independentes que ganhem com isso.
- Não apague dados, não publique e não acesse e-mail, Drive ou outros conectores sem pedido.
- Correção que vale para o futuro vira regra neste arquivo.
- Termine com: o que mudou, como foi testado e o próximo passo. Breve, em português simples.
