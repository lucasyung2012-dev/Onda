// =============================================================
// analisar.mjs — O analista do Onda (etapa 3).
//
// Roda uma vez por dia (7h de Brasília), logo depois de uma coleta.
//
//   1. SELEÇÃO: pega os fatos das últimas 24 h que têm pelo menos duas
//      fontes jornalísticas independentes (para estarem CONFIRMADOS) e
//      pede à IA para escolher o mais importante do dia — por peso
//      geopolítico, nunca por quantos sites publicaram — e mais cinco
//      que também importam.
//   2. ANÁLISE: entrega à IA as matérias do destaque e pede a análise
//      completa: o que aconteceu, por que importa, como chega em você,
//      notas, fatos x versões e o que acompanhar.
//   3. COMO CADA LADO VÊ: busca notícias sobre o mesmo fato vindas de
//      outros países e linhas editoriais e pede à IA para mostrar como
//      cada lado conta a história (sem dar razão a ninguém). Opcional.
//   4. Grava data/app/analise.json (o app lê) e guarda uma cópia em
//      data/analises/AAAA-MM-DD.json. Se rodar de novo no mesmo dia, a
//      versão anterior é mantida: nada é sobrescrito em silêncio.
//
// Regra de ouro: a IA só pode usar o que está nas matérias entregues.
// Os links e nomes das fontes vêm dos nossos dados, nunca da IA.
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';
import { comoCadaLadoVe } from './lados.mjs';
import { carregarChecadores, checarFato, passa, refinarNivel, atribuirTitulo, CHECAGEM_FALHOU, PEDIDO_ORIGEM } from './checagem.mjs';
import { revisarDestaque, numerosSuspeitos } from './revisor.mjs';
import { lerMaterias } from './abrir.mjs';
import { buscarOutrasLinhas, soDoFato } from './linhas.mjs';
import { cuidarTexto } from './cuidar.mjs';
import { complementar, conferirComplemento } from './complemento.mjs';
import { aprofundar } from './aprofundar.mjs';
import { FATOS_PRIMEIRO, apurar, blocoDaFicha, aplicarFicha, linhaDaFicha } from './apurar.mjs';

const FUSO = 'America/Sao_Paulo';
const MAX_CANDIDATOS = 60;   // quantos fatos a IA compara
const MAX_MATERIAS = 8;      // quantas matérias do destaque a IA lê (com o começo do texto, não só o resumo)

const RAIZ = new URL('../', import.meta.url);
const arquivo = (caminho) => new URL(caminho, RAIZ);
const lerJson = async (c, padrao) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
async function gravarJson(caminho, dados) {
  const destino = arquivo(caminho);
  await mkdir(new URL('./', destino), { recursive: true });
  await writeFile(destino, JSON.stringify(dados) + '\n', 'utf8');
}
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Textos que orientam a IA ----------

const REGRAS = `Você é o analista do Onda, um radar geopolítico pessoal de um estudante brasileiro que mora em São Paulo e quer entender como os acontecimentos do mundo chegam ao dia a dia dele.

Regras que nunca podem ser quebradas:
- Use SOMENTE as informações das matérias fornecidas. Não invente fatos, números, datas, citações ou fontes.
- Atribuição: fato que vem da reportagem de UM veículo ("segundo o Washington Post", "fontes disseram ao jornal X") sai sempre atribuído, no título e no texto ("diz o X", "segundo o X"), nunca como fato comprovado. A situação de uma lei ou projeto (apresentado, aprovado, sancionado, em vigor) é exatamente a que as fontes dizem. Nunca acrescente competição, vaga, edição, ano ou evento futuro que as fontes não citem.
- Não confunda declaração oficial com fato comprovado. Não apresente previsão como certeza.
- Etapa certa: "bill" é PROJETO de lei; só escreva "lei" se as matérias dizem que foi sancionada ou assinada. "House" é a Câmara, "Senate" é o Senado, "Congress" são os dois: diga qual aprovou e o que falta (ex.: a assinatura do presidente). Se só o Congresso aprovou, não escreva "EUA aprovam".
- "Reportedly", "sources say" = relato de terceiros: escreva "teria dito, segundo o X", nunca como declaração oficial. "Further" ou "new military action" = a guerra JÁ existe: não a trate como hipótese.
- Gravidade não é o mesmo que importância histórica; repercussão na mídia não é relevância estratégica.
- Não exagere o impacto no Brasil. Se não há impacto relevante no dia a dia, diga isso.
- O número de veículos que publicaram NÃO é critério de importância.
- Escreva em português do Brasil, claro e direto, para um estudante curioso. Responda apenas com JSON válido.`;

const REGUA = `Régua das notas (0 a 10): 0–2 repercussão mínima; 3–4 limitada ou regional; 5–6 internacional relevante; 7–8 grande acontecimento que mexe no equilíbrio regional ou entre potências; 9 excepcional; 10 raríssimo, transformação histórica da ordem mundial. As três notas são independentes: um fato pode ter geral 8, mundo 7 e você 1.`;

// ---------- Etapa 1: seleção ----------

