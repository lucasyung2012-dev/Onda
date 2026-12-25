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
// É tão completo quanto o de geopolítica (23/12: antes era um pedido só, no
// modelo menor, e saía raso). As etapas:
//   1. ESCOLHA: a IA escolhe o acontecimento do caderno (modelo menor);
//   2. LEITURA: o robô abre as matérias para ler mais que o resumo;
//   3. ANÁLISE: a mesma ficha da geopolítica, com réguas do caderno (modelo maior);
//   4. OLHARES: como cada lado vê, só se houver mesmo mais de um;
//   5. REVISÃO: outra IA confere tudo com as fontes (modelo menor);
//   6. SELO: a mesma regra da geopolítica (coletor/checagem.mjs).
// Se a análise completa falhar, sai a versão curta de antes: o dia não fica vazio.
//
// Grava data/cadernos/AAAA-MM-DD.json (todas as versões do dia) e
// data/cadernos/indice.json (o rodízio). O app lê a última versão por
// data/app/destaque-caderno.json (montado por coletor/montar-app.mjs).
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';
import { revisarCaderno } from './revisor.mjs';
import { buscarOutrasLinhas, doMesmoAssunto } from './linhas.mjs';
import { comoCadaLadoVe } from './lados.mjs';
import { lerMaterias } from './abrir.mjs';
import { cuidarTexto } from './cuidar.mjs';
import { complementar, conferirComplemento } from './complemento.mjs';
import { aprofundar } from './aprofundar.mjs';
import { FATOS_PRIMEIRO, apurar, blocoDaFicha, aplicarFicha, linhaDaFicha } from './apurar.mjs';
import { carregarChecadores, checarFato, refinarNivel, atribuirTitulo, veiculoDe, CHECAGEM_FALHOU, PEDIDO_ORIGEM } from './checagem.mjs';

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

const MODELO_MAIOR = 'openai/gpt-oss-120b'; // a análise completa pede o modelo da geopolítica
const PAUSA = Number(process.env.PAUSA_IA ?? 65000); // limite por minuto do plano gratuito
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Próximo caderno do rodízio que ainda não saiu nesta volta e tem notícia boa hoje. */
function escolherCaderno(indice, porArea) {
  const usados = indice.usados || [];
  // A volta atual: os cadernos usados desde a última vez que o rodízio fechou
  const volta = new Set();
  for (const u of [...usados].reverse()) { if (volta.has(u.area) || volta.size >= RODIZIO.length) break; volta.add(u.area); }
  const faltam = RODIZIO.filter((a) => !volta.has(a));
  const ordem = [...(faltam.length ? faltam : RODIZIO), ...RODIZIO];
  // Caderno sem nenhum fato contado por dois jornais espera a vez de amanhã (25/12: o destaque saiu de uma matéria só)
  return faltam.find((a) => (porArea[a] || []).some((f) => f.fontes >= 2)) || ordem.find((a) => (porArea[a] || []).length) || null;
}

const textoDas = (lidas, doDia = lidas.length) => lidas.map((m, i) =>
  `[${i}] ${m.fonteNome} (${m.pais})${i >= doDia ? ' — DE DIAS ANTERIORES, só contexto' : ''} — ${m.publicadoEm || ''}\nTítulo: ${m.titulo}\nTexto: ${m.resumo || '(sem resumo)'}`).join('\n\n');

const CAMADAS = ['economia', 'precos', 'energia', 'politica', 'seguranca', 'tecnologia', 'midia', 'sociedade', 'brasil'];
const TIPOS_AFIRMACAO = ['fato', 'declaracao', 'alegacao', 'nao_confirmado', 'analise'];
const TIPOS_IMPACTO = ['direto', 'indireto', 'risco', 'nenhum'];
const frases = (lista, max) => (Array.isArray(lista) ? lista : []).filter((p) => typeof p === 'string' && p.trim()).slice(0, max);

