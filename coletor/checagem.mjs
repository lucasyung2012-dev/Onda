// =============================================================
// checagem.mjs — O fato é verdade? Checagem por confirmação independente.
//
// Ninguém garante 100% de verdade. O que dá para medir é o que os
// checadores profissionais medem: fontes INDEPENDENTES, de vários
// países, contam o mesmo fato? Alguma agência de checagem desmentiu?
//
// Três conferências, todas gratuitas e sem Wikipedia:
//   1. As fontes do Onda (cerca de 70 veículos de vários países): em
//      quantos países diferentes o fato aparece nos últimos 3 dias.
//   2. GDELT: banco público que acompanha jornais do mundo inteiro;
//      diz em quantos veículos e países o fato saiu.
//   3. Agências de checagem (Lupa, Aos Fatos, Comprova, Boatos.org,
//      Maldita, Full Fact, Snopes, FactCheck.org, Lead Stories): se
//      alguma desmentiu o assunto.
//
// O selo diz O QUE SABEMOS, nunca "é verdade" (23/12: 17 jornais repetiam uma
// reportagem do Washington Post e saiu "Fato confirmado"). Do mais cauteloso:
//   contestado  uma agência de checagem desmente ESTE fato
//   relato      um veículo apurou e os outros repetem (ou só um conta)
//   lado        quem diz é um envolvido (governo, exército, empresa)
//   opostas     um envolvido nega
//   varios      vários veículos contam, sem origem única (o único verde).
//               O verde é CONQUISTADO: a IA leu as matérias e disse "vários",
//               e nada nos textos (report, sources, X says, denies) desmente
//   publicaram  vários publicaram, mas a origem não foi conferida ou não está clara
//   pouca       poucos veículos contaram até agora
//   sem         a checagem falhou
// O GDELT só informa: não sobe o nível.
// =============================================================

import { lerFeed } from './rss.mjs';
import { buscarOutrasLinhas, soDoFato, semAcento } from './linhas.mjs';
import { perguntarIA } from './ia.mjs';

const NAVEGADOR = 'OndaRadar/1.0 (https://github.com/lucasyung2012-dev/Onda)';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export const CHECADORES = [
  { nome: 'Lupa', pais: 'Brasil', feed: 'https://lupa.uol.com.br/feed' },
  { nome: 'Aos Fatos', pais: 'Brasil', feed: 'https://www.aosfatos.org/noticias/feed/' },
  { nome: 'Comprova', pais: 'Brasil', feed: 'https://projetocomprova.com.br/feed/' },
  { nome: 'Boatos.org', pais: 'Brasil', feed: 'https://www.boatos.org/feed' },
  { nome: 'Maldita', pais: 'Espanha', feed: 'https://maldita.es/feed/' },
  { nome: 'Full Fact', pais: 'Reino Unido', feed: 'https://fullfact.org/feed/' },
  { nome: 'Snopes', pais: 'EUA', feed: 'https://www.snopes.com/feed/' },
  { nome: 'FactCheck.org', pais: 'EUA', feed: 'https://www.factcheck.org/feed/' },
  { nome: 'Lead Stories', pais: 'EUA', feed: 'https://leadstories.com/atom.xml' },
];

// Palavras que, no título de uma checagem, indicam que algo foi desmentido.
const DESMENTIDO = /\b(falso|falsa|fake|enganos[oa]|boato|sem provas|n[ãa]o [ée] verdade|montagem|tirad[oa] de contexto|bulo|false|misleading|fabricated|hoax|no evidence|not true|incorrect|doctored|altered)\b/i;

/** Lê os feeds dos checadores uma vez por execução. Feed que falhar fica de fora. */
export async function carregarChecadores() {
  const itens = [];
  await Promise.all(CHECADORES.map(async (c) => {
    try {
      const r = await fetch(c.feed, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) return;
      for (const i of lerFeed(await r.text())) itens.push({ ...i, checador: c.nome, pais: c.pais });
    } catch { /* checador fora do ar: segue sem ele */ }
  }));
  console.log(`  Checadores lidos: ${new Set(itens.map((i) => i.checador)).size} de ${CHECADORES.length} (${itens.length} checagens recentes)`);
  return itens;
}

