// =============================================================
// destaque-caderno.mjs — O "Destaque do dia" da primeira página.
//
// Todo dia o Onda tem DOIS destaques:
//   - a Geopolítica do dia (coletor/analisar.mjs, o completo de sempre);
//   - o Destaque do dia, de um caderno diferente a cada dia, em RODÍZIO:
//     passa por todos os cadernos antes de repetir um (Brasil, Economia,
//     Esporte, Ciência, Tecnologia, Saúde, Educação, Música, Cultura,
//     Games, Cinema).
//
// Para não sobrecarregar a IA gratuita, este destaque é LEVE: um pedido
// só, num modelo menor do Groq (que tem limite próprio; o robô passa
// GROQ_MODELO=openai/gpt-oss-20b). A IA escolhe o acontecimento mais
// importante do caderno e escreve a explicação, usando só as matérias.
//
// Grava data/cadernos/AAAA-MM-DD.json (todas as versões do dia) e
// data/cadernos/indice.json (o rodízio). O app lê a última versão por
// data/app/destaque-caderno.json (montado por coletor/montar-app.mjs).
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';
import { revisarCaderno } from './revisor.mjs';

const FUSO = 'America/Sao_Paulo';
const RODIZIO = ['ciencia', 'esporte', 'economia', 'tecnologia', 'brasil', 'musica', 'saude', 'games', 'cultura', 'educacao', 'cinema'];
const NOMES = { brasil: 'Brasil', economia: 'Economia', esporte: 'Esporte', ciencia: 'Ciência', tecnologia: 'Tecnologia', saude: 'Saúde', educacao: 'Educação', musica: 'Música', cultura: 'Cultura', games: 'Games e internet', cinema: 'Cinema e séries' };

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
async function gravarJson(caminho, dados) {
  await mkdir(new URL('./', arquivo(caminho)), { recursive: true });
  await writeFile(arquivo(caminho), JSON.stringify(dados) + '\n', 'utf8');
}
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const inteiro = (i, max) => Number.isInteger(i) && i >= 0 && i < max;

const REGRAS = `Você é o editor do Onda, um jornal pessoal de um estudante brasileiro de São Paulo, curioso e jovem.
Regras: use SOMENTE as informações das matérias fornecidas; não invente fatos, números, datas, nomes ou citações. Separe fato de opinião. Não exagere o impacto no Brasil.
Atribuição: fato que vem da reportagem de UM veículo ("segundo o Washington Post", "fontes disseram ao jornal X") sai sempre atribuído, no título e no texto ("diz o X", "segundo o X"), nunca como fato comprovado. A situação de uma lei ou projeto (apresentado, aprovado, sancionado, em vigor) é exatamente a que as fontes dizem. Nunca acrescente competição, vaga, edição, ano ou evento futuro que as fontes não citem.
Pessoas: nome só de quem é público (autoridade, político, artista, atleta, empresa). Pessoa comum, parente de autoridade ou suspeito sem cargo público aparece sem nome ("o irmão do diretor", "um empresário").
Estilo: português do Brasil, claro, direto e envolvente; frases curtas; explique termos difíceis. Responda apenas com JSON válido.`;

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

/** Próximo caderno do rodízio que ainda não saiu nesta volta e tem notícia boa hoje. */
function escolherCaderno(indice, porArea) {
  const usados = indice.usados || [];
  // A volta atual: os cadernos usados desde a última vez que o rodízio fechou
  const volta = new Set();
  for (const u of [...usados].reverse()) { if (volta.has(u.area) || volta.size >= RODIZIO.length) break; volta.add(u.area); }
  const faltam = RODIZIO.filter((a) => !volta.has(a));
  const ordem = [...(faltam.length ? faltam : RODIZIO), ...RODIZIO];
  return ordem.find((a) => (porArea[a] || []).length) || null;
}

