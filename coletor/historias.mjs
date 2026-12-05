// =============================================================
// historias.mjs — Histórias que continuam (ideia 1, 29/11/2026).
//
// Cada destaque de geopolítica vira um CAPÍTULO de uma história. Todo
// dia, o robô compara o destaque novo com as histórias dos últimos 14
// dias (palavras, lugares e pessoas em comum). Se alguma parecer a
// mesma, uma pergunta curta à IA confirma: "isto continua aquela
// história?". Ligação duvidosa não entra: vira uma história nova.
//
// Grava data/app/historias.json (main; pequeno, cresce 1 capítulo por
// dia). O app mostra "Capítulo N" no destaque, a linha do tempo em
// #historia/<id> e as histórias em andamento na primeira página.
//
// Na primeira vez (sem o arquivo), monta as histórias de todos os dias
// que já existem, em ordem.
// =============================================================

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao = null) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const CAMINHO = 'data/app/historias.json';
const JANELA_DIAS = 14;
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VAZIAS = new Set(('para pelo pela pelos pelas como mais menos sobre entre apos antes desde durante contra sem com uma umas uns dos das nos nas por que quem qual quais onde quando isso esse essa este esta aqui ali seu sua seus suas ele ela eles elas seja sao foi era sera tem ter tinha diz dizem disse afirma segundo novo nova novos novas apos ainda pode podem deve devem fazer feito faz vai vao muito muita todo toda todos todas outro outra outros outras mesmo mesma ja nao sim brasil brasileiros brasileiro rotina cotidiano impacto direto efeito altera dia hoje '
  + 'with from that this have will would been were their they about after into over says said new more than also').split(/\s+/));
const palavras = (texto) => new Set(semAcento(texto).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !VAZIAS.has(w)));
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const dataCurta = (d) => d.split('-').reverse().slice(0, 2).join('/');

/** O destaque de um dia (última versão do arquivo), resumido para virar capítulo. */
async function destaqueDoDia(dia) {
  const arq = await lerJson(`data/analises/${dia}.json`);
  const v = arq?.versoes?.at(-1) || arq;
  const d = v?.status === 'ok' ? v.destaque : null;
  if (!d) return null;
  const quem = [...(d.quemDisse || []).map((q) => q.quem), d.fatosRapidos?.quem || ''].join(' ');
  return {
    data: dia,
    fatoId: d.fatoId || '',
    titulo: d.titulo,
    frase: d.emUmaFrase || '',
    imagem: d.imagem || '',
    credito: d.credito || '',
    lugar: d.lugar || '',
    // Só título, lugar e pessoas: as etiquetas de tema e região ("conflitos", "europa")
    // aparecem em quase todo destaque e deixavam tudo parecido com tudo (teste de 29/11)
    _palavras: palavras(`${d.titulo} ${d.lugar || ''} ${quem}`),
  };
}

/** Quanto o capítulo novo parece com uma história (as palavras em comum com os últimos 3 capítulos). */
function parecenca(cap, historia, todosCaps) {
  let melhor = 0;
  for (const c of historia.capitulos.slice(-3)) {
    const p = todosCaps.get(c.data)?._palavras || palavras(`${c.titulo} ${c.lugar || ''}`);
    let n = 0;
    for (const w of cap._palavras) if (p.has(w)) n++;
    melhor = Math.max(melhor, n);
  }
  return melhor;
}

