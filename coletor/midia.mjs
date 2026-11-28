// =============================================================
// midia.mjs — Fotos e vídeos para o destaque, o destaque do caderno e o tema.
//
// Sem chave e sem IA (não gasta o limite do Groq):
//   - VÍDEOS: lê o feed público (RSS) de canais de notícia e divulgação
//     no YouTube (cada canal mostra os 15 vídeos mais recentes) e escolhe
//     o que tem mais palavras em comum com o assunto. O app mostra só a
//     capa do vídeo; o vídeo só carrega quando a pessoa toca no play.
//   - FOTOS: busca fotos livres no Wikimedia Commons sobre os nomes do
//     assunto (lugares, pessoas, organizações), com o autor e a licença.
//
// Guarda só os ENDEREÇOS (alguns KB por dia), nunca as fotos e os vídeos.
// Grava em "midia" dentro da última versão de:
//   data/analises/AAAA-MM-DD.json  (destaque.midia)
//   data/cadernos/AAAA-MM-DD.json  (midia)
//   data/temas/AAAA-MM-DD.json     (midia)
// =============================================================

import { readFile, writeFile, readdir } from 'node:fs/promises';

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao = null) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const NAVEGADOR = 'OndaRadar/1.0 (https://github.com/lucasyung2012-dev/Onda)';

// Canais (id do YouTube). "areas" diz para quais assuntos o canal serve.
const CANAIS = [
  ['UCthbIFAxbXTTQEC7EcQvP1Q', 'BBC News Brasil', ['geral', 'tema']],
  ['UCvdwhh_fDyWccR42-rReZLw', 'CNN Brasil', ['geral']],
  ['UC-6xqzMBF2CXTImn_a4aCVg', 'O Globo', ['geral']],
  ['UCVFbXI6Gu8U2f9Gjtxw4A-Q', 'UOL', ['geral']],
  ['UC376n347Ob5Lwzq2WGzF1AA', 'SBT News', ['geral']],
  ['UCoa-D_VfMkFrCYodrOC9-mA', 'Band Jornalismo', ['geral']],
  ['UCP391YRAjSOdM_bwievgaZA', 'Jovem Pan News', ['geral']],
  ['UCjOJvvYe6tyEHY21OD33h8A', 'TV Cultura', ['geral', 'tema']],
  ['UCrtOL8bJsh-csozGS2aV77Q', 'Estadão', ['geral']],
  ['UCmYuiV9wAR3i8p19Ygc7izg', 'Folha de S.Paulo', ['geral']],
  ['UCkJ8uPxz6UvoI6ihgQJZnww', 'DW Brasil', ['geral', 'tema']],
  ['UCuiLR4p6wQ3xLEm15pEn1Xw', 'Record News', ['geral']],
  ['UCknLrEdhRCp1aegoMqRaCZg', 'DW News', ['geral']],
  ['UCNye-wNBqNL5ZzHSJj3l8Bg', 'Al Jazeera English', ['geral']],
  ['UC16niRr50-MSBwiO3YDb3RA', 'BBC News', ['geral']],
  ['UChqUTb7kYRX8-EiaN3XFrSQ', 'Reuters', ['geral']],
  ['UC52X5wxOL_s5yw0dQk7NtgA', 'Associated Press', ['geral']],
  ['UCs-6sCz2LJm1PrWQN4ErsPw', 'TNT Sports Brasil', ['esporte']],
  ['UCw5-xj3AKqEizC7MvHaIPqA', 'ESPN Brasil', ['esporte']],
  ['UCLA_DiR1FfKNvjuUpBHmylQ', 'NASA', ['ciencia']],
  ['UCKHhA5hN2UohhFDfNXB_cvQ', 'Manual do Mundo', ['ciencia', 'tema']],
  ['UCn9Erjy00mpnWeLnRqhsA1g', 'Ciência Todo Dia', ['ciencia', 'tema']],
  ['UCsXVk37bltHxD1rDPwtNM8Q', 'Kurzgesagt', ['ciencia', 'tema']],
  ['UCdmGjywrxeOPfC7vDllmSgQ', 'TecMundo', ['tecnologia']],
  ['UC_bXJnsgwOqEPA_-6N6faKw', 'Canaltech', ['tecnologia']],
  ['UCfg4PAgKIurlvYJRhhukv_g', 'IGN Brasil', ['games', 'cinema']],
  ['UCBxISRSkepIEF4zo7CJtK3Q', 'PlayStation Brasil', ['games']],
  ['UCmEClzCBDx-vrt0GuSKBd9g', 'Jovem Nerd', ['games', 'cinema']],
  ['UClu474HMt895mVxZdlIHXEA', 'Nerdologia', ['tema', 'ciencia']],
  ['UCaSAM5kna2KyX-uVLSGr8PQ', 'Omelete', ['cinema']],
  ['UCucs1ej22g6huKteRqO8mRA', 'Rolling Stone Brasil', ['musica', 'cultura']],
  ['UCAuUUnT6oDeKwE6v1NGQxug', 'TED', ['tema']],
  ['UCLXo7UDZvByw2ixzpQCufnA', 'Vox', ['tema']],
];

