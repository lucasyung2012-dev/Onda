// =============================================================
// complemento.mjs — As partes que deixam o destaque mais direto.
//
// Depois que a análise está escrita, UM pedido pequeno à IA traz:
//   - seta:         a história piorou, melhorou ou está igual (só geopolítica,
//                   e só quando há notícia de dias anteriores para comparar);
//   - sinais:       "se X acontecer, quer dizer Y", no lugar de "reações da China";
//   - termos:       palavras difíceis do texto, explicadas em uma linha;
//   - linhaDoTempo: 3 a 5 datas que estão nas matérias;
//   - perguntas:    as perguntas próprias de cada caderno;
//   - trocas:       frases novas no lugar das que repetem outra parte.
// É um pedido separado de propósito: se falhar, a edição sai como antes.
// Tudo passa por travas no código: sem matéria que sustente, ou com número
// que não está nas matérias, a parte não entra. Depois, o revisor precisa
// CONFIRMAR cada item e copiar o trecho que prova; o que ele não confirma sai
// (avaliação de 23/12: "Piorou" passava mesmo com uma trégua assinada).
// =============================================================

import { perguntarIA } from './ia.mjs';
import { parecidas, frasesDe, semMarcas, PROTEGE } from './cuidar.mjs';
import { numerosSuspeitos, trechoPara } from './revisor.mjs';
import { ordemDosPaises } from './manchetes.mjs';

/** As perguntas de cada caderno (o texto é nosso; a IA só responde). */
export const PERGUNTAS = {
  brasil: ['O que muda na prática?', 'Quem decide o próximo passo?'],
  economia: ['Quem ganha e quem perde?', 'Mexe no preço das coisas?'],
  esporte: ['O que muda na disputa?', 'Quem foi decisivo?'],
  ciencia: ['Como funciona?', 'Quão certo é isso?'],
  tecnologia: ['Como funciona?', 'O que muda para quem usa?'],
  saude: ['Quem é afetado?', 'O que já se sabe?'], // nada de recomendar tratamento
  educacao: ['Quem é afetado?', 'Quais são os prazos?'],
  musica: ['Quem está por trás?', 'Onde dá para ouvir ou ver?'],
  cultura: ['Por que isso é especial?', 'Onde dá para ver?'],
  games: ['O que tem de novo?', 'Quem já pode jogar ou usar?'],
  cinema: ['Sobre o que é?', 'Onde e quando dá para ver?'],
};
const DIRECOES = ['piorou', 'igual', 'melhorou'];
const PARTES = ['oQueAconteceu', 'contexto', 'porQueImporta'];
const contar = (s) => String(s).split(/\s+/).filter(Boolean).length;
const texto = (v, max) => { const t = typeof v === 'string' ? semMarcas(v) : ''; return contar(t) <= max ? t : ''; };
const simples = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const lista = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');

/** Frases do contexto e do "por que importa" que só dizem de novo o que outra parte já disse. */
export function repetidas(d) {
  const ditas = [];
  const achadas = [];
  for (const onde of PARTES) {
    const daqui = String(d[onde] || '').split(/\n+/).flatMap(frasesDe);
    if (onde !== 'oQueAconteceu') for (const frase of daqui) if (!PROTEGE.test(frase) && ditas.some((x) => parecidas(x, frase))) achadas.push({ onde, frase });
    ditas.push(...daqui);
  }
  return achadas.slice(0, 3);
}

/**
 * Muda `d` no lugar. `materias` = as que a análise leu; `anteriores` = de outros
 * dias (numeradas depois das outras). Devolve o que entrou, para o registro.
 */