/** Procura o fato no GDELT (últimos 3 dias). Devolve veículos e países. */
// Quando falha, devolve { erro } com o motivo (fica anotado na checagem,
// para descobrir o que houve sem ver o registro do robô).
async function noGdelt(busca, tentativa = 1) {
  if (!busca) return { erro: 'sem busca em inglês' };
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=json&maxrecords=75&timespan=3d&query=${encodeURIComponent(busca)}`;
  let esperarMais = false;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) return { erro: `respondeu ${r.status}` };
    const texto = await r.text();
    if (!texto.trim().startsWith('{')) {
      // "Please limit requests..." = pediu para esperar: tenta de novo uma vez
      if (/limit requests/i.test(texto) && tentativa === 1) { esperarMais = true; }
      else return { erro: texto.trim().slice(0, 90) || 'resposta vazia' };
    } else {
      const artigos = JSON.parse(texto).articles || [];
      return {
        artigos: artigos.length,
        veiculos: new Set(artigos.map((a) => a.domain)).size,
        paises: [...new Set(artigos.map((a) => a.sourcecountry).filter(Boolean))],
      };
    }
  } catch (erro) {
    return { erro: erro.message };
  } finally {
    await esperar(6000); // o GDELT pede no máximo 1 pedido a cada 5 segundos
  }
  await esperar(15000);
  return esperarMais ? noGdelt(busca, 2) : { erro: 'sem resposta' };
}

// ---------- De onde vem a notícia? ----------

/** "Estadão · Esportes" e "Estadão" são o mesmo jornal. */
export const veiculoDe = (m) => String(m?.fonteNome || m?.fonte || '').split(' · ')[0]
  .replace(/^(BBC|DW|RFI|g1|Folha|Estadão|Veja|CartaCapital|Gazeta do Povo) .*$/, '$1').replace(/ \((inglês|espanhol)\)$/, '').trim();
/** Do mesmo dono não é confirmação independente. */
const grupoDe = (m) => { const v = veiculoDe(m); return /^(g1|ge|o globo|globonews|valor)$/i.test(v) ? 'Globo' : v; };
const NAO_E_PAIS = /^(uni[ãa]o europeia|onu|na[çc][õo]es unidas|internacional|mundo|global)$/i;

// Veículos que costumam ser a origem de furos, com os jeitos de escrever
const ORIGENS = [
  ['Washington Post', 'washington post|wapo'], ['New York Times', 'new york times|nyt'], ['Wall Street Journal', 'wall street journal|wsj'],
  ['Financial Times', 'financial times'], ['Reuters', 'reuters'], ['AFP', 'afp|france presse'], ['Interfax', 'interfax'], ['TASS', 'tass'], ['Xinhua', 'xinhua'], ['EFE', 'efe'], ['Kyodo', 'kyodo'], ['Yonhap', 'yonhap'], ['Associated Press', 'associated press|ap news'], ['Bloomberg', 'bloomberg'],
  ['Axios', 'axios'], ['Politico', 'politico'], ['CNN', 'cnn'], ['BBC', 'bbc'], ['The Guardian', 'the guardian'], ['Haaretz', 'haaretz'],
  ['Der Spiegel', 'spiegel'], ['Le Monde', 'le monde'], ['El País', 'el pais'], ['Al Jazeera', 'al jazeera'], ['Folha', 'folha'],
  ['Estadão', 'estadao'], ['O Globo', 'o globo'], ['g1', 'g1'], ['UOL', 'uol'], ['Metrópoles', 'metropoles'], ['CNN Brasil', 'cnn brasil'],
  ['NBC News', 'nbc(?: news)?'], ['ABC News', 'abc news'], ['CBS News', 'cbs(?: news)?'], ['Fox News', 'fox news'], ['Sky News', 'sky news'], ['CNBC', 'cnbc'], ['The Times', 'the times'], ['The Telegraph', 'the telegraph'], ['Nikkei', 'nikkei'], ['Anadolu', 'anadolu'], ['Tasnim', 'tasnim'], ['Fars', 'fars'], ['IRNA', 'irna'], ['RIA', 'ria novosti'], ['Channel 12', 'channel 12|canal 12'], ['Ynet', 'ynet'], ['Jerusalem Post', 'jerusalem post'], ['Times of Israel', 'times of israel'], ['ANSA', 'ansa'], ['DPA', 'dpa'], ['SCMP', 'south china morning post|scmp'], ['Yomiuri', 'yomiuri'], ['Valor', 'valor economico'], ['Veja', 'revista veja'],
];
const ATRIBUI = '(?:according to|report by|reported by|cited by|citing|segundo|de acordo com|conforme|citando|diz|revela|segun|selon|told|disse(?:ram)? (?:a|ao)|contou (?:a|ao)|interview with|entrevista (?:a|ao))';
const RELATA = '(?:reports?|reported|says|said|reveals?|diz|revela|relata|noticia|informa|report)';
const VAGO = /\b(report says|reports say|reportedly|report claims|report reveals|new report|sources? (?:say|said|tell|told|familiar|close)|officials? say|exclusive|fontes (?:dizem|disseram|afirmam|ouvidas)|dizem fontes|segundo fontes|diz fonte|diz jornal|segundo jornal|segundo reportagem|segundo o jornal|diz reportagem)\b|[:,] (?:report|reports|sources|fontes|exclusivo)\s*$/m;

/** Em quantos textos cada veículo é citado como origem, do mais citado ao menos. */
const citacoes = (textos) => ORIGENS.map(([nome, formas]) => {
  const r = new RegExp(`${ATRIBUI}\\s+(?:o |a |the |ao |la |le |el |l.|jornal |agencia |american |americano )*(?:${formas})\\b|\\b(?:${formas})\\b\\s+${RELATA}\\b|\\((?:${formas})\\)`);
  return { nome, n: textos.filter((t) => r.test(t)).length };
}).sort((a, b) => b.n - a.n);

/** Que veículo a maioria das matérias aponta como origem? (sem IA) */
export function origemUnica(materias) {
  const textos = materias.map((m) => semAcento(`${m.titulo}\n${m.resumo || ''}`));
  const conta = citacoes(textos)[0];
  const vagos = textos.filter((t) => VAGO.test(t)).length;
  const metade = Math.max(2, materias.length / 2);
  if (conta.n >= metade || (conta.n >= 1 && Math.max(vagos, conta.n) >= metade)) return conta.nome;
  return vagos >= metade ? '?' : ''; // "diz jornal", sem o nome
}

// Nomes que mudam muito de uma língua para outra
const OUTRO_NOME = {
  ucrania: 'ukrain|kyiv|kiev', eua: 'us|u s|usa|united states|american|pentagon|washington|estados unidos', estados: 'us|usa|united states|american',
  alemanha: 'german|berlin', espanha: 'spain|spanish|madrid', reino: 'uk|british|britain|london', coreia: 'korea|seoul|pyongyang', japao: 'japan|tokyo',
  turquia: 'turk|ankara', holanda: 'dutch|netherlands', suica: 'swiss|switzerland', otan: 'nato', onu: 'un|united nations', casa: 'white house|casa branca', libano: 'leban|beirut',
};

// "Bahrain says Iran struck...": quem conta é um envolvido
const FALA = /^(.{2,60}?)\b(?:says|said|claims?|claimed|accuses|accused|alleges|warns|diz|dizem|afirma|afirmam|acusa|alega|alerta)\b/;
const FALA_INV = /[,:] (?:says|said|diz|dizem|afirma|alega|according to|segundo) ([^,:]{3,50})$/;
const FALA_FIM = /[,:] ([^,:]{2,50}?) (?:says|say|said|claims|diz|dizem|afirma|alega)\s*$/;
const NEGACAO = /\b(den(?:y|ies|ied|ying)|denial|nega|negam|negou|negaram|negando|desment\w+|dementi\w*|niega|niegan|refut\w+|reject(?:s|ed|ing)?|rejeit\w+|rechaz\w+|baseless|unfounded|infundad\w+|false claims?|sem provas|no evidence|descart(?:a|ou|am|aram)|disputes?|disputed|contest(?:a|am|ou|aram)|propaganda)\b/;
// No corpo da matéria: quem dá a informação é um governo, um exército ou a polícia
const OFICIAL = '(?:military|army|ministry|minister|government|defen[cs]e forces|idf|officials?|authorities|police|spokes\\w+|kremlin|pentagon|exercito|ministerio|ministro|governo|autoridades|policia|porta-voz|forcas armadas|company|empresa|houthis?|hamas|hezbollah|rebels?|rebeldes|militants?|taliban|taliba)';
const DIZ_OFICIAL = new RegExp(`\\b${OFICIAL}\\b[^.]{0,30}\\b(?:said|says|announced|claimed|reported|disse|afirmou|informou|anunciou)\\b|\\b(?:said|disse(?:ram)?|afirm(?:ou|aram)|inform(?:ou|aram)|anunci(?:ou|aram)|segundo|according to)\\b[^.]{0,20}\\b${OFICIAL}\\b`);
/** Sinal de que alguém conta o fato (um título com "X diz" ou um texto citando governo, empresa, grupo armado ou outro veículo): não fica verde. */
const alguemConta = (materias) => materias.some((m) => { const t = semAcento(m.titulo); return /\b(announces?|announced|anuncia|anunciou|anunciam)\b/.test(t) || FALA.test(t) || FALA_FIM.test(t) || FALA_INV.test(t); })
  || materias.some((m) => DIZ_OFICIAL.test(semAcento(m.resumo))) || citacoes(materias.map((m) => semAcento(`${m.titulo}\n${m.resumo || ''}`)))[0].n > 0;

/** Metade dos títulos traz a mesma pessoa ou governo como quem conta? */
export function umLadoFala(materias) {
  const conta = new Map();
  for (const m of materias) {
    const t = semAcento(m.titulo);
    const antes = `${(t.match(FALA) || [])[1] || ''} ${(t.match(FALA_FIM) || [])[1] || ''} ${(t.match(FALA_INV) || [])[1] || ''}`;
    for (const p of new Set((antes.match(/[a-z]{4,}/g) || []).map((x) => x.slice(0, 5)))) conta.set(p, (conta.get(p) || 0) + 1);
  }
  return Math.max(0, ...conta.values()) >= Math.max(2, materias.length / 2);
}

/**
 * O que a IA disse sobre a origem só vale se o nome estiver nas matérias.
 *   origem = { tipo: 'um_veiculo' | 'um_lado' | 'varios', quem, nega }
 */
export function conferirOrigem(origem, materias) {
  const tudo = semAcento(materias.map((m) => `${m.fonteNome || ''} ${m.titulo} ${m.resumo || ''}`).join(' '));
  // A IA escreve em português e a matéria pode estar em outra língua: basta uma palavra própria do nome
  const consta = (nome) => (semAcento(nome).match(/[a-z0-9]{3,}/g) || [])
    .filter((p) => !/^(governo|exercito|jornal|the|dos|das|ministerio|imprensa|empresa|autoridades)$/.test(p))
    .some((p) => tudo.includes(p.length > 5 ? p.slice(0, 4) : p.slice(0, 3)) || (OUTRO_NOME[p] && new RegExp(`\\b(${OUTRO_NOME[p]})`).test(tudo)));
  const limpo = (t) => (typeof t === 'string' ? t.trim().replace(/[.]+$/, '').slice(0, 60) : '');
  const quem = limpo(origem?.quem); const nega = limpo(origem?.nega);
  return {
    // Nome que não está nas matérias não aparece na tela, mas o aviso fica (mais cauteloso)
    tipo: ['um_veiculo', 'um_lado'].includes(origem?.tipo) ? origem.tipo : 'varios',
    quem: quem && consta(quem) ? quem : '',
    // Negação com nome que não achamos nunca some: vira "um envolvido nega"
    nega: nega && consta(nega) ? nega : '',
    negado: !!nega,
    negaOQue: nega ? limpo(origem?.negaOQue) : '', // o que exatamente é negado (nem sempre é o fato principal)
    respondeu: origem?.tipo === 'varios',
  };
}

/** O nível do selo: entre o código e a IA, vale o mais cauteloso. */
export function definirNivel({ materias, contestado = false, origem = null, soBrasil = false }) {
  const nomes = new Set(materias.map(veiculoDe).filter(Boolean));
  const veiculos = nomes.size;
  const donos = new Set(materias.map(grupoDe).filter(Boolean)).size;
  const paises = new Set(materias.map((m) => m.pais).filter((p) => p && !NAO_E_PAIS.test(p))).size;
  const unica = origemUnica(materias);
  const o = conferirOrigem(origem, materias);
  const base = { veiculos, paises, quem: '', nega: o.nega, negado: o.negado, negaOQue: o.negaOQue };
  // Quantos repetem: quem apurou só sai da conta se estiver entre os que lemos
  const relato = (quem) => ({ ...base, nivel: 'relato', quem, outros: veiculos - (quem && [...nomes].some((n) => semAcento(n).includes(semAcento(quem).replace(/^(o|a|the) /, ''))) ? 1 : 0) });
  if (contestado) return { ...base, nivel: 'contestado' };
  if (veiculos <= 1) return { ...relato(veiculoDe(materias[0])), outros: 0 };
  if (unica || o.tipo === 'um_veiculo') return relato((o.tipo === 'um_veiculo' && o.quem) || unica.replace('?', ''));
  if (o.tipo === 'um_lado' || umLadoFala(materias)) return { ...base, nivel: 'lado', quem: o.tipo === 'um_lado' ? o.quem : '' };
  if (o.negado) return { ...base, nivel: 'opostas' };
  if (donos < 3 || (paises < 2 && !soBrasil)) return { ...base, nivel: 'pouca' };
  const alguemNega = materias.some((m) => NEGACAO.test(semAcento(`${m.titulo} ${m.resumo || ''}`)));
  return { ...base, nivel: o.respondeu && !alguemNega && !alguemConta(materias) ? 'varios' : 'publicaram' };
}

/** Depois da análise, a origem que a IA achou entra na conta. */
export function refinarNivel(checagem, materias, origem, opcoes = {}) {
  if (!checagem || checagem.nivel === 'sem') return checagem;
  return { ...checagem, ...definirNivel({ materias, contestado: checagem.nivel === 'contestado', origem, ...opcoes }) };
}

export const CHECAGEM_FALHOU = (erro) => ({ regra: 2, nivel: 'sem', veiculos: 0, paises: 0, quem: '', nega: '', listaPaises: [], gdelt: null, checagens: [], erro });

// O que pedir à IA (vai dentro do JSON da análise)
export const PEDIDO_ORIGEM = `"origem": {"tipo": "<um_veiculo: um jornal apurou e os outros repetem ('segundo o Washington Post'); um_lado: só um envolvido diz (governo, exército, empresa); varios: jornais diferentes viram ou apuraram, ou o fato é público>", "quem": "<nome do veículo ou do envolvido, como nas matérias; vazio se varios>", "nega": "<nome do envolvido que NEGA o fato nas matérias; vazio se ninguém nega>", "negaOQue": "<o que EXATAMENTE essa parte nega, até 8 palavras, começando por verbo ou artigo (ex.: 'ter atacado o Kuwait'); vazio se ninguém nega>"}`;

/** O título diz de quem é a informação quando ela tem um dono só (vale para todas as telas). */
export function atribuirTitulo(titulo, checagem) {
  const limpo = titulo.replace(/[.\s]+$/, '');
  const { nivel, quem, nega } = checagem || {};
  if (nivel === 'opostas') return nega && !checagem.negaOQue && !/\bneg(a|am|ou)\b/i.test(limpo) ? `${limpo}; ${nega} nega` : titulo;
  const temDono = /\b(segundo|diz(?! respeito)|dizem|afirma|aponta|relata|informa|revela|acusa|alega)\b/i.test(limpo);
  if (temDono || (nivel === 'lado' && !quem) || !['relato', 'lado'].includes(nivel)) return titulo;
  return `${limpo}, ${quem ? `diz ${quem}` : 'segundo a imprensa'}`;
}

/** Os checadores falam mesmo DESTE fato? Duas palavras em comum não bastam. */
async function falaDoFato(materias, achadas) {
  try {
    const { resposta } = await perguntarIA({
      sistema: 'Você confere se textos falam do mesmo fato. Responda apenas com JSON válido.', maxTokens: 800,
      usuario: `Fato: ${materias.slice(0, 3).map((m) => m.titulo).join(' | ')}\nChecagens:\n${achadas.map((c, i) => `[${i}] ${c.titulo}`).join('\n')}\n\nQuais checagens desmentem ESTE fato (e não outro boato do mesmo assunto)? JSON: {"desmentem": [<índices>]}`,
      validar: (r) => { if (!Array.isArray(r.desmentem)) throw new Error('sem "desmentem"'); },
    });
    return achadas.map((c, i) => ({ ...c, desmente: c.desmente && resposta.desmentem.includes(i) }));
  } catch { return achadas; } // sem resposta: fica o mais cauteloso
}

/**
 * Checa um fato. Recebe as matérias que já temos, as palavras do assunto
 * (português e inglês) e uma busca curta em inglês para o GDELT.
 */
export async function checarFato({ materias = [], palavras = [], buscaEn = '', soBrasil = false }, checagens = []) {
  // 1. Fontes do Onda: as matérias do fato + outras sobre ele nos últimos 3 dias
  const extras = await buscarOutrasLinhas(palavras, {
    jaUsadas: materias.map((m) => m.link), dias: 3, maximo: 40, minimo: palavras.length >= 4 ? 2 : 1,
  }).catch(() => []);
  // 2. GDELT
  const respostaGdelt = await noGdelt(buscaEn);
  const gdelt = respostaGdelt.erro ? null : respostaGdelt;

  // 3. Checadores: alguma checagem recente fala desse assunto?
  const limpas = [...new Set(palavras.map((p) => semAcento(p).trim()).filter((p) => p.length >= 4))];
  const noTexto = (t, p) => new RegExp(`(?<![a-z])${p}`).test(semAcento(t));
  let ligadas = checagens
    .filter((c) => limpas.some((p) => noTexto(c.titulo, p))) // só no corpo não basta: uma lista de 800 boatos cita de tudo
    .filter((c) => limpas.filter((p) => semAcento(`${c.titulo} ${c.resumo || ''}`).includes(p)).length >= 2)
    .slice(0, 3)
    .map((c) => ({ checador: c.checador, titulo: c.titulo, link: c.link, desmente: DESMENTIDO.test(c.titulo) }));

  if (ligadas.some((c) => c.desmente)) ligadas = await falaDoFato(materias, ligadas);
  // Boato que não é deste fato não ajuda ninguém (23/12: "Trump fugindo de jantar do G20" na lei dos chips)
  ligadas = ligadas.filter((c) => c.desmente || soDoFato([c], palavras).length);

  // O selo: só as matérias do próprio fato contam. As achadas por palavras
  // parecidas entram como informação, sem subir o nível.
  return {
    regra: 2,
    ...definirNivel({ materias, contestado: ligadas.some((c) => c.desmente), soBrasil }),
    listaPaises: [...new Set(materias.map((m) => m.pais).filter((p) => p && !NAO_E_PAIS.test(p)))].slice(0, 20),
    relacionadas: new Set(extras.map(veiculoDe)).size,
    gdelt: gdelt ? { artigos: gdelt.artigos, veiculos: gdelt.veiculos, paises: gdelt.paises.length } : null,
    gdeltErro: respostaGdelt.erro || '', // por que o GDELT não respondeu (para diagnóstico)
    busca: buscaEn,
    checagens: ligadas,
    em: new Date().toISOString(),
  };
}

/** O fato pode ser o destaque? (aqui a IA ainda não leu a origem.) Relato de um veículo pode, com a atribuição no título. */
export const passa = (c) => ['varios', 'publicaram'].includes(c?.nivel) || (['relato', 'opostas'].includes(c?.nivel) && c.paises >= 2);
