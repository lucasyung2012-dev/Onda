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
import { semMarcas, frasesDe } from './cuidar.mjs';
import { ordemDosPaises, trocouLado } from './manchetes.mjs';
import { semAcento } from './linhas.mjs';

/** Desligado até um teste completo com a IA de verdade dar certo (25/12: a escrita com a lista ainda não passou na geopolítica). */
export const FATOS_PRIMEIRO = process.env.FATOS_PRIMEIRO === 'sim';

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

// O que sobra da página no meio do texto (joguinhos, pedido de doação, aviso de vídeo)
const LIXO = [/CNA Games[\s\S]*?(?:Show More Show Less|$)/g, /Independent journalism has never mattered more\.[^.]*\./g, /To display this content from YouTube[^.]*\.(?: One of your browser[^.]*\.)?(?: To watch this content[^.]*\.)?/g];
const corpo = (m) => LIXO.reduce((t, r) => t.replace(r, ' '), String(m.completo || m.resumo || '')).replace(/\s{2,}/g, ' ').trim();

/** Divide o espaço: matéria curta gasta pouco, a igual a outra não gasta nada, e a sobra vai para as longas. */
export function repartir(materias, total = TOTAL) {
  const palavras = (t) => new Set(semAcento(t).split(/\W+/).filter((p) => p.length > 4));
  const textos = materias.map(corpo);
  const jogos = textos.map((t) => palavras(t.slice(0, 700)));
  const igual = textos.map((t, i) => { const j = jogos.findIndex((x, k) => k < i && jogos[i].size > 15 && [...jogos[i]].filter((p) => x.has(p)).length > jogos[i].size * 0.7); return j; });
  let sobra = total; const cota = textos.map(() => 0);
  const ordem = textos.map((t, i) => i).filter((i) => igual[i] < 0).sort((a, b) => textos[a].length - textos[b].length);
  ordem.forEach((i, k) => { cota[i] = Math.min(textos[i].length, Math.floor(sobra / (ordem.length - k)), 3600); sobra -= cota[i]; });
  return textos.map((t, i) => (igual[i] >= 0 ? `(quase o mesmo texto da matéria [${igual[i]}])` : t.slice(0, cota[i])));
}