// ---------- Palavras do assunto ----------
const VAZIAS = new Set('para pela pelo pelos pelas com sem sobre entre como mais menos apos após antes depois durante contra desde onde quando quem qual quais porque this that with from into over after before about their they have will would says said news video novo nova novos novas diz dizem afirma ano anos dia dias hoje ontem brasil'.split(' '));
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Nomes próprios e termos fortes de um texto (palavras com maiúscula no meio da frase, siglas). */
function nomesDe(texto) {
  const nomes = [];
  for (const m of String(texto || '').matchAll(/(?:^|[^\p{L}])([\p{Lu}][\p{L}'-]{2,}(?:\s+(?:de|da|do|dos|das|e)?\s*[\p{Lu}][\p{L}'-]{2,})*)/gu)) nomes.push(m[1].trim());
  return nomes;
}

/** Lista de palavras (sem acento) para comparar com os títulos dos vídeos. */
function palavrasChave(textos, extras = []) {
  const contagem = new Map();
  const somar = (p, peso) => { const k = semAcento(p); if (k.length >= 3 && !VAZIAS.has(k)) contagem.set(k, (contagem.get(k) || 0) + peso); };
  for (const p of extras) for (const w of semAcento(p).split(/[^a-z0-9]+/)) somar(w, 3);
  for (const t of textos) for (const nome of nomesDe(t)) for (const w of nome.split(/\s+/)) somar(w, 1);
  return [...contagem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k]) => k);
}

// ---------- Vídeos ----------
let cacheVideos = null;
async function videosDosCanais() {
  if (cacheVideos) return cacheVideos;
  const listas = await Promise.all(CANAIS.map(async ([id, nome, areas]) => {
    try {
      const xml = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(15000) }).then((r) => r.text());
      return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
        id: (e.match(/<yt:videoId>([^<]+)/) || [])[1],
        titulo: decodificar((e.match(/<title>([^<]*)/) || [])[1] || ''),
        descricao: decodificar((e.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || '').slice(0, 400),
        publicado: (e.match(/<published>([^<]+)/) || [])[1] || '',
        canal: nome,
        areas,
      })).filter((v) => v.id);
    } catch { return []; }
  }));
  cacheVideos = listas.flat();
  console.log(`  Vídeos lidos: ${cacheVideos.length} de ${CANAIS.length} canais`);
  return cacheVideos;
}
const decodificar = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/**
 * Os vídeos que mais combinam com as palavras: pelo menos 2 palavras em comum
 * (uma delas no título), de canais da área certa, publicados há no máximo
 * "dias" dias. Vídeos curtos (#shorts) ficam de fora.
 */
