// =============================================================
// tema.mjs — O "Tema do dia": entender o mundo (versão 2, mini-aula).
//
// Não é uma notícia. É uma mini-aula sobre um assunto de fundo, de
// qualquer época e de qualquer área (geopolítica, Brasil, história,
// economia, ciência, tecnologia, saúde, cultura, esporte, meio ambiente),
// que ajuda a entender o mundo e como ele chega ao dia a dia no Brasil.
// Cada tema vai para uma "caixinha" (a área), e o app agrupa os temas
// anteriores por caixinha.
//
// Como funciona:
//   1. ESCOLHA: a IA escolhe um assunto (sem repetir os anteriores) e diz
//      quais artigos da Wikipedia procurar.
//   2. MATERIAL: o robô baixa de 3 a 6 artigos INTEIROS (português e
//      inglês), separados por seção, e a imagem principal do primeiro.
//      Sem pelo menos 2 artigos, troca de assunto.
//   3. ESCRITA EM ETAPAS: a IA escreve a aula em 5 partes, cada uma com
//      as seções de artigo que importam para ela. Assim cada parte ganha
//      profundidade sem estourar o limite de texto por pedido da IA
//      gratuita (por isso há uma pausa de ~1 minuto entre as partes).
//        a) o básico + glossário      b) a história + linha do tempo
//        c) como funciona + números   d) o que cada lado quer + mitos
//        d2) as vertentes (as várias formas de ver o tema, com notícias
//            de fontes de países e linhas editoriais diferentes)
//        e) e hoje? + como chega em você + teste rápido
//   4. Grava data/app/tema.json, data/temas/AAAA-MM-DD.json (todas as
//      versões do dia) e o índice data/app/temas.json.
//
// Regra de ouro: a IA só usa os textos entregues; títulos e links das
// fontes vêm dos nossos dados, nunca da IA.
// =============================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { semMarcas, parecidas, anoEmConflito, numerosVariados } from './cuidar.mjs';
import { perguntarIA, temIA } from './ia.mjs';
import * as fila from './fila.mjs';
import { buscarOutrasLinhas } from './linhas.mjs';
import { revisarTema, conferirFora } from './revisor.mjs';
import { lerFontesExternas, linksCitados } from './externas.mjs';

const FUSO = 'America/Sao_Paulo';
const NAVEGADOR = 'OndaRadar/1.0 (https://github.com/lucasyung2012-dev/Onda)';
const MATERIAL_POR_PARTE = 11000; // caracteres de artigo por pedido (cabe no limite grátis)
const PAUSA = 65000;              // pausa entre pedidos (limite por minuto do plano grátis)

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
async function gravarJson(caminho, dados) {
  const destino = arquivo(caminho);
  await mkdir(new URL('./', destino), { recursive: true });
  await writeFile(destino, JSON.stringify(dados) + '\n', 'utf8');
}
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const inteiro = (i, max) => Number.isInteger(i) && i >= 0 && i < max;

// As caixinhas dos temas (a mesma lista fica em js/telas.js, com os nomes e as cores).
const CAIXAS = ['geopolitica', 'brasil', 'historia', 'economia', 'ciencia', 'tecnologia', 'saude', 'cultura', 'esporte', 'meio-ambiente'];

// Palavras que não contam para dizer se dois temas são ligados (aparecem em quase todos).
const VAZIAS = new Set('geopolitica geopolitico global mundo mundial brasil brasileiro brasileira paises pais como funciona funcionamento estrutura papel influencia influenciam relacoes internacional internacionais politica politicas sobre entre quais qual nova novo hoje desafios impacto afetam estao esta remodelando especialmente poder cidadaos instituicoes estados vida economica atuacao cenario papel criada criado funcionam'.split(' '));
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palavrasFortes = (texto) => new Set(semAcento(texto).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !VAZIAS.has(p)));

const REGRAS = `Você é o professor do Onda, o jornal pessoal de um estudante brasileiro de São Paulo, curioso, que quer ENTENDER O MUNDO (de geopolítica a ciência, economia, esporte e cultura) e como ele chega ao dia a dia dele.
Regras: use SOMENTE as informações dos textos fornecidos; não invente fatos, números, datas, nomes ou citações. Separe fato de interpretação. Não exagere o impacto no Brasil.
Atribuição: fato que vem da reportagem de UM veículo ("segundo o Washington Post", "fontes disseram ao jornal X") sai sempre atribuído, no título e no texto ("diz o X", "segundo o X"), nunca como fato comprovado. A situação de uma lei ou projeto (apresentado, aprovado, sancionado, em vigor) é exatamente a que as fontes dizem. Nunca acrescente competição, vaga, edição, ano ou evento futuro que as fontes não citem.
Números e palavras: escreva em português do Brasil. Cuidado com textos de Portugal: lá "mil milhões" = bilhão e "bilião" = TRILHÃO no Brasil; converta sempre (ex.: "12,2 biliões de euros" vira "12,2 trilhões de euros"). Grafia do Brasil ("diretamente", não "directamente").
Estilo: português do Brasil, claro, envolvente, como um bom professor de cursinho; explique termos difíceis; use exemplos concretos dos textos. Responda apenas com JSON válido.`;

// ---------- Wikipedia ----------

/** Divide o texto do artigo em seções a partir dos títulos "== Título ==". */
function secoes(texto) {
  const partes = [];
  let atual = { titulo: 'Introdução', texto: '' };
  for (const linha of texto.split('\n')) {
    const t = linha.match(/^=+\s*(.+?)\s*=+$/);
    if (t) { if (atual.texto.trim()) partes.push(atual); atual = { titulo: t[1], texto: '' }; }
    else atual.texto += `${linha}\n`;
  }
  if (atual.texto.trim()) partes.push(atual);
  // Tira seções que só têm listas de referências
  return partes.filter((s) => !/^(refer|ver também|see also|notas|notes|ligações externas|external links|bibliograf|further reading|leitura adicional)/i.test(s.titulo));
}

