// =============================================================
// apurar.mjs — Fatos primeiro, texto depois.
//
// Até 25/12 a IA escrevia a ficha inteira de uma vez e o mesmo fato saía certo
// num lugar e errado em outro ("331 a 0" na Câmara, no texto; no Senado, no quadro).
// Agora UM pedido só anota: fatos, números, datas e falas, cada um com o trecho
// copiado da matéria. O CÓDIGO confere se o trecho existe mesmo naquela matéria,
// se os números são de lá e se a data combina com o dia da semana. O que não
// passa sai da lista ANTES de alguém escrever.
// Quem escreve recebe a lista; o quadro de números, as falas e a linha do tempo
// são copiados dela, sem a IA escrever de novo.
// Se falhar, o destaque sai pelo caminho de antes (coletor/aprofundar.mjs).
// =============================================================

import { perguntarIA } from './ia.mjs';
import { numerosSuspeitos } from './revisor.mjs';
import { existe } from './complemento.mjs';
import { semMarcas } from './cuidar.mjs';

const TOTAL = 13000; // letras de matéria no pedido
const MESES = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ');
const DIAS = [/\b(?:domingo|sunday)\b/i, /\b(?:segunda-feira|monday)\b/i, /\b(?:ter[çc]a-feira|tuesday)\b/i, /\b(?:quarta-feira|wednesday)\b/i, /\b(?:quinta-feira|thursday)\b/i, /\b(?:sexta-feira|friday)\b/i, /\b(?:s[áa]bado|saturday)\b/i];
const TIPOS = ['fato', 'declaracao', 'alegacao', 'previsao'];
const limpo = (v) => (typeof v === 'string' ? semMarcas(v).trim() : '');
const lista = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');
const lida = (m) => `${m.publicadoEm || ''} ${m.titulo} ${m.completo || m.resumo || ''}`;

/** Casa certa: "Senado" não se prova com um trecho que só fala da Câmara, nem o contrário. */
export function casaTrocada(item, trecho) {
  const senado = /\b(?:senado|senate|senadores|senators)\b/i; const camara = /\b(?:c[âa]mara|house|deputados|representatives)\b/i;
  const s = senado.test(item); const c = camara.test(item);
  const ts = senado.test(trecho); const tc = camara.test(trecho);
  return (s && !c && tc && !ts) || (c && !s && ts && !tc);
}