export async function complementar(d, { materias, anteriores = [], area = '', hoje, sistema, modeloGroq = '' }) {
  const todas = [...materias, ...anteriores];
  const ehAntes = (i) => i >= materias.length || Boolean(todas[i]?.antes);
  const comSeta = !area && anteriores.length > 0;
  const perguntas = PERGUNTAS[area] || [];
  const iguais = repetidas(d);
  const acompanhar = (d.oQueAcompanhar || []).filter((x) => typeof x === 'string');
  const nosso = PARTES.map((c) => d[c]).filter(Boolean).join('\n\n');
  const fontesTexto = todas.map((m) => `${m.publicadoEm || ''} ${m.titulo} ${m.resumo || ''}`).join(' ');

  const usuario = `Hoje é ${hoje}. O texto abaixo já está pronto. Complete-o usando apenas as matérias.

MATÉRIAS:
${todas.map((m, i) => `[${i}] ${m.fonteNome}${ehAntes(i) ? ' — DE DIAS ANTERIORES' : ''} — ${String(m.publicadoEm || '').slice(0, 10)}\n${m.titulo}. ${trechoPara(m.resumo, nosso, { comeco: 300, extra: todas.length <= 3 ? 1800 : 300 })}`).join('\n')}

TEXTO PRONTO:
${nosso}

Responda em JSON:
{${comSeta ? `
 "seta": {"direcao": "<piorou, igual ou melhorou: a tensão, comparando as matérias de hoje com as DE DIAS ANTERIORES>", "porque": "<1 frase de até 22 palavras: o que mudou desde então>", "antes": [<índices das matérias anteriores comparadas>], "fontes": [<índices das de hoje>]},` : ''}
 "sinais": [{"item": <número do item da lista "O que acompanhar">, "se": "<o mesmo item, concreto: quem pode fazer o quê, até 14 palavras, começando com 'Se'>", "entao": "<o que isso indicaria, até 16 palavras, sempre com 'pode' ou 'indicaria'>"}],
 "termos": [{"termo": "<palavra, sigla ou nome difícil, copiado EXATAMENTE como está no TEXTO PRONTO>", "explica": "<o que é, em até 18 palavras simples>", "fontes": [<índices; lista vazia se for só o significado da palavra>]}],
 "linhaDoTempo": [{"quando": "<data como está nas matérias, ex.: '21 dez 2026', 'mar 2025', '2014', sempre com o ano>", "oQue": "<o que aconteceu, até 14 palavras>", "fontes": [<índices>]}]${perguntas.length ? `,
 "respostas": [${perguntas.map((p, i) => `{"n": ${i}, "resposta": "<${p} Até 40 palavras; vazio se as matérias não dizem ou se a pergunta não combina com este fato>", "fontes": [<índices>]}`).join(', ')}]` : ''}${iguais.length ? `,
 "trocas": [{"id": <número da frase repetida>, "frase": "<UMA frase nova, até 25 palavras, com informação das matérias que o TEXTO PRONTO ainda não traz; vazio se não houver>"}]` : ''}
}

O que acompanhar:
${acompanhar.map((x, i) => `${i}. ${x}`).join('\n') || '(nada: devolva "sinais": [])'}
${iguais.length ? `\nFrases repetidas:\n${iguais.map((x, i) => `${i}. ${x.frase}`).join('\n')}\n` : ''}
Cuidados:
- "termos": 2 a 4, só os que um estudante de 15 anos não conheceria. Nada de país ou palavra comum.
- "linhaDoTempo": 3 a 5 datas DIFERENTES, da mais antiga para a mais nova, só as escritas nas matérias. Menos de 3? Lista vazia.
- Não invente data, número nem nome. Na dúvida, deixe vazio.${comSeta ? '\n- "seta": se as matérias anteriores tratam de outra coisa, ou não dá para comparar, use null. Manchete mais forte não quer dizer que piorou.' : ''}`;

  const { resposta: r } = await perguntarIA({
    sistema, usuario, maxTokens: 3500, modeloGroq,
    validar: (x) => { if (!x || typeof x !== 'object' || !['sinais', 'termos', 'linhaDoTempo'].some((c) => Array.isArray(x[c]))) throw new Error('complemento vazio'); },
  });

  const certas = (l) => [...new Set((Array.isArray(l) ? l : []).filter((i) => Number.isInteger(i) && i >= 0 && i < todas.length))];
  const semInvencao = (...t) => !numerosSuspeitos(t.join(' '), fontesTexto).length;
  const entrou = [];

  // Trocas primeiro: os termos são procurados no texto final
  for (const x of lista(r.trocas)) {
    const alvo = iguais[x.id];
    const nova = texto(x.frase, 32);
    if (!alvo || contar(nova) < 6 || frasesDe(nova).length !== 1 || !semInvencao(nova)) continue;
    const outras = PARTES.flatMap((c) => String(d[c] || '').split(/\n+/).flatMap(frasesDe)).filter((f) => f !== alvo.frase);
    if (outras.some((f) => parecidas(f, nova)) || !d[alvo.onde].includes(alvo.frase)) continue;
    const depois = /[.!?]$/.test(nova) ? nova : `${nova}.`;
    d[alvo.onde] = d[alvo.onde].replace(alvo.frase, () => depois);
    (d.trocas ||= []).push({ onde: alvo.onde, antes: alvo.frase, depois });
    entrou.push(`troca em ${alvo.onde}`);
  }

  if (comSeta && r.seta && DIRECOES.includes(r.seta.direcao)) {
    const antes = certas(r.seta.antes).filter(ehAntes);
    const fontes = certas(r.seta.fontes).filter((i) => !ehAntes(i));
    const porque = texto(r.seta.porque, 32);
    if (porque && antes.length && fontes.length && semInvencao(porque)) { d.seta = { direcao: r.seta.direcao, porque, antes, fontes }; entrou.push(`seta ${r.seta.direcao}`); }
  }

  // Cada sinal melhora um item que já existia; o que a IA não melhorou fica como estava
  const sinais = acompanhar.map((x) => ({ se: x.replace(/^(?:acompanhar|observar|ver|verificar) se\s+/i, 'Se '), entao: '' }));
  let melhores = 0;
  for (const x of lista(r.sinais)) {
    const se = texto(x.se, 24); const entao = texto(x.entao, 26);
    if (!sinais[x.item] || sinais[x.item].entao || !se || !/^(?:se|caso)\s/i.test(se) || !/\b(?:pode|podem|poderia|poderiam|indicaria|indicariam|indica|sugere|sugeriria)\b/i.test(entao) || !semInvencao(se, entao)) continue;
    sinais[x.item] = { se, entao, original: sinais[x.item].se };
    melhores++;
  }
  if (melhores) { d.sinais = sinais; entrou.push(`${melhores} sinais`); }

  const corrido = simples(PARTES.map((c) => d[c]).filter(Boolean).join(' '));
  const vistos = new Set();
  const termos = lista(r.termos).map((x) => ({ termo: texto(x.termo, 5), explica: texto(x.explica, 28), fontes: certas(x.fontes) })).filter((x) => {
    const t = simples(x.termo);
    if (t.length < 2 || !x.explica || vistos.has(t) || !corrido.includes(t) || !semInvencao(x.explica)) return false;
    return vistos.add(t);
  }).slice(0, 4);
  if (termos.length) { d.termos = termos; entrou.push(`${termos.length} termos`); }

  // "30 de dezembro" lido no dia 23 ainda não aconteceu: não é história
  const MESES = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ');
  const jaFoi = (q) => { const [, dia, mes, ano] = simples(q).match(/^(?:(\d{1,2})\s+(?:de\s+)?)?(?:([a-z]{3})[a-z]*\.?\s+(?:de\s+)?)?((?:1\d|20)\d{2})$/) || []; return Boolean(ano) && (!mes || MESES.includes(mes)) && `${ano}-${mes ? String(MESES.indexOf(mes) + 1).padStart(2, '0') : '00'}-${String(dia || 0).padStart(2, '0')}` <= hoje; };
  const datas = lista(r.linhaDoTempo).map((x) => ({ quando: texto(x.quando, 6), oQue: texto(x.oQue, 24), fontes: certas(x.fontes) }))
    .filter((x, i, l) => jaFoi(x.quando) && x.oQue && x.fontes.length && semInvencao(x.quando, x.oQue) && l.findIndex((y) => y.quando === x.quando) === i).slice(0, 5);
  if (datas.length >= 3) { d.linhaDoTempo = datas; entrou.push(`${datas.length} datas`); }

  const respostas = perguntas.map((pergunta, n) => {
    const x = lista(r.respostas).find((y) => y.n === n) || {};
    return { pergunta, resposta: texto(x.resposta, 60), fontes: certas(x.fontes) };
  }).filter((x) => contar(x.resposta) >= 5 && x.fontes.length && semInvencao(x.resposta) && !(area === 'saude' && /\b(?:tom(?:e|ar)|par(?:e|ar)|suspend\w*|interromp\w*|dose|doses)\b/i.test(x.resposta)) && !/^(?:as mat[eé]rias|n[aã]o (?:h[aá]|foi|foram) (?:informa|divulga))/i.test(x.resposta));
  if (respostas.length) { d.perguntas = respostas; entrou.push(`${respostas.length} perguntas do caderno`); }
  return entrou;
}