async function principal() {
  if (!temIA()) { console.log('Sem chave de IA: destaque do caderno não feito.'); return; }
  const agora = new Date();
  const hoje = dataBrasilia(agora);
  const doDia = await lerJson(`data/cadernos/${hoje}.json`, { data: hoje, versoes: [] });
  if (doDia.versoes.length && process.env.REFAZER !== 'sim') { console.log(`Destaque do caderno de hoje já existe (${doDia.versoes.at(-1).area}).`); return; }

  const noticias = await lerJson('data/noticias/hoje.json', { fatos: [], noticias: [] });
  const porId = new Map(noticias.noticias.map((n) => [n.id, n]));
  // Candidatos de cada caderno: os mais cobertos (com pelo menos 2 fontes, se houver)
  const porArea = {};
  for (const f of noticias.fatos) {
    if (!f.area || f.area === 'geopolitica') continue;
    (porArea[f.area] ||= []).push(f);
  }
  for (const a of Object.keys(porArea)) {
    const fortes = porArea[a].filter((f) => f.fontes >= 2);
    porArea[a] = (fortes.length >= 2 ? fortes : porArea[a]).sort((x, y) => y.fontes - x.fontes).slice(0, 8);
  }

  const indice = await lerJson('data/cadernos/indice.json', { usados: [] });
  // Refazer mantém o MESMO caderno do dia (02/12: pediu para refazer o do Senado,
  // caderno Brasil, e o rodízio pulou para Música, porque Brasil já tinha saído).
  const doMesmo = process.env.REFAZER === 'sim' && doDia.versoes.at(-1)?.area;
  const area = doMesmo && (porArea[doMesmo] || []).length ? doMesmo : escolherCaderno(indice, porArea);
  if (!area) { console.log('Nenhum caderno tem notícias hoje.'); return; }
  const candidatos = porArea[area];
  console.log(`Destaque do caderno: ${NOMES[area]} (${candidatos.length} candidatos)`);

  // Cada candidato com as suas matérias (título e resumo), numeradas
  const materiasDe = (f) => f.noticias.map((id) => porId.get(id)).filter(Boolean).slice(0, 5);
  const texto = candidatos.map((f, i) => `[${i}] ${materiasDe(f).map((m) => `${m.fonteNome} (${m.pais}): ${m.titulo}. ${m.resumo || ''}`).join('\n    ')}`).join('\n\n');

  const { resposta, provedor, modelo } = await perguntarIA({
    sistema: REGRAS,
    maxTokens: 3500,
    usuario: `Caderno de ${NOMES[area]}. Acontecimentos das últimas 24 horas (cada um com as matérias de várias fontes):

${texto}

Escolha o acontecimento MAIS IMPORTANTE ou mais interessante para um estudante brasileiro e escreva o destaque do dia deste caderno. JSON:
{"escolhido": <índice [n]>,
 "titulo": "<título em português, até 90 caracteres>",
 "emUmaFrase": "<o essencial em uma frase>",
 "oQueAconteceu": "<2 parágrafos curtos separados por \\n\\n>",
 "porQueImporta": "<1 parágrafo curto>",
 "pontos": ["<3 frases curtas para entender rápido>"],
 "fatosRapidos": {"onde": "<lugar ou string vazia>", "quando": "<data ou string vazia>", "quem": "<quem está envolvido ou string vazia>"},
 "chegaEmVoce": {"tipo": "<direto, indireto ou nenhum>", "texto": "<como isso aparece na vida de um estudante no Brasil, sem exagero>"},
 "palavras": ["<3 a 5 nomes ou palavras do assunto, para achar fotos e vídeos>"]}`,
    validar: (r) => {
      if (!inteiro(r.escolhido, candidatos.length)) throw new Error('índice escolhido inválido');
      for (const c of ['titulo', 'emUmaFrase', 'oQueAconteceu']) if (!r[c]) throw new Error(`destaque sem "${c}"`);
      r.pontos = (Array.isArray(r.pontos) ? r.pontos : []).filter((p) => typeof p === 'string' && p.trim()).slice(0, 3);
      r.palavras = (Array.isArray(r.palavras) ? r.palavras : []).filter((p) => typeof p === 'string' && p.trim()).slice(0, 5);
      if (!['direto', 'indireto', 'nenhum'].includes(r.chegaEmVoce?.tipo)) r.chegaEmVoce = { tipo: 'indireto', texto: r.chegaEmVoce?.texto || '' };
    },
  });

  const fato = candidatos[resposta.escolhido];
  const materias = fato.noticias.map((id) => porId.get(id)).filter(Boolean);
  // Fotos: as das próprias matérias (sem repetir), com o crédito do veículo
  const fotos = [...new Map(materias.filter((m) => m.imagem).map((m) => [m.imagem, { url: m.imagem, credito: m.fonteNome }])).values()].slice(0, 4);
  // Sem foto no feed? Abre as matérias e pega a foto principal de cada uma (a que
  // aparece quando o link é compartilhado). 29/11: o destaque do foguete saiu sem foto.
  for (const m of materias.slice(0, 4)) {
    if (fotos.length >= 3) break;
    const url = await fotoDaMateria(m.link);
    if (url && !fotos.some((f) => f.url === url)) fotos.push({ url, credito: m.fonteNome });
  }
  const edicao = {
    status: 'ok',
    geradoEm: agora.toISOString(),
    dataReferencia: hoje,
    area,
    nomeCaderno: NOMES[area],
    fatoId: fato.id,
    titulo: resposta.titulo,
    emUmaFrase: resposta.emUmaFrase,
    oQueAconteceu: resposta.oQueAconteceu,
    porQueImporta: resposta.porQueImporta || '',
    pontos: resposta.pontos,
    fatosRapidos: resposta.fatosRapidos || null,
    chegaEmVoce: resposta.chegaEmVoce,
    palavras: resposta.palavras,
    imagem: fotos[0]?.url || '',
    credito: fotos[0]?.credito || '',
    fotos,
    fontes: fato.fontes,
    fontesUsadas: materias.slice(0, 8).map((m) => ({ fonte: m.fonteNome, pais: m.pais, titulo: m.titulo, link: m.link, idioma: m.idioma })),
    ia: { provedor, modelo, aviso: 'Destaque escrito por IA a partir das matérias listadas. Pode conter erros: confira nas fontes.' },
  };
  // Quem escreve não é quem revisa: confere números, atribuição e futuro inventado
  // contra as matérias. Se a revisão falhar, o destaque sai assim mesmo.
  try {
    edicao.revisao = await revisarCaderno(edicao, materias.slice(0, 8));
    console.log(`  Revisão: ${edicao.revisao.conferidas} conferidas, ${edicao.revisao.corrigidas} corrigidas`);
    for (const i of edicao.revisao.itens) console.log(`    [${i.tipo}] ${i.antes} -> ${i.depois}`);
  } catch (erro) {
    console.log(`  Revisão do caderno ficou de fora: ${erro.message}`);
  }
  // Uma fonte só? O título diz de onde veio (04/12: investigação na Anvisa só na Folha, sem "segundo")
  const veiculos = [...new Set(materias.map((m) => String(m.fonteNome || '').split(' · ')[0]).filter(Boolean))];
  if (veiculos.length === 1 && !/segundo|diz |dizem|afirma|aponta|relata|informa/i.test(edicao.titulo)) {
    edicao.titulo = `${edicao.titulo.replace(/[.\s]+$/, '')}, segundo ${veiculos[0]}`;
    console.log(`  Uma fonte só (${veiculos[0]}): título atribuído.`);
  }
  doDia.versoes.push(edicao);
  await gravarJson(`data/cadernos/${hoje}.json`, doDia);
  indice.usados = [...(indice.usados || []).filter((u) => u.data !== hoje), { data: hoje, area }].slice(-60);
  await gravarJson('data/cadernos/indice.json', indice);
  console.log(`Destaque do caderno gravado: [${NOMES[area]}] ${edicao.titulo}`);
}

principal().catch((erro) => {
  console.error('O destaque do caderno falhou:', erro.message);
  process.exit(1);
});
