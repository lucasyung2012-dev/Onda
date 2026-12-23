// =============================================================
// Pergunte ao Onda — o "porteiro" (Cloudflare Worker, plano gratuito).
//
// O app manda: { tipo: 'analise' | 'caderno' | 'tema', data: 'AAAA-MM-DD',
// pergunta, historico: [{ quem: 'eu' | 'onda', texto }] }.
// O porteiro:
//   1. só aceita pedidos do site do Onda (Origin);
//   2. busca ELE MESMO o texto do dia no repositório público (o app não
//      manda o contexto: ninguém consegue usar o porteiro para outra coisa);
//   3. limita: 10 perguntas por dia por aparelho (IP) e 300 no total
//      (se houver o KV "LIMITES"; sem ele, só o limite do Groq);
//   4. pergunta ao Groq (modelo menor), com a regra "responda só com o
//      texto do Onda; se não estiver lá, diga que não sabe";
//   5. devolve { resposta, fontes }.
//
// A chave do Groq fica só aqui, como "secret" do Worker (GROQ_API_KEY).
// Passo a passo para colocar no ar: worker/LEIA-ME.md
// =============================================================

const ORIGENS = ['https://lucasyung2012-dev.github.io', 'http://127.0.0.1:8099', 'http://localhost:8099'];
const REPO = 'https://raw.githubusercontent.com/lucasyung2012-dev/Onda/main/data';
const PASTAS = { analise: 'analises', caderno: 'cadernos', tema: 'temas' };
const LIMITE_APARELHO = 10;
const LIMITE_TOTAL = 300;

const cabecalhos = (origem) => ({
  'Access-Control-Allow-Origin': origem,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
  Vary: 'Origin',
});
const responder = (origem, corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: cabecalhos(origem) });

/** O texto do dia, enxuto, com a lista de fontes. */
function contexto(tipo, v) {
  if (tipo === 'analise') {
    const d = v.destaque;
    const lados = (d.comoCadaLadoVe?.lados || []).map((l) => `- ${l.lado}: ${l.comoConta}`).join('\n');
    return {
      titulo: d.titulo,
      texto: [`Título: ${d.titulo}`, `Em uma frase: ${d.emUmaFrase}`, `O que aconteceu: ${d.oQueAconteceu}`, `Por que importa: ${d.porQueImporta}`,
        `Como chega no Brasil: ${d.chegaEmVoce?.texto || ''}`, lados && `Como cada lado conta:\n${lados}`,
        d.oQueNaoSabemos && `O que ainda não sabemos: ${d.oQueNaoSabemos}`, (d.quemDisse || []).length && `Quem disse: ${d.quemDisse.map((q) => `${q.quem}: ${q.disse}`).join(' | ')}`]
        .filter(Boolean).join('\n'),
      fontes: (d.fontesUsadas || []).map((f) => f.fonte),
    };
  }
  if (tipo === 'caderno') {
    return {
      titulo: v.titulo,
      texto: [`Caderno: ${v.nomeCaderno}`, `Título: ${v.titulo}`, `Em uma frase: ${v.emUmaFrase}`, `O que aconteceu: ${v.oQueAconteceu}`, `Por que importa: ${v.porQueImporta || ''}`, `Para você: ${v.chegaEmVoce?.texto || ''}`,
        v.contexto && `Contexto: ${v.contexto}`, (v.comoCadaLadoVe?.lados || []).length && `Como cada lado conta: ${v.comoCadaLadoVe.lados.map((l) => `${l.lado}: ${l.comoConta}`).join(' | ')}`,
        (v.numeros || []).length && `Números: ${v.numeros.map((n) => `${n.valor}: ${n.significado}`).join(' | ')}`, v.oQueNaoSabemos && `O que ainda não sabemos: ${v.oQueNaoSabemos}`, (v.quemDisse || []).length && `Quem disse: ${v.quemDisse.map((q) => `${q.quem}: ${q.disse}`).join(' | ')}`].filter(Boolean).join('\n'),
      fontes: (v.fontesUsadas || []).map((f) => f.fonte),
    };
  }
  return {
    titulo: v.titulo,
    texto: [`Tema: ${v.titulo}`, `Pergunta: ${v.pergunta}`, `Em uma frase: ${v.emUmaFrase}`, `História: ${String(v.historia || '').slice(0, 2500)}`,
      `Como funciona: ${String(v.comoFunciona || '').slice(0, 2000)}`, `Formas de ver: ${(v.vertentes || []).map((x) => `${x.nome}: ${x.pensa}`).join(' | ')}`,
      `Como chega em você: ${v.chegaEmVoce?.texto || ''}`].join('\n'),
    fontes: (v.fontes || []).map((f) => f.titulo || f.nome || '').filter(Boolean).slice(0, 6),
  };
}