const INGLES = /\b(?:the|and|with|that|will|is|are|to)\b/gi;
const COMUNS = /^(?:sobre|ainda|quando|depois|antes|entre|contra|desde|mesmo|outros?|outras?|todos?|todas?|segundo|pelos?|pelas?|foram|sendo|estao|estar|tambem|porque|apenas|afirm\w*|disse\w*|informa\w*|declar\w*)$/;
/** O trecho existe, mas a matéria fala MESMO disso? (teste de 25/12: "bancos e hospitais no Brasil", com um trecho que só perguntava "como se proteger?") */
export function semApoio(texto, trecho, m) {
  const tudo = lida(m);
  const la = ordemDosPaises(tudo).split('>');
  const fora = ordemDosPaises(texto).split('>').filter((p) => p && !la.includes(p));
  if (fora.length) return `a matéria não cita ${fora.join(', ')}`;
  // Matéria em português: quase todas as palavras fortes do fato têm de estar nela
  if (/\b(?:que|para|n[ãa]o|dos|das|pelo|pela)\b/i.test(trecho) || m.idioma === 'pt') {
    const texto5 = new Set(semAcento(tudo).split(/\W+/).map((p) => p.slice(0, 5)));
    const fortes = [...new Set(semAcento(texto).split(/\W+/).filter((p) => p.length > 4 && !COMUNS.test(p)))];
    const faltam = fortes.filter((p) => !texto5.has(p.slice(0, 5)));
    if (fortes.length >= 4 && faltam.length > fortes.length * 0.5) return `a matéria não fala de ${faltam.slice(0, 4).join(', ')}`;
  } else if (trocouLado(semAcento(trecho), semAcento(texto))) return 'diz o contrário do trecho';
  return '';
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

const soNumeros = (t) => String(t || '').match(/\d+(?:[.,]\d+)*/g) || [];
/** Tira da lista o que não se prova. Devolve a ficha limpa e o que saiu (para o registro). */
export function conferirFicha(r, materias, hoje) {
  const sairam = [];
  const passa = (x, texto, nome, ehNumero = false) => {
    const m = materias[x.fonte];
    const trecho = String(x.trecho || '').split(/\.{3}|…|\[[^\]]*\]/).sort((a, b) => b.length - a.length)[0];
    const motivo = !texto ? 'vazio' : !m ? 'sem matéria' : !existe(trecho, lida(m)) ? 'trecho não está na matéria'
      : casaTrocada(texto, x.trecho) ? 'trocou Câmara e Senado'
        : numerosSuspeitos(texto, lida(m)).length ? `número que não está na matéria (${numerosSuspeitos(texto, lida(m)).join(', ')})`
          : ehNumero ? (soNumeros(x.trecho).includes(soNumeros(x.valor)[0]) ? '' : 'o trecho não traz esse número')
            : semApoio(texto, x.trecho, m);
    if (motivo) sairam.push(`${nome}: ${motivo}`);
    return !motivo;
  };
  const f = r.fato || {};
  const ficha = {
    situacao: limpo(r.situacao), acusacao: limpo(r.acusacao),
    onde: limpo(f.onde), quando: null,
    fatos: lista(r.fatos).map((x) => ({ texto: limpo(x.texto), tipo: TIPOS.includes(x.tipo) ? x.tipo : /acusa/i.test(x.tipo || '') ? 'alegacao' : 'fato', trecho: x.trecho, fonte: x.fonte })).filter((x, i) => passa(x, x.texto, `fato ${i + 1}`)),
    numeros: lista(r.numeros).map((x) => ({ valor: limpo(String(x.valor ?? '')), significado: limpo(x.significado), trecho: x.trecho, fonte: x.fonte }))
      .filter((x, i) => /\d/.test(x.valor) && passa(x, x.significado && `${x.valor} ${x.significado}`, `número ${i + 1}`, true)).slice(0, 4),
    datas: lista(r.datas).map((x) => ({ quando: String(x.quando || '').slice(0, 10), oQue: limpo(x.oQue), trecho: x.trecho, fonte: x.fonte }))
      .filter((x) => !/\bpublica(?:[çc][ãa]o|d[ao])\b.*\bmat[ée]ria\b/i.test(x.oQue)) // o dia em que o jornal saiu não é história
      .filter((x, i) => passa(x, x.oQue, `data ${i + 1}`) && (dataCerta(x.quando, x.trecho, materias[x.fonte], hoje) || !sairam.push(`data ${i + 1}: ${x.quando} não combina com a matéria`)))
      .sort((a, b) => a.quando.localeCompare(b.quando)).filter((x, i, l) => l.findIndex((y) => y.quando === x.quando) === i),
    falas: lista(r.falas).map((x) => ({ quem: limpo(x.quem), cargo: limpo(x.cargo), disse: limpo(x.disse).replace(/^["“”'‘’]+|["“”'‘’]+$/g, ''), trecho: x.trecho, fonte: x.fonte }))
      // Fala é o que a pessoa disse, em português: "comparou a onda a..." é relato, e fala em inglês não entra
      .filter((x, i) => x.quem && !/^(?:comparou|afirm\w+|disse|pediu|pede|alert\w+|critic\w+|declar\w+|chamou|inform\w+)\b/i.test(x.disse) && (x.disse.match(INGLES) || []).length < 2 && passa(x, x.disse, `fala ${i + 1}`)).slice(0, 4),
  };
  if (materias[f.fonte] && existe(f.trecho, lida(materias[f.fonte])) && dataCerta(String(f.quando || ''), f.trecho, materias[f.fonte], hoje)) ficha.quando = f.quando;
  return { ficha, sairam };
}

/** Lê as matérias e devolve só o que se prova. Lança erro se sobrar pouco. */
export async function apurar(materias, { titulo, sistema, hoje, modeloGroq = '' }) {
  const textos = repartir(materias);
  const texto = materias.map((m, i) => `[${i}] ${m.fonteNome}${m.antes ? ' — DE DIAS ANTERIORES' : ''} — publicada em ${String(m.publicadoEm || '').slice(0, 10)}\nTítulo: ${m.titulo}\n${textos[i]}`).join('\n\n');
  let sairam = [];
  let ficha = null;
  await perguntarIA({
    sistema, modeloGroq, maxTokens: 3600, pensarPouco: true, // copiar pede pouco raciocínio (25/12: gastou o limite pensando)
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
- Se há acusação, todo fato que acusa usa EXATAMENTE a expressão de "acusacao" ("ligados à China" não vira "chineses").
- O trecho tem de provar o fato inteiro: se ele não diz aquilo, não anote. Efeito no Brasil só se uma matéria falar do Brasil.
- "disse" é a fala em primeira pessoa, SEMPRE traduzida para o português (só "trecho" fica na língua da matéria). Relato ("comparou a onda a...") é fato, não fala.
- "disse" traz o ponto principal da fala, até o fim da ideia.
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
- Nome, número, data e acusação só se estiverem nela, com o mesmo dono. Os índices entre colchetes são os das matérias.
- Todo fato importante da lista aparece em alguma parte. "oQueAconteceu" tem 3 ou 4 parágrafos. O que é "declaracao" ou "alegacao" diz quem disse; "previsao" leva "pode".
- "oQueAconteceu" pode ter até 220 palavras, para caber o que muda, o que fica de fora e o que falta.
- A etapa ("vai assinar", "aprovou") é a da Situação em TODAS as partes, inclusive título e cadeia.`;

/** Copia da lista o que não pode ser reescrito: números, falas e a data do fato. */
export function aplicarFicha(d, f) {
  if (f.numeros.length) d.numeros = f.numeros.map((x) => ({ valor: x.valor, significado: x.significado, fontes: [x.fonte] }));
  if (f.falas.length) d.quemDisse = f.falas.map((x) => ({ quem: x.quem, cargo: x.cargo, disse: x.disse, literal: true, fontes: [x.fonte] })); // cuidarTexto tira o "literal" do que foi traduzido
  // Texto num bloco só cansa: um parágrafo a cada duas frases
  if (!/\n/.test(d.oQueAconteceu || '')) { const fr = frasesDe(String(d.oQueAconteceu || '')); if (fr.length > 3) d.oQueAconteceu = fr.reduce((l, x, i) => { if (i % 2) l[l.length - 1] += ` ${x}`; else l.push(x); return l; }, []).join('\n\n'); }
  if (!f.quando) {
    // Sem dia provado, a ficha não inventa um (uma onda de ataques não tem data)
    d.dataDoFato = null;
    if (/\d.*[–,;].*\d/.test(d.fatosRapidos?.quando || '')) d.fatosRapidos.quando = '';
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(f.quando)) {
    d.dataDoFato = f.quando;
    const [a, m, dia] = f.quando.split('-');
    if (d.fatosRapidos) d.fatosRapidos.quando = `${dia}/${m}/${a}`;
  }
}

/** Depois da revisão: a linha do tempo da lista, se tiver pelo menos três datas. */
export function linhaDaFicha(d, f) {
  if (f.datas.length >= 3) d.linhaDoTempo = f.datas.slice(-5).map((x) => ({ quando: dataCurta(x.quando), oQue: x.oQue, fontes: [x.fonte] }));
}