/** A data anotada combina com o que a matéria diz? `q` = AAAA, AAAA-MM ou AAAA-MM-DD. */
export function dataCerta(q, trecho, materia, hoje) {
  const [, ano, mes, dia] = String(q).match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/) || [];
  if (!ano || q > hoje) return false;
  if (!dia) return lida(materia).includes(ano) || String(materia.publicadoEm || '').startsWith(ano);
  const d = new Date(`${q}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(dia) || !mes) return false;
  // O trecho diz "quinta-feira"? Então o dia tem de cair numa quinta
  const ditos = DIAS.map((r, i) => (r.test(trecho) ? i : -1)).filter((i) => i >= 0);
  if (ditos.length) return ditos.includes(d.getUTCDay());
  const saiu = Date.parse(materia.publicadoEm || '');
  const perto = Number.isFinite(saiu) && Math.abs(saiu - d.getTime()) < 2.5 * 24 * 3600e3;
  return perto || new RegExp(`\\b0?${Number(dia)}\\b`).test(lida(materia).replace(/^\S+/, ''));
}

export const dataCurta = (q) => { const [a, m, d] = String(q).split('-'); return [d && Number(d), m && MESES[Number(m) - 1], a].filter(Boolean).join(' '); };

/** Tira da lista o que não se prova. Devolve a ficha limpa e o que saiu (para o registro). */
export function conferirFicha(r, materias, hoje) {
  const sairam = [];
  const passa = (x, texto, nome) => {
    const m = materias[x.fonte];
    const trecho = String(x.trecho || '').split(/\.{3}|…|\[[^\]]*\]/).sort((a, b) => b.length - a.length)[0];
    const motivo = !texto ? 'vazio' : !m ? 'sem matéria' : !existe(trecho, lida(m)) ? 'trecho não está na matéria'
      : casaTrocada(texto, x.trecho) ? 'trocou Câmara e Senado'
        : numerosSuspeitos(texto, lida(m)).length ? `número que não está na matéria (${numerosSuspeitos(texto, lida(m)).join(', ')})` : '';
    if (motivo) sairam.push(`${nome}: ${motivo}`);
    return !motivo;
  };
  const f = r.fato || {};
  const ficha = {
    situacao: limpo(r.situacao), acusacao: limpo(r.acusacao),
    onde: limpo(f.onde), quando: null,
    fatos: lista(r.fatos).map((x) => ({ texto: limpo(x.texto), tipo: TIPOS.includes(x.tipo) ? x.tipo : 'fato', trecho: x.trecho, fonte: x.fonte })).filter((x, i) => passa(x, x.texto, `fato ${i + 1}`)),
    numeros: lista(r.numeros).map((x) => ({ valor: limpo(String(x.valor ?? '')), significado: limpo(x.significado), trecho: x.trecho, fonte: x.fonte }))
      .filter((x, i) => /\d/.test(x.valor) && passa(x, x.significado && `${x.valor} ${x.significado}`, `número ${i + 1}`)).slice(0, 4),
    datas: lista(r.datas).map((x) => ({ quando: String(x.quando || '').slice(0, 10), oQue: limpo(x.oQue), trecho: x.trecho, fonte: x.fonte }))
      .filter((x, i) => passa(x, x.oQue, `data ${i + 1}`) && (dataCerta(x.quando, x.trecho, materias[x.fonte], hoje) || !sairam.push(`data ${i + 1}: ${x.quando} não combina com a matéria`)))
      .sort((a, b) => a.quando.localeCompare(b.quando)).filter((x, i, l) => l.findIndex((y) => y.quando === x.quando) === i),
    falas: lista(r.falas).map((x) => ({ quem: limpo(x.quem), cargo: limpo(x.cargo), disse: limpo(x.disse), trecho: x.trecho, fonte: x.fonte })).filter((x, i) => x.quem && passa(x, x.disse, `fala ${i + 1}`)).slice(0, 4),
  };
  if (materias[f.fonte] && existe(f.trecho, lida(materias[f.fonte])) && dataCerta(String(f.quando || ''), f.trecho, materias[f.fonte], hoje)) ficha.quando = f.quando;
  return { ficha, sairam };
}

/** Lê as matérias e devolve só o que se prova. Lança erro se sobrar pouco. */
export async function apurar(materias, { titulo, sistema, hoje, modeloGroq = '' }) {
  const cota = Math.max(700, Math.min(3600, Math.floor(TOTAL / Math.max(1, materias.length))));
  const texto = materias.map((m, i) => `[${i}] ${m.fonteNome}${m.antes ? ' — DE DIAS ANTERIORES' : ''} — publicada em ${String(m.publicadoEm || '').slice(0, 10)}\nTítulo: ${m.titulo}\n${String(m.completo || m.resumo || '').slice(0, cota)}`).join('\n\n');
  let sairam = [];
  let ficha = null;
  await perguntarIA({
    sistema, modeloGroq, maxTokens: 5000,
    usuario: `Hoje é ${hoje}. Você é o APURADOR: ainda não escreve a notícia, só anota o que as matérias provam sobre este fato: ${titulo}

MATÉRIAS:
${texto}

JSON:
{"fato": {"onde": "<cidade e país>", "quando": "<AAAA-MM-DD em que o fato do título aconteceu, ou null>", "fonte": <índice>, "trecho": "<trecho que mostra a data>"},
 "situacao": "<em que pé está, em 1 frase exata: o que já foi feito, por quem, e o que ainda falta>",
 "acusacao": "<só se alguém acusa alguém: a expressão única a usar, ex.: 'hackers chineses, segundo autoridades dos EUA'; senão, vazio>",
 "fatos": [{"texto": "<1 informação, em português, até 25 palavras, com o nome de quem fez>", "tipo": "<fato, declaracao, alegacao ou previsao>", "fonte": <índice>, "trecho": "<5 a 15 palavras seguidas COPIADAS dessa matéria, na língua dela>"}],
 "numeros": [{"valor": "<número com a unidade>", "significado": "<de quem ou do que é esse número>", "fonte": <índice>, "trecho": "<cópia>"}],
 "datas": [{"quando": "<AAAA-MM-DD, AAAA-MM ou AAAA>", "oQue": "<o que aconteceu nesse dia, até 14 palavras>", "fonte": <índice>, "trecho": "<cópia>"}],
 "falas": [{"quem": "<nome>", "cargo": "<cargo e país>", "disse": "<a fala inteira em português>", "fonte": <índice>, "trecho": "<cópia do original>"}]}
Regras:
- "trecho" é cópia, letra por letra, da matéria do índice "fonte": sem traduzir, sem juntar pedaços, sem reticências. O computador confere; o que não bater é jogado fora.
- "fatos": de 12 a 16, cada um diferente. Cubra tudo o que as matérias respondem: o que exatamente muda; o que fica de fora; por que agora; quem ganha e quem perde; o que cada lado diz; o que veio antes; o que falta acontecer; como a pessoa se protege ou usa; efeito no Brasil.
- UM acontecimento só. Matéria que trata de outro assunto: ignore.
- "Senate" é o Senado, "House" é a Câmara. Projeto não é lei. "Vai assinar" não é "assinou".
- Dia da semana numa matéria conta a partir do dia em que ela saiu. Não sabe a data? Não anote.
- "numeros": até 4, os que ajudam a entender. "datas": até 5, só do passado, de antes até hoje. "falas": até 3, de pessoas ou órgãos envolvidos, nunca do jornal.`,
    validar: (r) => {
      ({ ficha, sairam } = conferirFicha(r, materias, hoje));
      if (ficha.fatos.length < 5) throw new Error(`só ${ficha.fatos.length} fatos com prova (${sairam.slice(0, 4).join('; ')})`);
    },
  });
  console.log(`  Fatos primeiro: ${ficha.fatos.length} fatos, ${ficha.numeros.length} números, ${ficha.datas.length} datas, ${ficha.falas.length} falas com prova${sairam.length ? `; fora: ${sairam.join('; ')}` : ''}`);
  return ficha;
}

/** O que vai no pedido de quem escreve. */
export const blocoDaFicha = (f) => `FATOS CONFERIDOS (já provados; escreva a partir DESTA lista):
Situação: ${f.situacao}${f.acusacao ? `\nQuem acusa e quem é acusado, sempre assim: ${f.acusacao}` : ''}${f.quando ? `\nO fato aconteceu em ${f.quando}.` : ''}
${f.fatos.map((x) => `- (${x.tipo}) ${x.texto} [${x.fonte}]`).join('\n')}
${f.numeros.map((x) => `- (número) ${x.valor}: ${x.significado} [${x.fonte}]`).join('\n')}
${f.datas.map((x) => `- (data) ${dataCurta(x.quando)}: ${x.oQue} [${x.fonte}]`).join('\n')}
${f.falas.map((x) => `- (fala) ${x.quem}, ${x.cargo}: "${x.disse}" [${x.fonte}]`).join('\n')}

Como usar a lista:
- Nome, número, data e acusação só se estiverem nela, com o mesmo dono. As matérias abaixo servem só para entender.
- Todo fato importante da lista aparece em alguma parte. O que é "declaracao" ou "alegacao" diz quem disse; "previsao" leva "pode".
- "oQueAconteceu" pode ter até 220 palavras, para caber o que muda, o que fica de fora e o que falta.
- A etapa ("vai assinar", "aprovou") é a da Situação em TODAS as partes, inclusive título e cadeia.`;

/** Copia da lista o que não pode ser reescrito: números, falas e a data do fato. */
export function aplicarFicha(d, f) {
  if (f.numeros.length) d.numeros = f.numeros.map((x) => ({ valor: x.valor, significado: x.significado, fontes: [x.fonte] }));
  if (f.falas.length) d.quemDisse = f.falas.map((x) => ({ quem: x.quem, cargo: x.cargo, disse: x.disse, literal: true, fontes: [x.fonte] })); // cuidarTexto tira o "literal" do que foi traduzido
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.quando || '')) {
    d.dataDoFato = f.quando;
    const [a, m, dia] = f.quando.split('-');
    if (d.fatosRapidos) d.fatosRapidos.quando = `${dia}/${m}/${a}`;
  }
}

/** Depois da revisão: a linha do tempo da lista, se tiver pelo menos três datas. */
export function linhaDaFicha(d, f) {
  if (f.datas.length >= 3) d.linhaDoTempo = f.datas.slice(-5).map((x) => ({ quando: dataCurta(x.quando), oQue: x.oQue, fontes: [x.fonte] }));
}
