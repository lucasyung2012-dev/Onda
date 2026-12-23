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
const VAZIAS = new Set('para pela pelo pelos pelas com sem sobre entre como mais menos apos após antes depois durante contra desde onde quando quem qual quais porque this that with from into over after before about their they have will would says said news video novo nova novos novas diz dizem afirma ano anos dia dias hoje ontem brasil and the for are was not but its our you all has had how why what new out still than then them also just like only very much your here there were been being'.split(' '));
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
async function escolherVideos(palavras, areas, { dias = 3, quantos = 2, nucleo = [] } = {}) {
  palavras = [...new Set([...palavras, ...nucleo])];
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
    // Só palavras de 4+ letras contam (29/11: "and" + "services" trouxeram um vídeo sobre pensões no Reino Unido)
    const noTitulo = palavras.filter((p) => p.length >= 4 && titulo.includes(` ${p} `));
    const naDesc = palavras.filter((p) => !noTitulo.includes(p) && desc.includes(` ${p} `));
    const todas = [...noTitulo, ...naDesc];
    // 29/11, 2ª versão: a palavra rara precisa estar no TÍTULO do vídeo e ser do NÚCLEO
    // do assunto (ex.: "submarino", "Sevmash"), não um nome que aparece em tudo ("Putin").
    const rara = noTitulo.some((p) => frequencia.get(p) <= 2 && (!nucleo.length || nucleo.includes(p)));
    const pontos = noTitulo.reduce((s, p) => s + 2 / frequencia.get(p), 0) + naDesc.reduce((s, p) => s + 1 / frequencia.get(p), 0);
    return { v, pontos, distintas: todas.length, noTitulo: noTitulo.length, rara };
  }).filter((x) => x.noTitulo >= 2 && x.rara) // 2 palavras do assunto no TÍTULO (29/11: "nuclear" sozinho trouxe a usina de Zaporizhzhia)
    .sort((a, b) => b.pontos - a.pontos || b.v.publicado.localeCompare(a.v.publicado));
  return pontuados.slice(0, quantos).map(({ v }) => ({ id: v.id, titulo: v.titulo, canal: v.canal, publicado: v.publicado }));
}

/**
 * O NÚCLEO do assunto: as palavras de conteúdo (não só nomes) dos títulos,
 * em português e inglês (ex.: "submarino", "submarine", "sevmash"). Sem as
 * palavras que aparecem em quase toda notícia.
 */
const COMUNS = new Set('presidente president governo government ministro minister novo nova russo russa russia russian ucrania ukraine estados unidos united states americano american chines chinese china mundo world pais country forcas forces says said diz afirma anuncia announces'.split(' '));
function nucleoDe(textos) {
  const contagem = new Map();
  for (const t of textos) for (const w of semAcento(t).split(/[^a-z0-9]+/)) {
    if (w.length >= 5 && !VAZIAS.has(w) && !COMUNS.has(w)) contagem.set(w, (contagem.get(w) || 0) + 1);
  }
  return [...contagem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => k);
}

// ---------- Busca no YouTube (só para o tema) ----------
// Os feeds dos canais só mostram os 15 vídeos mais recentes; para o tema serve
// qualquer vídeo bom sobre o assunto, de qualquer época. Usa a busca oficial do
// YouTube (chave gratuita YOUTUBE_API_KEY nos Secrets): cada busca gasta 100 dos
// 10.000 pontos grátis por dia. Sem a chave, este passo é pulado.
const CONFIAVEIS = /bbc|cultura|nerdologia|manual do mundo|ci[eê]ncia todo dia|kurzgesagt|politize|brasil escola|dw|ted|vox|estad[aã]o|folha|nexo|g1|globo|cnn|band|uol|senado|c[aâ]mara|ag[eê]ncia brasil|tv brasil|futura|sebrae|nunca vi 1 cientista|meteoro|atila|pirula|historiar|parab[oó]lica|mundo sem fim/i;
// Caça-clique fica de fora (teste de 29/11: "URGENTE: NOVA REFORMA TRIBUTÁRIA | VOCÊ VAI PAGAR MAIS IMPOSTO?")
const CACA_CLIQUE = /urgente|bomba|chocante|ningu[eé]m te conta|voc[eê] n[aã]o vai acreditar|acabou|exposed|pol[eê]mica|!!|\?\?/i;
const gritando = (t) => { const letras = t.replace(/[^A-Za-zÀ-ÿ]/g, ''); return letras.length > 15 && letras.replace(/[^A-ZÀ-Þ]/g, '').length / letras.length > 0.6; };
// Título que promete EXPLICAR vale mais que título de opinião ou de notícia quente
const DIDATICO = /entenda|explica|como funciona|o que [eé]|para leigos|resumo|em \d+ minutos|guia|aula|hist[oó]ria d/i;
let ultimaBusca = null; // o resultado da última busca (para o teste do YouTube)
// Título em inglês num app em português: perde ponto (teste de 29/11: "How Geopolitical Conflict Impacts...")
const EM_INGLES = /\b(the|how|what|why|and|of|explained|impacts?)\b/i;
const notaVideo = (v) => {
  const doisAnos = Date.now() - 2 * 365 * 864e5;
  return (CONFIAVEIS.test(v.canal) ? 3 : 0) + (DIDATICO.test(v.titulo) ? 2 : 0) + (Date.parse(v.publicado) > doisAnos ? 1 : 0) - (EM_INGLES.test(v.titulo) ? 2 : 0);
};