/** Conta um pedido no KV (se existir). Devolve true se ainda pode. */
async function dentroDoLimite(env, ip, dia) {
  if (!env.LIMITES) return true;
  const chaveIp = `ip:${dia}:${ip}`; const chaveTotal = `total:${dia}`;
  const [nIp, nTotal] = await Promise.all([env.LIMITES.get(chaveIp), env.LIMITES.get(chaveTotal)]);
  if (Number(nIp) >= LIMITE_APARELHO || Number(nTotal) >= LIMITE_TOTAL) return false;
  await Promise.all([
    env.LIMITES.put(chaveIp, String(Number(nIp || 0) + 1), { expirationTtl: 172800 }),
    env.LIMITES.put(chaveTotal, String(Number(nTotal || 0) + 1), { expirationTtl: 172800 }),
  ]);
  return true;
}

export default {
  async fetch(pedido, env) {
    const origem = pedido.headers.get('Origin') || '';
    if (!ORIGENS.includes(origem)) return new Response('Só o app do Onda pode usar.', { status: 403 });
    if (pedido.method === 'OPTIONS') return new Response(null, { headers: cabecalhos(origem) });
    if (pedido.method !== 'POST') return responder(origem, { erro: 'Use POST.' }, 405);

    let corpo;
    try { corpo = await pedido.json(); } catch { return responder(origem, { erro: 'Pedido inválido.' }, 400); }
    const { tipo, data } = corpo;
    const pergunta = String(corpo.pergunta || '').trim().slice(0, 300);
    if (!PASTAS[tipo] || !/^\d{4}-\d{2}-\d{2}$/.test(String(data)) || pergunta.length < 3) return responder(origem, { erro: 'Pedido inválido.' }, 400);

    const dia = new Date().toISOString().slice(0, 10);
    const ip = pedido.headers.get('CF-Connecting-IP') || 'sem-ip';
    if (!(await dentroDoLimite(env, ip, dia))) return responder(origem, { erro: 'Você já fez as 10 perguntas de hoje. Amanhã tem mais!' }, 429);

    // O texto do dia vem do repositório público, nunca do app
    const r = await fetch(`${REPO}/${PASTAS[tipo]}/${data}.json`, { cf: { cacheTtl: 300 } });
    if (!r.ok) return responder(origem, { erro: 'Não achei o texto desse dia.' }, 404);
    const arq = await r.json();
    const v = arq.versoes?.at(-1) || arq;
    if (v.status !== 'ok') return responder(origem, { erro: 'Esse dia ainda não tem texto.' }, 404);
    const ctx = contexto(tipo, v);

    const historico = (Array.isArray(corpo.historico) ? corpo.historico : []).slice(-4)
      .map((m) => ({ role: m.quem === 'eu' ? 'user' : 'assistant', content: String(m.texto || '').slice(0, 600) }));
    const sistema = `Você é o Onda, um jornal que explica o mundo para um estudante brasileiro de uns 13 anos.
Responda SÓ com base no TEXTO DO ONDA abaixo. Se a resposta não estiver nele, diga com simplicidade que as matérias de hoje não dizem isso; nunca invente fato, número, data ou citação.
Quando um fato vier de um jornal só, diga "segundo o jornal X". Não dê opinião sobre quem tem razão: mostre como cada lado vê.
Português do Brasil, frases curtas, até 120 palavras. Responda em JSON: {"resposta": "<texto>", "fontes": ["<nomes de veículos da lista de fontes que sustentam a resposta>"]}

TEXTO DO ONDA:
${ctx.texto.slice(0, 7000)}

FONTES: ${ctx.fontes.join(', ')}`;

    const ia = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b', temperature: 0.2, max_tokens: 900, reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: sistema }, ...historico, { role: 'user', content: pergunta }],
      }),
    });
    if (ia.status === 429) return responder(origem, { erro: 'Muita gente perguntando agora. Tente daqui a um minuto.' }, 429);
    if (!ia.ok) return responder(origem, { erro: 'A IA não respondeu. Tente de novo.' }, 502);
    try {
      const json = JSON.parse((await ia.json()).choices[0].message.content);
      const fontes = (Array.isArray(json.fontes) ? json.fontes : []).filter((f) => ctx.fontes.includes(f)).slice(0, 4);
      return responder(origem, { resposta: String(json.resposta || '').slice(0, 1500), fontes });
    } catch {
      return responder(origem, { erro: 'A resposta veio estranha. Tente de novo.' }, 502);
    }
  },
};