function candidatos(hoje) {
  const porId = new Map(hoje.noticias.map((n) => [n.id, n]));
  return hoje.fatos
    .map((f) => {
      const materias = f.noticias.map((id) => porId.get(id)).filter(Boolean);
      const jornalisticas = materias.filter((m) => m.tipo === 'noticia');
      return { ...f, materias, fontesJornalisticas: new Set(jornalisticas.map((m) => m.fonte)).size };
    })
    // Confirmação mínima: duas fontes jornalísticas diferentes. Variedades ficam de fora.
    .filter((f) => f.fontesJornalisticas >= 2 && f.temas[0] !== 'outros' && (f.area || 'geopolitica') === 'geopolitica')
    .slice(0, MAX_CANDIDATOS);
}

async function selecionar(lista) {
  const linhas = lista.map((f, i) => {
    const titulos = [...new Set(f.materias.map((m) => m.titulo))].slice(0, 2).join(' || ');
    return `[${i}] ${titulos} (região: ${f.regioes.slice(0, 2).join(', ')}; tema: ${f.temas.slice(0, 2).join(', ')})`;
  });
  const usuario = `Abaixo estão os acontecimentos confirmados (com pelo menos duas fontes independentes) das últimas 24 horas. A ordem da lista não significa nada.

${linhas.join('\n')}

Tarefa:
1. Escolha o ÚNICO acontecimento geopolítico mais importante do dia. Compare: importância estratégica, quantidade e peso dos países envolvidos, consequências militares, diplomáticas e econômicas, impacto regional e internacional, potencial de mudar a ordem mundial, consequências imediatas e futuras. Não privilegie guerras automaticamente: um acordo histórico pode valer mais que um confronto isolado. Ignore esportes, celebridades, crimes comuns e curiosidades.
2. Escolha mais 5 acontecimentos que também importam hoje, de preferência de regiões e temas diferentes do destaque. Eles precisam ser acontecimentos DIFERENTES do destaque e diferentes entre si: não repita o mesmo encontro, guerra ou negociação visto de outro ângulo. Também não escolha um fato que é só o contexto ou um desdobramento do destaque (ex.: se o destaque é um míssil russo na Polônia, um exercício militar na Polônia ligado à mesma guerra não entra).

Responda neste formato JSON:
{"destaque": {"indice": <número>, "tituloPt": "<título curto em português>", "criterio": "<1 frase com o principal motivo da escolha, sem citar quantidade de fontes>",
   "palavras": [<6 a 10 nomes e termos específicos do destaque, em português E em inglês, para achar outras notícias sobre ele (ex.: "Polônia", "Poland", "míssil", "missile", "Tusk"); nada genérico como "governo">],
   "buscaEn": "<busca curta em inglês, 2 a 4 palavras, para achar essa notícia em jornais do mundo todo>"},
 "tambemImporta": [{"indice": <número>, "tituloPt": "<título curto em português>", "porQueImporta": "<1 frase: por que importa. Só ligue ao Brasil se a ligação for real e clara; senão, explique por que importa para o mundo>",
   "palavras": [<4 a 8 nomes e termos específicos, em português E em inglês>], "buscaEn": "<busca curta em inglês, 2 a 4 palavras>"}],
 "reservas": [<até 3 acontecimentos que seriam o destaque se o escolhido não for confirmado por fontes independentes; mesmo formato do "destaque" (indice, tituloPt, criterio, palavras, buscaEn); diferentes do destaque e dos 5>]}
Em "buscaEn": as 2 a 4 palavras em inglês que um jornal estrangeiro usaria no título dessa notícia (ex.: Kerch bridge strike, Poland missile). Para nomes com mais de uma palavra, use aspas duplas escapadas no JSON (ex.: "\\"Kerch bridge\\" Ukraine").`;

  return perguntarIA({
    sistema: REGRAS,
    usuario,
    maxTokens: 4500, // destaque + 5 + reservas, com palavras e busca em inglês
    validar: (r) => {
      const ok = (i) => Number.isInteger(i) && i >= 0 && i < lista.length;
      if (!r.destaque || !ok(r.destaque.indice) || !r.destaque.tituloPt) throw new Error('seleção sem destaque válido');
      if (!Array.isArray(r.tambemImporta)) throw new Error('seleção sem "tambemImporta"');
      r.tambemImporta = r.tambemImporta.filter((t) => ok(t.indice) && t.indice !== r.destaque.indice && t.tituloPt).slice(0, 5);
      const limpar = (x) => ({ ...x, palavras: (x.palavras || []).filter((p) => typeof p === 'string' && p.trim().length >= 3).slice(0, 10), buscaEn: typeof x.buscaEn === 'string' ? x.buscaEn.trim() : '' });
      r.destaque = limpar(r.destaque);
      r.tambemImporta = r.tambemImporta.map(limpar);
      const usados = new Set([r.destaque.indice, ...r.tambemImporta.map((t) => t.indice)]);
      r.reservas = (Array.isArray(r.reservas) ? r.reservas : []).filter((x) => ok(x.indice) && !usados.has(x.indice) && x.tituloPt).map(limpar).slice(0, 3);
    },
  });
}

// ---------- Etapa 2: análise do destaque ----------