/** A ficha completa, com as mesmas partes da geopolítica. */
async function escreverCompleto(area, hoje, lidas, doDia, ficha = null) {
  const certas = (l) => [...new Set((Array.isArray(l) ? l : []).filter((i) => inteiro(i, lidas.length)))];
  return perguntarIA({
    sistema: REGRAS,
    maxTokens: ficha ? 3800 : 6000,
    pensarPouco: Boolean(ficha),
    modeloGroq: MODELO_MAIOR,
    usuario: `Hoje é ${hoje}. Caderno de ${NOMES[area]}. Escreva a análise completa do acontecimento abaixo, usando apenas estas matérias:

${ficha ? `${blocoDaFicha(ficha)}\n\nMATÉRIAS (só os títulos):\n${lidas.map((m, i) => `[${i}] ${m.fonteNome} (${m.pais})${i >= doDia ? ' — DE DIAS ANTERIORES' : ''}: ${m.titulo}`).join('\n')}` : textoDas(lidas, doDia)}

Notas de 0 a 10: "geral" = importância dentro do caderno de ${NOMES[area]}; "mundo" = efeito fora do Brasil ou do meio em que aconteceu; "voce" = efeito no dia a dia de um estudante no Brasil. 0–2 mínimo; 3–4 limitado; 5–6 relevante; 7–8 grande; 9–10 raríssimo. São independentes: não infle.

JSON (todos os campos):
{"titulo": "<título claro, até 70 caracteres>",
 "emUmaFrase": "<o fato em uma frase de até 22 palavras, sem repetir o título>",
 "emTrintaSegundos": {"oQue": "<o que aconteceu, até 110 caracteres>", "porQue": "<por que importa, até 110 caracteres>", "voce": "<o que muda para você, até 110 caracteres; diga se não muda nada>"},
 "pontos": ["<3 frases curtas para a primeira página, cada uma com uma informação diferente>"],
 "fatosRapidos": {"onde": "<lugar ou vazio>", "quando": "<data curta ou vazio>", "quem": "<até 3 envolvidos ou vazio>"},
 "lugar": "<lugar para marcar no mapa, com o país (ex.: 'Montevidéu, Uruguai'); string vazia se o fato não tem um lugar>",
 "oQueAconteceu": "<3 ou 4 parágrafos curtos separados por \\n\\n, até 170 palavras no total: primeiro o fato, depois como foi, os detalhes e a reação>",
 ${PEDIDO_ORIGEM},
 "contexto": "<o que veio antes e o que é preciso saber para entender, até 80 palavras; explique os termos difíceis; vazio se as matérias não dizem>",
 "porQueImporta": "<1 ou 2 parágrafos curtos, até 70 palavras: a consequência, sem repetir o que aconteceu>",
 "numeros": [{"valor": "<número copiado das matérias, com a unidade>", "significado": "<o que ele quer dizer, 1 frase curta>", "fontes": [<índices>]}],
 "quemDisse": [{"quem": "<pessoa pública ou instituição>", "cargo": "<cargo>", "disse": "<1 frase; só fala de verdade, nunca o que outros contam que a pessoa sentiu>", "literal": <true SÓ se a frase exata está entre aspas numa matéria em português>, "fontes": [<índices>]}],
 "cadeia": [{"passo": "<um elo do fato até você, frase curta>", "camada": "<uma de: ${CAMADAS.join(', ')}>"}],
 "chegaEmVoce": {"tipo": "<um de: ${TIPOS_IMPACTO.join(', ')}>", "texto": "<até 40 palavras; 'não muda o seu dia' é uma boa resposta; 'direto' só para dinheiro, escola, saúde, transporte ou lei que valha para você>"},
 "notas": {"geral": {"nota": <0-10>, "porque": "<1 frase>"}, "mundo": {"nota": <0-10>, "porque": "<1 frase>"}, "voce": {"nota": <0-10>, "porque": "<1 frase>"}},
 "afirmacoes": [{"tipo": "<um de: ${TIPOS_AFIRMACAO.join(', ')}>", "texto": "<afirmação curta>", "fontes": [<índices>]}],
 "dataDoFato": "<AAAA-MM-DD ou null>",
 "oQueNaoSabemos": "<o que NENHUMA das matérias responde, até 30 palavras; confira todas antes; vazio se não houver>",
 "oQueAcompanhar": ["<2 a 4 coisas para observar, cada uma uma frase completa, com verbo; datas só se estiverem nas matérias>"]}
Cuidados:
- Cada parte traz informação NOVA: não repita a mesma frase em partes diferentes.
- Frases de até 25 palavras. Nada de "podendo", "levanta questões", "reforça o peso".
- Pessoas: use o termo que vale para TODAS ("seis profissionais de saúde", e não "seis médicos", se há enfermeiros no grupo).
- Crime, pena e decisão: o nome exato que as matérias dão à decisão final, não o da acusação. Se muda de uma pessoa para outra, ou se as matérias divergem, diga isso.
- Detalhe que ensina: diga o que cada um fez, por que a decisão foi essa, o que diz o outro lado e qual é o próximo passo, sempre que as matérias contarem. O mais surpreendente vai em "oQueAconteceu", nunca só no fim.
- Benefício, direito, inscrição ou serviço: diga TUDO o que a pessoa precisa para usar, se as matérias contarem: quem tem direito (cada condição), quanto recebe e como é calculado, onde e como pedir (cada banco ou site), até quando, e o que acontece depois do prazo. Isso vem antes dos números do governo. Nunca diga que a pessoa "perde" o dinheiro ou o direito se nenhuma matéria disser isso: escreva só até quando vai o prazo.
- "contexto" explica por que a coisa existe e como funciona, com um exemplo em números se as matérias derem; não repita o passo a passo.
- "oQueNaoSabemos": uma dúvida que mudaria algo para quem lê. Não invente uma dúvida só para preencher: vazio é melhor.
- "cadeia": cada passo é causa do seguinte; instrução de uso não é passo.
- "dataDoFato" e "quando" são o dia em que ACONTECEU, não o dia em que a matéria saiu nem o último dia de um prazo.
- "disse" sempre inteiro em português, sem pedaço em outra língua.
- Depois de citar alguns nomes com seus números, não os conte de novo em "os demais".
- Quem acusa e quem é acusado: a mesma expressão em todas as partes ("hackers chineses, segundo autoridades dos EUA"). Um grupo não é o governo do país dele.
- Efeito futuro ou em outros países só com "pode", e só se uma matéria falar nele.
- Fale com o leitor como "você", nunca "o estudante".
- "numeros": até 4; "quemDisse": até 4; "cadeia": 3 a 5; "afirmacoes": 4 a 8. Sem dado nas matérias, devolva lista vazia em "numeros" e "quemDisse".
- "fato" só com DOIS veículos diferentes dizendo o mesmo; com um só, "nao_confirmado".
- Matéria de dias anteriores é contexto: não conte como se fosse de hoje.
- Sem efeito claro para o estudante? Diga isso; não invente ligação com o bolso ou com o Brasil.`,
    validar: (r) => {
      for (const c of ['titulo', 'emUmaFrase', 'oQueAconteceu', 'porQueImporta']) if (typeof r[c] !== 'string' || !r[c].trim()) throw new Error(`destaque sem "${c}"`);
      if (r.oQueAconteceu.length < 450) throw new Error('"oQueAconteceu" curto demais');
      for (const n of ['geral', 'mundo', 'voce']) {
        const nota = Number(r.notas?.[n]?.nota);
        if (!Number.isFinite(nota) || nota < 0 || nota > 10) throw new Error(`nota "${n}" inválida`);
        r.notas[n] = { nota: Math.round(nota), porque: r.notas[n].porque || '' };
      }
      r.cadeia = (Array.isArray(r.cadeia) ? r.cadeia : []).filter((c) => c?.passo).map((c) => ({ passo: c.passo, camada: CAMADAS.includes(c.camada) ? c.camada : 'sociedade' })).slice(0, 5);
      if (r.cadeia.length < 2) throw new Error('cadeia curta demais');
      if (!TIPOS_IMPACTO.includes(r.chegaEmVoce?.tipo)) r.chegaEmVoce = { tipo: 'indireto', texto: r.chegaEmVoce?.texto || '' };
      r.afirmacoes = (Array.isArray(r.afirmacoes) ? r.afirmacoes : []).filter((a) => a?.texto && TIPOS_AFIRMACAO.includes(a.tipo))
        .map((a) => ({ tipo: a.tipo, texto: a.texto, fontes: certas(a.fontes) }))
        // "Fato" precisa de dois jornais diferentes (aqui não se exige dois países: a notícia pode ser só do Brasil)
        .map((a) => (a.tipo === 'fato' && new Set(a.fontes.map((i) => veiculoDe(lidas[i]))).size < 2 ? { ...a, tipo: 'nao_confirmado' } : a))
        .filter((a) => a.fontes.length).slice(0, 8);
      r.numeros = (Array.isArray(r.numeros) ? r.numeros : []).filter((n) => n?.valor && n?.significado).map((n) => ({ valor: String(n.valor), significado: String(n.significado), fontes: certas(n.fontes) })).filter((n) => n.fontes.length).slice(0, 4);
      r.quemDisse = (Array.isArray(r.quemDisse) ? r.quemDisse : []).map((q) => ({ ...q, literal: q?.literal === true, fontes: certas(q?.fontes) })).filter((q) => q.quem && q.disse && q.fontes.length).slice(0, 4);
      r.pontos = frases(r.pontos, 3);
      r.oQueAcompanhar = frases(r.oQueAcompanhar, 4);
      for (const c of ['contexto', 'oQueNaoSabemos', 'lugar']) r[c] = typeof r[c] === 'string' ? r[c].trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dataDoFato || '')) r.dataDoFato = null;
      const t = r.emTrintaSegundos || {};
      r.emTrintaSegundos = t.oQue && t.porQue && t.voce ? { oQue: t.oQue, porQue: t.porQue, voce: t.voce } : null;
    },
  });
}

