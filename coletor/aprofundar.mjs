// =============================================================
// aprofundar.mjs — Escreve de novo SÓ o texto principal do destaque.
//
// A ficha (notas, números, citações, cadeia...) sai de um pedido só, e o texto
// acabava raso: na edição de 25/12, uma das matérias se chamava "como se
// proteger" e nenhuma dica entrou. Aqui, UM pedido à parte lê mais de cada
// matéria, anota o que cada uma responde e só então escreve.
// Se falhar, ou se trouxer número que não está nas matérias, fica o texto de antes.
// O revisor vem depois e lê as mesmas matérias.
// =============================================================

import { perguntarIA } from './ia.mjs';
import { numerosSuspeitos } from './revisor.mjs';

const TOTAL = 11000; // letras de matéria no pedido (limite por minuto do plano gratuito)
const contar = (s) => String(s || '').split(/\s+/).filter(Boolean).length;

/** Muda `d` no lugar e faz as matérias valerem pelo texto mais completo. Devolve o que entrou. */
export async function aprofundar(d, materias, { sistema, hoje, modeloGroq = '', publicados = [] } = {}) {
  const cota = Math.max(900, Math.min(3000, Math.floor(TOTAL / Math.max(1, materias.length))));
  const texto = materias.map((m, i) => `[${i}] ${m.fonteNome}${m.antes ? ' — DE DIAS ANTERIORES' : ''} — ${String(m.publicadoEm || '').slice(0, 10)}\nTítulo: ${m.titulo}\n${String(m.completo || m.resumo || '').slice(0, cota)}`).join('\n\n');
  const fontes = materias.map((m) => `${m.publicadoEm || ''} ${m.titulo} ${m.completo || m.resumo || ''}`).join(' ');
  const { resposta: r } = await perguntarIA({
    sistema, modeloGroq, maxTokens: 4000, pensarPouco: true, // com raciocínio médio a resposta era cortada nas duas rodadas de 25/12
    usuario: `Hoje é ${hoje}. O fato: ${d.titulo}. ${d.emUmaFrase}${d.dataDoFato ? ` Aconteceu em ${d.dataDoFato}.` : ''}

MATÉRIAS:
${texto}
${publicados.length ? `\nO que o Onda publicou nos últimos dias (só para ligar os pontos; não é fonte):\n${publicados.slice(0, 10).map((x) => `- ${x}`).join('\n')}\n` : ''}
TEXTO DE HOJE, ainda raso:
${[d.oQueAconteceu, d.contexto, d.porQueImporta].filter(Boolean).join('\n\n')}

Primeiro anote, depois escreva. JSON:
{"respostas": ["<6 a 10 informações concretas que as matérias trazem e o texto de hoje não: o que muda exatamente, o que fica de fora, por que agora, quem perde ou ganha, o que veio antes, o que falta acontecer, como se proteger ou usar, efeito no Brasil>"],
 "oQueAconteceu": "<3 ou 4 parágrafos separados por \\n\\n, 140 a 190 palavras no total>",
 "contexto": "<60 a 90 palavras: por que chegou a este ponto; explique todo nome, sigla ou escândalo que o texto cita>",
 "porQueImporta": "<40 a 80 palavras: a consequência concreta e quem sente primeiro>",
 "chegaEmVoce": "<até 40 palavras, só se uma matéria diz algo útil para quem vive no Brasil; senão, vazio>"}
Regras:
- Só o que está nas matérias. Número, nome e data copiados delas. Se a matéria não explica, não explique.
- O título de cada matéria promete algo ("como se proteger", "como afeta o Brasil"). Se ela cumpre e é sobre este fato, a resposta entra no texto.
- UM fato só: matéria de outro assunto não entra.
- Quem acusa e quem é acusado: use sempre a mesma expressão ("hackers chineses, segundo autoridades dos EUA"). Um grupo não é o governo do país dele.
- A situação da lei, do acordo ou do processo é exatamente a das matérias ("disse que vai assinar" não é "assinou").
- O dia do anúncio e o dia de um encontro anterior não são a mesma data.
- Frases de até 25 palavras. Nenhuma frase diz de novo o que outra já disse. Nada de "reforça a importância", "levanta questões", "novo capítulo".`,
    validar: (x) => { if (typeof x?.oQueAconteceu !== 'string' || contar(x.oQueAconteceu) < 90) throw new Error('texto aprofundado curto demais'); },
  });
  const entrou = [];
  for (const campo of ['oQueAconteceu', 'contexto', 'porQueImporta']) {
    const novo = typeof r[campo] === 'string' ? r[campo].trim() : '';
    // Mais curto que o de antes não é mais fundo; número que não está nas matérias, nem pensar
    if (!novo || contar(novo) < contar(d[campo]) * 0.8) continue;
    const estranhos = numerosSuspeitos(novo, fontes);
    if (estranhos.length) { console.log(`  Aprofundar: ${campo} ficou como estava (${estranhos.join(', ')} não está nas matérias)`); continue; }
    d[campo] = novo;
    entrou.push(`${campo} (${contar(novo)} palavras)`);
  }
  const voce = typeof r.chegaEmVoce === 'string' ? r.chegaEmVoce.trim() : '';
  if (contar(voce) >= 8 && contar(voce) <= 55 && d.chegaEmVoce && d.chegaEmVoce.tipo === 'nenhum' && !/^n[ãa]o muda/i.test(voce) && !numerosSuspeitos(voce, fontes).length) {
    d.chegaEmVoce = { tipo: 'indireto', texto: voce };
    entrou.push('chega em você');
  }
  return entrou;
}