/** A seta fica em teste até a gente ler algumas de verdade: é gravada, mas o app não mostra. */
const SETA_NO_AR = false;

const normal = (t) => simples(t).replace(/[^a-z0-9]+/g, ' ').trim();
/** O trecho que o revisor copiou existe mesmo nas matérias? (pelo menos 4 palavras) */
export const existe = (trecho, textos) => { const t = normal(trecho || ''); return t.split(' ').length >= 4 && ` ${normal(textos)} `.includes(` ${t} `); };

// Nomes próprios (o começo de frase não conta) e números: o que o trecho e o item precisam ter em comum
const COMECOS = /^(?:os?|as?|um|uma|the|an?|quando|se|em|no|na|de|do|da|para|por|segundo|desde)$/;
const nomesDe = (t) => (String(t).match(/\p{Lu}[\p{L}\d-]{2,}|\p{Lu}{2,}/gu) || []).map(simples).filter((p) => !COMECOS.test(p)).map((p) => p.slice(0, 5));
/**
 * O trecho fala do MESMO assunto do item? (24/12: "A Ucrânia invadiu a Rússia" passava
 * com o trecho "NATO followed the talks".) Na dúvida, não prova:
 *  - países: o trecho cita algum país do item e, se cita dois, na mesma ordem;
 *  - sem país: o trecho divide com o item um nome próprio ou um número;
 *  - ano passado escrito no item precisa estar na matéria de onde o trecho saiu
 *    (o ano corrente não: a notícia de hoje diz só "terça-feira").
 */
