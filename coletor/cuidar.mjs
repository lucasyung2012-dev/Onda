// =============================================================
// cuidar.mjs — As travas de texto do destaque, no código (sem IA).
//
// A IA recebe limites e regras, mas nem sempre obedece. Aqui o robô garante:
//   - sem marcas de fonte no meio do texto ("(fonte [2])", "[0]");
//   - cada parte com tamanho máximo, cortada por frase inteira;
//   - a frase que só repete outra, com as mesmas palavras na mesma ordem, sai;
//   - o pedaço vazio da frase ("..., o que reforça a importância") sai, o fato fica;
//   - frase que ficou em inglês sai;
//   - o tipo do impacto combina com a nota ("direto" com nota 1 não existe);
//   - "declaração" precisa ter alguém dizendo alguma coisa.
// Na dúvida, o texto fica. Nunca sai frase com negação, condição, atribuição,
// número ou nome novo, e nenhuma parte fica vazia (avaliação de 23/12: a trava
// tinha apagado "a Rússia não atacou, segundo Moscou" como se fosse repetição).
// =============================================================

import { travar } from './travas.mjs';

const LIMITES = { oQueAconteceu: 200, contexto: 95, porQueImporta: 85 }; // em palavras
const VAZIO = '(?:levanta (?:quest|d[uú]vid|preocupa)|evidencia a (?:escalada|import)|refor[cç]a (?:o peso|a import[aâ]ncia|a relev[aâ]ncia)|(?:[eé] )?um marco (?:importante|hist[oó]rico)|no cen[aá]rio internacional)';
// Só é vazio se não vier nada concreto depois ("dúvidas sobre a autoria do ataque" fica)
const FIM_VAZIO = new RegExp(`,\\s+(?:o que|e isso|algo que|fato que|e)?\\s*${VAZIO}(?![^.]*\\b(?:sobre|porque|pois|que|quanto|ap[oó]s|quando)\\b)[^,.;]*(?=[.!?]?$)`, 'i');
const COMECO_VAZIO = /^(?:vale|[eé] importante) (?:lembrar|ressaltar|destacar|notar) que\s+/i;
const SO_VAZIO = new RegExp(`\\b${VAZIO}`, 'i');
// Palavras que mudam o sentido: a frase que tem uma delas não sai por repetição nem por tamanho
export const PROTEGE = /\b(?:n[aã]o|nunca|jamais|nem|sem|s[oó]|somente|apenas|se|caso|exceto|mas|por[eé]m|segundo|de acordo|desment\w*|neg(?:a|ou|am|aram|ando)|rejeit\w*|refut\w*|descart\w*|recus\w*|contest\w*|alega\w*|suposto|suposta|teria|teriam)\b/i;
// Depois do limite de tamanho, só entra quem nega ou avisa que não há confirmação
const DESMENTE = /\b(?:desment\w*|neg(?:a|ou|am|aram|ando)|rejeit\w*|refut\w*|contest\w*|n[aã]o (?:foi|foram|h[aá]|est[aá]|se sabe|confirm\w*)[^.]*)\b/i;
const INGLES = /\b(?:the|and|with|from|that|which|have|has|were|was|their|this|would|after|said|says)\b/gi;
const FALA = /\b(?:diss|diz|afirm|declar|neg|anunci|acus|defend|prome|amea|pedi|pede|critic|alert|inform|segundo|garant|confirm|admit|cham|respond|avis|consider|descart|rejeit|exig|cobr|prop[oõô]|reconhec|classific|recus|contest|negoci|avali|revel|coment|pediu|quer )/i;
const VAZIAS = new Set('para pelo pela pelos pelas como mais menos sobre entre uma umas uns dos das nos nas por que com sem seu sua seus suas ser foi são está estão após ainda também quando onde este esta esse essa isso não'.split(' '));