async function artigoWikipedia(idioma, termo) {
  const base = `https://${idioma}.wikipedia.org/w/api.php`;
  const opcoes = { headers: { 'User-Agent': NAVEGADOR }, signal: AbortSignal.timeout(20000) };
  const busca = await fetch(`${base}?action=query&list=search&srlimit=1&format=json&srsearch=${encodeURIComponent(termo)}`, opcoes).then((r) => r.json());
  const titulo = busca?.query?.search?.[0]?.title;
  if (!titulo) return null;
  const url = `${base}?action=query&format=json&redirects=1&prop=extracts|info|pageimages&explaintext=1&exsectionformat=wiki&inprop=url&piprop=thumbnail|name&pithumbsize=1200&titles=${encodeURIComponent(titulo)}`;
  const pagina = await fetch(url, opcoes).then((r) => r.json());
  const p = Object.values(pagina?.query?.pages || {})[0];
  if (!p?.extract || p.extract.length < 1500) return null;
  return {
    fonte: `Wikipedia (${idioma === 'pt' ? 'português' : 'inglês'})`,
    titulo: p.title,
    link: p.fullurl,
    secoes: secoes(p.extract.slice(0, 60000)),
    imagem: p.thumbnail?.source
      ? { url: p.thumbnail.source, credito: 'Wikimedia Commons, via Wikipedia', link: `https://${idioma}.wikipedia.org/wiki/File:${encodeURIComponent(p.pageimage || '')}` }
      : null,
  };
}

async function buscarArtigos(buscas) {
  const artigos = [];
  const vistos = new Set();
  for (const { idioma, termo } of buscas) {
    if (artigos.length >= 7) break;
    try {
      const a = await artigoWikipedia(idioma === 'en' ? 'en' : 'pt', termo);
      if (a && !vistos.has(a.link)) { artigos.push(a); vistos.add(a.link); }
    } catch (erro) {
      console.log(`  Wikipedia (${termo}): ${erro.message}`);
    }
  }
  return artigos;
}

/**
 * Monta o material de uma parte da aula: a introdução de cada artigo e
 * as seções cujo título combina com o assunto da parte, revezando entre
 * os artigos até encher o limite. Cada trecho leva o índice da fonte [n].
 */
function material(artigos, palavras, { soIntro = false, limite = MATERIAL_POR_PARTE } = {}) {
  const regex = palavras ? new RegExp(palavras, 'i') : null;
  const filas = artigos.map((a, indice) => {
    const escolhidas = a.secoes.filter((s, i) => i === 0 || (!soIntro && regex && regex.test(s.titulo)));
    return escolhidas.map((s) => ({ indice, texto: `[${indice}] ${a.titulo} — ${s.titulo}\n${s.texto.trim()}` }));
  });
  const trechos = [];
  let total = 0;
  for (let rodada = 0; filas.some((f) => f[rodada]); rodada++) {
    for (const fila of filas) {
      const t = fila[rodada];
      if (!t) continue;
      const pedaco = t.texto.slice(0, Math.max(0, Math.min(3500, limite - total)));
      if (pedaco.length < 300) continue;
      trechos.push(pedaco);
      total += pedaco.length;
    }
  }
  return trechos.join('\n\n');
}

// ---------- 1. Escolher o assunto ----------

