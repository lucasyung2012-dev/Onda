// ============================================================
// CADERNO CERTO (sem IA): alguns veículos mandam tudo no mesmo feed
// (política, loteria, tempo, foguete). Aqui cada fato é conferido:
//   - em "economia", pelo título, pelo resumo e pela seção do link;
//   - nos outros cadernos, só pela seção que o próprio veículo escreveu
//     no link (e foguete e céu vão para Ciência). Na dúvida, não muda.
//
// Loteria, texto pago e oferta de loja ficam fora de todos os cadernos.
//
// 22/12: Quina, SpaceX e "morar sozinho" estavam no caderno de Economia.
// ============================================================

const limpo = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Resultado de loteria e texto pago não são notícia de nenhum caderno
const LOTERIA = /\b(?:mega-?sena|quina|lotofacil|lotomania|timemania|dupla sena|dia de sorte|super sete|loteca|milionaria)\b.*\b(?:concurso|resultado|sorte\w*|dezenas|numeros)\b|\bloterias?\b.*\b(?:resultado|sorteio)/;
const PAGO = /\/(?:especial-publicitario|conteudo-patrocinado|publieditorial|branded-content)\//;

// Oferta de loja também não: "cai de preço na Amazon". Pela seção do link ou pelo jeito do título.
// "Renault derruba preços" continua sendo notícia.
const LOJA_LINK = /\/(?:achados|descontos|ofertas|cupons|shopping|product-recommendations)\/|\/guias\/melhor(?:es)?-|\/gadgets\/[^?]*-deals\b/;
const LOJA_TITULO = /\bem promocao\b|\bem oferta\b|\bofertas? do dia\b|\bmenor preco historico\b|\d+x sem juros|\bpechincha\b|\beconomize agora\b|\bhora de economizar\b|\bcupom\b.*\bdesconto\b|\bde desconto na (?:amazon|shopee|magalu)|\b(?:holiday|black friday|prime day) deals\b|\bpercent off\b|\d% off\b/;

// Palavras que, no título, bastam para ser economia
const FORTE = new RegExp(`\\b(?:${[
  'econom\\w*', 'inflac\\w*', 'inflation', 'ipca', 'pib', 'gdp', 'juros', 'selic', 'interest rates?', 'dolar', 'dollars?', 'euro', 'cambio', 'real digital',
  'banco central', 'bancos?', 'banks?', 'banking', 'bce', 'fed', 'cvm', 'bndes', 'fmi', 'imf', 'bolsas? de valores', 'ibovespa', 'b3', 'nasdaq', 'dow', 's&p', 'wall street',
  'acoes', 'stocks?', 'shares', 'shareholders?', 'acionistas?', 'investi\\w*', 'invest(?:ors?|ments?|ing)?', 'fundos?', 'funds?', 'dividendos?', 'dividends?', 'ipo', 'bonds?', 'tesouro', 'treasury', 'yields?',
  'bitcoin', 'cripto\\w*', 'crypto\\w*', 'tokeniz\\w*', 'pix', 'fintechs?',
  'mercados?', 'markets?', 'precos?', 'prices?', 'pricing', 'custos?', 'costs?', 'tarif\\w*', 'tariffs?', 'impostos?', 'tributar\\w*', 'taxes', 'tax', 'fiscal', 'superavit', 'deficit', 'orcamento', 'budget', 'divida\\w*', 'debts?', 'credito', 'loans?', 'emprestimos?', 'financ\\w*', 'mortgages?',
  'salarios?', 'wages?', 'empregos?', 'desemprego', 'jobs', 'unemployment', 'trabalhador(?:es)?', 'workers', 'demiss\\w*', 'layoffs?', 'aposentador\\w*', 'previdencia', 'inss', 'fgts', 'consignado',
  'vendas?', 'sales', 'varejo', 'retail\\w*', 'consumidor(?:es)?', 'consumers?', 'exporta\\w*', 'exports?', 'importac\\w*', 'imports?', 'comercio', 'comercia(?:l|is)', 'farm bill', 'trade', 'industria\\w*', 'agronegocio', 'safras?',
  'empresas?', 'marcas?', 'parcerias?', 'brands?', 'compan(?:y|ies)', 'recuperacao judicial', 'falencia', 'bankruptcy', 'lucros?', 'profits?', 'prejuizos?', 'receitas?', 'revenue', 'earnings', 'fusao', 'mergers?', 'takeover', 'aquisic\\w*', 'startups?', 'bilionari\\w*', 'billionaires?',
  'petrobras', 'opep', 'opec', 'petroleo', 'oil', 'combustive(?:l|is)', 'gasolina', 'diesel', 'conta de luz', 'fazenda', 'turis(?:mo|tas)', 'planejamento financeiro',
].join('|')})\\b|r\\$|us\\$|\\bbi(?:lhoes|lhao|llion)?\\b|\\$\\d`);
// No resumo, só as que não aparecem por acaso
const NO_RESUMO = /\b(?:economi(?:a|as|co|ca|cos|cas|sta|stas)|inflac\w*|inflation|juros|interest rates?|borrowing costs|banco central|central bank|pacote fiscal|ajuste fiscal|bolsa de valores|ibovespa|mercado financeiro|investidor\w*|investors?|acionistas?|shareholders?|exportac\w*|exports?|bilhoes|billions?|empresarios?|proprietarios|precos|prices|cost of)\b/;

