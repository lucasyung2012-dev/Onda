// TESTE RÁPIDO: diz em menos de um minuto se algo quebrou. Não usa IA, senha nem internet.
//   npm test                 confere tudo
//   npm test -- fotos PASTA  confere e guarda uma foto de cada tela em PASTA
//   npm run ver              abre o app com a edição inventada em http://localhost:4173
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ARQUIVOS, HORA } from './edicao.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const [modo, pasta] = process.argv.slice(2);
const erros = [];
const confere = (nome, ok, detalhe = '') => { if (!ok) erros.push(`${nome}${detalhe ? `: ${detalhe}` : ''}`); };

// O app de verdade, com os dados inventados no lugar dos trancados
const TIPOS = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const servidor = createServer(async (pedido, resposta) => {
  const caminho = normalize(decodeURIComponent(pedido.url.split('?')[0])).replace(/^\/+/, '') || 'index.html';
  const inventado = ARQUIVOS[caminho];
  const corpo = inventado ? JSON.stringify(inventado) : /^data\/(?!fontes\.json$)|^\.|\.\./.test(caminho) ? null : await readFile(join(RAIZ, caminho)).catch(() => null);
  resposta.writeHead(corpo === null ? 404 : 200, { 'Content-Type': TIPOS[extname(caminho)] || 'application/octet-stream' });
  resposta.end(corpo ?? '');
});
await new Promise((pronto) => servidor.listen(modo === 'ver' ? 4173 : 0, '127.0.0.1', pronto));
const endereco = `http://localhost:${servidor.address().port}/`;

if (modo === 'ver') console.log(`Onda com a edição inventada: ${endereco}  (Ctrl+C para parar)`);
else {
  await Promise.all([codigo(), regras(), telas()]).catch((erro) => erros.push(erro.message));
  servidor.close();
  console.log(erros.length ? `QUEBROU (${erros.length}):\n  - ${erros.join('\n  - ')}` : 'Tudo certo: código, regras do robô e telas.');
  process.exit(erros.length ? 1 : 0);
}

/** Todo arquivo de código abre sem erro, e tudo que o sw.js guarda existe. */
async function codigo() {
  const rodar = promisify(execFile);
  const lista = [];
  for (const p of ['js', 'coletor', 'worker']) for (const f of await readdir(join(RAIZ, p))) if (/\.m?js$/.test(f)) lista.push(join(p, f));
  await Promise.all(lista.map((f) => rodar(process.execPath, ['--check', join(RAIZ, f)]).catch((e) => confere(f, false, e.stderr.split('\n').slice(0, 5).join(' ')))));
  const sw = await readFile(join(RAIZ, 'sw.js'), 'utf8');
  for (const [, f] of sw.matchAll(/^\s+'((?:js|css|assets)\/[^']+)',/gm)) confere('sw.js lista um arquivo que não existe', await stat(join(RAIZ, f)).catch(() => null), f);
  for (const f of await readdir(join(RAIZ, 'js'))) confere('arquivo fora da lista do sw.js (não abre sem internet)', sw.includes(`js/${f}`), `js/${f}`);
}

/** As regras sem IA do robô: caderno certo, propaganda fora e cadeado. */
async function regras() {
  const { cadernoCerto } = await import('../coletor/caderno.mjs');
  const caso = (area, titulo, link, esperado) => { const r = cadernoCerto(area, titulo, [{ link, resumo: '' }]).area; confere('caderno errado', r === esperado, `"${titulo}" foi para ${r}, devia ir para ${esperado}`); };
  caso('economia', 'Banco Central mantém juros', 'https://exemplo.com.br/x/', 'economia');
  caso('economia', 'EUA e China estendem trégua comercial', 'https://exemplo.com.br/politica/x/', 'economia');
  caso('economia', 'Quina: confira o resultado do concurso', 'https://exemplo.com.br/x/', 'fora');
  caso('economia', 'Partido escolhe candidato', 'https://exemplo.com.br/politica/x/', 'brasil');
  caso('tecnologia', 'Celular cai de preço em até 12x sem juros', 'https://exemplo.com.br/x/', 'fora');
  caso('tecnologia', 'Montadora derruba preços de carro elétrico', 'https://exemplo.com.br/x/', 'tecnologia');
  caso('brasil', 'Empresa lança foguete', 'https://www.poder360.com.br/poder-tech/x/', 'ciencia');
  caso('brasil', 'Bolsa cai no fim do dia', 'https://www.poder360.com.br/poder-economia/x/', 'economia');
  caso('brasil', 'Lula recebe presidente francês', 'https://www.poder360.com.br/poder-internacional/x/', 'brasil');
  caso('tecnologia', 'Console sai do ar', 'https://canaltech.com.br/games/x/', 'games');
  caso('cultura', 'Museu abre mostra', 'https://www.estadao.com.br/cultura/artes/x/', 'cultura');
  const { chavesDaSenha, trancar, destrancar } = await import('../coletor/cofre.mjs');
  const chaves = chavesDaSenha('senha de teste');
  const texto = Buffer.from('segredo de teste');
  const trancado = trancar(texto, chaves, 'x');
  confere('o cadeado não trancou', !trancado.includes(texto));
  confere('o cadeado não abriu de volta', destrancar(trancado, chaves).equals(texto));
}

