// =============================================================
// desafio.mjs — Desafio do dia (ideia 2, 29/11/2026).
//
// Três perguntas sobre o que saiu hoje no Onda (destaque, destaque do
// caderno e tema) e uma APOSTA da semana ("isso vai acontecer até
// tal dia?"). Um pedido curto, no modelo menor do Groq.
//
// Travas:
//   - a resposta certa tem de aparecer no texto do Onda (conferido no
//     código); pergunta que não passa sai;
//   - aposta nunca sobre mortes, ataques ou tragédias;
//   - quando o prazo de uma aposta chega, o robô confere nas notícias
//     do dia: "sim", "não" ou "não deu para confirmar".
//
// Grava data/app/desafio.json (main). Sequência, acertos e conquistas
// ficam no aparelho de cada um (o app guarda).
// =============================================================

import { readFile, writeFile } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao = null) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const CAMINHO = 'data/app/desafio.json';
const FUSO = 'America/Sao_Paulo';
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const somarDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dataBR = (iso) => iso.split('-').reverse().join('/');
const VAZIAS = new Set('para pelo pela como mais menos sobre entre uma umas uns dos das nos nas por que com sem seu sua the and'.split(' '));

async function ultimaDoDia(pasta, dia) {
  const arq = await lerJson(`${pasta}/${dia}.json`);
  const v = arq?.versoes?.at(-1) || arq;
  return v?.status === 'ok' ? v : null;
}

/** A resposta certa aparece no texto do Onda? (números iguais, ou palavras fortes presentes) */
// Números escritos por extenso também valem ("quarta Libertadores", "tetracampeão" = 4)
const EXTENSO = [[/\b(?:dois|duas|bicampe\w*|bi)\b/, '2'], [/\b(?:tres|terceir[ao]s?|tricampe\w*)\b/, '3'], [/\b(?:quatro|quart[ao]s?|tetra\w*)\b/, '4'], [/\b(?:cinco|quint[ao]s?|penta\w*)\b/, '5'], [/\b(?:seis|sext[ao]s?|hexa\w*)\b/, '6'], [/\b(?:sete|setim[ao]s?|hepta\w*)\b/, '7'], [/\b(?:oito|oitav[ao]s?)\b/, '8'], [/\b(?:nove|non[ao]s?)\b/, '9'], [/\b(?:dez|decim[ao]s?)\b/, '10']];
function respostaNoTexto(resposta, texto) {
  let t = ` ${semAcento(texto).replace(/[^a-z0-9,.%]+/g, ' ')} `;
  for (const [re, n] of EXTENSO) if (re.test(t)) t += ` ${n} `;
  const nums = String(resposta).match(/\d+(?:[.,]\d+)?/g) || [];
  if (nums.length) return nums.every((n) => t.includes(n) || t.includes(n.replace(',', '.')) || t.includes(n.replace('.', ',')));
  const palavras = semAcento(resposta).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !VAZIAS.has(w));
  if (!palavras.length) return false;
  const achadas = palavras.filter((w) => t.includes(` ${w}`)).length;
  return achadas / palavras.length >= 0.6;
}

/** Confere as apostas cujo prazo chegou, com as manchetes dos últimos dias. */
async function conferirApostas(desafio, hoje) {
  const vencidas = (desafio.apostas || []).filter((a) => !a.resultado && a.prazo <= hoje);
  if (!vencidas.length || !temIA()) return;
  const noticias = await lerJson('data/noticias/hoje.json', { fatos: [] });
  const manchetes = (noticias.fatos || []).slice(0, 120).map((f) => `- ${f.titulo}`).join('\n');
  const destaques = [];
  for (let k = 0; k < 8; k++) { const d = await ultimaDoDia('data/analises', somarDias(hoje, -k)); if (d) destaques.push(`- ${dataBR(d.dataReferencia)}: ${d.destaque.titulo}`); }
  for (const a of vencidas) {
    try {
      const { resposta } = await perguntarIA({
        sistema: 'Você confere fatos com cuidado. Responda apenas com JSON válido.',
        maxTokens: 700,
        usuario: `Pergunta da aposta (feita em ${dataBR(a.feitaEm)}, prazo ${dataBR(a.prazo)}): ${a.pergunta}

Destaques dos últimos dias:
${destaques.join('\n')}

Manchetes de hoje:
${manchetes}

Pelas notícias acima, a resposta é "sim" (há notícia clara de que aconteceu até o prazo), "nao" (há notícia clara de que NÃO aconteceu) ou "incerto" (as notícias não dizem)? Na dúvida, "incerto".
JSON: {"resultado": "sim" | "nao" | "incerto", "porque": "<1 frase, citando a manchete se houver>"}`,
        validar: (r) => { if (!['sim', 'nao', 'incerto'].includes(r.resultado)) throw new Error('resultado inválido'); },
      });
      a.resultado = resposta.resultado; a.porque = String(resposta.porque || '').slice(0, 240); a.conferidaEm = hoje;
      console.log(`Aposta conferida: ${a.pergunta} → ${a.resultado}`);
    } catch (erro) { console.log(`Aposta não conferida (${erro.message})`); }
  }
}