// Assuntos com caderno próprio
const ASSUNTOS = [
  ['ciencia', /\b(?:foguetes?|rockets?|starship|spacecraft|nasa|satelites?|satellites?|astronaut\w*|superlua|eclipses?|meteoros?|telescopi\w*|dinossauros?|fosse?is)\b/],
  ['saude', /\b(?:vacinas?|vaccines?|cancer|anvisa|dengue|virus|hospita(?:l|is)|doencas?)\b/],
  ['tecnologia', /\b(?:ia|ai|inteligencia artificial|artificial intelligence|chatgpt|whatsapp|instagram|rede social|smartphones?|celulares|iphone|android|data centers?)\b/],
  ['esporte', /\b(?:futebol|football|soccer|campeonato|copa do mundo|world cup|brasileirao|libertadores|nba|nfl|formula 1)\b/],
  ['brasil', /\b(?:stf|supremo|tse|congresso|senado|camara|deputad\w*|senador\w*|governador\w*|prefeit\w*|eleic\w*|partidos?|policia federal|pf|recorde de calor|chuvas?|temporal)\b/],
];
const MUNDO = /\b(?:trump|putin|zelensk\w*|xi jinping|netanyahu|israel|gaza|palestin\w*|iran|ucrania|ukraine|russia|otan|nato|onu|casa branca|white house|kremlin)\b/;
// A seção do veículo, escrita no link (só links brasileiros)
const SECOES = { politica: 'brasil', brasil: 'brasil', tecnologia: 'tecnologia', tecnosfera: 'tecnologia', esportes: 'esporte', esporte: 'esporte', saude: 'saude', ciencia: 'ciencia', educacao: 'educacao', cultura: 'cultura' };
const BRASILEIRO = /(?:\.com\.br|globo\.com|\.gov\.br)\//;

