// =============================================================
// manchetes.mjs — As manchetes do app em português.
//
// Boa parte das fontes escreve em inglês, espanhol ou francês. Este robô
// traduz a manchete que aparece nas listas (campo "tituloPt"); a original
// continua na folha da notícia, ao lado do link de cada fonte.
//
// Para caber no plano gratuito: modelo menor, 40 manchetes por pedido, no
// máximo 3 pedidos por rodada, e cada manchete é traduzida uma vez só
// (guardada em data/app/manchetes.json, no ramo "dados"). O que faltar
// fica na língua original até a próxima rodada, 3 horas depois.
// Sem chave de IA, só aplica as que já estão guardadas.
// =============================================================

import { readFile, writeFile } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';

const RAIZ = new URL('../data/app/', import.meta.url);
const ler = async (n, padrao = null) => { try { return JSON.parse(await readFile(new URL(n, RAIZ), 'utf8')); } catch { return padrao; } };
const gravar = (n, d) => writeFile(new URL(n, RAIZ), JSON.stringify(d) + '\n', 'utf8');
const AREAS = ['brasil', 'economia', 'esporte', 'ciencia', 'tecnologia', 'saude', 'educacao', 'musica', 'cultura', 'games', 'cinema'];
const POR_PEDIDO = 40;
const PEDIDOS = Number(process.env.PEDIDOS_MANCHETES ?? 3);
const PAUSA = Number(process.env.PAUSA_IA ?? 65000);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Já está em português? (o idioma da matéria que deu a manchete) */
const emPortugues = (f) => (f.materias || []).find((m) => m.titulo === f.titulo)?.idioma === 'pt';

/** A tradução serve? Os mesmos números, tamanho parecido e português de verdade. */
export function traducaoBoa(original, pt) {
  if (typeof pt !== 'string') return false;
  const t = pt.trim();
  if (t.length < 8 || t.length > Math.max(160, original.length * 1.8)) return false;
  // "1,000" e "1.000" são o mesmo número: compara só os algarismos
  const nums = (s) => (s.match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/\D/g, '')).sort().join(' ');
  if (nums(original) !== nums(t)) return false;
  return (t.match(/\b(?:the|and|with|from|after|says|over|will|has|amid|for|del|los|las|avec|dans)\b/gi) || []).length < 2;
}

async function principal() {
  const arquivos = {};
  for (const n of ['hoje.json', 'capas.json', ...AREAS.map((a) => `area-${a}.json`)]) { const d = await ler(n); if (d) arquivos[n] = d; }
  const guardadas = await ler('manchetes.json', {});

  // Ordem do que aparece primeiro: capas, topo de cada caderno, geopolítica, o resto
  const capas = Object.values(arquivos['capas.json']?.cadernos || {}).flat();
  const deAreas = AREAS.map((a) => arquivos[`area-${a}.json`]?.fatos || []);
  const geo = arquivos['hoje.json']?.fatos || [];
  const fila = [...capas, ...deAreas.flatMap((l) => l.slice(0, 9)), ...geo.slice(0, 40), ...deAreas.flatMap((l) => l.slice(9)), ...geo.slice(40, 150)];
  const faltam = [...new Set(fila.filter((f) => !emPortugues(f)).map((f) => f.titulo))].filter((x) => !guardadas[x]);
  console.log(`Manchetes: ${faltam.length} para traduzir, ${Object.keys(guardadas).length} já guardadas.`);

  if (temIA()) {
    for (let k = 0; k < PEDIDOS && k * POR_PEDIDO < faltam.length; k++) {
      if (k) await esperar(PAUSA);
      const lote = faltam.slice(k * POR_PEDIDO, (k + 1) * POR_PEDIDO);
      try {
        const { resposta } = await perguntarIA({
          sistema: 'Você traduz manchetes de jornal para o português do Brasil, claro e natural. Traduza só o que está escrito: não acrescente, não explique e não troque atribuições ("diz", "segundo", "acusa"). Números, nomes de pessoas e de veículos ficam iguais; países e cidades vão com o nome em português. Responda apenas com JSON válido.',
          usuario: `Traduza cada manchete. Responda {"t": [...]} com exatamente ${lote.length} textos, na mesma ordem.\n\n${JSON.stringify(lote)}`,
          maxTokens: 4000,
          validar: (r) => { if (!Array.isArray(r.t) || r.t.length !== lote.length) throw new Error('quantidade diferente de manchetes'); },
        });
        let boas = 0;
        lote.forEach((o, i) => { if (traducaoBoa(o, resposta.t[i])) { guardadas[o] = resposta.t[i].trim(); boas++; } });
        console.log(`  Pedido ${k + 1}: ${boas} de ${lote.length} aproveitadas.`);
      } catch (erro) { console.log(`  Pedido ${k + 1} falhou: ${erro.message}`); break; }
    }
  }

  // Aplica e guarda só as manchetes que ainda estão no ar
  const usadas = {};
  for (const [nome, d] of Object.entries(arquivos)) {
    for (const f of nome === 'capas.json' ? Object.values(d.cadernos || {}).flat() : d.fatos || []) {
      const pt = !emPortugues(f) && guardadas[f.titulo];
      if (pt) { f.tituloPt = pt; usadas[f.titulo] = pt; }
    }
    await gravar(nome, d);
  }
  await gravar('manchetes.json', usadas);
  console.log(`Manchetes em português no app: ${Object.keys(usadas).length}.`);
}

if (process.argv[1]?.endsWith('manchetes.mjs')) principal().catch((e) => { console.error('Manchetes:', e.message); process.exit(1); });