/**
 * Busca no YouTube e, se nenhum vídeo BOM aparecer (confiável ou didático, nota 2+),
 * tenta uma segunda vez com "entenda" + a primeira parte do tema (teste de 29/11:
 * "Bolsas de Valores e Geopolítica" só achou opinião política). Custa 100 pontos
 * da cota por busca (10.000 por dia).
 */
async function buscarNoYouTube(consulta, nucleo, quantos = 2) {
  const primeira = await buscarUmaVez(consulta, nucleo);
  if (!primeira) return [];
  let todos = primeira.lista;
  const diag = { ...ultimaBusca };
  if (todos.filter((v) => notaVideo(v) >= 2).length < quantos) {
    const parte = consulta.replace(/\s+explicado$/i, '').split(/\s+e\s+|:|\s+-\s+/)[0].trim();
    const segunda = await buscarUmaVez(`entenda ${parte}`, nucleo);
    if (segunda) {
      todos = [...todos, ...segunda.lista.filter((v) => !todos.some((x) => x.id === v.id))];
      diag.segundaBusca = { ...ultimaBusca };
    }
  }
  ultimaBusca = diag;
  return todos.map((v, i) => ({ v, n: notaVideo(v), i })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.v).slice(0, quantos);
}

async function buscarUmaVez(consulta, nucleo) {
  const chave = process.env.YOUTUBE_API_KEY;
  if (!chave || !consulta) return null;
  try {
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=25&videoEmbeddable=true&safeSearch=strict&relevanceLanguage=pt&regionCode=BR&videoDuration=medium&q=${encodeURIComponent(consulta)}&key=${chave}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).then((x) => x.json());
    if (r.error) { console.log(`  YouTube: ${r.error.message}`); ultimaBusca = { consulta, erro: r.error.message }; return null; }
    const itens = (r.items || []).map((i) => ({
      id: i.id?.videoId,
      titulo: decodificar(i.snippet?.title || ''),
      canal: decodificar(i.snippet?.channelTitle || ''),
      publicado: i.snippet?.publishedAt || '',
    })).filter((v) => v.id && !/#shorts?/i.test(v.titulo));
    // O título precisa falar do tema (pelo menos uma palavra do núcleo); canais confiáveis primeiro
    const doTema = itens.filter((v) => { const t = ` ${semAcento(v.titulo).replace(/[^a-z0-9]+/g, ' ')} `; return nucleo.some((p) => t.includes(` ${p}`)); });
    // A nota (canal confiável, título didático, recente, em português) é dada em buscarNoYouTube
    const lista = doTema.filter((v) => !CACA_CLIQUE.test(v.titulo) && !gritando(v.titulo));
    console.log(`  YouTube "${consulta}": ${itens.length} achados, ${doTema.length} do tema`);
    ultimaBusca = { consulta, achados: itens.length, doTema: doTema.length };
    return { lista };
  } catch (erro) { console.log(`  YouTube: ${erro.message}`); ultimaBusca = { consulta, erro: erro.message }; return null; }
}

// ---------- Fotos (Wikimedia Commons) ----------
const limparHtml = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
// Fotos que não ajudam a entender a notícia (29/11: saíram resultado de eleição e reunião repetida)
const FORA = /logo|flag|bandeira|coat of arms|bras[aã]o|icon|signature|assinatura|diagram|chart|map of|mapa de|election|elei[cç]|council of deputies|result|meeting|reuni[aã]o|seal of|selo d|s[ií]tio ou edif[ií]cio|classificado no/i;
// A mesma foto vem com nomes diferentes na Wikipedia em português ("Ficheiro:") e em inglês ("File:")
const chaveFoto = (titulo, legenda) => semAcento(legenda || titulo.replace(/^[^:]+:/, '')).replace(/[^a-z]+/g, ' ').trim().slice(0, 60);
const nomeArquivo = (titulo) => semAcento(titulo.replace(/^[^:]+:/, ''));

