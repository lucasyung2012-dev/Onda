// =============================================================
// lados.mjs — "Como cada lado vê", para os dois destaques do dia.
//
// Usado por coletor/analisar.mjs (geopolítica) e coletor/destaque-caderno.mjs.
// =============================================================

import { perguntarIA } from './ia.mjs';
import { buscarOutrasLinhas } from './linhas.mjs';

// Junta as matérias do destaque com notícias sobre o mesmo fato vindas de
// OUTROS países e linhas editoriais (buscadas nos últimos 3 dias) e pede à
// IA para mostrar como cada lado conta a história. Sem dar razão a ninguém.

const NAO_E_LADO = /^\s*(?:cobertura|debate|consequ[êe]ncias?|opini[ãa]o|repercuss[ãa]o|impactos?|an[áa]lises?|contexto|foco|vis[ãa]o (?:geral|factual)|relatos?|fatos?|detalhes|cr[íi]ticas?|responsabilidade|efeitos?|seguran[çc]a|quest[ãa]o|quest[õo]es)(?=\s|$)/iu;

export async function comoCadaLadoVe(analise, fontesUsadas, palavras, { sistema, caderno = '', modeloGroq = '' } = {}) {
  const outras = await buscarOutrasLinhas(palavras, {
    jaUsadas: fontesUsadas.map((f) => f.link),
    fontesVistas: fontesUsadas.map((f) => f.id),
    paisesVistos: fontesUsadas.map((f) => f.pais),
    dias: 3, maximo: 8, minimo: palavras.length >= 4 ? 2 : 1, mesmoFato: true,
  });
  console.log(`  Outros olhares achados: ${outras.length} (${outras.map((n) => `${n.fonteNome}/${n.pais}`).join(', ') || 'nenhum'})`);
  const todas = [
    ...fontesUsadas,
    ...outras.map((n) => ({ id: n.fonte, fonte: n.fonteNome, pais: n.pais, visao: n.visao, estatal: n.estatal, titulo: n.titulo, link: n.link, publicadoEm: n.publicadoEm, resumo: n.resumo })),
  ];
  const texto = todas.map((m, i) =>
    `[${i}] ${m.fonte} (${m.pais}; linha: ${m.visao || 'sem descrição'}${m.estatal ? '; VEÍCULO ESTATAL' : ''}): ${m.titulo}. ${(m.resumo || '').slice(0, 450)}`).join('\n');

  const usuario = `O destaque do dia é: ${analise.titulo}
Resumo: ${analise.oQueAconteceu.slice(0, 1200)}

Matérias sobre ele, de vários países e linhas editoriais:
${texto}

Mostre COMO CADA LADO VÊ este acontecimento. JSON:
{"lados": [{"lado": "<quem é esse olhar, em até 5 palavras, ex.: 'Rússia', 'EUA e aliados', 'Governo do Brasil'>",
   "comoConta": "<como esse lado conta o fato, em 1 ou 2 frases>",
   "destaca": "<o que esse lado enfatiza>",
   "deixaDeFora": "<algo importante que os outros contam e que não aparece nos TRECHOS deste lado; string vazia se os trechos forem curtos demais para saber>",
   "fontes": [<índices [n] das matérias desse lado>]}],
 "ondeConcordam": "<o que todos os lados aceitam (costuma ser o fato em si); string vazia se não houver>",
 "ondeDivergem": "<o ponto central em que as versões se separam; string vazia se não houver>",
 "faltaOlhar": "<se um lado importante do fato não aparece nas matérias (ex.: o governo acusado), diga qual; string vazia se todos aparecem>"}
Regras:
- Agrupe por LADO POLÍTICO do fato (ex.: um lado do conflito, o outro lado, países neutros ou mediadores), não por país de cada jornal: jornais que contam do mesmo jeito ficam juntos num lado só, mesmo sendo de países diferentes. Mostre todos os lados que existem de verdade nas matérias, sem inventar: podem ser 2, podem ser 5. Nunca invente um lado sem matéria.
- "ondeConcordam" só traz o que CADA lado diz nas matérias: se um deles não fala daquilo, não escreva "todos".
- Órgão ligado ao governo de um país (câmara de comércio oficial, agência estatal) é identificado assim no nome do lado.
- Com 2 ou mais lados, "ondeConcordam" e "ondeDivergem" são OBRIGATÓRIOS (uma frase cada).
- Em "faltaOlhar": se o governo ou a imprensa de um país ENVOLVIDO no fato não aparece nas matérias (ex.: a imprensa oficial da Rússia num ataque à Rússia), diga qual falta. Imprensa de exílio ou de oposição não substitui a versão oficial.
- Se todas as matérias contam do mesmo jeito, devolva "lados": [] e explique em "faltaOlhar" que não há outro olhar nas fontes.
- "lado" é sempre QUEM vê (pessoa, grupo, instituição ou governo), curto: 'Família de Maradona', 'Defesa dos médicos', 'Justiça argentina'. Nunca um assunto ou tipo de texto ('Cobertura factual', 'Debate sobre X', 'Consequências', 'Opinião internacional').
- "fontes" de um lado: só as matérias que trazem a fala, a decisão ou a posição DELE. A que só noticia o fato, sem ouvir ninguém daquele lado, não entra em lado nenhum. Se um governo envolvido ainda não se manifestou, diga em "faltaOlhar".
- "comoConta" diz o que esse lado DEFENDE, teme ou quer, não o que os jornais noticiaram (nada de 'Reportam que', 'Descrevem', 'Analisa'). Quem discorda dentro do mesmo país são lados diferentes (ex.: o Congresso que aprovou e o presidente que critica).
- Todas as matérias são sobre O DESTAQUE acima: ignore a que fala de outro acontecimento, mesmo com as mesmas pessoas.
- No máximo 4 lados, os que têm interesse direto no fato. "Mercado financeiro" ou um país que só comenta de longe não é um lado.
- Apresente cada lado com equilíbrio, sem dar razão a nenhum e sem adjetivos de julgamento.
- Você leu só o título e um trecho de cada matéria. Nunca diga que um jornal escondeu, omitiu ou ignorou algo.
- Veículo estatal mostra a posição daquele governo, não um fato comprovado.
- Use só o que está nas matérias: não invente declarações nem omissões.${caderno ? `
- Este é um fato do caderno de ${caderno}: os lados podem ser os envolvidos, especialistas, público, empresas ou governo (não precisam ser países). Se não houver opiniões realmente diferentes nas matérias, devolva "lados": []. Não crie um lado só para preencher.` : ''}`;

  const { resposta } = await perguntarIA({
    sistema,
    usuario,
    modeloGroq,
    maxTokens: 3000,
    validar: (r) => {
      const ok = (i) => Number.isInteger(i) && i >= 0 && i < todas.length;
      r.lados = (Array.isArray(r.lados) ? r.lados : [])
        .map((l) => ({ ...l, fontes: [...new Set((l.fontes || []).filter(ok))] }))
        .filter((l) => l.lado && l.comoConta && l.fontes.length)
        // Um assunto não é um lado (23/12: "Cobertura factual judicial", "Consequências imediatas da sentença")
        .filter((l) => !NAO_E_LADO.test(l.lado))
        // "China e UE – reação": o assunto depois do traço sai, fica quem vê
        .map((l, i, todos) => { const nome = l.lado.replace(/\s+[–—-]\s+.*$/, '').trim(); return todos.some((x, j) => j !== i && x.lado.replace(/\s+[–—-]\s+.*$/, '').trim() === nome) ? l : { ...l, lado: nome }; })
        .slice(0, 6);
      if (r.lados.length < 2) r.lados = []; // um lado só não é comparação
    },
  });
  // As fontes de cada lado vêm dos NOSSOS dados (nome, país, linha, link).
  return {
    lados: resposta.lados.map((l) => ({
      lado: l.lado, comoConta: l.comoConta, destaca: l.destaca || '',
      // Sem nenhum trecho lido (só título), não dá para dizer o que faltou
      deixaDeFora: l.fontes.some((i) => (todas[i].resumo || '').length >= 120) ? l.deixaDeFora || '' : '',
      fontes: l.fontes.map((i) => ({ fonte: todas[i].fonte, pais: todas[i].pais, visao: todas[i].visao, estatal: todas[i].estatal, titulo: todas[i].titulo, link: todas[i].link })),
    })),
    ondeConcordam: resposta.lados.length ? resposta.ondeConcordam || '' : '',
    ondeDivergem: resposta.lados.length ? resposta.ondeDivergem || '' : '',
    faltaOlhar: resposta.faltaOlhar || '',
    // As matérias de fora que a IA leu: o revisor precisa delas (quem chama tira antes de gravar)
    outras: outras.map((n) => ({ fonteNome: n.fonteNome, pais: n.pais, titulo: n.titulo, resumo: n.resumo })),
  };
}