export function provaDe(item, trecho, materias) {
  if (!existe(trecho, materias.join(' | '))) return false;
  const materia = materias.find((m) => existe(trecho, m)) || '';
  const anos = String(item).match(/\b(?:1[5-9]|20)\d{2}\b/g) || [];
  const antigos = anos.filter((a) => Number(a) < new Date().getFullYear());
  if (antigos.some((a) => !materia.includes(a))) return false;
  const paises = ordemDosPaises(item).split('>').filter(Boolean);
  if (paises.length) {
    const noTrecho = ordemDosPaises(trecho).split('>').filter((p) => paises.includes(p));
    return noTrecho.length > 0 && noTrecho.join() === paises.filter((p) => noTrecho.includes(p)).join();
  }
  // Sem a data do começo ("22 dez 2026: ...") e sem a maiúscula de começo de frase
  const corpo = String(item).replace(/^[^:]{4,16}\d{4}: /, '').replace(/(^|[.?!:]\s+)(\p{Lu})(?=\p{Ll})/gu, (_, x, l) => x + l.toLowerCase());
  const numeros = [...(corpo.match(/\d+/g) || []), ...antigos];
  const nomes = nomesDe(corpo); const doTrecho = nomesDe(trecho);
  if (!numeros.length && !nomes.length) return true;
  return nomes.some((n) => doTrecho.includes(n)) || numeros.some((n) => (String(trecho).match(/\d+/g) || []).includes(n));
}
/** Termo que fala de país ou organização precisa de prova; palavra comum ("contramedidas"), não. */
const pedeProva = (x) => Boolean(ordemDosPaises(x.explica)) || /\s\p{Lu}\p{L}{2,}/u.test(x.explica);

/** O que o revisor precisa CONFIRMAR, um por um (o que ele não confirma não entra). */
export const itensParaConfirmar = (d) => [
  ...(d.seta ? [['seta', `Desde os dias anteriores a situação ${d.seta.direcao === 'igual' ? 'ESTÁ IGUAL' : d.seta.direcao.toUpperCase()}. Motivo: ${d.seta.porque}`]] : []),
  ...(d.sinais || []).map((x, i) => [`sinais[${i}]`, x.entao && `${x.se}: ${x.entao}`]),
  ...(d.termos || []).map((x, i) => [`termos[${i}]`, `${x.termo} = ${x.explica}`]),
  ...(d.linhaDoTempo || []).map((x, i) => [`linhaDoTempo[${i}]`, `${x.quando}: ${x.oQue}`]),
  ...(d.perguntas || []).map((x, i) => [`perguntas[${i}]`, `${x.pergunta} ${x.resposta}`]),
  ...(d.trocas || []).map((x, i) => [`trocas[${i}]`, x.depois]),
].filter(([, v]) => v);