/** Abre as telas principais no celular, na tela pequena com letra grande e no iPad. */
async function telas() {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { throw new Error('telas NÃO conferidas: falta o Playwright nesta máquina'); }
  if (modo === 'fotos') await mkdir(pasta, { recursive: true });
  const navegador = await chromium.launch();
  const ROTAS = ['hoje', 'analise', 'destaque', 'tema/2026-01-15', 'desafio', 'area/economia', 'historia/h1', 'globo', 'edicoes', 'edicao/2026-01-14', 'temas', 'explorar', 'indicadores', 'meu', 'config'];
  const APARELHOS = [['celular', 390, 844, { aparencia: 'escuro' }], ['pequeno', 320, 640, { aparencia: 'claro', letra: 'gg' }], ['ipad', 820, 1180, { aparencia: 'claro' }]];
  await Promise.all(APARELHOS.map(async ([nome, width, height, config]) => {
    const contexto = await navegador.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: modo === 'fotos' ? 2 : 1 });
    await contexto.addInitScript((c) => localStorage.setItem('onda-config', c), JSON.stringify(config));
    await contexto.route((url) => !url.href.startsWith(endereco), (r) => (r.request().resourceType() === 'image' ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#7a8"/></svg>' }) : r.abort()));
    const p = await contexto.newPage();
    p.setDefaultTimeout(8000);
    await p.clock.setFixedTime(new Date(HORA));
    let rota = '';
    p.on('pageerror', (e) => confere(`${nome} #${rota}`, false, e.message));
    for (rota of ROTAS) {
      if (rota === ROTAS[0]) { await p.goto(`${endereco}#${rota}`); await p.waitForSelector('#conteudo .tela'); }
      else await p.evaluate((r) => { location.hash = r; }, rota);
      await p.waitForTimeout(350);
      const v = await p.evaluate(() => ({ texto: document.querySelector('#conteudo').innerText.trim(), sobra: document.documentElement.scrollWidth - innerWidth }));
      confere(`${nome} #${rota}`, v.texto.length > 60, `tela quase vazia ("${v.texto.slice(0, 60)}")`);
      confere(`${nome} #${rota}`, !/undefined|\[object Object\]|NaN/.test(v.texto), 'aparece "undefined", "NaN" ou "[object Object]"');
      confere(`${nome} #${rota}`, v.sobra <= 0, `passa ${v.sobra}px da largura da tela`);
      if (modo === 'fotos') await p.screenshot({ path: join(pasta, `${nome}-${rota.replaceAll('/', '-')}.png`), fullPage: true });
    }
    // O caminho principal: os 12 cadernos, responder o desafio no Início e voltar ao mesmo lugar
    rota = 'hoje';
    await p.evaluate(() => { location.hash = 'hoje'; });
    await p.waitForSelector('.parte-desafio');
    confere(`${nome}: cadernos no Início`, await p.locator('.mosaico-peca').count() === 12);
    await p.locator('.jogo [data-desafio-op="0"]').click();
    confere(`${nome}: resposta do desafio`, /Acertou/.test(await p.locator('.jogo .desafio-explica').innerText()));
    const link = p.locator('a.mosaico-peca[href="#area/economia"]');
    await link.scrollIntoViewIfNeeded();
    await p.waitForTimeout(200);
    const antes = await p.evaluate(() => scrollY);
    await link.click();
    await p.waitForFunction(() => location.hash === '#area/economia' && scrollY === 0);
    await p.goBack();
    await p.waitForTimeout(500);
    confere(`${nome}: "voltar" perde o lugar`, antes > 0 && Math.abs(await p.evaluate(() => scrollY) - antes) < 8);
    await contexto.close();
  }));
  await navegador.close();
}
