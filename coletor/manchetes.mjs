// =============================================================
// manchetes.mjs — As manchetes do app em português.
//
// Boa parte das fontes escreve em inglês, espanhol ou francês. Este robô
// traduz a manchete que aparece nas listas (campo "tituloPt"); a original
// continua na folha da notícia, ao lado do link de cada fonte.
//
// Uma manchete só entra se passar por duas conferências:
//   1. no código: os mesmos números, "nega", "diz", "pode", milhão/bilhão e a
//      mesma ordem de países (quem ataca e quem é atacado);
//   2. outra pergunta à IA, que compara o sentido das duas.
// Na dúvida, fica a original: melhor em inglês do que errada.
//
// Para caber no plano gratuito: modelo menor, um lote de 32 manchetes de
// geopolítica no máximo 2 vezes por dia, e cada manchete é traduzida uma vez
// só (guardada em data/app/manchetes.json, no ramo "dados"). O que faltar
// fica na língua original até a próxima vez.
// Sem chave de IA, só aplica as que já estão guardadas.
// =============================================================

import { readFile, writeFile } from 'node:fs/promises';
import { perguntarIA, temIA } from './ia.mjs';

const RAIZ = new URL('../data/app/', import.meta.url);
const ler = async (n, padrao = null) => { try { return JSON.parse(await readFile(new URL(n, RAIZ), 'utf8')); } catch { return padrao; } };
const gravar = (n, d) => writeFile(new URL(n, RAIZ), JSON.stringify(d) + '\n', 'utf8');
const AREAS = ['brasil', 'economia', 'esporte', 'ciencia', 'tecnologia', 'saude', 'educacao', 'musica', 'cultura', 'games', 'cinema'];
const POR_PEDIDO = 32; // com 40, a resposta às vezes não coube (teste de 23/12)
const PEDIDOS = Number(process.env.PEDIDOS_MANCHETES ?? 1); // 0 desliga
const DESCANSO = 10 * 3600000; // no máximo 2 vezes por dia (a coleta roda em horas incertas)
const PAUSA = Number(process.env.PAUSA_IA ?? 65000);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Já está em português? (o idioma da matéria que deu a manchete) */
const emPortugues = (f) => (f.materias || []).find((m) => m.titulo === f.titulo)?.idioma === 'pt';

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// O que não pode sumir nem aparecer do nada na tradução: [na língua de fora, em português]
const SENTIDOS = {
  nega: [/\b(den(?:y|ies|ied|ying|ial)|reject\w*|refus\w*|dismiss\w*|not|no|never|without|cannot|none|nor|yet to|rules? out|ruled out|niega\w*|nego|rechaz\w*|sin|nunca|nie|nient|dement\w*|refuse\w*|rejett\w*|sans|pas|aucun\w*|ni)\b|n['’]t\b/, /\b(neg(?:a|am|ou|aram|ando|ativa)|nao|nunca|jamais|nem|sem|nenhum\w*|rejeit\w*|recus\w*|desment\w*|descart\w*)\b/],
  diz: [/\b(says?|said|claims?|claimed|accus\w+|alleg\w+|according to|reports?|reportedly|reported|sources?|warns?|warned|tells?|told|dice\w*|segun|acusa\w*|afirma\w*|advierte\w*|dit|selon|accuse\w*|affirme\w*|officials?)\b/, /\b(diz|dizem|disse\w*|afirm\w+|segundo|acus\w+|aleg\w+|relat\w+|fontes?|alert\w+|adverte\w*|avis\w+|conta|contam|contou|autoridades?|report\w*|noticia\w*|de acordo|declar\w+|informa\w*|supost\w+)\b/],
  pode: [/\b(may|might|could|would|likely|potential|to take|possible|possibly|plans?|planning|threatens?|considers?|considering|weighs?|set to|expected|proposes?|proposed|seeks?|wants?|hopes?|podria\w*|puede\w*|preve\w*|amenaza\w*|estudia\w*|pourrait|peut|menace\w*|envisage\w*)\b/, /\b(pode\w*|poderia\w*|deve\w*|plane\w+|ameac\w+|consider\w+|avali\w+|estud\w+|prev\w+|propo\w+|provavel\w*|possivel\w*|quer\w*|espera\w*|cogit\w+|pretend\w+|busca\w*|prestes|tent\w+)\b/],
  bilhao: [/\b(billions?|bn|mil millones|milliards?)\b|\d\s?bn?\b/, /\b(bilh\w+|bi)\b/],
  trilhao: [/\b(trillions?|tn|billones)\b/, /\b(trilh\w+|tri)\b/],
};
SENTIDOS.projeto = [/\b(?:(?:tax|new|chip|spending|immigration|defen[cs]e|crime|budget|farm|aid) )?bill\b/, /\b(projetos?|proposta|pl|conta|nota|bill)\b/]; // "bill" ainda não é lei
SENTIDOS.dezenas = [/\bdozens\b/, /\bdezenas\b/];
SENTIDOS.centenas = [/\bhundreds\b/, /\bcentenas\b/];
SENTIDOS.milhares = [/\bthousands\b/, /\bmilhares\b/];
SENTIDOS.impede = [/\b(fail\w*|collaps\w*|block\w*|fracas\w*|bloque\w*|echou\w*|echec)\b/, /\b(fracass\w*|falh\w*|colaps\w*|desab\w*|bloque\w*|barr(?:a|ou|am|aram)|imped\w*|nao conseg\w*|sem acordo)\b/];
SENTIDOS.milhao = [/(?<!mil )\b(millions?|mn|millones|millon)\b|\d\s?m\b/, /\b(milh\w+|mi)\b/];

const POR_EXTENSO = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cem: 100,
  cuatro: 4, siete: 7, ocho: 8, nueve: 9, diez: 10, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10 };
/** Os valores: "1,000", "1.000" e "1 000" são mil; "1.5" e "1,5" são um e meio; "three" é 3. */
function valores(t) {
  const algarismos = (t.match(/\d+(?:[.,]\d+)*/g) || []).map((n) => (/^\d{1,3}(?:[.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, '') : n.replace(/,/g, '.')));
  const palavras = (semAcento(t).match(/[a-z]+/g) || []).filter((p) => POR_EXTENSO[p]).map((p) => String(POR_EXTENSO[p]));
  return [...algarismos.map((n) => String(Number(n)) === 'NaN' ? n : String(Number(n))), ...palavras].sort().join(' ');
}

// Quem faz e quem sofre: a ordem dos países precisa ser a mesma
const PAISES = [['eua', 'us(?!\\$)|u\\.s\\.|usa|united states|american\\w*|eeuu|ee\\.? ?uu\\.?|etats-unis|estados unidos|eua|washington'], ['russia', 'russia\\w*|russ[ao]s?|russe\\w*|ruso\\w*|rusia|moscow|moscou|moscu|kremlin'], ['ucrania', 'ukrain\\w*|ucrani\\w*|kyiv|kiev'],
  ['ira', 'iran\\w*|ira|iranian\\w*|tehran|teera'], ['israel', 'israel\\w*|idf'], ['china', 'chin(?:a|ese|es|esa|eses|ois|oise)|beijing|pequim'], ['taiwan', 'taiwan\\w*'], ['india', 'india\\w*'], ['paquistao', 'pa(?:kistan|quist)\\w*'], ['brasil', 'bra[sz]il\\w*'],
  ['venezuela', 'venezuel\\w*'], ['franca', 'franc\\w+|french'], ['alemanha', 'german\\w*|aleman\\w*|alemao|alemaes|allemagne'], ['japao', 'japan\\w*|japa\\w+|japon\\w*'], ['siria', 'syria\\w*|siri[ao]\\w*|syrie\\w*'], ['libano', 'leban\\w*|liban\\w*'], ['turquia', 'turk\\w*|turqu\\w*'], ['reinounido', 'uk|britain|british|reino unido|britanic\\w*'], ['hamas', 'hamas'], ['hezbollah', 'hezbollah|hizbollah'], ['otan', 'nato|otan'],
  ['coreianorte', 'north korea\\w*|coreia do norte|norte-corean\\w*|pyongyang|corea del norte|coree du nord'], ['coreiasul', 'south korea\\w*|coreia do sul|sul-corean\\w*|seoul|seul|corea del sur|coree du sud'], ['arabia', 'saudi(?: arabia\\w*)?s?|arabia saudita|sauditas?'], ['iemen', 'yemen\\w*|iemen\\w*'], ['houthi', 'houthis?'],
  ['polonia', 'poland|polish|polon\\w*|polones\\w*'], ['belarus', 'belarus\\w*|bielorr\\w*'], ['mexico', 'mexic\\w*'], ['egito', 'egypt\\w*|egit\\w*|egipci\\w*|egipto'], ['iraque', 'iraq\\w*|iraki\\w*'], ['espanha', 'spain|spanish|espan\\w*'], ['italia', 'ital(?:y|ia)\\w*'], ['argentina', 'argentin\\w*'], ['cuba', 'cuba\\w*'], ['ue', 'eu(?![a-z])|ue|european union|uniao europeia|bruxelas|brussels'], ['catar', 'qatar\\w*|catar\\w*'], ['jordania', 'jordan\\w*'], ['afeganistao', 'afghan\\w*|afega\\w*|taliba\\w*'], ['indonesia', 'indonesia\\w*'], ['filipinas', 'philippine\\w*|filipin\\w*'], ['canada', 'canad\\w*'], ['groenlandia', 'greenland\\w*|groenlandia'], ['dinamarca', 'denmark|danish|dinamar\\w*'], ['gaza', 'gaza']]
  .map(([p, r]) => [p, new RegExp(`(?<![a-z])(?:${r})(?![a-z])`)]);
export const ordemDosPaises = (t) => PAISES.map(([p, r]) => [p, semAcento(t).search(r)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([p]) => p).join('>');

// Pares de opostos: se a original diz um lado, a tradução não pode dizer o outro
const OPOSTOS = [
  ['ris(?:e|es|ing|en)|rose|climb\\w*|jump\\w*|surg\\w*|soar\\w*|rais\\w*|hikes?|increas\\w*|gains?|sube\\w*|accelerat\\w*', 'fall\\w*|fell|drop\\w*|slump\\w*|plung\\w*|cuts?|cutting|declin\\w*|slow\\w*|lower\\w*|baja\\w*', 'sobe\\w*|subi\\w*|aument\\w*|elev\\w*|dispara\\w*|avanc\\w*|alta|aceler\\w*', 'ca[ei]\\w*|queda|cort\\w*|reduz\\w*|baix\\w*|recu\\w*|desaceler\\w*|diminu\\w*'],
  ['approv\\w*|uphold\\w*|upheld|back(?:s|ed)|accept\\w*|adopt\\w*|allow\\w*', 'reject\\w*|strik\\w* down|overturn\\w*|ban(?:s|ned)|veto\\w*|annul\\w*', 'aprov\\w*|mant\\w*|apoi\\w*|aceit\\w*|permit\\w*|autoriz\\w*|confirm\\w*', 'rejeit\\w*|derrub\\w*|anul\\w*|veta\\w*|proib(?:e|iu|em)|barra\\w*'],
  ['prais\\w*|hail\\w*|welcom\\w*', 'critici\\w*|condemn\\w*|slam\\w*|blast\\w*|attack\\w*|rebuk\\w*', 'elogi\\w*|celebr\\w*|sauda\\w*', 'critic\\w*|conden\\w*|atac\\w*|repreend\\w*'],
  ['arrest\\w*|detain\\w*|captur\\w*|fre(?:e|es|ed)|releas\\w*|rescu\\w*', 'kill\\w*|execut\\w*|assassinat\\w*|dead|deaths?', 'prend\\w*|pres[oa]s?|det[ei]\\w*|captur\\w*|libert\\w*|solt\\w*|resgat\\w*', 'mat(?:a|am|ou|aram)|mort\\w*|execut\\w*|assassin\\w*'],
  ['fre(?:e|es|ed)|releas\\w*|acquit\\w*|clear(?:s|ed)', 'jail\\w*|arrest\\w*|convict\\w*|sentenc\\w*|detain\\w*|imprison\\w*', 'libert\\w*|solt\\w*|absolv\\w*|inocent\\w*', 'pres[oa]s?|prend\\w*|conden\\w*|det[ei]\\w*|prisao'],
  ['open\\w*|reopen\\w*|lift\\w*|resum\\w*|start\\w*|launch\\w*', 'clos\\w*|shut\\w*|impos\\w*|halt\\w*|suspend\\w*|end(?:s|ed)|stop\\w*', 'abr\\w*|reabr\\w*|retom\\w*|comec\\w*|inici\\w*|lanc\\w*|suspend\\w*|retira\\w*', 'fech\\w*|impo\\w*|encerr\\w*|interromp\\w*|par(?:a|ou) de|termin\\w*'],
  ['advanc\\w*|captur\\w*|seiz\\w*|win\\w*|won|beat\\w*', 'withdr\\w*|retreat\\w*|los(?:e|es|t|ing)|pull\\w* out', 'avanc\\w*|captur\\w*|tom(?:a|ou)|venc\\w*|ganh\\w*', 'recu\\w*|retir\\w*|perd\\w*|sai\\w*|deix\\w*'],
].map((l) => l.map((r) => new RegExp(`\\b(?:${r})\\b`)));
export const trocouLado = (o, p) => OPOSTOS.some(([a, b, pa, pb]) => (a.test(o) && !b.test(o) && pb.test(p) && !pa.test(p)) || (b.test(o) && !a.test(o) && pa.test(p) && !pb.test(p)));

/** Nomes que aparecem iguais nas duas (Biden, Zelensky): também na mesma ordem. */
function ordemDosNomes(original, t) {
  const de = (s) => (s.match(/\b[A-ZÀ-Ú][\wÀ-ú]{2,}/g) || []).map(semAcento);
  const a = de(original); const b = de(t);
  const comuns = new Set(a.filter((n) => b.includes(n)));
  const ordem = (l) => [...new Set(l.filter((n) => comuns.has(n)))].join('>');
  return ordem(a) === ordem(b);
}

const DE_FORA = /\b(the|and|with|from|after|says|over|of|for|by|to|has|will|amid|against|in|on|el|los|las|del|y|una|por la|le|les|des|du|et|une|dans|pour|avec)\b/i;

/** A tradução serve? Na dúvida, não: a manchete original continua no ar. */
export function traducaoBoa(original, pt) {
  if (typeof pt !== 'string') return false;
  const t = pt.trim();
  if (/%\{|\{\{|<\w/.test(original)) return false; // título quebrado na origem
  if (t.length < 8 || t.length > Math.max(160, original.length * 1.8)) return false;
  const o = semAcento(original); const p = semAcento(t).replace(/alerta (?:antecipado|precoce)/g, ' '); // o avião de alerta não "alerta" ninguém
  if (o.replace(/\W/g, '') === p.replace(/\W/g, '')) return false; // voltou igual
  if (DE_FORA.test(p.replace(/\bel nin[oa]\b/g, ' ').replace(/["“'‘][^"”'’]+["”'’]/g, ' '))) return false; // sobrou outra língua (nomes entre aspas podem)
  const comuns = (o.match(/[a-z]{4,}/g) || []).filter((x) => p.split(/\W+/).includes(x)).length;
  if (comuns >= 3 && comuns / (p.match(/[a-z]{4,}/g) || [1]).length > 0.75) return false; // quase tudo igual
  if (valores(original) !== valores(t)) return false;
  if (ordemDosPaises(original) !== ordemDosPaises(t)) return false;
  if (trocouLado(o, p) || !ordemDosNomes(original, t)) return false;
  return Object.values(SENTIDOS).every(([fora, dentro]) => fora.test(o) === dentro.test(p));
}

/** Segunda conferência: outra pergunta à IA só para achar tradução com sentido trocado. */
async function mesmoSentido(pares) {
  await esperar(PAUSA);
  const { resposta } = await perguntarIA({
    sistema: 'Você é um revisor desconfiado de traduções de manchetes. Responda apenas com JSON válido.',
    usuario: `Compare cada original com a tradução. Aponte as que mudam o sentido: quem fez e quem sofreu, negação, quem disse, certeza (pode/vai/fez), quantidade, lugar, ou palavra não traduzida. Na dúvida, aponte.\n\n${pares.map(([o, t], i) => `[${i}] ${o}\n    → ${t}`).join('\n')}\n\nJSON: {"conferidas": ${pares.length}, "erradas": [<índices>]}`,
    maxTokens: 3000,
    validar: (r) => { if (!Array.isArray(r.erradas) || Number(r.conferidas) !== pares.length) throw new Error('conferência incompleta'); },
  });
  return pares.filter((_, i) => !resposta.erradas.map(Number).includes(i));
}

async function principal() {
  const arquivos = {};
  for (const n of ['hoje.json', 'capas.json', ...AREAS.map((a) => `area-${a}.json`)]) { const d = await ler(n); if (d) arquivos[n] = d; }
  const guardadas = await ler('manchetes.json', {});

  // Ordem do que aparece primeiro: capas, topo de cada caderno, geopolítica, o resto
  const capas = Object.values(arquivos['capas.json']?.cadernos || {}).flat();
  const deAreas = AREAS.map((a) => arquivos[`area-${a}.json`]?.fatos || []);
  const geo = arquivos['hoje.json']?.fatos || [];
  // Começa só pela geopolítica: no teste de 23/12, esporte, jogos e NASA foram os que mais erraram
  const fila = process.env.MANCHETES_TUDO ? [...capas, ...geo.slice(0, 12), ...deAreas.flatMap((l) => l.slice(0, 9)), ...geo.slice(0, 40), ...deAreas.flatMap((l) => l.slice(9)), ...geo.slice(40, 150)] : geo.slice(0, 40);
  const faltam = [...new Set(fila.filter((f) => !emPortugues(f)).map((f) => f.titulo))].filter((x) => !(x in guardadas)); // recusada fica guardada vazia: não gasta IA de novo
  console.log(`Manchetes: ${faltam.length} para traduzir, ${Object.values(guardadas).filter(Boolean).length} já guardadas.`);

  const uso = await ler('manchetes-uso.json', {});
  const cedo = Date.now() - Date.parse(uso.ultima || 0) < DESCANSO;
  if (cedo) console.log(`  Já traduziu há menos de 10 horas (${uso.ultima}): fica para a próxima.`);

  if (temIA() && !cedo && PEDIDOS > 0 && faltam.length) {
    await gravar('manchetes-uso.json', { ultima: new Date().toISOString() });
    for (let k = 0; k < PEDIDOS && k * POR_PEDIDO < faltam.length; k++) {
      if (k) await esperar(PAUSA);
      const lote = faltam.slice(k * POR_PEDIDO, (k + 1) * POR_PEDIDO);
      try {
        const { resposta } = await perguntarIA({
          sistema: 'Você traduz manchetes de jornal para o português do Brasil, claro e natural. Traduza só o que está escrito: não acrescente, não explique e não troque atribuições ("diz", "segundo", "acusa"). Números, nomes de pessoas e de veículos ficam iguais; países e cidades vão com o nome em português. "Bill" é projeto de lei (só é lei se foi assinada); "report" no fim é "diz reportagem"; "to" + verbo é futuro ("vai"). Se for jogo de palavras, ou se você não tiver certeza do sentido, devolva "" nessa posição. Responda apenas com JSON válido.',
          usuario: `Traduza cada manchete. Responda {"t": [...]} com exatamente ${lote.length} textos, na mesma ordem.\n\n${JSON.stringify(lote)}`,
          maxTokens: 4000,
          validar: (r) => { if (!Array.isArray(r.t) || r.t.length !== lote.length) throw new Error('quantidade diferente de manchetes'); },
        });
        const pares = lote.map((o, i) => [o, String(resposta.t[i] || '').trim()]).filter(([o, t]) => traducaoBoa(o, t));
        const certas = pares.length ? await mesmoSentido(pares) : [];
        for (const o of lote) guardadas[o] = '';
        for (const [o, t] of certas) guardadas[o] = t;
        console.log(`  Lote ${k + 1}: ${lote.length} traduzidas, ${pares.length} passaram no código, ${certas.length} na segunda conferência.`);
      } catch (erro) { console.log(`  Pedido ${k + 1} falhou: ${erro.message}`); break; }
    }
  }

  // Aplica e guarda só as manchetes que ainda estão no ar
  const usadas = {};
  for (const [nome, d] of Object.entries(arquivos)) {
    for (const f of nome === 'capas.json' ? Object.values(d.cadernos || {}).flat() : d.fatos || []) {
      const pt = !emPortugues(f) && guardadas[f.titulo];
      if (pt) f.tituloPt = pt;
      if (!emPortugues(f) && f.titulo in guardadas) usadas[f.titulo] = guardadas[f.titulo];
    }
    await gravar(nome, d);
  }
  await gravar('manchetes.json', usadas);
  console.log(`Manchetes em português no app: ${Object.values(usadas).filter(Boolean).length}.`);
}

if (process.argv[1]?.endsWith('manchetes.mjs')) principal().catch((e) => { console.error('Manchetes:', e.message); process.exit(1); });
