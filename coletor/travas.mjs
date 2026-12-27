// =============================================================
// travas.mjs — Erros que já saíram numa edição e agora têm trava no código.
//
// alertas(): antes da revisão, aponta para o revisor o lugar exato do problema.
// travar():  depois da revisão, se o problema continuou, deixa o texto menos
//            específico, mas certo. Nunca acrescenta informação.
// (Edição de 23/12: "seis médicos" num grupo com enfermeiros; crime da acusação
// no lugar do da condenação; "não sabemos" algo que uma matéria respondia.)
// =============================================================

import { treguaAcabou, semRomper, contarVeiculos } from './prova.mjs';

const FORA = ['fontesUsadas', 'fontes', 'link', 'url', 'imagem', 'midia', 'fotos', 'palavras', 'origem', 'checagem', 'revisao', 'quemDisse', 'seta', 'setaEmTeste', 'antes', 'ia'];
const DOLOSO = /\bhomic[ií]dios?\s+(?:simples\s+)?(?:com\s+dolo(?:\s+eventual)?|dolosos?(?:\s+eventua(?:l|is))?)/i;
const CULPOSO = /\bhomic[ií]dios?\s+culposos?/i;
const EXPLICA = /(?<!\p{L})(?:é quando|ocorre quando|acontece quando|significa|quer dizer)(?!\p{L})/iu;
const NUM = '(?:\\d+|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)';
const MEDICOS = new RegExp(`\\b(${NUM})\\s+médicos\\b`, 'gi');
const EQUIPE = /\benfermeir[oa]s?\b|\bpsic[óo]log[oa]s?\b|\bequipe m[ée]dica\b|\bprofissionais (?:de|da) sa[úu]de\b|\benfermer[oa]s?\b|\bnurses?\b|\bmedical (?:team|staff)\b/i;
const INGLES = /\b(?:the|and|with|from|that|which|have|has|were|was|their|this|would|will|they|we|if|see|very|not|is|are|it)\b/gi;

// "Ou perde o valor" sem matéria que diga isso (24/12: o abono pode ser pedido por cinco anos depois do prazo)
const PERDE = /,?\s+(?:ou|senão|sen[ãa]o)\s+(?:voc[êe]\s+)?(?:perde|perder[áa])\s+(?:o|a)\s+(?:valor|dinheiro|direito|benef[íi]cio)/gi;
const FALA_EM_PERDER = /\bperd(?:e|em|er|er[áa]|er[ãa]o)\s+(?:o|a)\s+(?:valor|dinheiro|direito|benef[íi]cio)|\brenunci\w+/i;

// Avião-tanque abastece outros aviões; "tanque" é outra arma (27/12: "a presença de tanques perto de Cuba")
const AVIAO_TANQUE = /avi(?:ão|ões)[-\u2010\u2011\s]tanques?/iu;
const SO_TANQUE = /(?<![\p{L}\-\u2010\u2011])(?<!avi(?:ão|ões)\s)tanques(?![\p{L}\-\u2010\u2011])/giu;

const semAcento = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const COMUNS = new Set('ainda sabe sabemos sera serao foram sido como quando onde quais qual para pelo pela sobre entre depois antes outras outros medidas mais esta estao'.split(' '));
const fortes = (s) => [...new Set((semAcento(s).match(/[a-z]{4,}/g) || []).filter((p) => !COMUNS.has(p)).map((p) => p.slice(0, 5)))];
const textoDe = (materias) => materias.map((m) => `${m.titulo}. ${m.resumo || ''}`).join('\n');

/** Todos os textos do destaque, com um jeito de trocar cada um. */
function andar(o, fn) {
  for (const [k, v] of Object.entries(o || {})) {
    if (FORA.includes(k)) continue;
    if (typeof v === 'string') o[k] = fn(v, k); else if (v && typeof v === 'object') andar(v, fn);
  }
}
const tudo = (d) => { const t = []; andar(d, (v) => { t.push(v); return v; }); return t.join('\n'); };

