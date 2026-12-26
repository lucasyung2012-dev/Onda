// =============================================================
// revisor.mjs — Confere se o TEXTO da IA está fiel às fontes.
//
// Quem escreve não é quem revisa. Depois que a IA escreve o destaque
// (ou a aula do tema), o robô confere em duas etapas:
//   1. Sem IA: todo número e toda data do texto aparece nas fontes?
//      O que não aparece vira "suspeito".
//   2. Uma segunda IA, no papel de revisor, recebe as fontes e o texto
//      e aponta: afirmação sem fonte, número errado, exagero,
//      contradição ou coisa pouco verossímil, já com a correção.
// As correções são aplicadas sozinhas, sempre do jeito mais cauteloso:
// o que tem fonte mas parece estranho fica, marcado "não confirmado".
// O app mostra o resultado no selo de checagem.
// =============================================================

import { perguntarIA } from './ia.mjs';
import { alertas } from './travas.mjs';
import { faltaDosTitulos, omissaoCerta, correcoesBoas, tirarDeTodos } from './prova.mjs';
import { itensParaConfirmar, PEDIDO_CONFIRMAR, conferirComplemento } from './complemento.mjs';

const TIPOS = ['sem_fonte', 'numero_errado', 'exagero', 'contradicao', 'implausivel', 'brasil_forcado', 'outro_fato', 'rotulo_errado', 'outra_lingua', 'omissao'];

const NOME_ROTULO = { fato: 'fato', declaracao: 'declaração', alegacao: 'alegação', nao_confirmado: 'não confirmado', analise: 'análise' };
const ROTULOS = Object.keys(NOME_ROTULO);

/** Os números de um texto (ex.: "400", "2,5", "1949"), sem pontuação. */
const numeros = (texto) => [...new Set((String(texto || '').match(/\d+(?:[.,]\d+)?/g) || []).filter((n) => n.length >= 2 || Number(n) >= 10))];

/** Números do texto que NÃO aparecem nas fontes. */
export function numerosSuspeitos(texto, fontesTexto) {
  const fontes = String(fontesTexto || '').replace(/(\d)[.\s](?=\d{3}\b)/g, '$1'); // "1.200" = "1200"
  return numeros(texto).filter((n) => !fontes.includes(n.replace(/(\d)[.](?=\d{3}\b)/g, '$1')) && !fontes.includes(n.replace(',', '.')));
}

/** Pega e troca um valor por "endereço" (ex.: "afirmacoes[2].texto"). */
function pegar(obj, caminho) {
  return caminho.split('.').reduce((o, parte) => {
    const m = parte.match(/^(\w+)\[(\d+)\]$/);
    return o == null ? o : m ? o[m[1]]?.[Number(m[2])] : o[parte];
  }, obj);
}

/**
 * Aplica as correções do revisor no objeto. Devolve o que foi mudado.
 * `listas` diz quais campos são listas de itens que podem sair inteiros
 * (ex.: afirmacoes, cadeia) e qual o campo de texto de cada item.
 */
