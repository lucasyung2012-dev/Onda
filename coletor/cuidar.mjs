// =============================================================
// cuidar.mjs — As travas de texto do destaque, no código (sem IA).
//
// A IA recebe limites e regras, mas nem sempre obedece. Aqui o robô garante:
//   - sem marcas de fonte no meio do texto ("(fonte [2])", "[0]");
//   - cada parte com tamanho máximo, cortada por frase inteira;
//   - a mesma ideia não aparece em duas partes (60% das palavras iguais);
//   - frases vazias ("reforça a importância...") saem;
//   - frase que ficou em inglês sai;
//   - o tipo do impacto combina com a nota ("direto" com nota 1 não existe);
//   - "declaração" precisa ter alguém dizendo alguma coisa.
// Frase com número novo ou com "nega" nunca é tirada: seria perder informação.
// =============================================================

const LIMITES = { oQueAconteceu: 200, contexto: 95, porQueImporta: 85 }; // em palavras
const ENCHIMENTO = /levanta (?:quest|d[uú]vid|preocupa)|evidencia a (?:escalada|import)|no cen[aá]rio internacional|refor[cç]a (?:o peso|a import[aâ]ncia)|vale (?:lembrar|ressaltar|destacar) que|[eé] importante (?:notar|ressaltar|destacar)|desdobramentos podem|marco importante/i;
const INGLES = /\b(?:the|and|with|from|that|which|have|has|were|was|their|this|would|after|said|says)\b/gi;
const FALA = /\b(?:diss|diz|afirm|declar|neg|anunci|acus|defend|prome|amea|pedi|pede|critic|alert|inform|segundo|garant|confirm|admit|cham|respond|avis)/i;
const VAZIAS = new Set('para pelo pela pelos pelas como mais menos sobre entre uma umas uns dos das nos nas por que com sem seu sua seus suas ser foi são está estão após ainda também quando onde este esta esse essa isso não'.split(' '));

export const semMarcas = (s) => String(s || '')
  .replace(/\s*\((?:fontes?|sources?|mat[eé]rias?)\s*\[?[\d,\se]+\]?\)/gi, '')
  .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, '')
  .replace(/[ \t]{2,}/g, ' ').trim();

// Não corta em "3.500", "Dr. Fulano" nem "U.S. Navy"
const frasesDe = (p) => (p.match(/[\s\S]*?(?:(?<!\b(?:Dr|Dra|Sr|Sra|St|Gen|Prof|[A-Z]))[.!?]["”’)]?(?=\s+["“]?[A-ZÀ-Ú0-9])|$)/g) || [p]).map((f) => f.trim()).filter(Boolean);
const contar = (s) => String(s).split(/\s+/).filter(Boolean).length;
const fortes = (s) => new Set(String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z]{4,}/g)?.filter((p) => !VAZIAS.has(p)) || []);
const numeros = (s) => String(s).match(/\d+(?:[.,]\d+)*/g) || [];

/** Frase parecida: 60% das palavras fortes da menor também estão na outra. */
export function parecidas(a, b) {
  const x = fortes(a); const y = fortes(b);
  const menor = x.size <= y.size ? x : y; const maior = menor === x ? y : x;
  if (menor.size < 4) return false;
  return [...menor].filter((p) => maior.has(p)).length / menor.size >= 0.6;
}

const emIngles = (f) => (f.match(INGLES) || []).length >= 3;

/** Arruma o destaque no lugar e devolve a lista do que mudou (vai para o registro do robô). */
export function cuidarTexto(d) {
  const feitos = [];
  const andar = (o) => { // tira as marcas de fonte de todos os textos (menos títulos e links das matérias)
    for (const [k, v] of Object.entries(o || {})) {
      if (['fontesUsadas', 'fontes', 'link', 'url', 'imagem', 'midia', 'fotos', 'palavras', 'origem', 'checagem'].includes(k)) continue;
      if (typeof v === 'string') o[k] = semMarcas(v); else if (v && typeof v === 'object') andar(v);
    }
  };
  andar(d);

  const jaDitas = [];
  for (const campo of ['oQueAconteceu', 'contexto', 'porQueImporta']) {
    if (typeof d[campo] !== 'string' || !d[campo]) continue;
    let restam = LIMITES[campo];
    let cortou = false;
    const paragrafos = d[campo].split(/\n+/).map((p) => frasesDe(p).filter((f) => {
      if (emIngles(f)) { feitos.push(`${campo}: frase em inglês saiu`); return false; }
      const nega = /\bneg(?:a|ou|am|aram|ando)\b/i.test(f);
      const igual = jaDitas.find((x) => x.campo !== campo && parecidas(x.f, f) && numeros(f).every((n) => x.f.includes(n)));
      if (igual && !nega) { feitos.push(`${campo}: repetia ${igual.campo}`); return false; }
      if (ENCHIMENTO.test(f) && !nega && !numeros(f).length) { feitos.push(`${campo}: frase vazia saiu`); return false; }
      if (cortou || (contar(f) > restam && restam < LIMITES[campo])) { cortou = true; if (!nega) return false; }
      restam -= contar(f);
      return true;
    }).join(' ')).filter(Boolean);
    if (cortou) feitos.push(`${campo}: cortado em ${LIMITES[campo]} palavras`);
    // A parte principal nunca fica vazia por causa das travas; as outras podem sumir
    if (paragrafos.length || campo !== 'oQueAconteceu') d[campo] = paragrafos.join('\n\n');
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