/** Transforma as páginas de imagem da API (Commons ou Wikipedia) em fotos boas, sem repetir. */
function fotosDasPaginas(paginas, fotos, vistas, quantas) {
  for (const p of paginas) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    if (!/jpeg|png/.test(ii.mime || '') || (ii.width || 0) < 700 || (ii.height || 0) < 400) continue;
    const meta = ii.extmetadata || {};
    const inteira = decodificar(limparHtml(meta.ImageDescription?.value)).replace(/^\s*(?:Title|T[ií]tulo|English|Description)\s*:\s*/i, '');
    const legenda = inteira.length <= 160 ? inteira : `${inteira.slice(0, 157).replace(/\s+\S*$/, '')}…`; // corta em palavra inteira
    if (FORA.test(p.title) || FORA.test(legenda)) continue;
    const chave = chaveFoto(p.title, legenda);
    const arquivoFoto = nomeArquivo(p.title);
    if (vistas.has(chave) || vistas.has(arquivoFoto)) continue; // mesma foto (ou a mesma série) não entra duas vezes
    vistas.add(chave); vistas.add(arquivoFoto);
    fotos.push({
      url: ii.thumburl || ii.url,
      ano: Number((String(meta.DateTimeOriginal?.value || '').match(/\b(1[89]|20)\d{2}\b/) || [])[0]) || 0,
      credito: [decodificar(limparHtml(meta.Artist?.value)).slice(0, 80), limparHtml(meta.LicenseShortName?.value)].filter(Boolean).join(' · ') || 'Wikimedia Commons',
      legenda,
      link: ii.descriptionurl,
    });
    if (fotos.length >= quantas) break;
  }
}

/**
 * A foto precisa falar do termo buscado: pelo menos uma palavra dele (4+ letras)
 * no nome do arquivo ou na legenda; duas, se o termo tiver mais de uma (23/12:
 * "Tribunal de San Isidro" trouxe a prefeitura de San Isidro nas Filipinas). 29/11: a busca por "Irã" trouxe o
 * apresentador Ira Flatow; "Estados Unidos", um lago no Alasca.
 */
function falaDoTermo(foto, termo) {
  // Legenda em outra escrita (chinês, russo, árabe…) quase sempre é de outro país (29/11: protesto em Taiwan na Reforma Tributária)
  if (/[Ѐ-ӿ؀-ۿ֐-׿฀-๿぀-ヿ㐀-鿿가-힯]/.test(foto.legenda || '')) return false;
  const texto = ` ${semAcento(`${foto.link} ${foto.legenda}`).replace(/[^a-z0-9]+/g, ' ')} `;
  const palavras = [...new Set(semAcento(termo).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !VAZIAS.has(w)))];
  return palavras.length > 0 && palavras.filter((w) => texto.includes(` ${w}`)).length >= Math.min(2, palavras.length);
}

