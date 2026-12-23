// =============================================================
// completar.mjs — Resumo e foto para as notícias, SEM IA.
//
//   1. Foto: vale a da própria matéria do título. A de outra matéria do grupo
//      só entra se o título dela falar da mesma coisa, e nunca a foto repetida
//      em vários fatos (é o logotipo do site).
//   2. Resumo: o que o próprio veículo escreveu. Se o feed não trouxe, abre a
//      página e lê a descrição que o site publica para quem compartilha o link.
//   3. Cada página é aberta uma vez só (fica marcada na notícia guardada).
// =============================================================

import { abrirMateria } from './abrir.mjs';
import { palavrasChave } from './agrupar.mjs';

const POR_RODADA = 140;  // páginas abertas por coleta
const JUNTAS = 12;       // ao mesmo tempo
const MINIMO = 60;       // resumo menor que isso não informa nada

const iguais = (a, b) => { const x = palavrasChave(a); return [...palavrasChave(b)].filter((p) => x.has(p)).length; };
// Legenda de foto não é resumo
const LEGENDA = /(?:REUTERS|AFP|AP|Getty(?: Images)?|EFE|Estadão Conteúdo|Agência \w+)\s*\/|\b(?:Foto|Photo|Crédito):/;
const GENERICO = /^(?:leia|veja|acompanhe|confira|assine|últimas notícias|get the latest|read more|breaking news|follow|subscribe|sign up)\b|javascript|cookies/i;

/** Texto que serve de resumo: informa algo além do título. */
export function resumoServe(texto, titulo = '') {
  const t = String(texto || '').trim();
  if (t.length < MINIMO || GENERICO.test(t) || LEGENDA.test(t)) return false;
  const doTitulo = palavrasChave(titulo);
  return [...palavrasChave(t)].filter((p) => !doTitulo.has(p)).length >= 4;
}

/** Fotos que aparecem em 3 fatos ou mais: logotipos e imagens de reserva dos sites. */
export function fotosRepetidas(fatos, porId) {
  const onde = {};
  for (const f of fatos) for (const u of new Set(f.noticias.map((id) => porId.get(id)?.imagem).filter(Boolean))) onde[u] = (onde[u] || 0) + 1;
  return new Set(Object.keys(onde).filter((u) => onde[u] >= 3));
}

/** A matéria que dá a foto do fato: a do título ou uma que fale do mesmo. */
export function materiaDaFoto(principal, materias, repetidas = new Set()) {
  const boa = (m) => m?.imagem && !repetidas.has(m.imagem) && !/(?:logo|placeholder|default|favicon|sprite)[^/]*\.(?:png|jpe?g|svg|webp)/i.test(m.imagem);
  if (boa(principal)) return principal;
  return materias.filter(boa).map((m) => ({ m, n: iguais(principal.titulo, m.titulo) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)[0]?.m || null;
}

/** O resumo do fato: o da matéria do título; senão, o melhor em português; senão, qualquer um. */
export function materiaDoResumo(principal, materias) {
  if (resumoServe(principal.resumo, principal.titulo)) return principal;
  const servem = materias.filter((m) => resumoServe(m.resumo, principal.titulo) && (m.idioma !== principal.idioma || iguais(principal.titulo, m.titulo) >= 2));
  return servem.find((m) => m.idioma === 'pt') || servem[0] || principal;
}

/** Abre as páginas das notícias mais vistas a que falta resumo ou foto. Devolve quantas mudaram. */
export async function completar(fatos, porId, abrir = abrirMateria) {
  const fila = [];
  for (const f of fatos) {
    const n = porId.get(f.id);
    if (!n || n.completada || !/^https?:/.test(n.link) || /news\.google\./.test(n.link)) continue;
    if (!n.imagem || !resumoServe(n.resumo, n.titulo)) fila.push(n);
    if (fila.length >= POR_RODADA) break;
  }
  let mudou = 0;
  await Promise.all(Array.from({ length: JUNTAS }, async () => {
    for (let n = fila.shift(); n; n = fila.shift()) {
      const { foto, descricao, texto } = await abrir(n.link);
      // Página fora do ar: tenta de novo nas próximas coletas (até 3 vezes)
      n.tentativas = (n.tentativas || 0) + 1;
      if (foto || descricao || texto || n.tentativas >= 3) n.completada = true;
      const resumo = [descricao, texto].find((x) => resumoServe(x, n.titulo));
      if (!resumoServe(n.resumo, n.titulo) && resumo) { n.resumo = cortarNaFrase(resumo); mudou++; }
      if (!n.imagem && foto) { n.imagem = foto; n.imagemCredito = n.fonteNome; mudou++; }
    }
  }));
  return mudou;
}

/** Trecho curto (direitos autorais), de preferência terminando numa frase inteira. */
export function cortarNaFrase(texto, limite = 280) {
  const t = String(texto).replace(/\s+/g, ' ').trim();
  if (t.length <= limite) return t;
  const parte = t.slice(0, limite);
  const fim = Math.max(parte.lastIndexOf('. '), parte.lastIndexOf('! '), parte.lastIndexOf('? '));
  return fim >= 100 ? parte.slice(0, fim + 1) : `${parte.replace(/\s+\S*$/, '')}…`;
}
