// =============================================================
// sw.js — Service worker do Onda.
//
// Um service worker é um pequeno programa que o navegador guarda e
// roda "por trás" do site. Aqui ele faz duas coisas:
//   1. Guarda os arquivos do app (HTML, CSS, JS, ícones) para o app
//      abrir mesmo sem internet.
//   2. Para as notícias: tenta buscar a versão nova na internet; se
//      não conseguir, mostra a última que guardou.
//
// Ao mudar algum arquivo do app, aumente o número da VERSAO para os
// aparelhos baixarem a versão nova.
// =============================================================

const VERSAO = 'onda-v90';

const ARQUIVOS_DO_APP = [
  './',
  'index.html',
  'css/estilo.css',
  'css/aula.css',
  'css/recortes.css', 'css/jornal.css', 'css/leitura.css', 'css/recortes2.css',
  'js/app.js',
  'js/telas.js',
  'js/util.js',
  'js/meus.js',
  'js/nuvem.js',
  'js/google.js',
  'js/dropbox.js',
  'js/prompt.js',
  'js/config.js',
  'js/textos.js',
  'js/indicadores.js',
  'js/fontes-indicadores.js',
  'js/avisos.js',
  'js/compartilhar.js',
  'js/globo.js',
  'js/pergunte.js',
  'js/ondas.js',
  'js/aula.js',
  'js/desenhos.js',
  'assets/fontes/archivo.woff2', 'assets/fontes/newsreader.woff2', 'assets/fontes/newsreader-italico.woff2',
  'js/cofre.js',
  'manifest.webmanifest',
  'assets/logo/onda.svg',
  'assets/logo/onda-mini.svg',
  'assets/icones/icone-192.png',
  'assets/icones/icone-512.png',
  'assets/icones/apple-touch-icon.png',
  // Desenhos e sons da aula: funcionam sem internet
  ...('airplane anatomical-heart baby balance-scale ballot-box-with-ballot bank bar-chart bitcoin bomb bone books brain bullseye bust-in-silhouette busts-in-silhouette calendar camera castle chains chart-decreasing chart-increasing check-mark-button church clapper-board classical-building coin cow credit-card crossed-swords crown currency-exchange deciduous-tree dna dove drop-of-blood droplet drum egg electric-plug eyes factory fire flag-brazil flag-china flag-european-union flag-france flag-germany flag-india flag-japan flag-russia flag-ukraine flag-united-kingdom flag-united-states gear globe-showing-americas graduation-cap guitar handshake headphone herb high-voltage hospital hot-beverage hourglass-not-done house iceberg judge key laptop leopard light-bulb locked locomotive lungs magnifying-glass-tilted-left man-scientist mantelpiece-clock microbe microscope military-helmet mobile-phone mobile-phone-with-arrow money-bag musical-notes newspaper office-building oil-drum old-man package party-popper people-hugging performing-arts petri-dish pill police-officer prohibited puzzle-piece racing-car radioactive rat receipt recycling-symbol red-question-mark robot rocket satellite satellite-antenna scroll seedling sheaf-of-rice shield ship shopping-cart soccer-ball speech-balloon sports-medal star stethoscope sun syringe television test-tube thermometer trophy tropical-fish united-nations video-game warning water-wave wind-face woman woman-health-worker woman-technologist world-map').split(' ').map((n) => `assets/desenhos/${n}.svg`),
  ...('abre-1 amassa-1 amassa-2 carimbo-1 carimbo-2 carimbo-3 carta-1 carta-2 carta-3 carta-4 carta-5 cola-1 cola-2 cola-3 dado-1 dado-2 dado-3 embaralha-1 ficha-1 ficha-2 ficha-3 jornal-1 jornal-2 leque-1 leque-2 mar-1 mar-2 moeda-1 moeda-2 pagina-1 pagina-2 pagina-3 passos-1 premio-1 premio-2 rasgo-1 rasgo-2 rasgo-3 tique-1 tique-2').split(' ').map((n) => `assets/sons/${n}.mp3`),
];

// Instalação: guarda os arquivos do app.
self.addEventListener('install', (evento) => {
  // Guarda um por um: se algum arquivo faltar, os outros são guardados mesmo assim.
  evento.waitUntil(caches.open(VERSAO).then((cache) =>
    Promise.all(ARQUIVOS_DO_APP.map((arquivo) => cache.add(arquivo).catch(() => null)))));
  self.skipWaiting();
});

// Ativação: apaga guardados de versões antigas.
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;
  const url = new URL(pedido.url);

  // Notícias e páginas: internet primeiro, cópia guardada se estiver offline.
  if (url.pathname.includes('/data/') || pedido.mode === 'navigate') {
    evento.respondWith(
      fetch(pedido)
        .then((resposta) => {
          const copia = resposta.clone();
          caches.open(VERSAO).then((cache) => cache.put(pedido, copia));
          return resposta;
        })
        .catch(() => caches.match(pedido, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
    );
    return;
  }

  // Arquivos do app e fontes: mostra a cópia guardada na hora (rápido) e,
  // ao mesmo tempo, busca a versão nova para a próxima abertura.
  // Só as FONTES do Google: o Drive (www.googleapis.com) nunca pode vir de cópia guardada,
  // senão o app leria dados velhos e gravaria por cima dos novos.
  if (url.origin === location.origin || url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') {
    evento.respondWith(
      caches.match(pedido).then((guardado) => {
        const daInternet = fetch(pedido).then((resposta) => {
          if (resposta.ok) {
            const copia = resposta.clone();
            caches.open(VERSAO).then((cache) => cache.put(pedido, copia));
          }
          return resposta;
        }).catch(() => guardado);
        return guardado || daInternet;
      }),
    );
  }
  // Fotos das notícias: vêm direto dos sites das fontes, sem guardar cópia.
});

// ---------- Avisos no celular ----------
// O robô manda o aviso (ex.: "O destaque do dia chegou"); aqui ele aparece na tela.
self.addEventListener('push', (evento) => {
  let dados = {};
  try { dados = evento.data ? evento.data.json() : {}; } catch { dados = { corpo: evento.data?.text() }; }
  evento.waitUntil(self.registration.showNotification(dados.titulo || 'Onda', {
    body: dados.corpo || 'O destaque do dia chegou.',
    icon: 'assets/icones/icone-192.png',
    badge: 'assets/icones/favicon-32.png',
    tag: 'onda-destaque', // um aviso novo substitui o anterior, em vez de acumular
    data: { url: dados.url || './#hoje' },
  }));
});

// Tocar no aviso abre o Onda (ou traz para a frente, se já estiver aberto)
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || './#hoje', self.registration.scope).href;
  evento.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
    const aberta = janelas.find((j) => j.url.startsWith(self.registration.scope));
    if (aberta) { aberta.navigate(destino); return aberta.focus(); }
    return clients.openWindow(destino);
  }));
});