async function escolherVideos(palavras, areas, { dias = 3, quantos = 2 } = {}) {
  if (!palavras.length) return [];
  const limite = Date.now() - dias * 86400000;
  const candidatos = (await videosDosCanais()).filter((v) => v.areas.some((a) => areas.includes(a)) && Date.parse(v.publicado) >= limite && !/#shorts?/i.test(v.titulo + v.descricao));
  const textoDe = (v) => ({
    titulo: ` ${semAcento(v.titulo).replace(/[^a-z0-9]+/g, ' ')} `,
    desc: ` ${semAcento(v.descricao).replace(/[^a-z0-9]+/g, ' ')} `,
  });
  const textos = candidatos.map(textoDe);
  // Quantos vídeos usam cada palavra: "Putin" aparece em muitos; "submarino" em poucos.
  // Só vale o vídeo que tem pelo menos uma palavra RARA do assunto (29/11: senão,
  // um vídeo sobre Trump e Putin passaria por um sobre o submarino russo).
  const frequencia = new Map(palavras.map((p) => [p, textos.filter((t) => t.titulo.includes(` ${p} `) || t.desc.includes(` ${p} `)).length]));
  const pontuados = candidatos.map((v, i) => {
    const { titulo, desc } = textos[i];
    const noTitulo = palavras.filter((p) => titulo.includes(` ${p} `));
    const naDesc = palavras.filter((p) => !noTitulo.includes(p) && desc.includes(` ${p} `));
    const todas = [...noTitulo, ...naDesc];
    const rara = todas.some((p) => frequencia.get(p) <= 3);
    const pontos = noTitulo.reduce((s, p) => s + 2 / frequencia.get(p), 0) + naDesc.reduce((s, p) => s + 1 / frequencia.get(p), 0);
    return { v, pontos, distintas: todas.length, noTitulo: noTitulo.length, rara };
  }).filter((x) => x.distintas >= 2 && x.noTitulo >= 1 && x.rara)
    .sort((a, b) => b.pontos - a.pontos || b.v.publicado.localeCompare(a.v.publicado));
  return pontuados.slice(0, quantos).map(({ v }) => ({ id: v.id, titulo: v.titulo, canal: v.canal, publicado: v.publicado }));
}

// ---------- Fotos (Wikimedia Commons) ----------
const limparHtml = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
async function fotosCommons(termos, quantas = 6) {
  const fotos = [];
  const vistas = new Set();
  for (const termo of termos.slice(0, 4)) {
    if (fotos.length >= quantas) break;
    try {
      const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(`${termo} filetype:bitmap`)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1000`;
      const r = await fetch(url, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(20000) }).then((x) => x.json());
      const paginas = Object.values(r?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
      for (const p of paginas) {
        const ii = p.imageinfo?.[0];
        if (!ii || vistas.has(p.title)) continue;
        if (!/jpeg|png/.test(ii.mime || '') || (ii.width || 0) < 700 || (ii.height || 0) < 400) continue;
        if (/logo|flag|bandeira|coat of arms|bras[aã]o|icon|signature|assinatura|diagram|chart|map of|mapa de/i.test(p.title)) continue;
        const meta = ii.extmetadata || {};
        vistas.add(p.title);
        fotos.push({
          url: ii.thumburl || ii.url,
          credito: [limparHtml(meta.Artist?.value).slice(0, 80), limparHtml(meta.LicenseShortName?.value)].filter(Boolean).join(' · ') || 'Wikimedia Commons',
          legenda: limparHtml(meta.ImageDescription?.value).slice(0, 160),
          link: ii.descriptionurl,
        });
        if (fotos.length >= quantas) break;
      }
    } catch (erro) { console.log(`  Commons (${termo}): ${erro.message}`); }
  }
  return fotos;
}

// ---------- Programa principal ----------
async function maisRecente(pasta) {
  const nomes = (await readdir(arquivo(`${pasta}/`)).catch(() => [])).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  if (!nomes.length) return null;
  const caminho = `${pasta}/${nomes.at(-1)}`;
  return { caminho, dia: await lerJson(caminho) };
}
const salvar = (caminho, dados) => writeFile(arquivo(caminho), JSON.stringify(dados) + '\n', 'utf8');
const ultima = (dia) => (dia?.versoes ? dia.versoes.at(-1) : dia);

async function principal() {
  // 1. Destaque de geopolítica
  const analise = await maisRecente('data/analises');
  const a = ultima(analise?.dia);
  if (a?.status === 'ok' && a.destaque) {
    const d = a.destaque;
    const textos = [d.titulo, d.lugar, d.fatosRapidos?.quem, d.fatosRapidos?.onde, ...(d.fontesUsadas || []).map((f) => f.titulo)];
    const palavras = palavrasChave(textos, [d.lugar?.split(',')[0] || '', ...(d.fatosRapidos?.quem || '').split(',')]);
    const termosFoto = [d.lugar?.replace(/\(.*?\)/g, '').trim(), ...(d.fatosRapidos?.quem || '').split(',').map((x) => x.trim())].filter(Boolean);
    console.log(`Destaque: palavras ${palavras.join(', ')}`);
    d.midia = { videos: await escolherVideos(palavras, ['geral']), fotos: await fotosCommons(termosFoto, 6), em: new Date().toISOString() };
    console.log(`  ${d.midia.videos.length} vídeo(s), ${d.midia.fotos.length} foto(s)`);
    await salvar(analise.caminho, analise.dia);
  }

  // 2. Destaque do caderno
  const caderno = await maisRecente('data/cadernos');
  const c = ultima(caderno?.dia);
  if (c?.status === 'ok') {
    const textos = [c.titulo, c.fatosRapidos?.quem, c.fatosRapidos?.onde, ...(c.fontesUsadas || []).map((f) => f.titulo)];
    const palavras = palavrasChave(textos, c.palavras || []);
    console.log(`Caderno (${c.area}): palavras ${palavras.join(', ')}`);
    c.midia = { videos: await escolherVideos(palavras, [c.area, 'geral']), fotos: await fotosCommons([...(c.palavras || []), c.fatosRapidos?.onde].filter(Boolean), 4), em: new Date().toISOString() };
    console.log(`  ${c.midia.videos.length} vídeo(s), ${c.midia.fotos.length} foto(s)`);
    await salvar(caderno.caminho, caderno.dia);
  }

  // 3. Tema do dia (assunto de fundo: vídeos de até 1 ano e mais fotos)
  const tema = await maisRecente('data/temas');
  const t = ultima(tema?.dia);
  if (t?.status === 'ok') {
    const indice = await lerJson('data/app/temas.json', { temas: [] });
    const doIndice = indice.temas.find((x) => x.data === t.dataReferencia) || {};
    const nomesAtores = (t.atores || []).map((x) => x.nome);
    const palavras = palavrasChave([t.titulo, t.pergunta, ...nomesAtores], [...(doIndice.palavras || []), t.titulo]);
    console.log(`Tema: palavras ${palavras.join(', ')}`);
    const caixa = doIndice.caixa || t.caixa || 'geopolitica';
    t.midia = {
      videos: await escolherVideos(palavras, ['tema', caixa, 'geral'], { dias: 365 }),
      fotos: await fotosCommons([t.titulo.split(/[:–-]/)[0].trim(), ...(doIndice.palavras || []).slice(0, 2), ...nomesAtores.slice(0, 2)], 8),
      em: new Date().toISOString(),
    };
    console.log(`  ${t.midia.videos.length} vídeo(s), ${t.midia.fotos.length} foto(s)`);
    await salvar(tema.caminho, tema.dia);
  }
}

principal().catch((erro) => {
  console.error('Fotos e vídeos falharam:', erro.message);
  process.exit(1);
});
