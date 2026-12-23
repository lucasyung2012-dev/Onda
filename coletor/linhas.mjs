// =============================================================
// linhas.mjs — Notícias de várias linhas editoriais.
//
// Para mostrar "como cada lado vê" (no destaque) e "as vertentes" (no
// tema), não basta ler as matérias que vieram juntas: muitas vezes elas
// são todas do mesmo lado. Este módulo procura, nas notícias dos últimos
// dias (de todas as fontes do Onda), as que falam do mesmo assunto e
// escolhe as de países e linhas editoriais DIFERENTES.
//
// Usado por coletor/tema.mjs e coletor/analisar.mjs.
// =============================================================

import { readFile } from 'node:fs/promises';
import { FRACAS } from './agrupar.mjs';

const RAIZ = new URL('../', import.meta.url);
const lerJson = async (c, padrao) => { try { return JSON.parse(await readFile(new URL(c, RAIZ), 'utf8')); } catch { return padrao; } };

export const semAcento = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const escaparRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Só as notícias que falam do MESMO assunto: têm de citar um dos nomes próprios
 * que se repetem nos títulos do fato. 23/12: "condenado" e "prisão" trouxeram o
 * caso Luigi Mangione para o contexto da morte de Maradona.
 */
export function doMesmoAssunto(noticias, palavras, titulos) {
  const tem = (texto, p) => new RegExp(`(^|[^a-z0-9])${escaparRegex(p)}([^a-z0-9]|$)`).test(semAcento(texto));
  // "Diego Maradona" também vale como "Maradona": conta cada nome com maiúscula
  const nomes = [...new Set((palavras || []).flatMap((p) => String(p).match(/\p{Lu}[\p{L}\d-]{2,}/gu) || []).map(semAcento))];
  const vezes = nomes.map((p) => [p, titulos.filter((t) => tem(t, p)).length]);
  const mais = Math.max(0, ...vezes.map(([, n]) => n));
  if (mais < 2) return noticias; // sem um nome que se repita, não há como cobrar
  const nucleo = vezes.filter(([, n]) => n >= Math.max(2, mais * 0.6)).map(([p]) => p);
  return noticias.filter((n) => nucleo.some((p) => tem(`${n.titulo} ${n.resumo || ''}`, p)));
}

/**
 * As matérias do grupo que falam mesmo do fato escolhido: citam pelo menos duas
 * palavras dele, uma delas própria do assunto. 23/12: o grupo tinha uma matéria
 * sobre chips e cinco sobre o Irã, e o destaque saiu com as duas notícias misturadas.
 */
export function soDoFato(materias, palavras) {
  const raiz = (p) => p.replace(/coes$/, 'cao').replace(/s$/, ''); // exportações = exportação, chips = chip
  const termos = [...new Set((palavras || []).flatMap((p) => semAcento(p).split(/[^a-z0-9]+/)).filter((p) => p.length >= 3).map(raiz))];
  const fortes = termos.filter((p) => !FRACAS.has(p) && !FRACAS.has(`${p}s`));
  if (fortes.length < 2) return materias;
  return materias.filter((m) => {
    const texto = new Set(semAcento(`${m.titulo} ${m.resumo || ''}`).split(/[^a-z0-9]+/).map(raiz));
    return fortes.some((p) => texto.has(p)) && termos.filter((p) => texto.has(p)).length >= 2;
  });
}

/**
 * Procura notícias sobre o assunto (pelas palavras) vindas de outras linhas.
 *   palavras      nomes e termos do assunto, em português e inglês
 *   jaUsadas      links que já estão na análise (não repete)
 *   fontesVistas  fontes que já estão na análise (busca outras)
 *   paisesVistos  países que já estão na análise (dá preferência a outros)
 *   dias          quantos dias para trás olhar (máx. 7, o que a coleta guarda)
 *   minimo        quantas palavras a notícia precisa conter para valer
 */
export async function buscarOutrasLinhas(palavras, {
  jaUsadas = [], fontesVistas = [], paisesVistos = [], maximo = 12, dias = 7, minimo = 1,
} = {}) {
  const limpas = [...new Set((palavras || []).map((p) => semAcento(p).trim()).filter((p) => p.length >= 3))];
  if (!limpas.length) return [];
  // Palavra inteira: "otan" acha "a OTAN decidiu", mas não "botanica".
  const regras = limpas.map((p) => new RegExp(`(^|[^a-z0-9])${escaparRegex(p)}([^a-z0-9]|$)`));

  const indice = await lerJson('data/noticias/indice.json', { dias: [] });
  const vistos = new Set(jaUsadas);
  const achadas = [];
  for (const dia of indice.dias.slice(0, dias)) {
    const { noticias = [] } = await lerJson(`data/noticias/${dia}.json`, { noticias: [] });
    for (const n of noticias) {
      if (!n.link || vistos.has(n.link)) continue;
      const texto = semAcento(`${n.titulo} ${n.resumo || ''}`);
      const pontos = regras.filter((r) => r.test(texto)).length;
      if (pontos >= minimo) { vistos.add(n.link); achadas.push({ ...n, pontos }); }
    }
  }
  achadas.sort((a, b) => b.pontos - a.pontos || (b.publicadoEm || '').localeCompare(a.publicadoEm || ''));

  // Variedade: uma notícia por fonte; na 1ª rodada, só países ainda não vistos.
  const escolhidas = [];
  const fontes = new Set(fontesVistas);
  const paises = new Set(paisesVistos);
  for (const rodada of [1, 2]) {
    for (const n of achadas) {
      if (escolhidas.length >= maximo) break;
      if (fontes.has(n.fonte) || (rodada === 1 && paises.has(n.pais))) continue;
      escolhidas.push(n);
      fontes.add(n.fonte);
      paises.add(n.pais);
    }
  }
  return escolhidas;
}