/** Plano B: o destaque curto, no modelo menor. */
async function escreverCurto(area, lidas) {
  return perguntarIA({
    sistema: REGRAS,
    maxTokens: 3500,
    usuario: `Caderno de ${NOMES[area]}. Matérias sobre o destaque do dia:

${textoDas(lidas)}

Escreva o destaque. JSON:
{"titulo": "<até 80 caracteres>", "emUmaFrase": "<o essencial em uma frase>", "oQueAconteceu": "<2 parágrafos curtos separados por \\n\\n>", "porQueImporta": "<1 parágrafo curto>",
 "pontos": ["<3 frases curtas para entender rápido>"],
 "fatosRapidos": {"onde": "<lugar ou vazio>", "quando": "<data ou vazio>", "quem": "<quem ou vazio>"},
 "chegaEmVoce": {"tipo": "<direto, indireto ou nenhum>", "texto": "<como aparece na vida de um estudante no Brasil, sem exagero>"}}`,
    validar: (r) => {
      for (const c of ['titulo', 'emUmaFrase', 'oQueAconteceu']) if (!r[c]) throw new Error(`destaque sem "${c}"`);
      r.pontos = frases(r.pontos, 3);
      if (!['direto', 'indireto', 'nenhum'].includes(r.chegaEmVoce?.tipo)) r.chegaEmVoce = { tipo: 'indireto', texto: r.chegaEmVoce?.texto || '' };
    },
  });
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
    porArea[a] = (fortes.length ? fortes : porArea[a]).sort((x, y) => y.fontes - x.fontes).slice(0, 8);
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

  // 1. Escolha
  const { resposta: escolha } = await perguntarIA({
    sistema: REGRAS,
    maxTokens: 2000,
    usuario: `Caderno de ${NOMES[area]}. Acontecimentos das últimas 24 horas (cada um com as matérias de várias fontes):

${texto}

Escolha o acontecimento MAIS IMPORTANTE para um estudante brasileiro entender hoje: pese a consequência e o quanto ele ensina, não só a fama. Aviso de prazo, benefício ou inscrição só é a escolha se não houver acontecimento maior. JSON:
{"escolhido": <índice [n]>,
 "criterio": "<1 frase: por que este, sem citar quantidade de fontes>",
 "palavras": ["<4 a 8 nomes e termos específicos do assunto, para achar outras notícias, fotos e vídeos; nada genérico>"]}`,
    validar: (r) => {
      if (!inteiro(r.escolhido, candidatos.length)) throw new Error('índice escolhido inválido');
      r.palavras = (Array.isArray(r.palavras) ? r.palavras : []).filter((p) => typeof p === 'string' && p.trim().length >= 3).slice(0, 8);
    },
  });

  const fato = candidatos[escolha.escolhido];
  const doFato = fato.noticias.map((id) => porId.get(id)).filter(Boolean);
  // Um jornal de cada vez primeiro, para a IA ver mais de um olhar
  const primeiras = doFato.filter((m, i) => doFato.findIndex((x) => veiculoDe(x) === veiculoDe(m)) === i);
  const materias = [...primeiras, ...doFato.filter((m) => !primeiras.includes(m))].slice(0, 8);
  // Notícias dos últimos dias sobre o mesmo assunto: dão o contexto (o que veio antes)
  const achadas = escolha.palavras.length >= 2
    ? await buscarOutrasLinhas(escolha.palavras, { jaUsadas: doFato.map((m) => m.link), dias: 7, maximo: 8, minimo: 2 }).catch(() => []) : [];
  const doAssunto = doMesmoAssunto(achadas, escolha.palavras, doFato.map((m) => m.titulo)).slice(0, 4);
  // Notícia das últimas 30 horas é do dia, não "de dias anteriores"
  const recente = (m) => agora - new Date(m.publicadoEm || 0) < 30 * 3600e3;
  materias.push(...doAssunto.filter(recente));
  const anteriores = doAssunto.filter((m) => !recente(m));

  // 2. Leitura: abre as matérias (texto para a IA e foto para a capa)
  // O revisor precisa ler o MESMO que quem escreveu: o texto entra no lugar do resumo
  const { lidas, abertas } = await lerMaterias([...materias, ...anteriores]);
  console.log(`  ${materias.length} matérias (${abertas.slice(0, materias.length).filter((x) => x.texto).length} abertas) + ${anteriores.length} de contexto`);

  // Fotos: as das próprias matérias (sem repetir), com o crédito do veículo
  const fotos = [...new Map(doFato.filter((m) => m.imagem).map((m) => [m.imagem, { url: m.imagem, credito: m.fonteNome }])).values()].slice(0, 4);
  // A mesma foto em dois tamanhos conta uma vez só (24/12: o abono saiu com a foto do g1 repetida)
  const arquivoDe = (u) => String(u).split('?')[0].split('/').pop();
  for (let i = fotos.length - 1; i > 0; i--) if (fotos.findIndex((f) => arquivoDe(f.url) === arquivoDe(fotos[i].url)) < i) fotos.splice(i, 1);
  // Sem foto no feed? Usa a principal de cada matéria aberta (29/11: o foguete saiu sem foto)
  abertas.forEach(({ foto }, i) => {
    if (foto && fotos.length < 3 && !fotos.some((f) => arquivoDe(f.url) === arquivoDe(foto))) fotos.push({ url: foto, credito: lidas[i].fonteNome });
  });

  // 3. Análise completa; se falhar, a versão curta
  let escrita; let completa = true;
  await esperar(PAUSA);
  const paraLer = lidas.map((m, i) => (i >= materias.length ? { ...m, antes: true } : m));
  // Fatos primeiro (opcional): a lista conferida guia o texto
  let ficha = null;
  if (FATOS_PRIMEIRO) try {
    ficha = await apurar(paraLer, { titulo: fato.titulo || materias[0].titulo, sistema: REGRAS, hoje, modeloGroq: MODELO_MAIOR });
    await esperar(PAUSA);
  } catch (erro) { console.log(`  Fatos primeiro ficou de fora: ${erro.message}`); }
  try {
    escrita = await escreverCompleto(area, hoje, lidas, materias.length, ficha).catch(async (erro) => {
      if (!ficha) throw erro;
      console.log(`  Escrever com a lista falhou (${erro.message.slice(0, 160)}); indo pelo caminho de antes.`);
      ficha = null;
      await esperar(PAUSA);
      return escreverCompleto(area, hoje, lidas, materias.length);
    });
    if (ficha) aplicarFicha(escrita.resposta, ficha);
  } catch (erro) {
    console.log(`  Análise completa falhou (${erro.message}); saindo com a versão curta.`);
    completa = false;
    escrita = await escreverCurto(area, lidas);
  }
  const { resposta, provedor, modelo } = escrita;
  const edicao = {
    status: 'ok',
    geradoEm: agora.toISOString(),
    dataReferencia: hoje,
    area,
    nomeCaderno: NOMES[area],
    fatoId: fato.id,
    completo: completa, // o app abre a página completa (a mesma da geopolítica)
    criterio: escolha.criterio || '',
    ...resposta,
    regioes: fato.regioes || [],
    temas: fato.temas || [],
    palavras: escolha.palavras,
    imagem: fotos[0]?.url || '',
    credito: fotos[0]?.credito || '',
    fotos,
    fontes: fato.fontes,
    fontesUsadas: lidas.map((m, i) => ({ id: m.fonte, fonte: m.fonteNome, pais: m.pais, visao: m.visao, estatal: m.estatal, titulo: m.titulo, link: m.link, publicadoEm: m.publicadoEm, idioma: m.idioma, ...(i >= materias.length ? { antes: true } : {}) })),
    ia: { provedor, modelo, aviso: 'Destaque escrito por IA a partir das matérias listadas. Pode conter erros: confira nas fontes.' },
  };
  // Sem a lista de fatos, o caminho de antes: lê mais de cada matéria e reescreve só o texto principal
  if (completa && !ficha) {
    try {
      await esperar(PAUSA);
      const entrou = await aprofundar(edicao, paraLer, { sistema: REGRAS, hoje, modeloGroq: MODELO_MAIOR });
      console.log(`  Aprofundar: ${entrou.join(', ') || 'nada mudou'}`);
    } catch (erro) { console.log(`  Aprofundar ficou de fora: ${erro.message}`); }
  }
  const comAntes = paraLer.map((m) => ({ ...m, resumo: m.completo || m.resumo })); // quem confere lê o mesmo
  // Complemento (opcional): as perguntas deste caderno, termos, datas e sinais
  if (completa) {
    try {
      await esperar(PAUSA);
      const entrou = await complementar(edicao, { materias: comAntes, area, hoje, sistema: REGRAS, modeloGroq: MODELO_MAIOR });
      console.log(`  Complemento: ${entrou.join(', ') || 'nada passou nas travas'}`);
    } catch (erro) { console.log(`  Complemento ficou de fora: ${erro.message}`); }
  }
  // 4. Olhares (opcional): só entra se houver mesmo mais de um lado
  let outras = [];
  if (completa) {
    try {
      await esperar(PAUSA);
      const lados = await comoCadaLadoVe(edicao, edicao.fontesUsadas.map((f, i) => ({ ...f, resumo: lidas[i].resumo })), escolha.palavras, { sistema: REGRAS, caderno: NOMES[area], modeloGroq: MODELO_MAIOR });
      outras = lados.outras; delete lados.outras;
      if (lados.lados.length) edicao.comoCadaLadoVe = lados;
      console.log(`  Olhares: ${lados.lados.map((l) => l.lado).join(' | ') || 'um só (parte não entra)'}`);
    } catch (erro) { console.log(`  Olhares ficaram de fora: ${erro.message}`); }
  }
  // 5. Quem escreve não é quem revisa: confere números, atribuição e futuro inventado
  // contra as matérias. Se a revisão falhar, o destaque sai assim mesmo.
  try {
    edicao.revisao = await revisarCaderno(edicao, [...comAntes, ...outras]);
    console.log(`  Revisão: ${edicao.revisao.conferidas} conferidas, ${edicao.revisao.corrigidas} corrigidas`);
    for (const i of edicao.revisao.itens) console.log(`    [${i.tipo}] ${i.antes} -> ${i.depois}`);
  } catch (erro) {
    console.log(`  Revisão do caderno ficou de fora: ${erro.message}`);
    conferirComplemento(edicao, []); // sem revisor, nada do complemento sai
  }
  if (completa && ficha) linhaDaFicha(edicao, ficha);
  for (const x of cuidarTexto(edicao, comAntes)) console.log(`  Texto: ${x}`);
  // 6. O selo. Notícia só do Brasil não precisa de outro país para contar como bem coberta
  const soBrasil = doFato.every((m) => m.pais === 'Brasil');
  const checagem = await checarFato({ materias: doFato, palavras: escolha.palavras, soBrasil }, await carregarChecadores().catch(() => []))
    .catch((erro) => CHECAGEM_FALHOU(erro.message));
  edicao.checagem = refinarNivel(checagem, doFato, edicao.origem, { soBrasil });
  // Relato de um veículo só: o título diz de onde veio (04/12: investigação na Anvisa só na Folha, sem "segundo")
  edicao.titulo = atribuirTitulo(edicao.titulo, edicao.checagem);
  console.log(`  Selo: ${edicao.checagem.nivel}${edicao.checagem.quem ? ` (${edicao.checagem.quem})` : ''}`);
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