function aplicar(obj, problemas, listas, materias = null) {
  const feitos = [];
  const remover = {}; // campo -> índices a tirar (tirados no fim, para não bagunçar os índices)
  for (const p of problemas) {
    const onde = String(p.onde || '').trim();
    // Endereço de item de lista, com ou sem o campo: "cadeia[2]" ou "vertentes[1].pensa"
    const m = onde.match(/^(\w+)\[(\d+)\](?:\.(\w+))?$/);
    const antes = String(p.trecho || '').trim();
    const depois = typeof p.correcao === 'string' ? p.correcao.trim() : '';
    if (m && Array.isArray(obj[m[1]])) {
      // Item de uma lista (afirmação, passo da cadeia, citação, curiosidade...)
      const [campo, i, subcampo] = [m[1], Number(m[2]), m[3]];
      const item = obj[campo][i];
      if (item == null) continue;
      // Com o campo no endereço, mexe só nele (revisão de 28/11: a correção de
      // "quem defende" tinha caído no "o que pensa" de uma vertente).
      const chave = subcampo || listas[campo] || 'texto';
      if (subcampo && (typeof item !== 'object' || !(subcampo in item))) continue;
      const atual = typeof item === 'string' ? item : String(item[chave] ?? '');
      // Troca só o trecho, se ele estiver no texto; senão, o texto todo
      const sem = (s) => s.replace(/^\(\w+\)\s*/, ''); // "(fato) ..." vira "..."
      const novo = depois ? (antes && atual.includes(sem(antes)) ? atual.replace(sem(antes), sem(depois)) : sem(depois)) : '';
      if (p.tipo === 'rotulo_errado') {
        // Só o rótulo muda. "Fato" continua pedindo matérias de dois países
        const certo = String(p.rotulo || '').trim();
        const paises = new Set((item.fontes || []).map((k) => materias?.[k]?.pais).filter(Boolean));
        if (campo !== 'afirmacoes' || !ROTULOS.includes(certo) || certo === item.tipo || (certo === 'fato' && paises.size < 2)) continue;
        feitos.push({ onde, tipo: p.tipo, explicacao: p.explicacao || '', antes: `${item.texto} (${NOME_ROTULO[item.tipo] || item.tipo})`, depois: `${item.texto} (${NOME_ROTULO[certo]})` });
        item.tipo = certo;
        continue;
      }
      if (p.tipo === 'implausivel' && campo === 'afirmacoes') {
        item.tipo = 'nao_confirmado'; // tem fonte mas parece estranho: fica, marcado
      } else if (novo === atual) {
        continue; // correção igual ao texto não é correção
      } else if (!novo && ['deixaDeFora', 'destaca'].includes(subcampo)) {
        item[subcampo] = ''; // campo opcional: pode ficar vazio
      } else if (!novo && subcampo) {
        continue; // tirar um campo só deixaria o item pela metade: não mexe
      } else if (!novo) {
        (remover[campo] ||= new Set()).add(i);
      } else if (typeof item === 'string') {
        obj[campo][i] = novo;
      } else {
        item[chave] = novo;
      }
      const marcado = p.tipo === 'implausivel' && campo === 'afirmacoes';
      feitos.push({ onde, tipo: p.tipo, explicacao: p.explicacao || '', antes: atual, depois: marcado ? '(marcado como não confirmado)' : novo || '(removido)' });
    } else {
      // Trecho dentro de um texto corrido: troca só o trecho
      const campo = onde.split(/[.[]/)[0];
      const texto = pegar(obj, onde) ?? obj[campo];
      if (typeof texto !== 'string' || !antes || !texto.includes(antes)) continue;
      // Tirou o fim de uma frase? O ponto fica ("331 a 0, China e...")
      const fecha = !depois && /[.!?]$/.test(antes) && !/(?:^|[.!?]\s*)$/.test(texto.slice(0, texto.indexOf(antes)));
      const novo = texto.replace(antes, () => (fecha ? '.' : depois)).replace(/[,;\s]+(?:e\s*)?\.(?=\s|$)/g, '.').replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').replace(/(?<!\.)\.\.(?!\.)/g, '.')
        // Tirou o começo da frase? A vírgula que sobrou sai e a frase volta a ter maiúscula (23/12: ", o Congresso dos EUA aprovou")
        .replace(/(^|[.!?]\s+|\n)[,;:]\s*(\p{L})/gu, (_, a, l) => a + l.toUpperCase())
        .trim();
      if (novo === texto) continue;
      if (onde.includes('.')) {
        const partes = onde.split('.');
        const pai = pegar(obj, partes.slice(0, -1).join('.'));
        if (pai) pai[partes.at(-1)] = novo;
      } else obj[campo] = novo;
      feitos.push({ onde, tipo: p.tipo, explicacao: p.explicacao || '', antes, depois: depois || '(removido)' });
    }
  }
  for (const [campo, indices] of Object.entries(remover)) obj[campo] = obj[campo].filter((_, i) => !indices.has(i));
  return feitos;
}

const hojeBrasilia = () => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

const PEDIDO = (fontes, texto, suspeitos, extra) => `Você é o REVISOR do Onda. Outra IA escreveu o texto abaixo a partir das fontes. Seu trabalho é conferir, afirmação por afirmação, se o texto está fiel às fontes e se é verossímil.

ATENÇÃO: hoje é ${hojeBrasilia()}. Muitos fatos são MAIS NOVOS que o seu conhecimento. NUNCA corrija um número, uma data, um nome ou um cargo usando o que você sabe ou lembra: só corrija quando AS FONTES abaixo disserem outra coisa. Se algo parecer estranho mas as fontes disserem isso, não troque (no máximo marque como "implausivel"). Ex.: se as fontes dizem que a COP31 foi em novembro de 2026, ela foi em novembro de 2026.

FONTES:
${fontes}

TEXTO ESCRITO PELA OUTRA IA (cada parte com seu endereço entre colchetes):
${texto}
${suspeitos.length ? `\nNúmeros do texto que NÃO aparecem nas fontes (confira com atenção): ${suspeitos.join(', ')}` : ''}

Aponte só problemas REAIS:
- sem_fonte: afirmação que as fontes não sustentam;
- numero_errado: número, data ou nome diferente do que está nas fontes;
- exagero: diz que algo JÁ acontece, ou é certo, quando as fontes falam em possibilidade (ou nem falam);
- contradicao: o texto se contradiz (o mesmo dado com números diferentes em duas partes: aponte TODAS as partes erradas, uma por uma);
- implausivel: algo pouco verossímil (data impossível, cargo trocado, número absurdo), mesmo que pareça estar nas fontes;
- brasil_forcado: ligação com o Brasil que as fontes não sustentam. ATENÇÃO: dizer que NÃO há efeito no Brasil (ex.: "não altera a rotina no Brasil agora") NÃO é problema; não marque.
Confira com atenção especial (erros reais de 29/11):
- ATRIBUIÇÃO: se o fato vem da reportagem de UM veículo ("segundo o Washington Post", "fontes anônimas disseram ao jornal X"), o texto, e o título também, tem de dizer "diz o X" ou "segundo o X". Afirmado como fato comprovado = "exagero", com a correção já atribuída.
- SITUAÇÃO DE LEI OU PROJETO: "apresentada", "aprovada", "sancionada", "em vigor" têm de ser exatamente o que as fontes dizem. Trocar uma pela outra = "numero_errado".
- PERGUNTA JÁ RESPONDIDA: se "oQueNaoSabemos" diz que falta saber algo que uma fonte (ou outra parte do texto) responde = "contradicao", com correção vazia.
- DOIS FATOS MISTURADOS: frase sobre outro acontecimento, que não é o do título (ex.: título sobre chips, frase sobre uma reunião a respeito do Irã) = "outro_fato", com correção vazia.
- RÓTULO DA AFIRMAÇÃO: o que vem entre parênteses em "afirmacoes" (fato, declaracao, alegacao, nao_confirmado, analise) está errado? = "rotulo_errado", com o certo em "rotulo". Relato de terceiros ("reportedly", "teria dito") não é "declaracao".
- DUAS DATAS NA MESMA FRASE: o dia do anúncio e o dia de um encontro anterior são coisas diferentes. Não troque uma pela outra: escreva as duas separadas ("anunciaram no dia 23; a reunião foi no dia 15").
- DATA DO FATO: "dataDoFato" e "fatosRapidos.quando" são o dia em que aconteceu, não o dia da publicação. Se uma fonte mostra outra data = "numero_errado" (em "dataDoFato", no formato AAAA-MM-DD); se nenhuma sustenta, correção vazia. Vale para TODAS as partes que citam a data.
- GUERRA QUE JÁ EXISTE: "further" ou "new military action" quer dizer que já houve ataques; tratar a guerra como hipótese = "numero_errado".
- ALCANCE INVENTADO: efeito em outros países ou no futuro que nenhuma fonte cita (ex.: "influencia protocolos na América Latina") = "exagero", com correção vazia.
- GRUPO DE PESSOAS: "seis médicos" quando há enfermeiros ou psicólogos no grupo = "numero_errado"; use o termo que vale para todos.
- CRIME E PENA: o crime da acusação não é o da condenação, e pode mudar de pessoa para pessoa. Se as fontes não dizem que vale para todos, ou divergem, é "exagero" ou "contradicao".
- ACUSAÇÃO: "hackers chineses", "ligados à China" e "a China" não são a mesma coisa. Se as partes dizem coisas diferentes, use a expressão das fontes em todas = "contradicao".
- FAIXA QUE CONTA DUAS VEZES: "Fulano, 10 anos; os demais, de 3 a 10" quando os 10 são só do Fulano = "contradicao".
- FUTURO INVENTADO: competição, vaga, edição, ano ou evento futuro que as fontes não citam (ex.: "classificado para o Mundial de 2029") = "sem_fonte", com correção vazia.
${extra}
Responda em JSON:
{"conferidas": <quantas afirmações você conferiu no total>,
 "problemas": [{"onde": "<o endereço exato, ex.: oQueAconteceu, afirmacoes[2], cadeia[3]>", "trecho": "<o trecho EXATO, copiado do texto, que tem o problema>", "tipo": "<um de: ${TIPOS.join(', ')}>", "explicacao": "<1 frase: o que está errado>", "correcao": "<o trecho corrigido, fiel às fontes; ou string vazia para tirar o trecho>", "rotulo": "<só em rotulo_errado: ${ROTULOS.join(', ')}>"}]}
Se estiver tudo certo, "problemas": []. Nunca acrescente fatos novos na correção: só corrija, suavize ("pode", "segundo X") ou tire.`;

// Partes que nunca somem: se o revisor quiser tirar, entra um texto neutro.
const PROTEGIDAS = {
  'emTrintaSegundos.voce': 'Por enquanto, as fontes não apontam efeito direto no Brasil.',
  'chegaEmVoce.texto': 'Por enquanto, as fontes não apontam efeito direto no Brasil.',
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** Os dias escritos num texto, como "12-23" ("23 de dezembro", "23/12"). */
const diasDe = (t) => [...String(t || '').matchAll(/\b(\d{1,2})(?:º)?(?:\s+de\s+([a-zç]+)|\/(\d{1,2}))/gi)]
  .map((m) => [m[3] ? Number(m[3]) : MESES.indexOf(String(m[2]).toLowerCase()) + 1, Number(m[1])])
  .filter(([mes]) => mes >= 1 && mes <= 12).map((x) => x.map((n) => String(n).padStart(2, '0')).join('-'));

/**
 * Travas no código (revisão de 24/11, quando o revisor trocou "2026" por
 * "2023" usando a própria memória):
 *  - correção que traz um número que não está nas fontes nem no trecho
 *    original é recusada;
 *  - partes protegidas não somem: viram um texto neutro.
 */
export function filtrarCorrecoes(problemas, fontes, alvo = {}) {
  return problemas.map((original) => {
    let p = original;
    let correcao = typeof p.correcao === 'string' ? p.correcao.trim() : '';
    if (p.tipo === 'numero_errado' && correcao) {
      const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const iso = correcao.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      // "Quando" é o dia do fato: prazo que ainda vai vencer não serve (24/12: virou "2026-12-30")
      const br = correcao.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      const dia = iso ? correcao : br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : '';
      if (['dataDoFato', 'fatosRapidos.quando'].includes(p.onde) && dia > hoje) { console.log(`  Correção recusada (data que ainda não chegou): ${p.onde}`); return null; }
      if (p.onde === 'fatosRapidos.quando' && iso) { correcao = `${iso[3]}/${iso[2]}/${iso[1]}`; p = { ...p, correcao }; }
      // A data do fato não vira a data de outro encontro citado na mesma frase (24/12: anúncio do dia 23 virou dia 15)
      const mudaFicha = problemas.some((x) => x.onde === 'dataDoFato' && x.correcao);
      if (alvo.dataDoFato && !mudaFicha && p.onde !== 'fatosRapidos.quando' && diasDe(p.trecho).includes(alvo.dataDoFato.slice(5)) && diasDe(correcao).length && !diasDe(correcao).includes(alvo.dataDoFato.slice(5))) {
        console.log(`  Correção recusada (contradiz a data do fato, ${alvo.dataDoFato}): ${p.onde}`);
        return null;
      }
    }
    const novos = numerosSuspeitos(correcao, `${fontes}\n${p.trecho || ''}`);
    if (novos.length) {
      console.log(`  Correção recusada (número ${novos.join(', ')} não está nas fontes): ${p.onde}`);
      return null;
    }
    if (!correcao.trim() && PROTEGIDAS[p.onde]) return { ...p, trecho: p.trecho, correcao: PROTEGIDAS[p.onde] };
    if (!correcao.trim() && (p.onde === 'emUmaFrase' || p.onde === 'titulo')) return null; // a frase principal e o título nunca somem
    return p;
  }).filter(Boolean);
}

/**
 * Número corrigido num lugar e que continua em outros (29/11: a aula trocou 37,4%
 * por 33,6% num mito e manteve 37,4% nos números). O código NÃO troca sozinho:
 * "10%" pode ser a inflação numa frase e a tarifa em outra. Fica anotado, e o
 * boletim avisa o dono do app.
 */
function numerosPendentes(alvo, feitos) {
  const junta = (t) => String(t).replace(/(\d)[\s\u00a0\u202f]+%/g, '$1%'); // "37,4 %" = "37,4%"
  const { revisao, fontes, fontesUsadas, midia, ...resto } = alvo;
  const texto = junta(JSON.stringify(resto));
  const sobras = [];
  for (const f of feitos.filter((x) => x.tipo === 'numero_errado')) {
    const [antes, depois] = [f.antes, f.depois].map((t) => junta(t).match(/\d+(?:[.,]\d+)*%?/g) || []);
    for (const n of new Set(antes)) {
      if (depois.includes(n) || !(/[.,%]/.test(n) || n.length >= 5)) continue;
      if (new RegExp(`(?<![\\d.,])${n.replace(/[.]/g, '\\.')}(?!\\d|[.,]\\d)`).test(texto)) sobras.push(n);
    }
  }
  return [...new Set(sobras)];
}

/** "Como cada lado vê" também passa pelo revisor (até 23/12 era escrito depois dele). */
const partesDosLados = (cl) => (!cl?.lados?.length ? [] : ['ondeConcordam', 'ondeDivergem', 'faltaOlhar'].map((k) => [`comoCadaLadoVe.${k}`, cl[k]])).concat((cl?.lados || []).flatMap((l, i) => [[`lados[${i}].comoConta`, l.comoConta], [`lados[${i}].destaca`, l.destaca], [`lados[${i}].deixaDeFora`, l.deixaDeFora]]));
/** A data do fato e o porquê das notas (23/12: a data errada saiu do texto e ficou na ficha). */
const partesDaFicha = (x) => [['dataDoFato', x.dataDoFato], ['fatosRapidos.quando', x.fatosRapidos?.quando], ...Object.entries(x.notas || {}).map(([k, n]) => [`notas.${k}.porque`, n?.porque])];
const diaDe = (m) => (m.publicadoEm ? `; publicada em ${String(m.publicadoEm).slice(0, 10)}` : '');
async function comLados(alvo, revisao) {
  const cl = alvo.comoCadaLadoVe;
  if (!cl?.lados?.length) return revisao();
  alvo.lados = cl.lados; // endereço curto para as correções caírem no lugar certo
  try { return await revisao(); } finally {
    cl.lados = alvo.lados;
    if (cl.lados.length < 2) Object.assign(cl, { lados: [], ondeConcordam: '', ondeDivergem: '' });
    delete alvo.lados;
  }
}

/** Os números da ficha: só o significado pode mudar (25/12: "331 a 0" era da Câmara, e o quadro dizia Senado). */
const partesDosNumeros = (x) => (x.numeros || []).map((n, i) => [`numeros[${i}].significado`, n.significado && `${n.significado} {número: ${n.valor}}`]);
const semValor = (s) => (typeof s === 'string' ? s.replace(/\s*\{n[úu]mero:[^}]*\}/gi, '') : s);

/**
 * Corrigiu um fato? Uma segunda passada, curta, procura o mesmo erro no resto da
 * ficha e relê as frases corrigidas (25/12: "vai assinar" no título e "assinam" na cadeia).
 */
async function segundaPassada({ fontes, alvo, listas, montar, feitos }) {
  const { resposta } = await perguntarIA({
    sistema: 'Você é um revisor rigoroso e justo. Responda apenas com JSON válido.',
    usuario: `Hoje é ${hojeBrasilia()}. O revisor corrigiu alguns fatos deste texto. Veja se sobrou o MESMO erro em outra parte e se a frase corrigida ficou boa.

CORREÇÕES FEITAS:
${feitos.map((f) => `- em ${f.onde}: "${f.antes}" virou "${f.depois}". Motivo: ${f.explicacao}`).join('\n')}

FONTES (não use a sua memória):
${fontes.slice(0, 6000)}

TEXTO COMO ESTÁ AGORA:
${montar().map(([onde, v]) => `[${onde}] ${v}`).join('\n')}

Aponte só: a parte que ainda traz o erro já corrigido ("numero_errado"); a frase que diz a mesma coisa duas vezes ("repeticao"); partes que se contradizem sobre quem, quando ou em que situação ("contradicao").
JSON: {"problemas": [{"onde": "<endereço exato>", "trecho": "<cópia EXATA do trecho>", "tipo": "<numero_errado, repeticao ou contradicao>", "explicacao": "<1 frase>", "correcao": "<o trecho corrigido>"}]}. Tudo certo? "problemas": []. Não acrescente fato novo nem mude o que já está certo.`,
    maxTokens: 3000,
    validar: (r) => { if (!Array.isArray(r.problemas)) throw new Error('segunda passada sem "problemas"'); },
  });
  const bons = resposta.problemas.map((p) => ({ ...p, trecho: semValor(p.trecho), correcao: semValor(p.correcao) }))
    // Só troca: aqui nada sai inteiro, e a frase repetida só pode encurtar
    .filter((p) => ['numero_errado', 'repeticao', 'contradicao'].includes(p.tipo) && p.onde && String(p.correcao || '').trim() && (p.tipo !== 'repeticao' || p.correcao.length < String(p.trecho || '').length));
  return aplicar(alvo, filtrarCorrecoes(bons, fontes, alvo), listas);
}

async function revisar({ fontes, partes, montar = null, suspeitos, extra = '', alvo, listas, ignorar = [], manter = () => true, materias = null }) {
  const texto = partes.map(([onde, valor]) => `[${onde}] ${valor}`).join('\n');
  const avisos = materias ? alertas(alvo, materias) : [];
  const faltas = materias ? faltaDosTitulos(alvo.titulo, texto, materias) : [];
  for (const t of new Set(faltas.map((f) => f.titulo))) avisos.push(`mais de um veículo põe no título algo que o texto não conta: "${t}". Se faltar mesmo, use tipo "omissao", em "oQueAconteceu", com a frase inteira que já existe em "trecho" e, em "correcao", a mesma frase terminada com o que faltou`);
  if (avisos.length) extra = `- O robô achou estes pontos; confira CADA UM e corrija em todas as partes em que aparecer:\n${avisos.map((a) => `  * ${a}`).join('\n')}\n${extra}`;
  const { resposta } = await perguntarIA({
    sistema: 'Você é um revisor rigoroso e justo. Responda apenas com JSON válido.',
    usuario: PEDIDO(fontes, texto, suspeitos, extra), // os itens do complemento vão num pedido à parte: juntos, a resposta não cabia
    maxTokens: 4500, // com 3000 a resposta às vezes não cabia (25 e 27/11)
    validar: (r) => {
      if (!Array.isArray(r.problemas)) throw new Error('revisão sem "problemas"');
      // "0 conferidas, nada errado" é revisor que não leu (teste de 25/12)
      if (!Number(r.conferidas) && !r.problemas.length) throw new Error('o revisor não conferiu nada');
    },
  });
  for (const p of resposta.problemas) { p.trecho = semValor(p.trecho); p.correcao = semValor(p.correcao); }
  const problemas = filtrarCorrecoes(resposta.problemas.filter((p) => TIPOS.includes(p.tipo) && p.onde && !ignorar.includes(p.tipo) && (p.tipo !== 'omissao' || omissaoCerta(p, faltas)) && manter(p)), fontes, alvo);
  // Primeiro desfaz o que não foi confirmado; só depois corrige. Ao contrário, uma troca recusada
  // e corrigida pela metade ficava no ar (avaliação de 23/12).
  const itens = materias ? itensParaConfirmar(alvo) : [];
  const respondidos = (l) => (Array.isArray(l) ? l : []).filter((c) => c?.id).length;
  if (itens.length && !respondidos(resposta.confirmacoes)) {
    try {
      const { resposta: r } = await perguntarIA({
        sistema: 'Você é um revisor rigoroso e justo. Responda apenas com JSON válido.',
        usuario: `Hoje é ${hojeBrasilia()}. Confira os itens abaixo usando só estas FONTES, nunca a sua memória.\n\nFONTES:\n${fontes}${PEDIDO_CONFIRMAR(itens).replace(' (não entram em "problemas")', '').replace('Acrescente ao JSON:', 'Responda em JSON, com uma lista só:')}`,
        maxTokens: 3500,
        validar: (x) => { if (!respondidos(x.confirmacoes)) throw new Error('sem "confirmacoes"'); },
      });
      resposta.confirmacoes = r.confirmacoes;
    } catch (erro) { console.log(`  Os itens ficaram sem conferir: ${erro.message.slice(0, 160)}`); }
  }
  if (materias) conferirComplemento(alvo, resposta.confirmacoes, { materias, problemas: resposta.problemas });
  const doTexto = materias ? problemas.filter((p) => !/^\[?(?:seta|sinais|termos|linhaDoTempo|perguntas|trocas)\b/.test(p.onde)) : problemas;
  const feitos = aplicar(alvo, materias ? correcoesBoas(doTexto, alvo, materias) : doTexto, listas, materias);
  if (materias) feitos.push(...tirarDeTodos(alvo, feitos, materias));
  const deFato = feitos.filter((f) => ['numero_errado', 'exagero', 'contradicao'].includes(f.tipo));
  if (montar && deFato.length) {
    try {
      const mais = await segundaPassada({ fontes, alvo, listas, montar, feitos: deFato });
      feitos.push(...mais);
      console.log(`  Segunda passada: ${mais.length} correções${mais.length ? ` (${mais.map((x) => x.onde).join(', ')})` : ''}`);
    } catch (erro) { console.log(`  Segunda passada ficou de fora: ${erro.message.slice(0, 160)}`); }
  }
  if ('dataDoFato' in alvo && !/^\d{4}-\d{2}-\d{2}$/.test(alvo.dataDoFato || '')) alvo.dataDoFato = null;
  const pendentes = numerosPendentes(alvo, feitos);
  return { conferidas: Number(resposta.conferidas) || partes.length, corrigidas: feitos.length, itens: feitos.slice(0, 12), ...(pendentes.length ? { pendentes } : {}), em: new Date().toISOString() };
}

// ---------- Destaque ----------

/** Revisa a análise do destaque (muda `analise` no lugar). */
/**
 * O começo da matéria e, dela, as frases que têm os números e os nomes do nosso texto.
 * No teste de 23/12 o revisor só via o começo e tirou um dado certo ("18 meses").
 */
export function trechoPara(resumo, texto, { comeco = 350, extra = 500 } = {}) {
  const r = String(resumo || '');
  if (r.length <= comeco) return r;
  const marcas = [...new Set([...numeros(texto), ...(texto.match(/\b[A-ZÀ-Ú][\wÀ-ú]{3,}/g) || [])])];
  const frases = r.slice(comeco).split(/(?<=[.!?]["”’)]?)\s+/)
    .map((f, i) => ({ f, i, n: marcas.filter((x) => f.includes(x) || f.includes(x.replace(',', '.'))).reduce((s, x) => s + (/\d/.test(x) ? 3 : 1), 0) }))
    .filter((x) => x.n).sort((a, b) => b.n - a.n);
  let sobra = extra;
  const boas = frases.filter((x) => { if (x.f.length > sobra) return false; sobra -= x.f.length; return true; }).sort((a, b) => a.i - b.i);
  return `${r.slice(0, comeco)}${boas.length ? ` (…) ${boas.map((x) => x.f).join(' ')}` : ''}`;
}

export async function revisarDestaque(analise, usadas) {
  const nosso = [analise.titulo, analise.oQueAconteceu, analise.contexto, analise.porQueImporta, ...(analise.quemDisse || []).map((q) => `${q.quem} ${q.disse}`), ...analise.afirmacoes.map((a) => a.texto), ...itensParaConfirmar(analise).map(([, v]) => v)].join(' ');
  const fontes = usadas.map((m, i) => `[${i}] ${m.fonteNome || m.fonte} (${m.pais}${m.antes ? `; DE DIAS ANTERIORES, ${String(m.publicadoEm || '').slice(0, 10)}` : diaDe(m)}): ${m.titulo}. ${trechoPara(m.resumo, nosso)}`).join('\n');
  const montar = () => [
    ['titulo', analise.titulo],
    ['oQueAconteceu', analise.oQueAconteceu],
    ['porQueImporta', analise.porQueImporta],
    ...Object.entries(analise.emTrintaSegundos || {}).map(([k, v]) => [`emTrintaSegundos.${k}`, v]),
    ['emUmaFrase', analise.emUmaFrase],
    ...analise.cadeia.map((c, i) => [`cadeia[${i}]`, c.passo]),
    ['chegaEmVoce.texto', analise.chegaEmVoce?.texto],
    ...analise.afirmacoes.map((a, i) => [`afirmacoes[${i}]`, `(${a.tipo}) ${a.texto}`]),
    ...(analise.quemDisse || []).map((q, i) => [`quemDisse[${i}]`, `${q.quem}: ${q.disse}`]),
    ['contexto', analise.contexto],
    ['oQueNaoSabemos', analise.oQueNaoSabemos],
    ...partesDosNumeros(analise),
    ...partesDosLados(analise.lados ? { ...analise.comoCadaLadoVe, lados: analise.lados } : analise.comoCadaLadoVe),
    ...partesDaFicha(analise),
    ...(analise.linhaDoTempo || []).map((x, i) => [`linhaDoTempo[${i}].oQue`, `${x.oQue} {número: ${x.quando}}`]),
  ].filter(([, v]) => v);
  const partes = montar().filter(([onde]) => !onde.startsWith('linhaDoTempo')); // estas vão nos itens para confirmar
  const todoTexto = partes.map(([, v]) => v).join(' ');
  const suspeitos = numerosSuspeitos(todoTexto, fontes);
  // As listas guardam o texto em campos diferentes
  const listas = { afirmacoes: 'texto', cadeia: 'passo', quemDisse: 'disse', lados: 'comoConta' };
  return comLados(analise, () => revisar({ fontes, partes, montar, suspeitos, alvo: analise, listas, materias: usadas }));
}

// ---------- Destaque do caderno ----------

/**
 * Revisa o destaque do caderno (muda `edicao` no lugar). Antes saía sem
 * revisão nenhuma (29/11: "classificação para o Mundial de Clubes de 2029",
 * que nenhuma matéria dizia). Primeiro sem IA: ponto com número que não
 * está nas matérias sai. Depois a IA revisa o resto.
 */
export async function revisarCaderno(edicao, materias) {
  const nosso = [edicao.titulo, edicao.oQueAconteceu, edicao.contexto, edicao.porQueImporta, edicao.oQueNaoSabemos, ...(edicao.quemDisse || []).map((q) => `${q.quem} ${q.disse}`), ...(edicao.afirmacoes || []).map((a) => a.texto)].join(' ');
  const fontes = materias.map((m, i) => `[${i}] ${m.fonteNome} (${m.pais}${m.antes ? `; DE DIAS ANTERIORES, ${String(m.publicadoEm || '').slice(0, 10)}` : diaDe(m)}): ${m.titulo}. ${trechoPara(m.resumo, nosso, { comeco: 800, extra: materias.length <= 3 ? 2200 : 700 })}`).join('\n');
  const veiculos = [...new Set(materias.map((m) => String(m.fonteNome || '').split(' · ')[0]))].filter(Boolean);
  const feitos = [];
  edicao.pontos = (edicao.pontos || []).filter((p) => {
    const ok = !numerosSuspeitos(p, fontes).length;
    if (!ok) feitos.push({ onde: 'pontos', tipo: 'numero_errado', explicacao: 'número não encontrado nas matérias', antes: p, depois: '(removido)' });
    return ok;
  });
  if (edicao.numeros) edicao.numeros = edicao.numeros.filter((n) => {
    const ok = !numerosSuspeitos(`${n.valor} ${n.significado}`, fontes).length;
    if (!ok) feitos.push({ onde: 'numeros', tipo: 'numero_errado', explicacao: 'número não encontrado nas matérias', antes: `${n.valor}: ${n.significado}`, depois: '(removido)' });
    return ok;
  });
  const montar = () => [
    ['titulo', edicao.titulo],
    ['emUmaFrase', edicao.emUmaFrase],
    ['oQueAconteceu', edicao.oQueAconteceu],
    ['porQueImporta', edicao.porQueImporta],
    ...edicao.pontos.map((p, i) => [`pontos[${i}]`, p]),
    ['chegaEmVoce.texto', edicao.chegaEmVoce?.texto],
    // As partes da ficha completa (23/12)
    ...Object.entries(edicao.emTrintaSegundos || {}).map(([k, v]) => [`emTrintaSegundos.${k}`, v]),
    ['contexto', edicao.contexto],
    ['oQueNaoSabemos', edicao.oQueNaoSabemos],
    ...(edicao.oQueAcompanhar || []).map((x, i) => [`oQueAcompanhar[${i}]`, x]),
    ...(edicao.cadeia || []).map((c, i) => [`cadeia[${i}]`, c.passo]),
    ...(edicao.afirmacoes || []).map((a, i) => [`afirmacoes[${i}]`, `(${a.tipo}) ${a.texto}`]),
    ...(edicao.quemDisse || []).map((q, i) => [`quemDisse[${i}]`, `${q.quem}: ${q.disse}`]),
    ...partesDosNumeros(edicao),
    ...partesDosLados(edicao.lados ? { ...edicao.comoCadaLadoVe, lados: edicao.lados } : edicao.comoCadaLadoVe),
    ...partesDaFicha(edicao),
    ...(edicao.linhaDoTempo || []).map((x, i) => [`linhaDoTempo[${i}].oQue`, `${x.oQue} {número: ${x.quando}}`]),
  ].filter(([, v]) => v);
  const partes = montar().filter(([onde]) => !onde.startsWith('linhaDoTempo'));
  const suspeitos = numerosSuspeitos(partes.map(([, v]) => v).join(' '), fontes);
  // 02/12: com só os resumos das matérias, o revisor apagou o objetivo de uma lei e trocou
  // "a cantina não vende mais refrigerante" por "sem efeito no Brasil". Agora:
  //  - "sem fonte" só tira trecho que traz número que não está nas matérias;
  //  - "segundo X" só quando UM veículo conta o fato.
  const r = await comLados(edicao, () => revisar({
    fontes, partes, montar, suspeitos, materias, alvo: edicao, listas: { pontos: 'texto', cadeia: 'passo', afirmacoes: 'texto', quemDisse: 'disse', lados: 'comoConta' },
    manter: (p) => p.tipo !== 'sem_fonte' || numerosSuspeitos(p.trecho, fontes).length > 0,
    extra: `- As FONTES acima são o COMEÇO ou o resumo das matérias: o texto completo diz mais. Não marque "sem_fonte" só porque um detalhe não aparece no resumo.
- Este fato foi contado por ${veiculos.length} veículo(s): ${veiculos.join(', ')}. ${veiculos.length > 1 ? 'Como mais de um veículo conta, NÃO exija "segundo X" para o fato principal.' : 'Só um veículo conta: o fato principal precisa de "segundo X".'}
- Lei, decisão ou regra brasileira que muda a vida de estudantes TEM efeito direto no Brasil: não marque "brasil_forcado" nesses casos.`,
  }));
  return { conferidas: r.conferidas + feitos.length, corrigidas: r.corrigidas + feitos.length, itens: [...feitos, ...r.itens].slice(0, 12), em: r.em };
}

// ---------- Tema ----------

/**
 * Revisa a aula do tema. Primeiro sem IA: números e datas da aula que não
 * estão nos artigos saem; depois a IA revisa as partes curtas e mais
 * arriscadas (curiosidades, mitos, ligação com o Brasil, vertentes).
 */
export async function revisarTema(aula, textoDasFontes) {
  const feitos = [];
  // 1. Números da caixa de números e datas da linha do tempo
  aula.numeros = (aula.numeros || []).filter((n) => {
    const ok = !numerosSuspeitos(n.valor, textoDasFontes).length;
    if (!ok) feitos.push({ onde: 'numeros', tipo: 'numero_errado', explicacao: 'número não encontrado nas fontes', antes: `${n.valor}: ${n.significado}`, depois: '(removido)' });
    return ok;
  });
  aula.linhaDoTempo = (aula.linhaDoTempo || []).filter((l) => {
    const anos = String(l.quando).match(/\b\d{3,4}\b/g) || [];
    const ok = anos.every((a) => textoDasFontes.includes(a));
    if (!ok) feitos.push({ onde: 'linhaDoTempo', tipo: 'numero_errado', explicacao: 'data não encontrada nas fontes', antes: `${l.quando}: ${l.oQue}`, depois: '(removido)' });
    return ok;
  });
  aula.voceSabia = (aula.voceSabia || []).filter((v) => {
    const ok = !numerosSuspeitos(v, textoDasFontes).length;
    if (!ok) feitos.push({ onde: 'voceSabia', tipo: 'numero_errado', explicacao: 'número da curiosidade não está nas fontes', antes: v, depois: '(removido)' });
    return ok;
  });

  // 2. A IA revisa o resto (com trechos das fontes que tocam nos mesmos assuntos)
  const partes = [
    ['emUmaFrase', aula.emUmaFrase],
    ['exemplo', aula.exemplo],
    ...(aula.mitos || []).map((m, i) => [`mitos[${i}].verdade`, m.verdade]),
    ...(aula.cadeia || []).map((c, i) => [`cadeia[${i}]`, c.passo]),
    ['chegaEmVoce.texto', aula.chegaEmVoce?.texto],
    // Cada campo da vertente com o seu endereço: a correção cai só no campo certo
    ...(aula.vertentes || []).flatMap((v, i) => [[`vertentes[${i}].nome`, v.nome], [`vertentes[${i}].pensa`, v.pensa], [`vertentes[${i}].quemDefende`, v.quemDefende]]),
  ].filter(([, v]) => v);
  const fontes = trechosLigados(partes.map(([, v]) => v).join(' '), textoDasFontes, 7000);
  const r = await revisar({
    fontes, partes, suspeitos: [], alvo: aula,
    listas: { mitos: 'verdade', cadeia: 'passo', vertentes: 'pensa' },
    ignorar: ['sem_fonte'], // só recebe trechos das fontes: 'sem fonte' aqui é quase sempre engano (26/11)
    extra: '- Nas vertentes, confira também se o nome, o que pensa e quem defende são da MESMA visão.\n- As FONTES acima são só TRECHOS dos artigos: se você não achar algo nelas, NÃO marque "sem_fonte" (pode estar em outro trecho). Marque só contradição clara, exagero, implausível ou Brasil forçado.',
  });
  return { conferidas: r.conferidas + feitos.length, corrigidas: r.corrigidas + feitos.length, itens: [...feitos, ...r.itens].slice(0, 12), em: r.em };
}

/** Os parágrafos das fontes que mais tocam nas palavras do texto (para caber no limite da IA). */
function trechosLigados(texto, fontes, limite) {
  const palavras = new Set((texto.toLowerCase().match(/[a-zà-ú0-9]{5,}/g) || []));
  const paragrafos = fontes.split(/\n+/).filter((p) => p.trim().length > 40);
  const pontuados = paragrafos.map((p) => ({ p, n: (p.toLowerCase().match(/[a-zà-ú0-9]{5,}/g) || []).filter((w) => palavras.has(w)).length }));
  pontuados.sort((a, b) => b.n - a.n);
  let saida = '';
  for (const { p } of pontuados) {
    if (saida.length + p.length > limite) break;
    saida += `${p.trim()}\n`;
  }
  return saida;
}

// ---------- Tema: conferência FORA da Wikipedia ----------

/**
 * Confere os dados da aula (que vêm da Wikipedia) em fontes de referência
 * de fora: sites oficiais, centros de análise, ONU, Factbook, jornais.
 * Cada dado ganha um carimbo:
 *   confirmado  outra fonte diz o mesmo (guarda qual fonte);
 *   divergente  outra fonte diz diferente (guarda o que ela diz; a aula
 *               mostra as duas versões, sem apagar nada);
 *   sem_mencao  as outras fontes não falam disso.
 */
export async function conferirFora(aula, externas) {
  // Os dados conferidos: números, datas, fatos rápidos, curiosidades e mitos
  const dados = [
    ...(aula.numeros || []).map((n, i) => [`numeros[${i}]`, `${n.valor}: ${n.significado}`]),
    ...(aula.linhaDoTempo || []).map((l, i) => [`linhaDoTempo[${i}]`, `${l.quando}: ${l.oQue}`]),
    ...(aula.fatosRapidos || []).map((f, i) => [`fatosRapidos[${i}]`, `${f.rotulo}: ${f.valor}`]),
    ...(aula.voceSabia || []).map((v, i) => [`voceSabia[${i}]`, v]),
    ...(aula.mitos || []).map((m, i) => [`mitos[${i}]`, `${m.verdade}`]),
  ];
  if (!dados.length) return { confirmados: 0, divergentes: 0, semMencao: 0, fontes: [] };

  // Só os parágrafos das fontes que tocam nos mesmos assuntos (cabe no limite da IA)
  const porFonte = Math.floor(6500 / externas.length);
  const texto = externas.map((f, i) => `[F${i}] ${f.nome}:\n${trechosLigados(dados.map(([, d]) => d).join(' '), f.texto, porFonte)}`).join('\n\n');

  const { resposta } = await perguntarIA({
    sistema: 'Você é um checador de fatos rigoroso e justo. Responda apenas com JSON válido.',
    usuario: `Os DADOS abaixo vêm da Wikipedia. Confira cada um nas FONTES DE FORA da Wikipedia.

FONTES DE FORA:
${texto}

DADOS (cada um com seu endereço):
${dados.map(([onde, d]) => `[${onde}] ${d}`).join('\n')}

Para CADA dado, diga:
- "confirmado": alguma fonte de fora diz o mesmo (pode ser com outras palavras; números arredondados contam);
- "divergente": alguma fonte de fora diz algo DIFERENTE (outro número, outra data, outro fato);
- "sem_mencao": as fontes de fora não falam disso.
JSON: {"dados": [{"onde": "<endereço>", "status": "<confirmado | divergente | sem_mencao>", "fonte": "<F0, F1... a fonte que confirma ou diverge; vazio se sem_mencao>", "diz": "<se divergente: o que a fonte de fora diz, em 1 frase curta; senão vazio>"}]}
Seja rigoroso: só marque "confirmado" se a fonte de fora realmente disser aquilo.`,
    maxTokens: 4500,
    validar: (r) => { if (!Array.isArray(r.dados)) throw new Error('conferência sem "dados"'); },
  });

  const conta = { confirmado: 0, divergente: 0, sem_mencao: 0 };
  const divergencias = [];
  for (const d of resposta.dados) {
    const m = String(d.onde || '').match(/^(\w+)\[(\d+)\]$/);
    if (!m || !['confirmado', 'divergente', 'sem_mencao'].includes(d.status)) continue;
    const [campo, i] = [m[1], Number(m[2])];
    if (aula[campo]?.[i] == null) continue;
    conta[d.status] += 1;
    const fonte = externas[Number(String(d.fonte || '').replace(/\D/g, ''))];
    const marca = { status: d.status, fonte: fonte?.nome || '', link: fonte?.url || '', diz: d.status === 'divergente' ? String(d.diz || '') : '' };
    // "Você sabia?" é uma lista de textos: a marca fica numa lista ao lado
    if (typeof aula[campo][i] === 'string') ((aula[`${campo}Checagem`] ||= [])[i] = marca);
    else aula[campo][i].checagem = marca;
    if (d.status === 'divergente') divergencias.push({ onde: d.onde, dado: dados.find(([o]) => o === d.onde)?.[1] || '', ...marca });
  }
  return {
    confirmados: conta.confirmado,
    divergentes: conta.divergente,
    semMencao: conta.sem_mencao,
    total: dados.length,
    fontes: externas.map((f) => ({ nome: f.nome, link: f.url })),
    divergencias: divergencias.slice(0, 8),
  };
}