const CAMADAS = ['economia', 'precos', 'energia', 'politica', 'seguranca', 'tecnologia', 'midia', 'sociedade', 'brasil'];
const TIPOS_AFIRMACAO = ['fato', 'declaracao', 'alegacao', 'nao_confirmado', 'analise'];
const TIPOS_IMPACTO = ['direto', 'indireto', 'risco', 'nenhum'];

async function analisar(fato, hojeData, palavras = [], publicados = [], tituloDoFato = '', comFatos = FATOS_PRIMEIRO) {
  // Prioriza matérias de fontes diferentes, para a IA ver vários olhares.
  const vistas = new Set();
  const materias = [];
  for (const m of fato.materias) if (!vistas.has(m.fonte)) { vistas.add(m.fonte); materias.push(m); }
  for (const m of fato.materias) if (materias.length < MAX_MATERIAS && !materias.includes(m)) materias.push(m);
  // Duas vagas para o que o grupo costuma deixar de fora (23/12): a ligação com o Brasil e em que pé a história está
  if (palavras.length >= 2) {
    const perto = await buscarOutrasLinhas(palavras, { jaUsadas: fato.materias.map((m) => m.link), dias: 3, maximo: 40, minimo: 2, mesmoFato: true }).catch(() => []);
    const brasil = perto.find((m) => /\bbras(?:il|ileir[oa]s?)\b|\bbrazil(?:ian)?\b/i.test(m.titulo));
    const decisao = perto.find((m) => m !== brasil && /\b(?:veto|assinar?|sancion\w+|sign(?:s|ing)?|unsure|decid\w+|undecided|next|pr[oó]xim\w+|falta)\b/i.test(m.titulo));
    const extras = [brasil, decisao].filter(Boolean);
    materias.splice(Math.min(materias.length, MAX_MATERIAS - extras.length), extras.length, ...extras);
    if (extras.length) console.log(`  Também entram: ${extras.map((m) => m.titulo).join(' | ')}`);
  }
  // Abre as matérias: o resumo do feed tem só uma ou duas frases
  const { lidas: usadas, abertas } = await lerMaterias(materias.slice(0, MAX_MATERIAS), { abrir: MAX_MATERIAS });
  console.log(`  ${usadas.length} matérias (${abertas.filter((x) => x.texto).length} abertas)`);

  // Em que pé a história está: só os títulos mais novos sobre o mesmo assunto
  const recentes = palavras.length >= 2 ? await buscarOutrasLinhas(palavras, { jaUsadas: usadas.map((m) => m.link), dias: 2, maximo: 8, minimo: 2, mesmoFato: true }).catch(() => []) : [];
  // O que saiu em dias anteriores sobre o mesmo fato: mostra o que mudou
  let anteriores = [];
  if (palavras.length >= 2) {
    const limite = Date.now() - 24 * 3600e3;
    anteriores = (await buscarOutrasLinhas(palavras, { jaUsadas: [...fato.materias, ...usadas].map((m) => m.link), dias: 7, maximo: 20, minimo: 2, mesmoFato: true }).catch(() => []))
      .filter((m) => Date.parse(m.publicadoEm) < limite).slice(0, 4).map((m) => ({ ...m, antes: true }));
    if (anteriores.length) anteriores = (await lerMaterias(anteriores, { abrir: 4 }).catch(() => ({ lidas: anteriores }))).lidas;
  }
  // Fatos primeiro (opcional): a lista conferida guia o texto
  let ficha = null;
  if (comFatos) try {
    ficha = await apurar([...usadas, ...anteriores], { titulo: tituloDoFato || usadas[0].titulo, sistema: REGRAS, hoje: hojeData });
    await esperar(65000);
  } catch (erro) { console.log(`  Fatos primeiro ficou de fora: ${erro.message}`); }
  const texto = usadas.map((m, i) =>
    `[${i}] ${m.fonteNome} (${m.pais}; ${m.visao}${m.estatal ? '; VEÍCULO ESTATAL' : ''}) — publicada em ${m.publicadoEm}\nTítulo: ${m.titulo}${ficha ? '' : `\nTexto: ${m.resumo || '(sem resumo)'}`}`).join('\n\n');

  const usuario = `Hoje é ${hojeData} (horário de Brasília). Analise o acontecimento abaixo, usando apenas estas matérias:

${ficha ? `${blocoDaFicha(ficha)}\n\nMATÉRIAS (só os títulos):\n` : ''}${texto}
${recentes.length && !ficha ? `
Outros títulos recentes sobre o assunto (não numere nem cite como fonte; servem para não errar a etapa da história e para "oQueNaoSabemos" e "oQueAcompanhar"):
${recentes.map((m) => `- ${m.titulo}`).join('\n')}
` : ''}
${publicados.length ? `O que o Onda já publicou nos últimos dias (não cite como fonte; serve para não voltar atrás na história: lei já aprovada não está "em discussão"):
${publicados.map((x) => `- ${x}`).join('\n')}
` : ''}
${REGUA}

Responda neste formato JSON (todos os campos são obrigatórios):
{
 "titulo": "<título claro em português, até 70 caracteres>",
 "emUmaFrase": "<o resumo do FATO em uma frase de até 22 palavras, sem repetir o título; o efeito no Brasil vai só em chegaEmVoce>",
 "emTrintaSegundos": {"oQue": "<o que aconteceu, em UMA frase curta, até 110 caracteres>", "porQue": "<por que importa, em UMA frase curta, até 110 caracteres>", "voce": "<o que muda para quem vive no Brasil, em UMA frase curta, até 110 caracteres; diga se não muda nada agora>"},
 "fatosRapidos": {"onde": "<lugar curto, ex.: 'Leste da Polônia'>", "quando": "<data curta, ex.: '20/11', ou 'sem data clara'>", "quem": "<os principais envolvidos, até 3, separados por vírgula, sem repetir o mesmo ator (ex.: não ponha 'Ucrânia' e 'Ministério da Defesa da Ucrânia' juntos)>"},
 "lugar": "<o lugar principal para marcar no mapa, o mais específico que as matérias permitem (cidade, província ou país), sempre com o país; use o NOME de um lugar que existe no mapa, nunca uma descrição como 'sudeste da Polônia', ex.: 'Rzeszów, Polônia'. Em território DISPUTADO ou ocupado (ex.: Crimeia, Cisjordânia, Taiwan), não diga a qual país pertence: escreva o lugar seguido de '(território disputado)', ex.: 'Ponte de Kerch, Crimeia (território disputado)'>",
 "quemDisse": [{"quem": "<nome da pessoa ou instituição>", "cargo": "<cargo e país, ex.: 'primeiro-ministro da Polônia'>", "disse": "<o que disse, em 1 frase; só fala de verdade (entre aspas ou com 'disse que'), nunca o que outros contam que a pessoa sentiu>", "literal": <true SÓ se essa frase exata aparece entre aspas numa matéria; senão false>, "fontes": [<índices das matérias>]}],
 "oQueAconteceu": "<3 ou 4 parágrafos curtos separados por \\n\\n, até 170 palavras no total: quem fez o quê, onde e quando já na primeira frase; depois os detalhes e as reações>",
 "contexto": "<o que veio antes e o que é preciso saber para entender, até 80 palavras; explique siglas e termos difíceis; vazio se as matérias não dizem>",
 "numeros": [{"valor": "<número copiado das matérias, com a unidade>", "significado": "<o que ele quer dizer, 1 frase curta>", "fontes": [<índices>]}],
 ${PEDIDO_ORIGEM},
 "dataDoFato": "<AAAA-MM-DD em que o fato ocorreu, ou null se as matérias não deixam claro>",
 "dataDoFatoObs": "<só se o fato NÃO é de hoje: explique quando foi e por que só saiu agora; se é de hoje, string vazia>",
 "porQueImporta": "<1 ou 2 parágrafos curtos, até 70 palavras: a consequência, sem repetir o que aconteceu; NÃO cite quantidade de fontes>",
 "cadeia": [{"passo": "<um elo da cadeia de efeitos, frase curta>", "camada": "<uma de: ${CAMADAS.join(', ')}>"}],
 "chegaEmVoce": {"tipo": "<um de: ${TIPOS_IMPACTO.join(', ')}>", "texto": "<como isso pode afetar o dia a dia no Brasil/São Paulo: preços, combustível, dólar, empregos, tecnologia...; até 40 palavras; 'não muda o seu dia' é uma boa resposta; 'direto' só para dinheiro, escola, saúde, transporte ou lei que valha aqui>"},
 "notas": {"geral": {"nota": <0-10>, "porque": "<1 frase>"}, "mundo": {"nota": <0-10>, "porque": "<1 frase>"}, "voce": {"nota": <0-10>, "porque": "<1 frase>"}},
 "afirmacoes": [{"tipo": "<um de: ${TIPOS_AFIRMACAO.join(', ')}>", "texto": "<afirmação curta>", "fontes": [<índices das matérias que sustentam>]}],
 "oQueNaoSabemos": "<o que NENHUMA das matérias responde, até 30 palavras; confira todas antes>",
 "oQueAcompanhar": ["<o que observar nos próximos dias>"]
}
A "cadeia" deve ter de 3 a 6 passos, do fato até o Brasil/você. A cadeia, "chegaEmVoce" e "emUmaFrase" precisam ser coerentes entre si. Efeito que as matérias não confirmam (ex.: alta de preço) deve ser descrito como risco potencial, com "pode", nunca como fato. Em "afirmacoes", coloque de 4 a 8 itens.
Cuidados (erros que já aconteceram):
- Cada parte traz informação NOVA: não repita a mesma frase em partes diferentes.
- Frases de até 25 palavras. Todo lugar ou nome citado em "emUmaFrase" precisa ser explicado em "oQueAconteceu". Nada de "podendo", "levanta questões", "evidencia a escalada", "no cenário internacional".
- Se um jornal apurou e os outros repetem, o título diz quem ("..., diz o Washington Post").
- "numeros": até 4, só os que ajudam a entender; "valor" sempre tem algarismo ("unanimidade" não é número); lista vazia se não houver.
- Detalhe que ensina: diga o que exatamente muda, o que já valia antes, quem ganha ou perde e qual é o próximo passo, sempre que as matérias contarem.
- "dataDoFato" e "quando" são o dia em que ACONTECEU, não o dia em que a matéria saiu; se as matérias não dizem, null e "sem data clara".
- Duas datas: o dia do anúncio e o dia de um encontro anterior ficam em frases separadas, cada um com a sua data. "lugar" e "onde" são do fato do título, não do encontro anterior.
- Acordo, trégua, sanção ou lei: diga quando acabaria sem a decisão, o que cada lado dá e o que recebe, e se os dois lados confirmaram. Se só um anunciou, isso vai em "oQueAconteceu".
- UM fato só: se as matérias trazem dois acontecimentos diferentes, conte apenas o principal. O título nunca junta dois assuntos com ponto e vírgula.
- "quemDisse": "disse" sempre em português; fala em outra língua é traduzida inteira, sem deixar pedaço em inglês nem aspas dentro.
- "fato" só quando pelo menos DUAS matérias de fontes diferentes dizem a mesma coisa. Com uma fonte só, use "nao_confirmado".
- Números de mortos, de armas destruídas ou de ataques ditos por um lado do conflito (governo, exército ou imprensa daquele país) são "alegacao", não "fato", a menos que fontes independentes confirmem.
- Copie os números exatamente como estão nas matérias (se a matéria diz "3 lançadores atingidos", não escreva "1 lançador destruído").
- Em "porQueImporta" e na "cadeia", não diga que algo JÁ está acontecendo (ex.: "já afeta o mercado de energia") se as matérias não dizem isso.
- Toda afirmação, inclusive "analise", precisa citar as matérias em que se apoia.
- Se uma matéria diz que o Brasil está envolvido, isso ENTRA em "chegaEmVoce" e no texto. Se falta uma decisão (assinatura, votação, julgamento), diga em "oQueAconteceu" quem decide e o que falta.
- Quem acusa e quem é acusado: a mesma expressão em todas as partes. Um grupo não é o governo do país dele.
- Previsão só com "pode". "literal" só para fala em primeira pessoa copiada; resumo do que a instituição pediu não é literal.
- Não diga que um preço "permanece estável" nem que o Brasil depende de algo se as matérias não dizem.
- Não force uma ligação com o Brasil. Se as matérias não falam de energia, preços ou comércio, não invente um caminho até o seu bolso (ex.: "pode subir o preço da energia"): a cadeia pode terminar dizendo que, por enquanto, não há efeito claro no Brasil, e "chegaEmVoce" pode ser "nenhum".`;

  const pedido = {
    sistema: REGRAS,
    usuario,
    maxTokens: ficha ? 3800 : 6000, // com a lista pronta, sobra pouco para pensar
    pensarPouco: Boolean(ficha),
    validar: (r) => {
      for (const campo of ['titulo', 'emUmaFrase', 'oQueAconteceu', 'porQueImporta', 'oQueNaoSabemos']) {
        if (typeof r[campo] !== 'string' || !r[campo].trim()) throw new Error(`análise sem "${campo}"`);
      }
      for (const n of ['geral', 'mundo', 'voce']) {
        const nota = Number(r.notas?.[n]?.nota);
        if (!Number.isFinite(nota) || nota < 0 || nota > 10) throw new Error(`nota "${n}" inválida`);
        r.notas[n].nota = Math.round(nota);
      }
      if (!Array.isArray(r.cadeia) || r.cadeia.length < 2) throw new Error('cadeia curta demais');
      r.cadeia = r.cadeia.filter((c) => c.passo).map((c) => ({ passo: c.passo, camada: CAMADAS.includes(c.camada) ? c.camada : 'sociedade' }));
      if (!TIPOS_IMPACTO.includes(r.chegaEmVoce?.tipo)) r.chegaEmVoce = { tipo: 'indireto', texto: r.chegaEmVoce?.texto || '' };
      r.afirmacoes = (r.afirmacoes || [])
        .filter((a) => a.texto && TIPOS_AFIRMACAO.includes(a.tipo))
        .map((a) => ({ ...a, fontes: [...new Set((a.fontes || []).filter((i) => Number.isInteger(i) && i >= 0 && i < usadas.length))] }))
        // Garantia no código: "fato" precisa de fontes de pelo menos DOIS PAÍSES
        // diferentes (dois jornais do mesmo país, ainda mais se ele é parte do
        // conflito, não são confirmação independente; revisão de 22/11).
        // Uma fonte só: "não confirmado". Várias, mas todas do mesmo país: "alegação".
        .map((a) => {
          if (a.tipo !== 'fato') return a;
          if (new Set(a.fontes.map((i) => usadas[i].fonte)).size < 2) return { ...a, tipo: 'nao_confirmado' };
          if (new Set(a.fontes.map((i) => usadas[i].pais)).size < 2) return { ...a, tipo: 'alegacao' };
          return a;
        })
        // Afirmação sem nenhuma matéria que a sustente fica de fora.
        .filter((a) => a.fontes.length);
      r.contexto = typeof r.contexto === 'string' ? r.contexto.trim() : '';
      r.numeros = (Array.isArray(r.numeros) ? r.numeros : []).filter((n) => n?.valor && n?.significado)
        .map((n) => ({ valor: String(n.valor), significado: String(n.significado), fontes: [...new Set((n.fontes || []).filter((i) => Number.isInteger(i) && i >= 0 && i < usadas.length))] }))
        .filter((n) => /\d/.test(n.valor) && n.fontes.length && !numerosSuspeitos(`${n.valor} ${n.significado}`, usadas.map((m) => `${m.titulo} ${m.resumo || ''}`).join(' ')).length).slice(0, 4);
      r.oQueAcompanhar = (r.oQueAcompanhar || []).filter(Boolean).slice(0, 5);
      if (r.dataDoFato && !/^\d{4}-\d{2}-\d{2}$/.test(r.dataDoFato)) r.dataDoFato = null;
      // Resumo de 30 segundos: opcional (sem ele, o app usa a 1ª frase de cada parte).
      const r30 = r.emTrintaSegundos || {};
      r.emTrintaSegundos = r30.oQue && r30.porQue && r30.voce ? { oQue: r30.oQue, porQue: r30.porQue, voce: r30.voce } : null;
      // Fatos rápidos, lugar no mapa e quem disse o quê: opcionais.
      const fr = r.fatosRapidos || {};
      r.fatosRapidos = fr.onde || fr.quando || fr.quem ? { onde: fr.onde || '', quando: fr.quando || '', quem: fr.quem || '' } : null;
      r.lugar = typeof r.lugar === 'string' ? r.lugar.trim() : '';
      r.quemDisse = (Array.isArray(r.quemDisse) ? r.quemDisse : [])
        .map((q) => ({ ...q, literal: q.literal === true, fontes: [...new Set((q.fontes || []).filter((i) => Number.isInteger(i) && i >= 0 && i < usadas.length))] }))
        .filter((q) => q.quem && q.disse && q.fontes.length) // sem matéria que confirme, não entra
        .slice(0, 4);
    },
  };
  let escrita;
  try { escrita = await perguntarIA(pedido); } catch (erro) {
    if (!ficha) throw erro;
    // A lista nunca derruba a edição: sem conseguir escrever com ela, vai pelo caminho de antes
    console.log(`  Escrever com a lista falhou (${erro.message.slice(0, 160)}); indo pelo caminho de antes.`);
    await esperar(65000);
    return analisar(fato, hojeData, palavras, publicados, tituloDoFato, false);
  }
  const { resposta, provedor, modelo } = escrita;

  // As fontes citadas vêm dos NOSSOS dados (nome, link, data), não da IA.
  const fontesUsadas = usadas.map((m) => ({
    id: m.fonte, fonte: m.fonteNome, pais: m.pais, visao: m.visao, estatal: m.estatal,
    titulo: m.titulo, link: m.link, publicadoEm: m.publicadoEm,
  }));
  if (ficha) aplicarFicha(resposta, ficha);
  return { analise: resposta, fontesUsadas, usadas, anteriores, ficha, provedor, modelo };
}