async function principal() {
  if (!temIA()) { console.log('Sem chave de IA: desafio não feito.'); return; }
  const hoje = dataBrasilia(new Date());
  const desafio = await lerJson(CAMINHO, { apostas: [] });
  await conferirApostas(desafio, hoje);
  // Grava logo o resultado das apostas: se o resto falhar, ele não se perde (03/12)
  await writeFile(arquivo(CAMINHO), JSON.stringify(desafio) + '\n', 'utf8');

  if (desafio.dataReferencia === hoje && desafio.perguntas?.length && process.env.REFAZER !== 'sim') {
    console.log('Desafio de hoje já existe.');
    await writeFile(arquivo(CAMINHO), JSON.stringify(desafio) + '\n', 'utf8');
    return;
  }
  const destaque = await ultimaDoDia('data/analises', hoje);
  const caderno = await ultimaDoDia('data/cadernos', hoje);
  const tema = await ultimaDoDia('data/temas', hoje);
  const itens = [
    destaque && { caderno: 'Geopolítica', link: '#analise', texto: [destaque.destaque.titulo, destaque.destaque.emUmaFrase, destaque.destaque.oQueAconteceu, Object.values(destaque.destaque.fatosRapidos || {}).join('. ')].join('\n') },
    caderno && { caderno: caderno.nomeCaderno, link: '#destaque', texto: [caderno.titulo, caderno.emUmaFrase, caderno.oQueAconteceu, (caderno.pontos || []).join(' ')].join('\n') },
    tema && { caderno: 'Tema do dia', link: `#tema/${hoje}`, texto: [tema.titulo, tema.emUmaFrase, (tema.fatosRapidos || []).map((f) => `${f.rotulo}: ${f.valor}`).join('. '), (tema.numeros || []).map((n) => `${n.valor}: ${n.significado}`).join('. '), (tema.pontos || []).join(' ')].join('\n') },
  ].filter(Boolean);
  if (!itens.length) { console.log('Nada de hoje para perguntar.'); return; }

  const material = itens.map((it, i) => `[${i}] ${it.caderno}\n${it.texto.slice(0, 1800)}`).join('\n\n');
  const acompanhar = (destaque?.destaque?.oQueAcompanhar || []).join(' | ');
  const { resposta, modelo } = await perguntarIA({
    sistema: 'Você é o editor do Onda, um jornal para estudantes brasileiros. Responda apenas com JSON válido.',
    maxTokens: 3500, // agora com o inglês junto (03/12)
    usuario: `Textos de hoje do Onda:

${material}

Escreva o DESAFIO DO DIA: uma pergunta de múltipla escolha para cada texto [0] a [${itens.length - 1}], na mesma ordem.
Regras:
- A resposta certa TEM de estar escrita no texto (um nome, um número, um lugar, um fato). Nada de fora.
- Nunca pergunte o NOME de pessoa comum (parente de autoridade, suspeito ou investigado sem cargo público): pergunte sobre o fato, o lugar, a instituição (04/12: perguntou o nome do irmão do diretor da Anvisa).
- Nunca pergunte a DATA do fato de hoje (a resposta seria o próprio dia): pergunte quem, onde, quanto, o quê ou por quê.
- 4 opções curtas (até 60 caracteres), uma só certa, as erradas plausíveis mas claramente erradas para quem leu.
- Escreva "segundo o jornal X" (com o NOME do jornal) só quando UM jornal sozinho conta o fato. Se várias fontes contam, não use "segundo" (02/12: "Segundo o jornal, …, segundo Kim").
- As 4 opções não podem se sobrepor: nenhuma pode estar contida em outra nem ser "meio certa" (02/12: "refrigerantes e salgadinhos" contra "refrigerantes, salgadinhos e biscoitos").
- Prefira perguntar a causa, o efeito, quem decide ou o que muda. Evite perguntar siglas e nomes de leis em inglês: decorar nome não é entender a notícia.
- Se o texto diz que algo tem vários nomes, partes ou autores, não ponha outro deles como opção errada (22/12: um pacote de leis com vários nomes tinha duas respostas possíveis).
- Explicação de 1 ou 2 frases, que ensina algo: diga o porquê. Não escreva "o texto menciona" nem "segundo o texto".
${acompanhar ? `
E uma APOSTA da semana, sobre o destaque, a partir de "o que acompanhar": ${acompanhar}
- Pergunta de SIM ou NÃO, sobre algo que pode acontecer até ${dataBR(somarDias(hoje, 7))} e que sairia nas notícias. Termine com "até ${dataBR(somarDias(hoje, 7)).slice(0, 5)}?".
- NUNCA sobre mortes, ataques, guerras começando ou tragédias. Prefira decisões, anúncios, votações, acordos, reações de empresas ou governos.` : ''}
JSON: {"perguntas": [{"pergunta": "<…>", "opcoes": ["<a>", "<b>", "<c>", "<d>"], "certa": <0 a 3>, "explicacao": "<…>", "en": {"pergunta": "<a mesma pergunta em inglês>", "opcoes": ["<as 4 opções em inglês, NA MESMA ORDEM>"], "explicacao": "<a explicação em inglês>"}}]${acompanhar ? `, "aposta": "<a pergunta de sim ou não, terminando com até ${dataBR(somarDias(hoje, 7)).slice(0, 5)}?>", "apostaEn": "<a mesma aposta em inglês, terminando com by ${somarDias(hoje, 7).slice(5).split('-').reverse().join('/')}?>"` : ''}}`,
    validar: (r) => {
      if (!Array.isArray(r.perguntas) || r.perguntas.length < 1) throw new Error('sem perguntas');
      for (const p of r.perguntas) {
        if (!Array.isArray(p.opcoes) || p.opcoes.length !== 4 || new Set(p.opcoes).size !== 4) throw new Error('opções inválidas');
        if (!Number.isInteger(p.certa) || p.certa < 0 || p.certa > 3) throw new Error('certa inválida');
      }
    },
  });

  // Trava: a resposta certa precisa estar no texto do Onda
  const perguntas = [];
  resposta.perguntas.slice(0, itens.length).forEach((p, i) => {
    const it = itens[i];
    if (!respostaNoTexto(p.opcoes[p.certa], it.texto)) { console.log(`  Pergunta descartada (resposta "${p.opcoes[p.certa]}" não está no texto): ${p.pergunta}`); return; }
    perguntas.push({ caderno: it.caderno, link: it.link, pergunta: p.pergunta, opcoes: p.opcoes.map((o) => String(o).slice(0, 80)), certa: p.certa, explicacao: String(p.explicacao || '').slice(0, 300),
      // Inglês (03/12): só vale se vier completo, com as 4 opções na mesma ordem
      ...(p.en?.pergunta && Array.isArray(p.en.opcoes) && p.en.opcoes.length === 4 ? { en: { pergunta: String(p.en.pergunta).slice(0, 300), opcoes: p.en.opcoes.map((o) => String(o).slice(0, 80)), explicacao: String(p.en.explicacao || '').slice(0, 300) } } : {}) });
  });
  if (!perguntas.length) { console.log('Nenhuma pergunta passou na conferência: desafio de hoje fica de fora.'); return; }

  // Aposta nova (uma por semana: só se não houver outra em aberto)
  const aberta = (desafio.apostas || []).find((a) => !a.resultado);
  const proibida = /mort|ataque|bomb|guerra come|trag[eé]d|v[ií]tima|atentad/i;
  if (!aberta && typeof resposta.aposta === 'string' && resposta.aposta.trim() && !proibida.test(resposta.aposta)) {
    // A data escrita na aposta é sempre a do prazo (01/12: dizia 07/12, mas conferia em 08/12)
    desafio.apostas = [...(desafio.apostas || []), { id: `a-${hoje}`, pergunta: resposta.aposta.trim().replace(/até \d{1,2}\/\d{1,2}(\/\d{2,4})?/i, `até ${dataBR(somarDias(hoje, 7)).slice(0, 5)}`).slice(0, 200), ...(typeof resposta.apostaEn === 'string' && resposta.apostaEn.trim() ? { perguntaEn: resposta.apostaEn.trim().slice(0, 200) } : {}), feitaEm: hoje, prazo: somarDias(hoje, 7), resultado: null }].slice(-12);
  }

  Object.assign(desafio, { dataReferencia: hoje, geradoEm: new Date().toISOString(), perguntas, ia: { modelo } });
  await writeFile(arquivo(CAMINHO), JSON.stringify(desafio) + '\n', 'utf8');
  console.log(`Desafio do dia: ${perguntas.length} pergunta(s); apostas: ${(desafio.apostas || []).length} (em aberto: ${(desafio.apostas || []).filter((a) => !a.resultado).length})`);
}

principal().catch((erro) => {
  console.error('O desafio falhou:', erro.message);
  process.exit(1);
});