export const semMarcas = (s) => String(s || '')
  .replace(/\s*\((?:\s*(?:fontes?|sources?)\s*[;,]?)+\s*\)/gi, '') // "(fonte; fonte)"
  .replace(/\s*\((?:fontes?|sources?|mat[eé]rias?)\s*\[?[\d,\se]+\]?\)/gi, '')
  .replace(/(?:\s+(?:em|in))?\s*\[\d+(?:\s*,\s*\d+)*\](?:\s*(?:,|e|and)\s*\[\d+(?:\s*,\s*\d+)*\])*/g, '') // "nos textos [3] e [4]", "críticas em [5] mostram"
  .replace(/,?\s*conforme (?:descrito|citado|mostrado) nos textos(?=[.,;]|$)/gi, '')
  .replace(/[ \t]{2,}/g, ' ').trim();

// Não corta em "3.500", "Dr. Fulano" nem "U.S. Navy"
export const frasesDe = (p) => (p.match(/[\s\S]*?(?:(?<!\b(?:Dr|Dra|Sr|Sra|St|[Gg]en|[Pp]rof|[A-Z]))[.!?]["”’)]?(?=\s+["“]?[A-ZÀ-Ú0-9])|$)/g) || [p]).map((f) => f.trim()).filter(Boolean);
const contar = (s) => String(s).split(/\s+/).filter(Boolean).length;
const fortes = (s) => new Set(String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z]{4,}/g)?.filter((p) => !VAZIAS.has(p)) || []);
const numeros = (s) => String(s).match(/\d+(?:[.,]\d+)*/g) || [];

/** A mesma "primeira vez" com dois anos na aula (23/12: transplante em 1956 na linha do tempo e 1958 na curiosidade). */
export function anoEmConflito(frase, linha = []) {
  const ano = (s) => String(s).match(/\b1\d{3}\b|\b20\d{2}\b/)?.[0];
  if (!ano(frase) || !/primeir/i.test(frase)) return false;
  const palavras = (s) => new Set([...fortes(s)].filter((p) => !/^(?:primeir|celula|tronco)/.test(p)));
  const x = palavras(frase);
  return linha.some((l) => /primeir/i.test(l.oQue) && ano(l.quando) && ano(l.quando) !== ano(frase) && [...palavras(l.oQue)].some((p) => x.has(p)));
}

/** No máximo 2 números do mesmo estudo ou ensaio (mesma fonte e mesmo ano). */
export function numerosVariados(lista = []) {
  const grupo = (n) => `${n.fonte}|${String(n.significado).match(/\b(?:19|20)\d{2}\b/)?.[0] || ''}`;
  const estudos = new Set(lista.filter((n) => /\b(?:ensaio|estudo)\b/i.test(n.significado)).map(grupo));
  const vistos = {};
  return lista.filter((n) => !estudos.has(grupo(n)) || (vistos[grupo(n)] = (vistos[grupo(n)] || 0) + 1) <= 2);
}

/** Frase parecida: 60% das palavras fortes da menor também estão na outra. */
export function parecidas(a, b) {
  const x = fortes(a); const y = fortes(b);
  const menor = x.size <= y.size ? x : y; const maior = menor === x ? y : x;
  if (menor.size < 4) return false;
  return [...menor].filter((p) => maior.has(p)).length / menor.size >= 0.6;
}

/** Nomes próprios da frase (a primeira palavra só conta se for sigla). */
const nomes = (f) => (f.replace(/^["“'‘]?/, '').match(/(?<=[\s(“"])[A-ZÀ-Ú][\wÀ-ú-]+|^[A-Z]{2,}\b/g) || []);
// Todas as palavras da frase, na mesma ordem, dentro da outra: "a Rússia atacou a
// Ucrânia" não repete "a Ucrânia atacou a Rússia", nem "caiu" repete "subiu".
const LIGACAO = /^(?:[aeo]s?|um|uma|de|d[aeo]s?|n[ao]s?|em|por|pel[ao]s?|para|com|ao?s?|que|foi|foram|e)$/;
const palavrasDe = (s) => (String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || []).filter((p) => !LIGACAO.test(p));
function mesmaOrdem(f, outra) {
  const la = palavrasDe(outra);
  let i = 0;
  return palavrasDe(f).every((p) => { i = la.indexOf(p, i) + 1; return i > 0; });
}
/** Tudo que a frase diz já estava na outra? (mesmas palavras, números e nomes) */
const soRepete = (f, outra) => parecidas(outra, f) && !PROTEGE.test(f) && numeros(f).every((n) => outra.includes(n)) && nomes(f).every((n) => outra.includes(n))
  && mesmaOrdem(f, outra);