async function escolherAssunto(anteriores, manchetes, evitar, sugestao = null) {
  // As caixinhas dos últimos 7 temas, para variar a área de um dia para o outro
  const recentes = anteriores.slice(0, 7).map((t) => t.caixa).filter(Boolean);
  const usuario = `Escolha o "Tema do dia" do Onda: uma MINI-AULA para entender o mundo. Não é uma notícia: é a explicação de algo de qualquer época e de QUALQUER ÁREA, que ajuda a entender como o mundo funciona e, quando houver ligação de verdade, como isso chega ao dia a dia no Brasil.
Áreas possíveis (a "caixa" do tema): geopolitica (alianças, conflitos, organizações internacionais), brasil (instituições, política e sociedade brasileiras), historia, economia, ciencia, tecnologia, saude, cultura (artes, música, cinema, costumes), esporte (história e funcionamento de esportes, competições, clubes) e meio-ambiente.
Varie a área de um dia para o outro${recentes.length ? ` (os últimos temas foram de: ${recentes.join(', ')}; prefira uma área diferente dessas)` : ''}. Prefira assuntos de fundo e duradouros (ex.: como funciona a Copa do Mundo, como as vacinas funcionam, a história do samba, como funciona a OTAN, o que faz o Supremo Tribunal Federal). Não dê dicas de investimento. NÃO transforme a notícia do dia no tema. Não force a palavra "geopolítica" no título: o título é o nome do assunto.${sugestao ? `

O LEITOR PEDIU ESTE TEMA: "${sugestao}". Use exatamente esse assunto (pode reformular o título e a pergunta para ficarem claros), mesmo que pareça com um tema anterior.` : ''}

Temas já feitos (não repita nem faça um muito parecido):
${anteriores.length ? anteriores.map((t) => `- ${t.titulo}`).join('\n') : '- (nenhum ainda)'}
${evitar.length ? `\nTambém evite (não deu para achar material): ${evitar.join('; ')}` : ''}

Manchetes de hoje (só para a seção "E hoje?", se houver ligação):
${manchetes.map((m, i) => `[${i}] ${m}`).join('\n')}

Responda neste formato JSON:
{"titulo": "<nome curto do tema>",
 "caixa": "<a área do tema, uma de: ${CAIXAS.join(', ')}>",
 "pergunta":"<a grande pergunta que a aula responde; não force o Brasil na pergunta, a não ser que o tema seja sobre o Brasil>",
 "buscas": [<6 ou 7 itens {"idioma": "pt" ou "en", "termo": "<título provável de um artigo da Wikipedia>"}: o artigo principal em português e em inglês, artigos sobre a história, o funcionamento e os principais atores do tema, um artigo sobre as críticas ou o grande debate em torno dele (ex.: "Euroceticismo", "Críticas à OTAN") e, se existir, um artigo sobre a relação do Brasil com o tema (ex.: "Brasil e o FMI", "Relações entre Brasil e China")>],
 "manchetesLigadas": [<índices APENAS das manchetes que tratam diretamente do tema; na dúvida, deixe a lista vazia>],
 "palavras": [<6 a 10 nomes ou palavras específicas, em português E em inglês, que aparecem em notícias sobre o tema (ex.: "OTAN", "NATO", "Aliança Atlântica"); nada genérico como "governo" ou "mundo">],
 "fontesExternas": [<3 a 5 páginas de referência FORA da Wikipedia sobre o tema, para conferir os dados da aula: {"nome": "<nome da fonte, ex.: 'Site oficial da OTAN', 'Council on Foreign Relations'>", "url": "<endereço completo>"}. Prefira o site oficial da organização ou do governo do tema, centros de análise (ex.: cfr.org/backgrounder), a ONU (un.org), o CIA World Factbook (cia.gov/the-world-factbook), a Agência Brasil e reportagens explicativas de BBC, DW, Al Jazeera ou The Conversation. Indique só páginas que você tem certeza de que existem. Nunca Wikipedia nem Wikimedia.>]}`;

  return perguntarIA({
    sistema: REGRAS,
    usuario,
    maxTokens: 2500, // inclui as fontes de referência fora da Wikipedia
    validar: (r) => {
      if (!r.titulo || !r.pergunta || !Array.isArray(r.buscas) || r.buscas.length < 2) throw new Error('escolha de tema incompleta');
      r.caixa = CAIXAS.includes(r.caixa) ? r.caixa : 'geopolitica';
      r.manchetesLigadas = (r.manchetesLigadas || []).filter((i) => inteiro(i, manchetes.length)).slice(0, 4);
      r.palavras = (r.palavras || []).filter((p) => typeof p === 'string' && p.trim().length >= 3).slice(0, 10);
      r.fontesExternas = (Array.isArray(r.fontesExternas) ? r.fontesExternas : []).filter((f) => f?.nome && /^https?:\/\//.test(f?.url || '')).slice(0, 5);
    },
  });
}

// ---------- Notícias de várias linhas editoriais (para as vertentes) ----------
// A Wikipedia puxa um pouco para a visão ocidental. Para equilibrar, o robô
// procura nas notícias dos últimos dias (todas as fontes do Onda) as que falam
// do tema e escolhe as de países e linhas editoriais DIFERENTES.

async function noticiasDeVariasLinhas(escolha, jaUsadas) {
  const palavras = [...(escolha.palavras || []), ...escolha.buscas.map((b) => b.termo)];
  return buscarOutrasLinhas(palavras, { jaUsadas, maximo: 12 });
}

// ---------- 2. Escrever a aula em partes ----------

const CAMADAS = ['economia', 'precos', 'energia', 'politica', 'seguranca', 'tecnologia', 'midia', 'sociedade', 'brasil'];
const PALAVRAS = {
  historia: 'hist|origem|origin|background|antecedent|funda|founding|forma[cç]|evolu|cronolog|timeline|guerra|war|s[eé]culo|century|per[ií]odo|period|era\\b',
  funcionamento: 'estrutura|structure|organiza|funcion|function|membr|member|govern|economi|econom|opera|produ[cç]|production|mercado|market|or[cç]amento|budget|militar|military|com[eé]rcio|trade|recurso|resource|financ|reserv|export|import',
  atores: 'cr[ií]tic|critic|controv|debate|pol[ií]tic|politic|rela[cç]|relation|rival|conflit|dispute|percep|opini|reform|futur|desafi|challenge|influ|interes|strateg|estrat',
};

async function parte(nome, usuario, maxTokens, validar) {
  console.log(`  Parte: ${nome}…`);
  const { resposta, provedor, modelo } = await perguntarIA({ sistema: REGRAS, usuario, maxTokens, validar });
  return { resposta, provedor, modelo };
}

async function escreverAula(escolha, artigos, noticias, anteriores, outras = []) {
  // Lista única de fontes: artigos, notícias do dia e notícias de várias linhas.
  // Os índices [n] valem para todas as partes.
  const fontes = [
    ...artigos.map((a) => ({ fonte: a.fonte, titulo: a.titulo, link: a.link })),
    ...noticias.map((n) => ({ fonte: n.fonteNome, titulo: n.titulo, link: n.link })),
    ...outras.map((n) => ({ fonte: n.fonteNome, titulo: n.titulo, link: n.link })),
  ];
  const textoNoticias = noticias.map((n, i) => `[${artigos.length + i}] ${n.fonteNome} (${n.publicadoEm.slice(0, 10)}): ${n.titulo}. ${n.resumo || ''}`).join('\n');
  const inicioOutras = artigos.length + noticias.length;
  const textoOutras = outras.map((n, i) => `[${inicioOutras + i}] ${n.fonteNome} — ${n.pais}; linha: ${n.visao || 'sem descrição'}${n.estatal ? '; VEÍCULO ESTATAL' : ''} (${(n.publicadoEm || '').slice(0, 10)}): ${n.titulo}. ${(n.resumo || '').slice(0, 300)}`).join('\n');
  const cabecalho = `Tema: ${escolha.titulo}\nGrande pergunta: ${escolha.pergunta}`;
  const fonteValida = (i) => inteiro(i, fontes.length);
  const aula = { formato: 2 };
  let ia = null;

  // a) O básico + glossário + ligações com temas anteriores
  const a = await parte('o básico', `${cabecalho}

Textos (introduções dos artigos):
${material(artigos, null, { soIntro: true })}

Temas anteriores do Onda (data: título):
${anteriores.length ? anteriores.map((t) => `${t.data}: ${t.titulo}`).join('\n') : '(nenhum)'}

Escreva a abertura da aula. JSON:
{"titulo": "<nome do tema>", "pergunta": "<a grande pergunta>",
 "emUmaFrase": "<a resposta em uma frase de até 25 palavras, que um estudante de 13 anos entenda>",
 "paraComecarIdeia": "<a ideia principal da introdução em UMA frase curta, até 140 caracteres>",
 "paraComecar": "<3 a 4 parágrafos separados por \\n\\n que expliquem o assunto do zero, para quem nunca ouviu falar>",
 "glossario": [{"termo": "<termo difícil; os 4 mais necessários primeiro>", "definicao": "<explicação simples, até 18 palavras>"}],
 "fatosRapidos": [{"rotulo": "<ex.: 'Criada em', 'Sede', 'Membros'>", "valor": "<valor curto que está nos textos, ex.: '1949', 'Bruxelas', '32 países'>"}],
 "lugar": "<o lugar mais ligado ao tema para marcar no mapa (ex.: a sede), com o país, ex.: 'Bruxelas, Bélgica'; string vazia se o tema não tiver um lugar>",
 "ligacoes": [{"data": "<data do tema anterior, copiada da lista>", "porque": "<o que os dois temas têm em comum, em 1 frase>"}]}
Glossário: 4 a 8 termos.
Ligações: no máximo 2, e só com temas anteriores sobre o MESMO assunto, os mesmos atores, ou em que um ajuda a entender o outro (ex.: "OTAN" e "União Europeia"). Ser da mesma área não basta. Na dúvida, devolva "ligacoes": [].`, 3500, (r) => {
    for (const c of ['titulo', 'pergunta', 'emUmaFrase', 'paraComecar']) if (!r[c]) throw new Error(`abertura sem "${c}"`);
    r.glossario = (r.glossario || []).filter((g) => g.termo && g.definicao).slice(0, 8);
    // Ligação só vale com motivo e com pelo menos uma palavra forte em comum entre
    // os dois temas (28/11: a IA ligava o tema a todos os anteriores, sem relação).
    const deste = palavrasFortes([escolha.titulo, escolha.pergunta, ...(escolha.palavras || [])].join(' '));
    r.ligacoes = (Array.isArray(r.ligacoes) ? r.ligacoes : [])
      .map((l) => ({ l, ant: anteriores.find((t) => t.data === l?.data) }))
      .filter(({ l, ant }) => ant && typeof l.porque === 'string' && l.porque.trim().length >= 15
        && [...palavrasFortes([ant.titulo, ant.pergunta, ...(ant.palavras || [])].join(' '))].some((p) => deste.has(p)))
      .slice(0, 2)
      .map(({ l, ant }) => ({ data: ant.data, titulo: ant.titulo, porque: l.porque.trim() }));
    r.paraComecarIdeia = typeof r.paraComecarIdeia === 'string' ? r.paraComecarIdeia.trim() : '';
    r.fatosRapidos = (r.fatosRapidos || []).filter((f) => f.rotulo && f.valor).slice(0, 3);
    r.lugar = typeof r.lugar === 'string' ? r.lugar.trim() : '';
  });
  Object.assign(aula, a.resposta);
  ia = { provedor: a.provedor, modelo: a.modelo };

  // As outras partes são opcionais: se uma falhar, a aula sai sem ela.
  const tentar = async (nome, fn) => {
    await esperar(PAUSA);
    try { Object.assign(aula, (await fn()).resposta); } catch (erro) { console.log(`  ${nome} ficou de fora: ${erro.message}`); }
  };

  // b) História + linha do tempo
  await tentar('história', () => parte('a história', `${cabecalho}

Textos sobre a história:
${material(artigos, PALAVRAS.historia)}

Conte como chegamos até aqui. JSON:
{"historiaIdeia": "<o que MUDOU do começo até hoje, em UMA frase curta com pelo menos um ano, até 140 caracteres; não defina o tema de novo>",
 "historia": "<4 a 6 parágrafos separados por \\n\\n, em ordem cronológica, como capítulos de uma história>",
 "linhaDoTempo": [{"quando": "<ano ou data que está nos textos>", "oQue": "<o que aconteceu>", "fonte": <índice [n] do texto>}]}
Linha do tempo: 5 marcos, os que mais mudaram a história, cada um em até 15 palavras, só com datas que aparecem nos textos, um marco por acontecimento (não repita o mesmo fato em duas datas, como "processo de adesão" e "entrada oficial"), escritas em português (ex.: "julho de 1944", "27 de dezembro de 1945").`, 4000, (r) => {
    if (!r.historia) throw new Error('sem história');
    r.linhaDoTempo = (r.linhaDoTempo || []).filter((l) => l.quando && l.oQue).map((l) => ({ ...l, fonte: fonteValida(l.fonte) ? l.fonte : null }));
  }));

  // c) Como funciona + números
  await tentar('funcionamento', () => parte('como funciona', `${cabecalho}

Textos sobre a estrutura e o funcionamento:
${material(artigos, PALAVRAS.funcionamento)}

Explique como o tema funciona por dentro. JSON:
{"comoFuncionaIdeia": "<o mecanismo em UMA frase curta, até 140 caracteres: o que faz o quê; não defina o tema de novo>",
 "comoFunciona": "<3 a 5 parágrafos separados por \\n\\n: regras, quem decide, quem paga, quem manda, como as peças se encaixam>",

 "exemplo": "<UM exemplo concreto que está nos textos (um caso, um país, uma pessoa pública, um produto) mostrando o tema funcionando, até 45 palavras; vazio se os textos não trazem>",
 "numeros": [{"valor": "<número exatamente como nos textos, com unidade>", "significado": "<o que ele mostra>", "fonte": <índice [n]>}],
 "voceSabia": ["<1 ou 2 curiosidades surpreendentes e verdadeiras que estão nos textos, em 1 frase cada>"]}
Números: 3 a 5, os mais importantes primeiro, só os que aparecem nos textos. Prefira os mais recentes; diga sempre o ano no "significado" quando o texto informar (ex.: "PIB da UE em 2010"). Têm de ser QUANTIDADES que ajudam a entender o tema (valores em dinheiro, porcentagens, número de membros, população, produção...), nunca um ano sozinho. No máximo 2 números do mesmo estudo ou caso: prefira os que mostram o TAMANHO do tema (quantas pessoas, quanto dinheiro, quantos países).`, 3500, (r) => {
    if (!r.comoFunciona) throw new Error('sem funcionamento');
    r.numeros = (r.numeros || []).filter((n) => n.valor && n.significado && fonteValida(n.fonte)).slice(0, 6);
    r.exemplo = typeof r.exemplo === 'string' ? r.exemplo.trim() : '';
    r.voceSabia = (r.voceSabia || []).filter((v) => typeof v === 'string' && v.trim()).slice(0, 2);
  }));

  // d) O que cada lado quer + mitos
  await tentar('atores', () => parte('o que cada lado quer', `${cabecalho}

Textos sobre política, relações e controvérsias:
${material(artigos, PALAVRAS.atores, { limite: MATERIAL_POR_PARTE - 2000 })}
${textoNoticias ? `\nNotícias recentes:\n${textoNoticias}` : ''}

Mostre os interesses de cada ator. JSON:
{"atores": [{"nome": "<país, organização ou grupo>", "quer": "<o que ele quer>", "porque": "<por que quer isso>"}],
 "mitos": [{"mito": "<ideia comum, mas errada ou incompleta>", "verdade": "<o que os textos mostram>"}]}
Atores: 3 a 6 países, blocos ou grupos com interesses próprios e duradouros no tema (não as peças internas, como órgãos e cargos, que já aparecem em "como funciona"; e não um país só porque saiu numa notícia da semana). Mitos: 0 a 3 (só se os textos permitirem).`, 3000, (r) => {
    r.atores = (r.atores || []).filter((x) => x.nome && x.quer).slice(0, 6);
    r.mitos = (r.mitos || []).filter((x) => x.mito && x.verdade).slice(0, 3);
    if (!r.atores.length) throw new Error('sem atores');
  }));

  // d2) As vertentes: as diferentes formas de enxergar o tema, cada uma com
  // quem defende, o argumento e o ponto fraco. Sem número fixo: todas as que
  // existem de verdade nos textos, nem mais nem menos.
  await tentar('vertentes', () => parte('as vertentes', `${cabecalho}

Textos sobre críticas, controvérsias e posições:
${material(artigos, PALAVRAS.atores, { limite: MATERIAL_POR_PARTE - 3500 })}
${textoOutras ? `\nNotícias recentes de fontes com linhas editoriais diferentes (país e linha entre parênteses):\n${textoOutras}` : ''}

Mostre AS VERTENTES: as grandes formas de enxergar este tema. JSON:
{"vertentes": [{"nome": "<nome curto da visão, ex.: 'Mais integração europeia', 'Soberania de cada país', 'Visão da Rússia'>",
   "pensa": "<o que essa visão pensa sobre o tema como um todo, em 1 ou 2 frases>",
   "quemDefende": "<quem defende: países, governos, partidos, correntes, autores>",
   "porQue": "<o principal argumento, contado como quem defende contaria, na sua forma mais forte>",
   "criticas": "<o ponto fraco que os críticos apontam, de forma justa>",
   "hoje": "<como essa visão aparece nas notícias recentes; string vazia se não aparecer>",
   "fontes": [<índices [n] dos textos que sustentam esta vertente>]}],
 "ondeConcordam": "<o que as visões aceitam em comum (costuma ser o fato); string vazia se não houver>",
 "ondeBrigam": "<o ponto central da discordância, sobre o tema como um todo; string vazia se não houver>"}
Como pensar:
1. PRIMEIRO identifique as grandes posições DURADOURAS sobre o tema, as que existem há anos e dividem países, governos, correntes políticas ou estudiosos (ex.: na União Europeia, "mais integração" x "mais soberania para cada país" x "como a UE é vista de fora"; na OTAN, "aliança de defesa" x "expansão que ameaça a Rússia" x "não alinhamento"). Uma vertente é uma forma de ver o TEMA, não uma opinião sobre uma notícia da semana.
2. DEPOIS use as notícias só para o campo "hoje" (como cada visão aparece agora) e como fonte extra. Nunca crie uma vertente a partir de uma notícia isolada.
Regras:
- Mostre TODAS as grandes visões que existem de verdade nos textos, nem mais nem menos: podem ser 2, podem ser 6. Nunca invente uma visão para completar número.
- Se o tema não tiver debate de verdade, devolva "vertentes": [].
- As vertentes podem ser por região (Ocidente, Rússia, China, Sul Global, Brasil...) ou por ideia (mais mercado x mais Estado, integração x soberania, segurança x direitos...): o que fizer mais sentido para este tema.
- Apresente cada visão com equilíbrio e respeito, sem dar razão a nenhuma. Todas têm um ponto fraco.
- O nome, o que pensa, quem defende e o porquê de cada vertente precisam ser da MESMA visão (ex.: se o nome é uma crítica, "quemDefende" são os críticos, não quem está sendo criticado).
- Cada vertente precisa de base nos textos: pelo menos um artigo, ou pelo menos duas notícias de fontes diferentes. O que não tiver base fica de fora.
- Notícia de veículo estatal mostra a posição daquele governo, não um fato comprovado.`, 3500, (r) => {
    // Base mínima: um artigo, ou duas notícias de fontes diferentes.
    const temBase = (idx) => idx.some((i) => i < artigos.length) || new Set(idx.map((i) => fontes[i].fonte)).size >= 2;
    r.vertentes = (Array.isArray(r.vertentes) ? r.vertentes : [])
      .map((v) => ({ ...v, fontes: [...new Set((v.fontes || []).filter(fonteValida))] }))
      .filter((v) => v.nome && v.pensa && v.fontes.length && temBase(v.fontes))
      .slice(0, 8);
    // Com uma visão só não há "vertentes": é melhor não mostrar a seção.
    if (r.vertentes.length < 2) r.vertentes = [];
    if (!r.vertentes.length) { r.ondeConcordam = ''; r.ondeBrigam = ''; }
  }));

  // e) E hoje? + como chega em você + teste rápido
  await tentar('fechamento', () => parte('e hoje + teste', `${cabecalho}

Resumo do que a aula já explicou:
${aula.emUmaFrase}
${(aula.paraComecar || '').slice(0, 1500)}
${(aula.historia || '').slice(0, 1500)}
${(aula.comoFunciona || '').slice(0, 1200)}
${textoNoticias ? `\nNotícias recentes ligadas ao tema:\n${textoNoticias}` : textoOutras ? `\nNotícias dos últimos dias sobre o tema (fontes de várias linhas):\n${textoOutras}` : '\n(Não há notícias de hoje ligadas a este tema.)'}

Feche a aula. JSON:
{"eHoje": "<como o tema aparece nas notícias recentes; string vazia se não houver notícia ligada>",
 "cadeia": [{"passo": "<elo de causa e efeito, do tema até o Brasil>", "camada": "<uma de: ${CAMADAS.join(', ')}>"}],
 "chegaEmVoce": {"tipo": "<direto, indireto, risco ou nenhum>", "texto": "<como isso aparece no dia a dia de quem vive no Brasil; sem exagero>"},
 "paraPensar": "<uma pergunta para o leitor refletir>",
 "pontos": ["<as 3 coisas para lembrar desta aula, uma frase curta cada, até 100 caracteres>"],
 "palpite": {"pergunta": "<uma pergunta curiosa para ABRIR a aula, antes de o leitor ler, cuja resposta a aula mostra (ex.: 'Quantos países fazem parte da OTAN?')>", "opcoes": ["<a>", "<b>", "<c>"], "correta": <0 a 2>, "explicacao": "<a resposta, em 1 ou 2 frases>"},
 "teste": [{"pergunta": "<pergunta sobre a aula>", "opcoes": ["<a>", "<b>", "<c>", "<d>"], "correta": <0 a 3>, "explicacao": "<por que essa é a certa>"}]}
Cadeia: 3 a 5 passos. Não force uma ligação com o Brasil: só diga que o Brasil participa, compra, adota ou paga algo se os textos disserem isso; se não houver ligação clara, a cadeia termina no mundo e "chegaEmVoce" é "nenhum". Mas se o tema está no uso diário (mensagem, banco, comida, música, remédio), diga onde a pessoa encontra. Teste: 3 perguntas, cuja resposta esteja no texto da aula, diferentes do palpite.`, 3500, (r) => {
    r.pontos = (Array.isArray(r.pontos) ? r.pontos : []).filter((p) => typeof p === 'string' && p.trim()).slice(0, 3);
    const p = r.palpite;
    r.palpite = p?.pergunta && Array.isArray(p.opcoes) && p.opcoes.length >= 2 && inteiro(p.correta, p.opcoes.length) ? p : null;
    if (!Array.isArray(r.cadeia) || r.cadeia.length < 2) throw new Error('sem cadeia');
    r.cadeia = r.cadeia.filter((c) => c.passo).map((c) => ({ passo: c.passo, camada: CAMADAS.includes(c.camada) ? c.camada : 'sociedade' }));
    if (!['direto', 'indireto', 'risco', 'nenhum'].includes(r.chegaEmVoce?.tipo)) r.chegaEmVoce = { tipo: 'indireto', texto: r.chegaEmVoce?.texto || '' };
    r.teste = (r.teste || []).filter((q) => q.pergunta && Array.isArray(q.opcoes) && q.opcoes.length >= 2 && inteiro(q.correta, q.opcoes.length)).slice(0, 3);
  }));

  // Fontes reais (dos nossos dados) e trocando índices por nomes de fonte
  const nomeFonte = (i) => (fonteValida(i) ? fontes[i].fonte : '');
  aula.linhaDoTempo = (aula.linhaDoTempo || []).map((l) => ({ ...l, fonte: nomeFonte(l.fonte) }));
  aula.numeros = (aula.numeros || []).map((n) => ({ ...n, fonte: nomeFonte(n.fonte), link: fonteValida(n.fonte) ? fontes[n.fonte].link : '' }));
  // Cada vertente guarda os nomes e links das suas fontes (vindos dos nossos dados).
  const usadasNasVertentes = new Set((aula.vertentes || []).flatMap((v) => v.fontes));
  aula.vertentes = (aula.vertentes || []).map((v) => ({ ...v, fontes: [...new Map(v.fontes.map((i) => [fontes[i].fonte, { fonte: fontes[i].fonte, link: fontes[i].link }])).values()] })); // uma vez cada fonte
  // Lista de fontes da aula: os artigos; as notícias do dia só se a aula usou
  // ("E hoje?"); e as notícias de várias linhas citadas nas vertentes.
  aula.fontes = fontes.filter((_, i) => i < artigos.length
    || (aula.eHoje && i < inicioOutras)
    // sem notícias do dia, o "E hoje?" usa as notícias de várias linhas
    || (aula.eHoje && !noticias.length && i >= inicioOutras)
    || (i >= inicioOutras && usadasNasVertentes.has(i)));
  aula.imagem = (artigos.find((x) => x.imagem) || {}).imagem || null;
  return { aula, ia };
}

// ---------- Programa principal ----------

async function principal() {
  const agora = new Date();
  const hojeData = dataBrasilia(agora);
  if (!temIA()) { console.log('Sem chave de IA: tema do dia não executado.'); return; }

  // Uma aula por dia: sem isto, uma segunda rodada troca a aula e gasta outro tema da fila (23/12/2026)
  const jaTem = await lerJson(`data/temas/${hojeData}.json`, null);
  if (jaTem?.titulo && process.env.REFAZER_TEMA !== 'sim') {
    console.log(`A aula de ${hojeData} já saiu: "${jaTem.titulo}". Nada a fazer (para refazer, use "só o tema do dia").`);
    return;
  }

  const indice = await lerJson('data/app/temas.json', { temas: [] });
  const anteriores = indice.temas.filter((t) => t.data !== hojeData);
  const hoje = await lerJson('data/noticias/hoje.json', { fatos: [], noticias: [] });
  const porId = new Map(hoje.noticias.map((n) => [n.id, n]));
  const fatos = hoje.fatos.filter((f) => f.fontes >= 2 && f.temas[0] !== 'outros' && (f.area || 'geopolitica') === 'geopolitica').slice(0, 25);
  const manchetes = fatos.map((f) => f.titulo);

  // Fila de temas sugeridos (na nuvem): se tiver algo, a primeira sugestão vira o tema.
  let sugestao = null;
  let filaConectada = false;
  if (fila.filaConfigurada()) {
    try {
      sugestao = await fila.proximaSugestao();
      filaConectada = true;
      console.log(sugestao ? `Fila: usando a sugestão "${sugestao.texto}"` : 'Fila: vazia, a IA escolhe');
    } catch (erro) {
      console.log(`Fila: não deu para ler a nuvem (${erro.message}). A IA escolhe.`);
    }
  }

  let escolhido = null;
  const evitar = [];
  for (let tentativa = 1; tentativa <= 3 && !escolhido; tentativa++) {
    // Na 1ª tentativa usa a sugestão; se não houver material, a IA escolhe outro assunto.
    const usarSugestao = sugestao && tentativa === 1 ? sugestao.texto : null;
    console.log(`Tema do dia — escolha (tentativa ${tentativa})…`);
    const { resposta } = await escolherAssunto(indice.temas, manchetes, evitar, usarSugestao);
    console.log(`  Assunto: ${resposta.titulo}`);
    const artigos = await buscarArtigos(resposta.buscas);
    console.log(`  Artigos achados: ${artigos.map((a) => a.titulo).join(' | ') || 'nenhum'}`);
    if (artigos.length >= 2) escolhido = { escolha: resposta, artigos, daFila: Boolean(usarSugestao) };
    else { evitar.push(resposta.titulo); await esperar(30000); }
  }
  if (!escolhido) throw new Error('não achei fontes suficientes para nenhum tema');

  const noticias = escolhido.escolha.manchetesLigadas.map((i) => porId.get(fatos[i].noticias[0])).filter(Boolean);
  // Se a busca falhar, a aula sai do mesmo jeito (só sem essas notícias).
  const outras = await noticiasDeVariasLinhas(escolhido.escolha, noticias.map((n) => n.link)).catch((erro) => {
    console.log(`  Notícias de várias linhas: falhou (${erro.message})`);
    return [];
  });
  console.log(`  Notícias de várias linhas: ${outras.length} (${outras.map((n) => `${n.fonteNome}/${n.pais}`).join(', ') || 'nenhuma'})`);
  await esperar(PAUSA);
  console.log('Escrevendo a aula em partes…');
  const { aula, ia } = await escreverAula(escolhido.escolha, escolhido.artigos, noticias, anteriores, outras);

  // A mesma definição não abre três cartões: a repetida sai e o app usa a 1ª frase do capítulo
  for (const [k, antes] of [['comoFuncionaIdeia', ['emUmaFrase', 'paraComecarIdeia']], ['historiaIdeia', ['emUmaFrase', 'paraComecarIdeia', 'comoFuncionaIdeia']]]) {
    if (aula[k] && antes.some((a) => aula[a] && parecidas(aula[a], aula[k]))) aula[k] = '';
  }
  // A frase da história precisa contar uma mudança: sem ano, vale a 1ª frase do capítulo que tem um
  if (!/\b1\d{3}\b|\b20\d{2}\b/.test(aula.historiaIdeia || '')) {
    aula.historiaIdeia = semMarcas(String(aula.historia || '')).split(/(?<=[.!?])\s+/).find((f) => f.length <= 220 && /\b1\d{3}\b|\b20\d{2}\b/.test(f)) || aula.historiaIdeia || '';
  }
  aula.numeros = numerosVariados(aula.numeros);
  // Da data mais antiga para a mais nova, e o mesmo ano não conta a mesma coisa duas vezes
  const anoDe = (l) => Number(String(l.quando).match(/\d{3,4}/)?.[0]) * (/a\.?\s?C/.test(l.quando) ? -1 : 1);
  if ((aula.linhaDoTempo || []).every((l) => anoDe(l))) {
    aula.linhaDoTempo = aula.linhaDoTempo.map((l, i) => [l, i]).sort(([a, i], [b, j]) => anoDe(a) - anoDe(b) || i - j).map(([l]) => l)
      .filter((l, i, t) => !t.slice(0, i).some((x) => anoDe(x) === anoDe(l) && parecidas(x.oQue, l.oQue)));
  }
  aula.voceSabia = (aula.voceSabia || []).filter((v) => !anoEmConflito(v, aula.linhaDoTempo));

  // Revisor: confere números, datas e as partes mais arriscadas da aula com as fontes.
  try {
    await esperar(PAUSA);
    console.log('Revisando a aula…');
    const fontesTexto = [
      ...escolhido.artigos.flatMap((a) => a.secoes.map((s) => s.texto)),
      ...[...noticias, ...outras].map((n) => `${n.titulo}. ${n.resumo || ''}`),
    ].join('\n');
    aula.revisao = await revisarTema(aula, fontesTexto);
    console.log(`  Revisão: ${aula.revisao.conferidas} conferidas, ${aula.revisao.corrigidas} corrigidas`);
  } catch (erro) {
    console.log(`  Revisão ficou de fora: ${erro.message}`);
    // Fica anotado na aula, para descobrir o motivo sem ver o registro do robô
    aula.diagnostico = { ...(aula.diagnostico || {}), revisao: erro.message };
  }

  // Conferência fora da Wikipedia: os dados da aula batem com outras fontes?
  try {
    console.log('Lendo fontes de referência fora da Wikipedia…');
    // Primeiro as fontes que os artigos da Wikipedia citam (endereços reais);
    // depois as páginas que a IA sugeriu.
    const citadas = await linksCitados(escolhido.artigos).catch(() => []);
    const indicadas = [...citadas, ...(escolhido.escolha.fontesExternas || [])];
    console.log(`  Referências citadas nos artigos: ${citadas.length}`);
    let externas = await lerFontesExternas(indicadas, escolhido.escolha.palavras || []);
    aula.diagnostico = { ...(aula.diagnostico || {}), citadas: citadas.length, indicadas: indicadas.slice(0, 18).map((f) => f.url), falhas: externas.falhas || [] };
    // Reserva: se nenhuma página abrir, confere nas notícias recentes de vários
    // jornais sobre o tema (também são fontes fora da Wikipedia).
    if (!externas.length) {
      externas = [...noticias, ...outras].filter((n) => n.resumo || n.titulo).slice(0, 10)
        .map((n) => ({ nome: n.fonteNome, url: n.link, texto: `${n.titulo}. ${n.resumo || ''}` }));
      if (externas.length) console.log(`  Nenhuma página abriu; conferindo em ${externas.length} notícias recentes.`);
    }
    if (externas.length) {
      await esperar(PAUSA);
      console.log('Conferindo os dados da aula nessas fontes…');
      const fora = await conferirFora(aula, externas);
      aula.revisao = { ...(aula.revisao || { conferidas: 0, corrigidas: 0, itens: [] }), fora };
      console.log(`  Fora da Wikipedia: ${fora.confirmados} confirmados, ${fora.divergentes} divergentes, ${fora.semMencao} sem menção (${fora.fontes.map((f) => f.nome).join(', ')})`);
    } else {
      console.log('  Nenhuma fonte externa abriu e não há notícias do tema: a aula sai só com a revisão normal.');
    }
  } catch (erro) {
    console.log(`  Conferência fora da Wikipedia ficou de fora: ${erro.message}`);
    aula.diagnostico = { ...(aula.diagnostico || {}), fora: erro.message };
  }

  // Marcas de fonte no meio do texto ("(fonte [2])") não vão para o app
  const limpar = (o) => { for (const [k, v] of Object.entries(o || {})) if (!['link', 'url', 'fontes', 'imagem', 'revisao', 'diagnostico'].includes(k)) { if (typeof v === 'string') o[k] = semMarcas(v); else if (v && typeof v === 'object') limpar(v); } };
  limpar(aula);

  const edicao = {
    status: 'ok',
    geradoEm: new Date().toISOString(),
    dataReferencia: hojeData,
    ia: { ...ia, aviso: 'Aula gerada por IA a partir das fontes listadas. Pode conter erros: confira nas fontes.' },
    ...aula,
    caixa: escolhido.escolha.caixa,
    sugeridoPorVoce: escolhido.daFila ? sugestao.texto : null,
    filaConectada, // o app usa para saber se o robô já consegue ler a fila
  };

  const doDia = await lerJson(`data/temas/${hojeData}.json`, { data: hojeData, versoes: [] });
  doDia.versoes.push(edicao);
  await gravarJson(`data/temas/${hojeData}.json`, doDia);
  await gravarJson('data/app/tema.json', edicao);

  indice.temas = indice.temas.filter((t) => t.data !== hojeData);
  indice.temas.unshift({ data: hojeData, titulo: aula.titulo, pergunta: aula.pergunta, imagem: aula.imagem?.url || '', caixa: escolhido.escolha.caixa, palavras: (escolhido.escolha.palavras || []).slice(0, 6) });
  indice.temas.sort((x, y) => y.data.localeCompare(x.data));
  await gravarJson('data/app/temas.json', indice);
  console.log(`Tema do dia gravado: ${aula.titulo}`);

  // Só agora, com o tema pronto e salvo, a sugestão sai da fila.
  if (escolhido.daFila) {
    try {
      const quantos = await fila.tirarDaFila(sugestao.id, sugestao.texto);
      console.log(quantos ? `Fila: sugestão usada; ${quantos} item(ns) retirado(s) da fila.` : 'Fila: a sugestão já não estava mais na fila.');
    }
    catch (erro) { console.log(`Fila: tema feito, mas não deu para tirar da fila (${erro.message}).`); }
  }
}

principal().catch((erro) => {
  console.error('O tema do dia falhou:', erro.message);
  process.exit(1);
});
