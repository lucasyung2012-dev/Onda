// =============================================================
// Login do Google que dura, para o Onda (Cloudflare Worker, plano gratuito).
// Igual ao robô do Coliseu das IAs, só que com as chaves e o endereço do Onda.
//
// Faz UMA coisa que o app, sozinho no aparelho, não consegue: renovar o login.
// Troca o código da volta do login e renova o acesso ao Google Drive, que vence em cerca de 1 hora.
//
// - A chave secreta do Google fica só aqui (GOOGLE_CLIENT_SECRET). Ela nunca sai daqui.
// - Os seus dados não passam por aqui: o app fala direto com o Drive.
// - A renovação fica em cada aparelho. Este programa não guarda nada (não tem banco).
//
// Também é o DESPERTADOR do robô da manhã: o relógio do GitHub atrasa horas (22/12: começou às 12h35).
// Nos horários marcados em Settings → Triggers → Cron, ele aperta o "Run workflow" do GitHub, só se
// a edição de hoje ainda não saiu. Precisa do secret GITHUB_TOKEN (só do Onda, só Actions).
//
// Precisa de: variável GOOGLE_CLIENT_ID (texto) e secret GOOGLE_CLIENT_SECRET.
// Passo a passo: docs/GOOGLE-DRIVE.md
// =============================================================

/** Sites que podem chamar o robô (o navegador manda a origem em cada pedido). */
const ORIGENS = ['https://lucasyung2012-dev.github.io'];
/**
 * Endereços exatos de volta do login. A origem sozinha não basta: o github.io também tem outros apps
 * (o ROUTIG e o Coliseu moram na mesma origem). Precisam estar iguais em "URIs de redirecionamento autorizados" no Google Cloud.
 */
const VOLTAS = ['https://lucasyung2012-dev.github.io/Onda/'];
/** Tamanho máximo de um pedido (um pedido certo tem bem menos que isto). */
const MAX_PEDIDO = 8_000;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

class Recusa extends Error {
  constructor(status, codigo) {
    super(codigo);
    this.status = status;
  }
}

/** Confere um texto do pedido: precisa ser texto, do tamanho certo e só com os caracteres esperados. */
function campo(v, formato) {
  if (typeof v !== 'string' || !formato.test(v)) throw new Recusa(400, 'pedido');
  return v;
}

// Código da volta e renovação do Google: letras, números e / . _ - (ex.: "4/0Ab..." e "1//0g...").
const CODIGO = /^[\w./-]{10,1024}$/;
const RENOVACAO = /^[\w./-]{10,1024}$/;
// A prova do PKCE (RFC 7636): de 43 a 128 caracteres.
const PROVA = /^[\w.~-]{43,128}$/;

async function google(env, campos) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Recusa(503, 'sem-google');
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: String(env.GOOGLE_CLIENT_ID).trim(), client_secret: String(env.GOOGLE_CLIENT_SECRET).trim(), ...campos }).toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok && typeof j.access_token === 'string' && j.access_token) {
    // Só o que o app usa. Nada da chave secreta volta.
    return {
      access: j.access_token,
      dura: Number(j.expires_in) > 0 ? Number(j.expires_in) : 3600,
      renovar: typeof j.refresh_token === 'string' ? j.refresh_token : '',
      escopo: typeof j.scope === 'string' ? j.scope : '',
    };
  }
  // invalid_grant = você tirou o acesso, ou a renovação venceu: o app pede para entrar de novo.
  if (j.error === 'invalid_grant') throw new Recusa(401, 'entrar-de-novo');
  console.log(`Google recusou: ${r.status} ${typeof j.error === 'string' ? j.error : ''}`);
  throw new Recusa(502, 'google');
}

const ROTAS = {
  '/google/entrar': (env, c) => {
    if (typeof c.volta !== 'string' || !VOLTAS.includes(c.volta)) throw new Recusa(400, 'volta');
    return google(env, { grant_type: 'authorization_code', code: campo(c.codigo, CODIGO), code_verifier: campo(c.prova, PROVA), redirect_uri: c.volta });
  },
  '/google/renovar': (env, c) => google(env, { grant_type: 'refresh_token', refresh_token: campo(c.renovar, RENOVACAO) }),
};

const REPO = 'https://api.github.com/repos/lucasyung2012-dev/Onda';

/** Chama o robô da manhã, se a edição de hoje ainda não saiu e nenhuma rodada está aberta. */
async function acordar(env) {
  if (!env.GITHUB_TOKEN) { console.log('Despertador: falta o GITHUB_TOKEN.'); return 'sem-chave'; }
  const github = (caminho, extra = {}) => fetch(REPO + caminho, {
    ...extra,
    headers: { Authorization: `Bearer ${String(env.GITHUB_TOKEN).trim()}`, Accept: 'application/vnd.github+json', 'User-Agent': 'onda-robo', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Só segue com um "não existe" claro: se o GitHub falhar, a próxima tentativa resolve.
  const saiu = await github(`/contents/data/analises/${hoje}.json?ref=main`);
  if (saiu.ok) return 'ja-saiu';
  if (saiu.status !== 404) throw new Error(`GitHub (edição): ${saiu.status}`);
  const rodadas = await github('/actions/workflows/analisar.yml/runs?per_page=10');
  if (!rodadas.ok) throw new Error(`GitHub (rodadas): ${rodadas.status}`);
  if ((await rodadas.json()).workflow_runs.some((r) => r.status !== 'completed')) return 'ja-rodando';
  const r = await github('/actions/workflows/analisar.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { parte: 'tudo' } }) });
  if (!r.ok) throw new Error(`GitHub (chamar): ${r.status}`);
  return 'chamado';
}

export default {
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(acordar(env).then((r) => console.log(`Despertador: ${r}`)));
  },
  async fetch(pedido, env) {
    const origem = pedido.headers.get('Origin') ?? '';
    const permitido = ORIGENS.includes(origem);
    const cabecalhos = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
      ...(permitido
        ? { 'Access-Control-Allow-Origin': origem, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }
        : {}),
    };
    const responder = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: cabecalhos });
    try {
      if (pedido.method === 'OPTIONS') return new Response(null, { status: permitido ? 204 : 403, headers: cabecalhos });
      const { pathname } = new URL(pedido.url);
      // Abrir o endereço no navegador mostra se está tudo ligado (sem mostrar nenhum segredo).
      if (pedido.method === 'GET' && pathname === '/') return responder({ robo: 'onda', google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), despertador: !!env.GITHUB_TOKEN });
      const rota = Object.hasOwn(ROTAS, pathname) ? ROTAS[pathname] : null;
      if (!rota || pedido.method !== 'POST') throw new Recusa(404, 'nao-existe');
      if (!permitido) throw new Recusa(403, 'origem');
      if (Number(pedido.headers.get('Content-Length') ?? 0) > MAX_PEDIDO) throw new Recusa(413, 'grande');
      const cru = await pedido.text();
      if (cru.length > MAX_PEDIDO) throw new Recusa(413, 'grande');
      let corpo;
      try {
        corpo = JSON.parse(cru);
      } catch {
        throw new Recusa(400, 'pedido');
      }
      if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) throw new Recusa(400, 'pedido');
      return responder(await rota(env, corpo));
    } catch (e) {
      if (e instanceof Recusa) return responder({ erro: e.message }, e.status);
      console.log(`Erro: ${e?.message}`);
      return responder({ erro: 'interno' }, 500);
    }
  },
};