/** Tira só o pedaço vazio da frase; devolve '' se não sobrar nada que informe. */
function semEnchimento(f) {
  let t = f.replace(COMECO_VAZIO, '');
  if (t !== f) t = t.charAt(0).toUpperCase() + t.slice(1);
  t = t.replace(FIM_VAZIO, '');
  if (t !== f && !/[.!?]["”’)]?$/.test(t)) t += '.';
  return SO_VAZIO.test(t) && !PROTEGE.test(t) && !numeros(t).length && !nomes(t).length && contar(t) <= 14 ? '' : t;
}

/**
 * "Bill" é projeto: só vira lei depois de assinado (teste de 23/12: "Congresso aprova
 * lei" quando o presidente ainda nem tinha decidido). Vale se nenhuma matéria falar em sanção.
 */
function projetoNaoELei(d, materias) {
  const fontes = materias.map((m) => `${m.titulo} ${m.resumo || ''}`).join(' ');
  if (!/\b(?:bill|projeto de lei|PL)\b/i.test(fontes) || /\b(?:signed (?:it )?into law|signs? .{0,30}(?:into law|bill)|became law|sancion(?:a|ou|ada)|promulg\w+)\b/i.test(fontes)) return 0;
  let n = 0;
  const trocar = (s) => s.replace(/\b(aprov\w+)\s+(a |uma )?(nova )?lei\b/gi, (_, v, artigo, nova) => { n++; return `${v} ${artigo ? (/^a/i.test(artigo) ? 'o ' : 'um ') : ''}${nova ? 'novo ' : ''}projeto de lei`; })
    .replace(/\b(aprovação) d(a|e uma) lei\b/gi, (_, v, a) => { n++; return `${v} d${a === 'a' ? 'o' : 'e um'} projeto de lei`; });
  const andar = (o) => { for (const [k, v] of Object.entries(o || {})) { if (['fontesUsadas', 'fontes', 'link', 'url', 'midia', 'checagem', 'revisao'].includes(k)) continue; if (typeof v === 'string') o[k] = trocar(v); else if (v && typeof v === 'object') andar(v); } };
  andar(d);
  return n;
}
const CASA = { no: 'na', do: 'da', ao: 'à', o: 'a', pelo: 'pela', No: 'Na', Do: 'Da', Ao: 'À', O: 'A', Pelo: 'Pela' };
/** "no House" vira "na Câmara"; "1.1%" vira "1,1%". */
const emPortuguesClaro = (s) => s.replace(/\b([Nn]o|[Dd]o|[Aa]o|[Oo]|[Pp]elo) House\b(?! of (?!Representatives)| [A-Z])(?: of Representatives)?/g, (_, a) => `${CASA[a] || 'a'} Câmara`)
  .replace(/(\d)\.(\d{1,2})(?=\s?%)/g, '$1,$2');

const emIngles = (f) => (f.match(INGLES) || []).length >= 3;

/** Arruma o destaque no lugar e devolve a lista do que mudou (vai para o registro do robô). */
export function cuidarTexto(d, materias = []) {
  const feitos = travar(d, materias);
  const leis = projetoNaoELei(d, materias);
  if (leis) feitos.push(`"lei" → "projeto de lei" (${leis}x: nenhuma matéria fala em sanção)`);
  const andar = (o) => { // tira as marcas de fonte de todos os textos (menos títulos e links das matérias)
    for (const [k, v] of Object.entries(o || {})) {
      if (['fontesUsadas', 'fontes', 'link', 'url', 'imagem', 'midia', 'fotos', 'palavras', 'origem', 'checagem'].includes(k)) continue;
      if (typeof v === 'string') o[k] = emPortuguesClaro(semMarcas(v)); else if (v && typeof v === 'object') andar(v);
    }
  };
  andar(d);

  // "Literal" é a frase como saiu numa matéria em português; tradução e resumo não são (25/12: "China pede que..." como fala exata)
  if (materias.length) {
    const liso = (s) => palavrasDe(s).join(' ');
    const tudoLido = liso(materias.map((m) => `${m.titulo} ${m.resumo || ''}`).join(' '));
    for (const q of d.quemDisse || []) if (q.literal && !tudoLido.includes(liso(q.disse))) { q.literal = false; feitos.push(`fala de ${q.quem} não é literal`); }
  }
  // O fato do título na linha do tempo tem a mesma data da ficha (25/12: "25 dez" para um anúncio do dia 24)
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.dataDoFato || '') && d.linhaDoTempo?.length) {
    const [a, m, dd] = d.dataDoFato.split('-').map(Number);
    const certa = `${dd} ${'jan fev mar abr mai jun jul ago set out nov dez'.split(' ')[m - 1]} ${a}`;
    const x = d.linhaDoTempo.at(-1);
    const dia = Number(x.quando.match(/^(\d{1,2}) /)?.[1]);
    if (x.quando.endsWith(certa.replace(/^\d+/, '')) && dia === dd + 1 && parecidas(x.oQue, `${d.titulo} ${d.emUmaFrase}`)) { x.quando = certa; feitos.push(`linha do tempo: o fato é de ${certa}`); }
  }

  const jaDitas = [];
  for (const campo of ['oQueAconteceu', 'contexto', 'porQueImporta']) {
    if (typeof d[campo] !== 'string' || !d[campo]) continue;
    let restam = LIMITES[campo];
    let usadas = 0;
    let cortou = false;
    const notas = [];
    const paragrafos = d[campo].split(/\n+/).map((p) => frasesDe(p).map((original, i, todas) => {
      if (emIngles(original)) { notas.push(`${campo}: frase em inglês saiu`); return ''; }
      const f = semEnchimento(original);
      if (f !== original) notas.push(`${campo}: tirou enchimento`);
      if (!f) return '';
      const igual = jaDitas.find((x) => soRepete(f, x.f));
      // "Isso beneficia..." precisa da frase de antes para fazer sentido
      const seguinte = /^(?:isso|isto|ele|ela|eles|elas|ess[ea]s?|est[ea]s?|com isso|por isso|assim)\b/i.test(todas[i + 1] || '');
      if (igual && !seguinte) { notas.push(`${campo}: repetia ${igual.campo}`); return ''; }
      // A primeira frase entra sempre; depois do limite, só o que muda o sentido
      if (usadas && (cortou || contar(f) > restam)) { cortou = true; if (!DESMENTE.test(f)) return ''; }
      restam -= contar(f);
      usadas++;
      return f;
    }).filter(Boolean).join(' ')).filter(Boolean);
    // Nenhuma parte fica vazia por causa das travas: na dúvida, fica o original
    if (!paragrafos.length) { for (const f of frasesDe(d[campo])) jaDitas.push({ campo, f }); continue; }
    if (cortou) notas.push(`${campo}: cortado em ${LIMITES[campo]} palavras`);
    feitos.push(...notas);
    d[campo] = paragrafos.join('\n\n');
    for (const p of paragrafos) for (const f of frasesDe(p)) jaDitas.push({ campo, f });
  }

  // O tipo do impacto precisa combinar com a nota "você"
  const nota = d.notas?.voce?.nota;
  if (Number.isFinite(nota) && d.chegaEmVoce?.tipo) {
    if (d.chegaEmVoce.tipo === 'nenhum' && nota > 2) { d.notas.voce.nota = 2; feitos.push(`nota "você" ${nota} → 2 (impacto "nenhum")`); }
    if (d.chegaEmVoce.tipo === 'direto' && nota < 5) { d.chegaEmVoce.tipo = 'indireto'; feitos.push(`impacto direto → indireto (nota ${nota})`); }
  }
  // "Declaração" sem ninguém falando é só informação ainda não confirmada
  for (const a of d.afirmacoes || []) if (a.tipo === 'declaracao' && !FALA.test(a.texto)) { a.tipo = 'nao_confirmado'; feitos.push('declaração sem quem disse → não confirmado'); }
  return feitos;
}