/** O que o revisor precisa olhar primeiro. */
export function alertas(d, materias = []) {
  const fontes = textoDe(materias);
  const texto = tudo(d);
  const lista = [];
  if (texto.match(MEDICOS) && EQUIPE.test(fontes)) lista.push('o texto diz "médicos", mas as fontes falam em equipe ou em outros profissionais: confira o grupo todo');
  if (DOLOSO.test(fontes) && CULPOSO.test(fontes) && (DOLOSO.test(texto) !== CULPOSO.test(texto))) lista.push('as fontes citam homicídio doloso E culposo, e o texto só um deles: use o da decisão final ou diga que as fontes divergem');
  if (FALA_EM_PERDER.test(texto) && !FALA_EM_PERDER.test(fontes)) lista.push('o texto diz que a pessoa perde o dinheiro ou o direito, e nenhuma fonte diz isso: tire de todas as partes e deixe só o prazo');
  if (treguaAcabou(materias) && semRomper(texto) !== texto) lista.push('os títulos das fontes dizem que o ataque veio DEPOIS que a trégua acabou: "rompe", "viola" ou "não respeita a trégua" está errado; corrija em todas as partes');
  const falta = fortes(d.oQueNaoSabemos);
  if (falta.length >= 3) {
    const resposta = fontes.split(/(?<=[.!?])\s+|\n/).find((f) => { const x = new Set(fortes(f)); return falta.filter((p) => x.has(p)).length >= Math.max(3, falta.length * 0.6); });
    if (resposta) lista.push(`"oQueNaoSabemos" pode já estar respondido nesta frase das fontes: "${resposta.slice(0, 260)}"`);
  }
  (d.quemDisse || []).forEach((q, i) => { if ((String(q.disse).match(INGLES) || []).length >= 2 || /["“][^"”]*\b(?:the|war|trade|see|we)\b/i.test(q.disse)) lista.push(`quemDisse[${i}] tem inglês: traduza a fala inteira (tipo "outra_lingua")`); });
  return lista;
}

/** A última palavra é do código. Devolve o que mudou. */
export function travar(d, materias = []) {
  const fontes = textoDe(materias);
  const feitos = [];
  const perde = FALA_EM_PERDER.test(fontes);
  const equipe = EQUIPE.test(fontes);
  const acabou = treguaAcabou(materias);
  const soAviao = AVIAO_TANQUE.test(tudo(d)) && !/\b(?:tanks?|tanques?)\b/i.test(fontes.replace(new RegExp(AVIAO_TANQUE, 'giu'), ''));
  // O crime só perde o qualificador quando as fontes divergem e o texto não conta isso
  const t = tudo(d);
  const divergem = DOLOSO.test(fontes) && CULPOSO.test(fontes) && DOLOSO.test(t) !== CULPOSO.test(t);
  andar(d, (v) => {
    let s = perde ? v : v.replace(PERDE, '');
    if (soAviao) s = s.replace(SO_TANQUE, 'aviões-tanque');
    if (acabou) s = semRomper(s);
    if (equipe) s = s.replace(MEDICOS, (_, n) => `${n} profissionais de saúde`);
    if (divergem && (DOLOSO.test(s) || CULPOSO.test(s))) {
      const frases = s.split(/(?<=[.!?])(?=\s)/).filter((f) => !((DOLOSO.test(f) || CULPOSO.test(f)) && EXPLICA.test(f)));
      const troca = (f) => f.replace(new RegExp(DOLOSO, 'gi'), 'homicídio').replace(new RegExp(CULPOSO, 'gi'), 'homicídio');
      s = troca((frases.length ? frases.join('') : s).trim()).replace(/^homic/, 'Homic');
      if (!/^[A-ZÀ-Ú]/.test(v)) s = s.replace(/^Homic/, 'homic');
    }
    if (s !== v) feitos.push(`"${v.slice(0, 60)}" foi corrigido pelo que as fontes dizem`);
    return s;
  });
  feitos.push(...contarVeiculos(d, materias));
  return feitos;
}