/** Pergunta à IA se o fato de hoje continua uma das histórias candidatas. */
async function perguntarSeContinua(cap, candidatas) {
  const lista = candidatas.map((h, i) => `[${i}] "${h.nome}": ${h.capitulos.slice(-3).map((c) => `${dataCurta(c.data)} ${c.titulo}`).join('; ')}`).join('\n');
  const { resposta } = await perguntarIA({
    sistema: 'Você é o editor do Onda, um jornal para estudantes. Responda apenas com JSON válido.',
    maxTokens: 900,
    usuario: `Fato de hoje (${dataCurta(cap.data)}): ${cap.titulo}. ${cap.frase}

Histórias em andamento:
${lista}

O fato de hoje é um NOVO CAPÍTULO de alguma dessas histórias? Só diga sim se a ligação for clara: o mesmo conflito ou disputa, os mesmos protagonistas, ou uma consequência direta do capítulo anterior. Assunto parecido (ex.: dois fatos diferentes sobre economia) NÃO basta.
JSON: {"historia": <o número da história, ou null>, "nome": "<se for capítulo: o nome curto da história inteira, até 45 caracteres, sem data, ex.: 'Rússia, OTAN e a guerra na Ucrânia'>", "porque": "<1 frase curta: o que liga o fato de hoje à história>", "nomeEn": "<o mesmo nome em inglês>", "porqueEn": "<a mesma frase em inglês>"}`,
    validar: (r) => {
      if (r.historia !== null && !(Number.isInteger(r.historia) && r.historia >= 0 && r.historia < candidatas.length)) throw new Error('número de história inválido');
      if (r.historia !== null && (typeof r.nome !== 'string' || !r.nome.trim())) throw new Error('história sem nome');
    },
  });
  return resposta;
}

