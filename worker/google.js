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

export default {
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
      if (pedido.method === 'GET' && pathname === '/') return responder({ robo: 'onda', google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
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