// ---------- Programa principal ----------

async function principal() {
  const agora = new Date();
  const hojeData = dataBrasilia(agora);

  if (!temIA()) {
    console.log('Nenhuma chave de IA configurada (GROQ_API_KEY ou OPENROUTER_API_KEY). Análise não executada.');
    const atual = await lerJson('data/app/analise.json', null);
    if (!atual) await gravarJson('data/app/analise.json', { status: 'sem-chave', geradoEm: agora.toISOString() });
    return;
  }

  // Destaque TRAVADO: se o destaque de hoje já saiu, ele fica até amanhã,
  // como a capa de um jornal. Só muda se alguém pedir "refazer o destaque".
  const jaTemHoje = (await lerJson(`data/analises/${hojeData}.json`, { versoes: [] })).versoes.length > 0;
  if (jaTemHoje && process.env.REFAZER_DESTAQUE !== 'sim') {
    console.log(`O destaque de ${hojeData} já saiu e está travado. Nada a fazer (para refazer, use "refazer o destaque").`);
    return;
  }

  const hoje = await lerJson('data/noticias/hoje.json', null);
  if (!hoje) throw new Error('data/noticias/hoje.json não existe: rode a coleta antes.');

  const lista = candidatos(hoje);
  console.log(`Candidatos confirmados: ${lista.length}`);
  if (lista.length === 0) throw new Error('nenhum fato confirmado por duas fontes nas últimas 24 h');

  console.log('1/4 Escolhendo o destaque…');
  const selecao = await selecionar(lista);
  console.log(`  Escolhido pela IA: ${selecao.resposta.destaque.tituloPt}`);

  // Checagem de verdade: o destaque só pode ser um fato confirmado por fontes
  // independentes. Se o escolhido não passar, tenta as reservas, em ordem.
  console.log('2/4 Checando se o fato é verdade…');
  const checagens = await carregarChecadores().catch(() => []);
  // O grupo pode ter juntado duas notícias: ficam só as matérias do fato escolhido,
  // completadas com outras do mesmo fato
  for (const c of [selecao.resposta.destaque, ...(selecao.resposta.reservas || []), ...selecao.resposta.tambemImporta]) {
    const f = lista[c.indice];
    const certas = soDoFato(f.materias, c.palavras);
    if (!certas.length || certas.length === f.materias.length) continue;
    console.log(`  "${c.tituloPt}": ${f.materias.length - certas.length} matérias eram de outro assunto`);
    const mais = await buscarOutrasLinhas(c.palavras, { jaUsadas: f.materias.map((m) => m.link), fontesVistas: certas.map((m) => m.fonte), dias: 2, maximo: 8, minimo: 2, mesmoFato: true }).catch(() => []);
    lista[c.indice] = { ...f, materias: [...certas, ...mais].slice(0, 12) };
  }
  let escolha = null;
  let checagem = null;
  for (const c of [selecao.resposta.destaque, ...(selecao.resposta.reservas || [])]) {
    // Se a checagem der erro, o destaque segue (o selo sai "checagem não feita").
    const ch = await checarFato({ materias: lista[c.indice].materias, palavras: c.palavras, buscaEn: c.buscaEn }, checagens)
      .catch((erro) => CHECAGEM_FALHOU(erro.message));
    console.log(`  "${c.tituloPt}": ${ch.nivel} (${ch.veiculos} veículos, ${ch.paises} países${ch.quem ? `, origem: ${ch.quem}` : ''}; GDELT: ${ch.gdelt ? `${ch.gdelt.paises} países` : 'sem resposta'}; checadores: ${ch.checagens.length})`);
    if (!escolha) { escolha = c; checagem = ch; } // guarda o 1º, caso nenhum passe
    if (passa(ch)) { escolha = c; checagem = ch; break; }
  }
  if (escolha !== selecao.resposta.destaque) console.log(`  Destaque trocado pela reserva: ${escolha.tituloPt}`);
  const destaque = lista[escolha.indice];
  // Os 5 do dia também ganham o selo; um fato desmentido sai da lista.
  for (const t of selecao.resposta.tambemImporta) {
    t.checagem = await checarFato({ materias: lista[t.indice].materias, palavras: t.palavras, buscaEn: t.buscaEn }, checagens).catch(() => null);
  }
  selecao.resposta.tambemImporta = selecao.resposta.tambemImporta.filter((t) => t.indice !== escolha.indice && t.checagem?.nivel !== 'contestado');

  await esperar(65000); // respeita o limite de uso por minuto do plano gratuito
  const tresDias = dataBrasilia(new Date(agora - 3 * 24 * 3600e3));
  const publicados = (await lerJson('data/app/edicoes.json', { edicoes: [] })).edicoes.filter((e) => e.data >= tresDias && e.data < hojeData)
    .flatMap((e) => [e.titulo, ...(e.outros || [])].filter(Boolean).map((x) => `${e.data}: ${x}`)).slice(0, 18);
  console.log('3/4 Analisando o destaque…');
  const { analise, fontesUsadas, usadas, anteriores, ficha, provedor, modelo } = await analisar(destaque, hojeData, escolha.palavras || [], publicados, escolha.tituloPt);

  // Sem a lista de fatos, o caminho de antes: lê mais de cada matéria e reescreve só o texto principal
  if (!ficha) try {
    await esperar(65000);
    const entrou = await aprofundar(analise, usadas, { sistema: REGRAS, hoje: hojeData, publicados });
    console.log(`  Aprofundar: ${entrou.join(', ') || 'nada mudou'}`);
  } catch (erro) { console.log(`  Aprofundar ficou de fora: ${erro.message}`); }
  for (const m of usadas) m.resumo = m.completo || m.resumo; // daqui em diante, quem confere lê o mesmo

  // Complemento (opcional): seta do radar, sinais, termos, datas e frases repetidas
  try {
    await esperar(65000);
    const entrou = await complementar(analise, { materias: usadas, anteriores, hoje: hojeData, sistema: REGRAS });
    console.log(`  Complemento (${anteriores.length} matérias de antes): ${entrou.join(', ') || 'nada passou nas travas'}`);
  } catch (erro) { console.log(`  Complemento ficou de fora: ${erro.message}`); }

  // Etapa 3 (opcional): se falhar, o destaque sai do mesmo jeito, sem os lados.
  let lados = null;
  let outras = [];
  try {
    await esperar(65000);
    console.log('4/4 Como cada lado vê…');
    lados = await comoCadaLadoVe(analise, fontesUsadas.map((f, i) => ({ ...f, resumo: usadas[i].resumo })), escolha.palavras || [], { sistema: REGRAS });
    outras = lados.outras; delete lados.outras;
    analise.comoCadaLadoVe = lados;
    console.log(`  Lados: ${lados.lados.map((l) => l.lado).join(' | ') || 'nenhum'}`);
  } catch (erro) {
    console.log(`  Como cada lado vê ficou de fora: ${erro.message}`);
  }

  // Revisor: uma segunda IA confere o texto com as fontes e corrige sozinha.
  // Vem por último, para conferir também "como cada lado vê".
  let revisao = null;
  const diagnostico = {}; // o motivo do que falhar (para descobrir sem ver o registro do robô)
  try {
    await esperar(65000);
    console.log('  Revisando o texto…');
    revisao = await revisarDestaque(analise, [...usadas, ...anteriores, ...outras]); // as matérias com resumo
    console.log(`  Revisão: ${revisao.conferidas} conferidas, ${revisao.corrigidas} corrigidas`);
  } catch (erro) {
    console.log(`  Revisão ficou de fora: ${erro.message}`);
    conferirComplemento(analise, []); // sem revisor, nada do complemento sai
    diagnostico.revisao = erro.message.slice(0, 300); // fica anotado no destaque
  }

  if (ficha) linhaDaFicha(analise, ficha);
  for (const x of cuidarTexto(analise, usadas)) console.log(`  Texto: ${x}`);

  // As matérias de outros dias só entram na lista de fontes se alguma parte as cita
  if ([...((analise.seta || analise.setaEmTeste)?.antes || []), ...(analise.linhaDoTempo || []), ...(analise.termos || []), ...(analise.numeros || []), ...(analise.quemDisse || [])].some((x) => (Number.isInteger(x) ? [x] : x.fontes).some((i) => i >= usadas.length))) {
    fontesUsadas.push(...anteriores.map((m) => ({ id: m.fonte, fonte: m.fonteNome, pais: m.pais, visao: m.visao, estatal: m.estatal, titulo: m.titulo, link: m.link, publicadoEm: m.publicadoEm, antes: true })));
  }

  // O selo final: a origem que a IA achou entra na conta, e o título de relato diz quem contou
  checagem = refinarNivel(checagem, destaque.materias, analise.origem);
  analise.titulo = atribuirTitulo(analise.titulo, checagem);
  console.log(`  Selo: ${checagem.nivel}${checagem.quem ? ` (${checagem.quem})` : ''}${checagem.nega ? `; ${checagem.nega} nega` : ''}`);

  const edicao = {
    status: 'ok',
    geradoEm: agora.toISOString(),
    dataReferencia: hojeData,
    fuso: FUSO,
    ia: { provedor, modelo, aviso: 'Análise gerada por IA a partir das matérias listadas. Pode conter erros: confira nas fontes.' },
    destaque: {
      fatoId: destaque.id,
      regioes: destaque.regioes,
      temas: destaque.temas,
      imagem: (destaque.materias.find((m) => m.imagem) || {}).imagem || '',
      credito: (destaque.materias.find((m) => m.imagem) || {}).fonteNome || '',
      criterio: escolha.criterio || '',
      ...analise,
      fontesUsadas,
      comoCadaLadoVe: lados,
      checagem,   // o fato é verdade? (selo; ver coletor/checagem.mjs)
      revisao,    // o texto está fiel às fontes? (ver coletor/revisor.mjs)
      ...(Object.keys(diagnostico).length ? { diagnostico } : {}),
    },
    tambemImporta: selecao.resposta.tambemImporta.map((t) => {
      const f = lista[t.indice];
      const comImagem = f.materias.find((m) => m.imagem);
      return {
        fatoId: f.id, tituloPt: t.tituloPt, porQueImporta: t.porQueImporta || '', checagem: t.checagem || null,
        regioes: f.regioes, temas: f.temas, imagem: comImagem?.imagem || '', credito: comImagem?.fonteNome || '',
        // As matérias ficam guardadas junto, para a edição poder ser relida
        // no histórico mesmo depois que a notícia sair do "hoje".
        resumo: (f.materias.find((m) => m.resumo) || {}).resumo || '',
        materias: [...new Map(f.materias.map((m) => [m.link, m])).values()].slice(0, 8).map((m) => ({
          fonte: m.fonteNome, pais: m.pais, visao: m.visao, estatal: m.estatal, tipo: m.tipo,
          titulo: m.titulo, link: m.link, publicadoEm: m.publicadoEm,
        })),
      };
    }),
  };

  // Arquivo do dia com TODAS as versões (a primeira nunca é apagada).
  const doDia = await lerJson(`data/analises/${hojeData}.json`, { data: hojeData, versoes: [] });
  doDia.versoes.push(edicao);
  await gravarJson(`data/analises/${hojeData}.json`, doDia);
  await gravarJson('data/app/analise.json', { ...edicao, versao: doDia.versoes.length });

  // Índice das edições (para a tela "Edições anteriores").
  const indice = await lerJson('data/app/edicoes.json', { edicoes: [] });
  indice.edicoes = indice.edicoes.filter((e) => e.data !== hojeData);
  indice.edicoes.unshift({
    data: hojeData,
    titulo: analise.titulo,
    regiao: destaque.regioes[0],
    imagem: edicao.destaque.imagem,
    notas: { geral: analise.notas.geral.nota, mundo: analise.notas.mundo.nota, voce: analise.notas.voce.nota },
    outros: edicao.tambemImporta.map((t) => t.tituloPt),
  });
  indice.edicoes.sort((a, b) => b.data.localeCompare(a.data));
  await gravarJson('data/app/edicoes.json', indice);

  console.log(`Análise gravada (versão ${doDia.versoes.length} do dia, via ${provedor} / ${modelo}).`);
}

principal().catch(async (erro) => {
  console.error('A análise falhou:', erro.message);
  // Mantém a última análise boa; só registra o problema para o app avisar.
  const atual = await lerJson('data/app/analise.json', {});
  const ultimoErro = { em: new Date().toISOString(), mensagem: erro.message };
  await gravarJson('data/app/analise.json', { ...atual, ultimoErro });
  // analise.json não vai para o repositório (é montado na publicação); o erro vai
  // num arquivo pequeno, que o montador junta de volta (coletor/montar-app.mjs).
  await gravarJson('data/app/situacao.json', { ultimoErro });
  process.exit(1);
});
