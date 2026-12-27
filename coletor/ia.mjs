// =============================================================
// ia.mjs — Conversa com uma IA gratuita.
//
// O Onda não depende de um único serviço: tenta o primeiro da lista
// e, se ele falhar (fora do ar, limite do dia, chave ausente), tenta
// o próximo. Todos usam o mesmo "formato OpenAI" de conversa.
//
// As chaves ficam nos "Secrets" do GitHub (Settings → Secrets and
// variables → Actions), nunca no código:
//   GROQ_API_KEY        → Groq (principal)
//   OPENROUTER_API_KEY  → OpenRouter (reserva)
// Sem nenhuma chave, a análise simplesmente não roda e o app avisa.
// =============================================================

const PROVEDORES = [
  {
    nome: 'Groq',
    chave: () => process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
    modelo: process.env.GROQ_MODELO || 'openai/gpt-oss-120b',
    extras: { reasoning_effort: 'medium' }, // os modelos gpt-oss "pensam" antes de responder
  },
  {
    nome: 'OpenRouter',
    chave: () => process.env.OPENROUTER_API_KEY,
    url: 'https://openrouter.ai/api/v1/chat/completions',
    modelo: process.env.OPENROUTER_MODELO || 'openrouter/free', // escolhe um modelo gratuito disponível
    extras: {},
  },
];

const MENOR = 'openai/gpt-oss-20b';
const MAIOR = 'openai/gpt-oss-120b';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Há pelo menos uma chave configurada? */
export function temIA() {
  return PROVEDORES.some((p) => p.chave());
}

/** Faz um pedido a um provedor. Devolve o texto da resposta. */
async function pedir(provedor, mensagens, maxTokens, modeloGroq, pensarMenos, jsonLivre = false) {
  const corpo = {
    model: (provedor.nome === 'Groq' && modeloGroq) || provedor.modelo,
    messages: mensagens,
    temperature: 0.3,              // respostas mais estáveis, menos "criativas"
    max_completion_tokens: maxTokens,
    // Pede a resposta em JSON. No "jsonLivre" o serviço não confere: quem confere é o lerJson
    ...(jsonLivre ? {} : { response_format: { type: 'json_object' } }),
    ...provedor.extras,
    ...(pensarMenos && provedor.extras.reasoning_effort ? { reasoning_effort: 'low' } : {}),
  };
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const resposta = await fetch(provedor.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provedor.chave()}`,
        'Content-Type': 'application/json',
        'X-OpenRouter-Title': 'Onda',
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(120000),
    });
    if (resposta.status === 429) {
      // Limite por minuto: espera o tempo que o serviço pedir (ou 60 s) e tenta de novo.
      const segundos = Number(resposta.headers.get('retry-after')) || 60;
      // Acabou a cota do DIA do modelo maior? O menor tem cota própria: melhor sair com ele do que não sair
      if (segundos > 120 && provedor.nome === 'Groq' && corpo.model !== MENOR && /per day|TPD/i.test(await resposta.text())) {
        console.log('  Groq: cota do dia do modelo maior no fim; usando o menor.');
        corpo.model = MENOR;
        tentativa--; // a troca não conta como tentativa (só acontece uma vez)
        continue;
      }
      console.log(`  ${provedor.nome}: limite por minuto, esperando ${segundos} s…`);
      await esperar(Math.min(segundos, 120) * 1000);
      continue;
    }
    if (!resposta.ok) throw new Error(`${provedor.nome} respondeu HTTP ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
    const dados = await resposta.json();
    const texto = dados.choices?.[0]?.message?.content;
    if (!texto) throw new Error(`${provedor.nome} devolveu uma resposta vazia`);
    // Cortada no meio: o JSON pode até fechar, mas falta o fim (25/12: lista de fatos sem números nem datas)
    if (dados.choices[0].finish_reason === 'length') throw new Error(`${provedor.nome}: resposta cortada (max completion tokens)`);
    return { texto, modelo: dados.model || corpo.model };
  }
  throw new Error(`${provedor.nome}: limite de uso atingido`);
}

/** Tira o JSON de dentro da resposta (alguns modelos cercam com ```json). */
function lerJson(texto) {
  const limpo = texto.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const inicio = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  return JSON.parse(limpo.slice(inicio, fim + 1));
}

/**
 * Pergunta à IA e devolve { resposta (objeto JSON), provedor, modelo }.
 * `validar` é uma função que lança erro se a resposta não servir;
 * nesse caso tentamos de novo (uma vez) e depois o próximo provedor.
 * `modeloGroq` troca o modelo do Groq só neste pedido.
 */
export async function perguntarIA({ sistema, usuario, maxTokens = 4000, validar = () => {}, modeloGroq = '', pensarPouco = false }) {
  const erros = [];
  for (const provedor of PROVEDORES) {
    if (!provedor.chave()) continue;
    let limite = maxTokens;
    let pensarMenos = pensarPouco; // a resposta não coube? A 2ª tentativa gasta menos com o raciocínio (24/12: ficou sem áudio)
    let recusou = 0; // vezes em que o serviço recusou o JSON do próprio modelo
    let modelo2 = modeloGroq;
    for (let tentativa = 1; tentativa <= (recusou ? 3 : 2); tentativa++) {
      try {
        const { texto, modelo } = await pedir(provedor, [
          { role: 'system', content: sistema },
          { role: 'user', content: usuario },
        ], limite, modelo2, pensarMenos, recusou > 0);
        const resposta = lerJson(texto);
        validar(resposta);
        return { resposta, provedor: provedor.nome, modelo };
      } catch (erro) {
        // Pedido maior que o limite por minuto: pede uma resposta menor (teste de 25/12: a geopolítica inteira caiu por isso)
        const [, cabe, pediu] = erro.message.match(/Limit (\d+), Requested (\d+)/) || [];
        if (/HTTP 413/.test(erro.message) && Number(pediu) > Number(cabe)) { limite = Math.max(2500, Math.min(limite, Number(cabe) - Math.ceil((sistema.length + usuario.length) / 3.6) - 200)); pensarMenos = true; if (tentativa === 1) await esperar(61000); }
        if (/max completion tokens|json_validate_failed|resposta vazia|JSON/i.test(erro.message)) pensarMenos = true;
        // O Destaque de 27/12 saiu sem revisão: o serviço recusou o JSON duas vezes seguidas.
        // Agora a 2ª vez vai sem essa conferência, e a 3ª com o outro modelo
        if (/json_validate_failed/.test(erro.message)) recusou++;
        if (recusou && tentativa === 2 && provedor.nome === 'Groq') modelo2 = (modelo2 || provedor.modelo) === MENOR ? MAIOR : MENOR;
        console.log(`  ${provedor.nome} (tentativa ${tentativa}): ${erro.message}`);
        erros.push(`${provedor.nome}: ${erro.message}`);
      }
    }
  }
  throw new Error(erros.length ? erros.join(' | ') : 'nenhuma chave de IA configurada');
}