/** A foto principal de uma matéria: a do link compartilhado (og:image ou twitter:image). */
async function fotoDaMateria(link) {
  try {
    const r = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OndaRadar/1.0)' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (!r.ok) return '';
    const html = (await r.text()).slice(0, 300000);
    const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i);
    const url = tag && (tag[0].match(/content=["']([^"']+)/i) || [])[1];
    return url && /^https?:\/\//.test(url) ? url.replace(/&amp;/g, '&') : '';
  } catch { return ''; }
}

/** Fotos das próprias matérias (as mais ligadas à notícia), com o crédito do veículo. */
async function fotosDasMaterias(fontes, quantas = 4, ja = []) {
  const fotos = [];
  for (const f of (fontes || []).slice(0, 8)) {
    if (fotos.length >= quantas) break;
    const url = f.link ? await fotoDaMateria(f.link) : '';
    // Fotos genéricas do site (logo, avatar) ficam de fora
    if (!url || /logo|avatar|default|placeholder|share-?image|og-?image\.(png|jpg)/i.test(url)) continue;
    if (ja.includes(url) || fotos.some((x) => x.url === url)) continue;
    fotos.push({ url, credito: f.fonte, legenda: f.titulo || '', link: f.link });
  }
  return fotos;
}

/** Lugar sozinho não serve de busca: há "San Isidro" em dez países. Vai junto com o país. */
const semLugarSolto = (termos, lugar) => {
  const [cidade, ...resto] = String(lugar || '').replace(/\(.*?\)/g, '').split(',').map((x) => x.trim());
  const pais = resto.at(-1) || '';
  const doLugar = new Set(semAcento(lugar).split(/[^a-z0-9]+/));
  return termos.filter(Boolean).flatMap((t) => {
    const soLugar = semAcento(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 3).every((w) => doLugar.has(w));
    return !soLugar ? [t] : cidade && pais ? [`${cidade} ${pais}`] : [];
  });
};

async function fotosCommons(termos, quantas = 6, { desde = 0 } = {}) {
  const fotos = [];
  const vistas = new Set();
  for (const termo of termos.filter(Boolean).slice(0, 5)) {
    if (fotos.length >= quantas) break;
    try {
      const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=${encodeURIComponent(`${termo} filetype:bitmap`)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1000`;
      const r = await fetch(url, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(20000) }).then((x) => x.json());
      // No máximo 2 fotos por busca, para variar o assunto
      const achadas = [];
      fotosDasPaginas(Object.values(r?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0)), achadas, vistas, 10);
      fotos.push(...achadas.filter((f) => falaDoTermo(f, termo) && (!desde || f.ano >= desde)).slice(0, Math.min(2, quantas - fotos.length)));
    } catch (erro) { console.log(`  Commons (${termo}): ${erro.message}`); }
  }
  return fotos;
}

/** Fotos dos próprios artigos da Wikipedia que a aula usou (são as mais ligadas ao tema). */
async function fotosDosArtigos(fontes, quantas = 8) {
  const fotos = [];
  const vistas = new Set();
  const artigos = (fontes || []).filter((f) => /wikipedia\.org\/wiki\//.test(f.link || '')).slice(0, 4);
  for (const a of artigos) {
    if (fotos.length >= quantas) break;
    try {
      const u = new URL(a.link);
      const titulo = decodeURIComponent(u.pathname.split('/wiki/')[1] || '');
      const api = `${u.origin}/w/api.php?action=query&format=json&generator=images&gimlimit=40&titles=${encodeURIComponent(titulo)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1000`;
      const r = await fetch(api, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(20000) }).then((x) => x.json());
      const antes = fotos.length;
      fotosDasPaginas(Object.values(r?.query?.pages || {}), fotos, vistas, Math.min(quantas, antes + 3));
    } catch (erro) { console.log(`  Fotos do artigo (${a.titulo}): ${erro.message}`); }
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
  // Teste do YouTube (botão "testar o YouTube"): busca o vídeo dos últimos temas, mesmo
  // que os feeds já tenham, e grava o resultado num arquivo público, sem mexer em nada
  // do app. Só nomes e endereços de vídeo; a chave nunca entra no arquivo.
  if (process.env.TESTAR_YOUTUBE === 'sim') {
    const { temas = [] } = await lerJson('data/app/temas.json', { temas: [] });
    const titulos = [...new Set(temas.map((x) => x.titulo).filter(Boolean))].slice(0, 3);
    const resultado = { em: new Date().toISOString(), temChave: Boolean(process.env.YOUTUBE_API_KEY), buscas: [] };
    for (const titulo of titulos) {
      ultimaBusca = null;
      const nucleo = nucleoDe([titulo]).length ? nucleoDe([titulo]) : semAcento(titulo).split(/[^a-z0-9]+/).filter((p) => p.length >= 5);
      const videos = await buscarNoYouTube(`${titulo} explicado`, nucleo);
      resultado.buscas.push({ tema: titulo, ...(ultimaBusca || {}), videos: videos.map((v) => ({ ...v, link: `https://www.youtube.com/watch?v=${v.id}` })) });
    }
    await salvar('data/teste-youtube.json', resultado);
    console.log(JSON.stringify(resultado, null, 2));
    return;
  }
  // 1. Destaque de geopolítica
  const analise = await maisRecente('data/analises');
  const a = ultima(analise?.dia);
  if (a?.status === 'ok' && a.destaque) {
    const d = a.destaque;
    const textos = [d.titulo, d.lugar, d.fatosRapidos?.quem, d.fatosRapidos?.onde, ...(d.fontesUsadas || []).map((f) => f.titulo)];
    const palavras = palavrasChave(textos, [d.lugar?.split(',')[0] || '', ...(d.fatosRapidos?.quem || '').split(',')]);
    const nucleo = nucleoDe([d.titulo, ...(d.fontesUsadas || []).map((f) => f.titulo)]);
    // Fotos: primeiro "lugar + o assunto" (ex.: "Severodvinsk submarine"), depois as pessoas
    const cidade = (d.lugar || '').replace(/\(.*?\)/g, '').split(',')[0].trim();
    const nomes = semAcento(`${cidade} ${d.fatosRapidos?.quem || ''}`);
    // O assunto (as 2 palavras principais que não são nome de pessoa ou lugar), ex.: "nuclear submarine"
    const assuntoEn = nucleo.filter((w) => /^[a-z]{5,}$/.test(w) && !nomes.includes(w)).slice(0, 2).join(' ');
    // Pessoas citadas (ex.: "Elon Musk"); países soltos ficam de fora (29/11: "Estados Unidos" trouxe um lago no Alasca)
    const pessoas = (d.quemDisse || []).filter((q) => !/m[ií]dia|jornal|ag[eê]ncia|governo|minist/i.test(`${q.cargo} ${q.quem}`)).map((q) => q.quem);
    const termosFoto = [cidade && assuntoEn ? `${cidade} ${assuntoEn}` : '', assuntoEn, ...pessoas, cidade];
    console.log(`Destaque: palavras ${palavras.join(', ')} | núcleo ${nucleo.join(', ')}`);
    d.midia = { videos: await escolherVideos(palavras, ['geral'], { nucleo }), fotos: [], em: new Date().toISOString() };
    // Fotos: primeiro as das próprias matérias (são da notícia de hoje), depois o Commons
    const dasMaterias = await fotosDasMaterias(d.fontesUsadas, 4, [d.imagem]);
    d.midia.fotos = [...dasMaterias, ...(await fotosCommons(semLugarSolto(termosFoto, d.lugar), 6 - dasMaterias.length, { desde: new Date().getFullYear() - 10 }))];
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
    const nucleo = nucleoDe([c.titulo, ...(c.fontesUsadas || []).map((f) => f.titulo)]);
    // Fotos: primeiro os nomes completos (ex.: "Centro de Lançamento de Alcântara"), depois
    // "lugar + assunto"; nomes soltos e ambíguos por último (29/11: "Alcântara" trouxe uma ponte na Espanha)
    const ondeC = (c.fatosRapidos?.onde || '').split(',')[0].trim();
    const assuntoC = nucleo.filter((w) => /^[a-z]{5,}$/.test(w) && !semAcento(ondeC).includes(w)).slice(0, 2).join(' ');
    const compostos = (c.palavras || []).filter((p) => p.trim().includes(' '));
    const termosC = [...compostos, ondeC && assuntoC ? `${ondeC} ${assuntoC}` : '', assuntoC, ...(c.palavras || []).filter((p) => !compostos.includes(p))];
    c.midia = { videos: await escolherVideos(palavras, [c.area, 'geral'], { nucleo }), fotos: await fotosCommons(semLugarSolto(termosC, c.lugar || c.fatosRapidos?.onde), Math.max(0, 5 - (c.fotos || []).length), { desde: new Date().getFullYear() - 10 }), em: new Date().toISOString() };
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
      videos: await escolherVideos(palavras, ['tema', caixa, 'geral'], { dias: 365, nucleo: nucleoDe([t.titulo, ...(doIndice.palavras || [])]) }),
      // Fotos dos artigos da Wikipedia que a aula usou (29/11: a busca solta trazia
      // a Casa Branca e uma reunião repetida para um tema sobre IA)
      fotos: await fotosDosArtigos(t.fontes, 8),
      em: new Date().toISOString(),
    };
    // Nenhum vídeo nos feeds? Busca no YouTube um vídeo que explique o tema (de qualquer época)
    if (!t.midia.videos.length) {
      const nucleoT = nucleoDe([t.titulo]).length ? nucleoDe([t.titulo]) : palavras.filter((p) => p.length >= 5).slice(0, 4);
      t.midia.videos = await buscarNoYouTube(`${t.titulo} explicado`, nucleoT);
    }
    // Artigo com poucas fotos? Completa com o Commons, só com fotos que falam do tema
    // (29/11: a reforma tributária só achou um retrato do presidente)
    if (t.midia.fotos.length < 4) {
      // Siglas soltas ficam de fora (29/11: "ICMS" trouxe um centro de matemática e um avião)
      const termos = [t.titulo, ...(doIndice.palavras || []).map((p) => p.replace(/\(.*?\)/g, '').trim()).filter((p) => !/^[A-Z0-9/.\s-]+$/.test(p))];
      const mais = await fotosCommons(termos, 8 - t.midia.fotos.length);
      t.midia.fotos.push(...mais.filter((f) => !t.midia.fotos.some((x) => x.url === f.url)));
    }
    console.log(`  ${t.midia.videos.length} vídeo(s), ${t.midia.fotos.length} foto(s)`);
    await salvar(tema.caminho, tema.dia);
  }
}

principal().catch((erro) => {
  console.error('Fotos e vídeos falharam:', erro.message);
  process.exit(1);
});