async function principal() {
  const existente = await lerJson(CAMINHO);
  // O arquivo existe mas não abriu (trancado ou estragado)? Para tudo: recomeçar do zero
  // apagaria todas as histórias e quem as segue (revisão de 03/12).
  if (!existente && (await readFile(arquivo(CAMINHO)).catch(() => null))) throw new Error(`${CAMINHO} existe mas não abriu (o cofre abriu?): nada foi mudado`);
  const base = existente || { historias: [] };
  const nomes = (await readdir(arquivo('data/analises/'))).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().map((n) => n.slice(0, 10));
  // Primeira vez: todos os dias; depois, só os últimos 2 (o de hoje e um eventual refeito)
  const dias = existente ? nomes.slice(-2) : nomes;
  const todosCaps = new Map();
  for (const dia of nomes.slice(-(JANELA_DIAS + 2))) { const c = await destaqueDoDia(dia); if (c) todosCaps.set(dia, c); }

  let perguntas = 0;
  for (const dia of dias) {
    const cap = todosCaps.get(dia) || (await destaqueDoDia(dia));
    if (!cap) continue;
    // Já é capítulo, com o mesmo fato? Nada a fazer. Destaque refeito (outro fato)? Sai e entra de novo.
    const atual = base.historias.find((h) => h.capitulos.some((c) => c.data === dia));
    if (atual) {
      const c = atual.capitulos.find((x) => x.data === dia);
      if (c.fatoId === cap.fatoId && c.titulo === cap.titulo) continue;
      atual.capitulos = atual.capitulos.filter((x) => x.data !== dia);
      if (!atual.capitulos.length) base.historias = base.historias.filter((h) => h !== atual);
      else atual.atualizado = atual.capitulos.at(-1).data;
    }

    // Candidatas: histórias com capítulo nos últimos 14 dias e pelo menos 1 palavra forte em comum
    // (ex.: "russia", "putin", "polonia"); quem decide se é a mesma história é a IA
    const candidatas = base.historias
      .filter((h) => { const d = diasEntre(h.atualizado, dia); return d > 0 && d <= JANELA_DIAS; })
      .map((h) => ({ h, n: parecenca(cap, h, todosCaps) }))
      .filter((x) => x.n >= 1)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map((x) => x.h);

    let escolhida = null; let porque = ''; let porqueEn = '';
    if (candidatas.length && temIA()) {
      try {
        const r = await perguntarSeContinua(cap, candidatas);
        perguntas++;
        if (r.historia !== null) { escolhida = candidatas[r.historia]; escolhida.nome = r.nome.trim().slice(0, 60); porque = String(r.porque || '').trim(); if (typeof r.nomeEn === 'string' && r.nomeEn.trim()) escolhida.nomeEn = r.nomeEn.trim().slice(0, 60); porqueEn = String(r.porqueEn || '').trim(); }
        console.log(`${dia}: ${escolhida ? `capítulo de "${escolhida.nome}" (${porque})` : 'história nova (a IA não viu ligação clara)'}`);
      } catch (erro) {
        console.log(`${dia}: a IA não respondeu (${erro.message}); fica como história nova`);
      }
    } else {
      console.log(`${dia}: história nova (nenhuma candidata parecida)`);
    }

    const { _palavras, ...capitulo } = cap;
    if (porque) capitulo.porque = porque;
    if (porqueEn) capitulo.porqueEn = porqueEn;
    if (escolhida) {
      escolhida.capitulos.push(capitulo);
      escolhida.capitulos.sort((a, b) => a.data.localeCompare(b.data));
      escolhida.atualizado = escolhida.capitulos.at(-1).data;
    } else {
      // O nome de uma história de um capítulo só é o título do fato; quando ganhar o 2º, a IA dá o nome
      base.historias.push({ id: `h-${dia}`, nome: cap.titulo, atualizado: dia, capitulos: [capitulo] });
    }
  }

  // Histórias antigas (2+ capítulos) sem nome em inglês: um pedido curto traduz todos (05/12)
  const semIngles = base.historias.filter((h) => h.capitulos.length >= 2 && !h.nomeEn);
  if (semIngles.length && temIA()) {
    try {
      const { resposta } = await perguntarIA({
        sistema: 'Você traduz títulos curtos de notícias para o inglês. Responda apenas com JSON válido.',
        maxTokens: 600,
        usuario: `Traduza para o inglês, mantendo curtos (até 45 caracteres):\n${semIngles.map((h, i) => `[${i}] ${h.nome}`).join('\n')}\nJSON: {"nomes": ["<na mesma ordem>"]}`,
        validar: (r) => { if (!Array.isArray(r.nomes) || r.nomes.length !== semIngles.length) throw new Error('quantidade diferente'); },
      });
      semIngles.forEach((h, i) => { if (typeof resposta.nomes[i] === 'string' && resposta.nomes[i].trim()) h.nomeEn = resposta.nomes[i].trim().slice(0, 60); });
      console.log(`Nomes em inglês: ${semIngles.length} história(s).`);
    } catch (erro) { console.log(`Nomes em inglês ficaram para depois (${erro.message}).`); }
  }

  // Inglês (03/12): título e frase de cada capítulo vêm da tradução do destaque do dia
  // (data/analises-en, feita pelo robô depois desta etapa: o capítulo de hoje ganha o
  // inglês na rodada seguinte). História de um capítulo só usa o título dele como nome.
  for (const h of base.historias) {
    for (const c of h.capitulos) {
      if (c.tituloEn) continue;
      const en = await lerJson(`data/analises-en/${c.data}.json`);
      const d = (en?.versoes?.at(-1) || en)?.destaque;
      if (d?.titulo) { c.tituloEn = d.titulo; if (d.emUmaFrase) c.fraseEn = d.emUmaFrase; }
    }
    if (!h.nomeEn && h.capitulos.length === 1 && h.capitulos[0].tituloEn) h.nomeEn = h.capitulos[0].tituloEn;
  }

  base.historias.sort((a, b) => b.atualizado.localeCompare(a.atualizado));
  base.geradoEm = new Date().toISOString();
  await writeFile(arquivo(CAMINHO), JSON.stringify(base) + '\n', 'utf8');
  const emAndamento = base.historias.filter((h) => h.capitulos.length >= 2);
  console.log(`Histórias: ${base.historias.length} no total, ${emAndamento.length} com 2+ capítulos; ${perguntas} pergunta(s) à IA.`);
  for (const h of emAndamento.slice(0, 5)) console.log(`  "${h.nome}": ${h.capitulos.map((c) => dataCurta(c.data)).join(', ')}`);
}

principal().catch((erro) => {
  console.error('As histórias falharam:', erro.message);
  process.exit(1);
});