export const PEDIDO_CONFIRMAR = (itens) => (itens.length ? `

ITENS PARA CONFIRMAR (não entram em "problemas"):
${itens.map(([id, v]) => `[${id}] ${v}`).join('\n')}
Acrescente ao JSON: "confirmacoes": [{"id": "<endereço>", "confirma": <true ou false>, "trecho": "<5 a 12 palavras seguidas, COPIADAS de uma fonte e na língua dela, que provam o item>"}], uma para cada item. Na dúvida, false.
- linhaDoTempo, perguntas, trocas: true só se uma fonte diz isso, com o mesmo sujeito e o mesmo sentido. O trecho tem de citar os mesmos nomes ou números do item.
- termos: true só se a explicação está certa. Se ela cita um país ou uma organização, copie o trecho que prova; senão, "trecho" pode ficar vazio.
- sinais: true só se a consequência é lógica, sem exagero e no sentido certo ("trecho" pode ficar vazio).
- seta: confira a DIREÇÃO contra as fontes de hoje e as de antes. Trégua, acordo ou recuo não é "piorou". Copie em "trecho" uma fonte de hoje e em "trechoAntes" uma DE DIAS ANTERIORES sobre o mesmo assunto.` : '');

/**
 * Fica só o que o revisor confirmou e provou. Sem revisão (`confirmacoes` vazio),
 * sai tudo e o texto volta a ser o que era antes do complemento.
 */
export function conferirComplemento(d, confirmacoes, { materias = [], anteriores = [], problemas = [] } = {}) {
  const lidas = (l) => l.map((m) => `${m.titulo} ${m.resumo || ''}`);
  const doDia = lidas(materias.filter((m) => !m.antes)); const deAntes = lidas([...anteriores, ...materias.filter((m) => m.antes)]);
  const itens = Object.fromEntries(itensParaConfirmar(d));
  // Confirmou e, na mesma resposta, apontou problema no item? Vale o problema.
  const toca = (id, x) => problemas.some((p) => { const o = String(p.onde || '').replace(/^\[(.*)\]$/, '$1'); const t = String(p.trecho || '').trim(); return o === id || o.startsWith(`${id}.`) || (x?.depois && o === x.onde && t.length > 8 && (x.depois.includes(t) || t.includes(x.depois))); });
  const de = Object.fromEntries((Array.isArray(confirmacoes) ? confirmacoes : []).filter((c) => c?.id).map((c) => [String(c.id).replace(/^\[(.*)\]$/, '$1'), c]));
  const negados = Object.keys(itens).filter((id) => de[id] && de[id].confirma !== true).length;
  const mudos = Object.keys(itens).filter((id) => !de[id]).length;
  const ok = (id, provar, x) => de[id]?.confirma === true && !toca(id, x) && (!provar || provaDe(x?.explica || itens[id], de[id].trecho, [...doDia, ...deAntes]));
  const sairam = [];
  const manter = (campo, provar) => {
    if (!d[campo]) return;
    d[campo] = d[campo].filter((x, i) => ok(`${campo}[${i}]`, typeof provar === 'function' ? provar(x) : provar, campo === 'termos' ? x : undefined) || !sairam.push(`${campo}[${i}]`));
    if (!d[campo].length) delete d[campo];
  };
  if (d.seta) {
    if (ok('seta') && existe(de.seta.trecho, doDia.join(' | ')) && existe(de.seta.trechoAntes, deAntes.join(' | '))) { if (!SETA_NO_AR) d.setaEmTeste = d.seta; } else { sairam.push('seta'); delete d.seta; }
    if (!SETA_NO_AR) delete d.seta;
  }
  (d.trocas || []).forEach((x, i) => {
    if (ok(`trocas[${i}]`, true, x)) return;
    if (d[x.onde]?.includes(x.depois)) d[x.onde] = d[x.onde].replace(x.depois, () => x.antes);
    sairam.push(`trocas[${i}]`);
  });
  delete d.trocas;
  if (d.sinais) {
    d.sinais = d.sinais.map((x, i) => { if (!x.entao || ok(`sinais[${i}]`)) return { se: x.se, entao: x.entao }; sairam.push(`sinais[${i}]`); return { se: x.original, entao: '' }; });
    if (d.sinais.some((x) => x.entao)) d.oQueAcompanhar = d.sinais.map((x) => x.se); // áudio e desafio usam a lista simples
    else delete d.sinais;
  }
  manter('termos', pedeProva); manter('linhaDoTempo', true); manter('perguntas', true);
  if (d.linhaDoTempo?.length < 3) { delete d.linhaDoTempo; sairam.push('linhaDoTempo (menos de 3)'); }
  if (sairam.length) console.log(`  Complemento, sem confirmação: ${sairam.join(', ')} (${negados} negados, ${mudos} sem resposta, o resto sem prova)`);
}