// Veículos que misturam assuntos num feed só: a seção do link diz o caderno
const SECAO_DO_VEICULO = [
  [/poder360\.com\.br\/poder-tech\//, 'tecnologia'], [/poder360\.com\.br\/poder-internacional\//, 'geopolitica'], [/poder360\.com\.br\/poder-economia\//, 'economia'],
  [/poder360\.com\.br\/poder-saude\//, 'saude'], [/poder360\.com\.br\/poder-educacao\//, 'educacao'],
  [/olhardigital\.com\.br\/(?:\d+\/)*ciencia-e-espaco\//, 'ciencia'], [/olhardigital\.com\.br\/(?:\d+\/)*medicina-e-saude\//, 'saude'],
  [/olhardigital\.com\.br\/(?:\d+\/)*games-e-consoles\//, 'games'], [/olhardigital\.com\.br\/(?:\d+\/)*cinema-e-streaming\//, 'cinema'],
  [/canaltech\.com\.br\/games\//, 'games'], [/canaltech\.com\.br\/entretenimento\//, 'cinema'], [/canaltech\.com\.br\/(?:ciencia|espaco)\//, 'ciencia'], [/canaltech\.com\.br\/saude\//, 'saude'],
  [/rollingstone\.com\.br\/cinema\//, 'cinema'], [/estadao\.com\.br\/cultura\/musica\//, 'musica'],
  [/variety\.com\/(?:\d+\/)*music\//, 'musica'], [/variety\.com\/(?:\d+\/)*gaming\//, 'games'],
];
const ESPACO = /\b(?:foguetes?|megafoguetes?|rockets?|starship|spacecraft|nasa|astronaut\w*|superlua|eclipses?)\b/;
const DO_BRASIL = /\b(?:brasil\w*|brazil\w*|lula|bolsonaro|itamaraty)\b/;
const MODELO_QUEBRADO = /%\{\w+\}|\{\{/; // "Aucas %{year} Squad": título que o veículo publicou sem preencher

/** O caderno que a maior parte das matérias aponta no link (metade ou mais); senão, vazio. */
function peloLink(links) {
  const votos = {};
  for (const l of links) { const c = SECAO_DO_VEICULO.find(([regra]) => regra.test(l))?.[1]; if (c) votos[c] = (votos[c] || 0) + 1; }
  const [caderno, n] = Object.entries(votos).sort((a, b) => b[1] - a[1])[0] || [];
  return n * 2 >= links.length ? caderno : '';
}

/**
 * Em que caderno este fato fica? Devolve { area, duvida }.
 * area 'fora' = não entra em nenhum caderno. duvida = fica, mas no fim da lista.
 */
export function cadernoCerto(area, titulo, materias) {
  const links = materias.map((m) => limpo(m.link));
  const t = limpo(titulo);
  if (LOTERIA.test(t) || (links.length && links.every((l) => PAGO.test(l) || LOJA_LINK.test(l))) || LOJA_TITULO.test(t) || MODELO_QUEBRADO.test(titulo)) return { area: 'fora' };
  if (area === 'geopolitica') return { area };
  if (area !== 'economia') {
    if (['brasil', 'tecnologia'].includes(area) && ESPACO.test(t)) return { area: 'ciencia' };
    const outro = peloLink(links);
    if (!outro || (area === 'brasil' && outro === 'geopolitica' && DO_BRASIL.test(t))) return { area };
    return { area: outro };
  }
  if (FORTE.test(t)) return { area };
  const resumo = materias.map((m) => limpo(m.resumo)).join(' ');
  if (NO_RESUMO.test(resumo)) return { area };
  const coluna = links.some((l) => /\/colunas\/|\/blogs?\//.test(l));
  // O céu e a política de fora vêm antes da seção do link (23/12: "Trump e novo líder de Israel" ia para Brasil)
  if (ASSUNTOS[0][1].test(t)) return { area: 'ciencia' };
  if (!coluna && (MUNDO.test(t) || /Irã(?!\p{L})/u.test(titulo)) && !DO_BRASIL.test(t)) return { area: 'geopolitica' };
  for (const l of links) {
    if (!BRASILEIRO.test(l)) continue;
    const secao = l.split('?')[0].split('/').map((p) => SECOES[p]).find(Boolean);
    if (secao) return { area: secao };
  }
  if (links.some((l) => /\/poder-economia\//.test(l))) return { area };
  for (const [caderno, regra] of ASSUNTOS) if (regra.test(t)) return { area: caderno };
  return coluna ? { area: 'fora' } : { area, duvida: true }; // coluna sem nada de economia não entra
}
