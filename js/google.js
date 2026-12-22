// =============================================================
// google.js — Guarda os SEUS dados (o arquivo onda.json) no seu
// Google Drive, para aparecerem iguais no celular e no iPad.
//
// É o mesmo jeito do Coliseu das IAs (login do Google sem servidor):
//   1. O botão "Entrar com Google" abre uma janelinha do Google.
//   2. Você autoriza o Onda. Ele só enxerga uma pasta escondida dele
//      no seu Drive (escopo drive.appdata), nunca os outros arquivos.
//   3. O Google devolve um "token" que vale cerca de 1 hora e fica SÓ
//      neste aparelho. Vencido, o app mostra "Toque para reconectar".
//      Enquanto isso, tudo continua salvo no aparelho.
//
// COM O RENOVADOR (ROBO_URL, worker/google.js na Cloudflare), o login dura:
// o app sai para a página do Google e volta com um código; o renovador, que
// guarda a chave secreta, troca o código por um acesso e uma "renovação". Ela
// fica neste aparelho, e o app pede um acesso novo sozinho quando vence.
// Os seus dados nunca passam pelo renovador.
//
// O ID do cliente abaixo NÃO é secreto. A chave secreta do cliente nunca
// entra aqui: ela é só do robô e mora nos Secrets do GitHub.
// Passo a passo para criar tudo: docs/GOOGLE-DRIVE.md
//
// O robô (coletor/fila.mjs) importa GOOGLE_CLIENT_ID daqui, por isso nada
// de navegador (window, document) pode rodar logo ao carregar o arquivo.
// =============================================================

/** Vazio = o Drive ainda não foi ligado, e o Onda continua no Dropbox. */
export const GOOGLE_CLIENT_ID = '219111069105-vt5r3naq1faej4l4mhe7m65l6ptu4idb.apps.googleusercontent.com';

/** Endereço do renovador na Cloudflare, sem barra no fim (não é segredo). Vazio = reconectar com um toque. */
export const ROBO_URL = 'https://onda-robo.lucasyung2012.workers.dev';

const ESCOPO = 'https://www.googleapis.com/auth/drive.appdata';
const SCRIPT = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const ARQUIVO = 'onda.json';
const CHAVE_CONTA = 'onda-google';       // { nome, email }: este aparelho usa o Drive
const CHAVE_TOKEN = 'onda-google-token'; // { valor, ate }
const CHAVE_RENOVACAO = 'onda-google-renovar'; // só com o renovador
const CHAVE_IDA = 'onda-google-ida';     // { estado, prova }: login em andamento

/** O acesso venceu: só um toque seu renova (o navegador bloqueia janelas que abrem sozinhas). */
export class PrecisaReconectar extends Error { constructor() { super('toque para reconectar'); this.name = 'PrecisaReconectar'; } }

const lerLocal = (chave) => { try { return JSON.parse(localStorage.getItem(chave)); } catch { return null; } };
const gravarLocal = (chave, valor) => { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento */ } };
const apagarLocal = (chave) => { try { localStorage.removeItem(chave); } catch { /* sem armazenamento */ } };

export const configurado = () => Boolean(GOOGLE_CLIENT_ID);
export const conectado = () => configurado() && Boolean(lerLocal(CHAVE_CONTA));

// ---------- Login ----------

const oauth2 = () => window.google?.accounts?.oauth2 || null;

let carregando = null;
/**
 * Carrega o script do Google. Chamado antes do toque, quando o botão aparece:
 * assim a janelinha abre na hora e o navegador não bloqueia.
 */
export function preparar() {
  if (!configurado() || ROBO_URL || oauth2()) return Promise.resolve(); // com o renovador, não há janelinha
  carregando ||= new Promise((ok, falhou) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (oauth2() ? ok() : falhou(new Error('Não deu para abrir o Google.')));
    s.onerror = () => falhou(new Error('Não deu para abrir o Google. Confira a internet.'));
    document.head.appendChild(s);
  }).catch((erro) => { carregando = null; throw erro; });
  return carregando;
}

function abrirJanela() {
  return new Promise((ok, falhou) => {
    const g = oauth2();
    const cliente = g.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: ESCOPO,
      callback: (r) => {
        if (!r.access_token) { falhou(new Error('A entrada no Google foi cancelada.')); return; }
        // Na tela do Google dá para desmarcar a permissão; sem ela não há onde salvar.
        if (!g.hasGrantedAllScopes(r, ESCOPO)) { falhou(new Error('Faltou aceitar a permissão do Drive. Tente de novo.')); return; }
        gravarLocal(CHAVE_TOKEN, { valor: r.access_token, ate: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
        idDoArquivo = null; // pode ser outra conta
        ok();
      },
      error_callback: (e) => falhou(new Error(e?.type === 'popup_failed_to_open'
        ? 'O navegador não abriu a janela do Google. Toque de novo.'
        : 'A entrada no Google foi cancelada.')),
    });
    // prompt '' = o Google só pergunta o que precisar
    const email = lerLocal(CHAVE_CONTA)?.email;
    cliente.requestAccessToken(email ? { prompt: '', login_hint: email } : { prompt: '' });
  });
}

/** Pede acesso ao Google. Chame direto do toque, sem nada demorado antes. */
export const pedirAcesso = () => (oauth2() ? abrirJanela() : preparar().then(abrirJanela));

// ---------- Login que dura (com o renovador) ----------

/** Com o renovador, o login sai do app e volta (em vez da janelinha). */
export const loginSaiDoApp = () => Boolean(ROBO_URL);
const voltaDoLogin = () => new URL('./', location.origin + location.pathname).href;
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sorteio = (n) => base64url(crypto.getRandomValues(new Uint8Array(n)));

/** Leva você à página do Google (código + PKCE, com acesso que se renova). */
export async function irParaLogin() {
  const estado = `google-${sorteio(16)}`;
  const prova = sorteio(48);
  const desafio = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prova))));
  gravarLocal(CHAVE_IDA, { estado, prova });
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, response_type: 'code', scope: ESCOPO, redirect_uri: voltaDoLogin(), state: estado,
    code_challenge: desafio, code_challenge_method: 'S256',
    access_type: 'offline', prompt: 'consent', // sem o "consent", o Google só manda a renovação na primeira vez
  });
  const email = lerLocal(CHAVE_CONTA)?.email;
  if (email) params.set('login_hint', email);
  location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Fala com o renovador e guarda o acesso novo. */
async function pedirAoRobo(caminho, corpo) {
  const r = await fetch(`${ROBO_URL}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (r.status === 401) { apagarLocal(CHAVE_RENOVACAO); throw new PrecisaReconectar(); }
  if (!r.ok) throw new Error(`o renovador do Google respondeu ${r.status}`);
  const j = await r.json();
  if (!j.escopo.split(' ').includes(ESCOPO)) throw new Error('Faltou aceitar a permissão do Drive. Tente de novo.');
  gravarLocal(CHAVE_TOKEN, { valor: j.access, ate: Date.now() + j.dura * 1000 });
  if (j.renovar) gravarLocal(CHAVE_RENOVACAO, j.renovar);
}

/** Se o Google acabou de devolver você para o Onda, termina o login. A volta do Dropbox não é com a gente. */
export async function concluirLogin() {
  const params = new URLSearchParams(location.search);
  const estado = params.get('state') || '';
  if (!estado.startsWith('google-')) return;
  history.replaceState(null, '', location.pathname + location.hash); // tira o código do endereço
  const ida = lerLocal(CHAVE_IDA);
  apagarLocal(CHAVE_IDA);
  if (!ida || ida.estado !== estado) return; // não foi este aparelho que começou
  if (!params.get('code')) throw new Error('A entrada no Google foi cancelada.');
  idDoArquivo = null; // pode ser outra conta
  await pedirAoRobo('/google/entrar', { codigo: params.get('code'), prova: ida.prova, volta: voltaDoLogin() });
}

/** Voltou do Google, mas a conta ainda não foi ativada (ver meus.terminarConexao). */
export const loginPendente = () => Boolean(ROBO_URL && lerLocal(CHAVE_RENOVACAO) && !conectado());

let renovando = null;
function renovar() {
  const renovacao = ROBO_URL && lerLocal(CHAVE_RENOVACAO);
  if (!renovacao) return Promise.reject(new PrecisaReconectar());
  renovando ||= pedirAoRobo('/google/renovar', { renovar: renovacao }).finally(() => { renovando = null; });
  return renovando;
}

/** Depois do acesso, marca que este aparelho usa o Drive. */
export async function ativar() {
  let conta = { nome: '', email: '' };
  try {
    const r = await chamar(`${API}/about?fields=user(displayName,emailAddress)`);
    if (r.ok) { const { user } = await r.json(); conta = { nome: user?.displayName || '', email: user?.emailAddress || '' }; }
  } catch { /* o nome é só enfeite */ }
  gravarLocal(CHAVE_CONTA, conta);
}

export const nomeDaConta = async () => lerLocal(CHAVE_CONTA)?.nome || '';

/** O acesso atual ainda vale (com 1 minuto de folga)? */
const acessoValido = () => (lerLocal(CHAVE_TOKEN)?.ate || 0) - 60000 > Date.now();

/** Venceu e não dá para renovar sozinho: precisa de um toque. */
export const precisaReconectar = () => !acessoValido() && !(ROBO_URL && lerLocal(CHAVE_RENOVACAO));

/**
 * Desconecta este aparelho (o arquivo no Drive continua lá). De propósito NÃO
 * cancela a permissão no Google: isso derrubaria também os outros aparelhos e o robô.
 */
export async function desconectar() {
  apagarLocal(CHAVE_CONTA);
  apagarLocal(CHAVE_TOKEN);
  apagarLocal(CHAVE_RENOVACAO);
  idDoArquivo = null;
}

// ---------- Ler e salvar o arquivo ----------

let idDoArquivo = null;

async function chamar(url, opcoes = {}, tentarDeNovo = true) {
  if (!acessoValido()) await renovar();
  const r = await fetch(url, {
    cache: 'no-store', ...opcoes,
    headers: { ...opcoes.headers, Authorization: `Bearer ${lerLocal(CHAVE_TOKEN).valor}` },
  });
  if (r.status === 401) {
    apagarLocal(CHAVE_TOKEN);
    if (tentarDeNovo) return chamar(url, opcoes, false); // renova uma vez; sem renovação, pede o toque
    throw new PrecisaReconectar();
  }
  return r;
}

/**
 * O arquivo no Drive: { id, rev } ou null se não existe. A "revisão" é a
 * impressão digital do conteúdo (md5): mudou o conteúdo, muda a revisão.
 */
async function acharArquivo() {
  if (!idDoArquivo) {
    // Se dois aparelhos criarem o arquivo no mesmo instante, todos ficam com o mais antigo.
    const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name = '${ARQUIVO}' and trashed = false`, orderBy: 'createdTime', fields: 'files(id)', pageSize: '1' });
    const r = await chamar(`${API}/files?${q}`);
    if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
    idDoArquivo = (await r.json()).files?.[0]?.id || null;
    if (!idDoArquivo) return null;
  }
  const r = await chamar(`${API}/files/${idDoArquivo}?fields=id,md5Checksum`);
  if (r.status === 404) { idDoArquivo = null; return null; }
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
  const info = await r.json();
  return { id: info.id, rev: info.md5Checksum };
}

/** Baixa o onda.json. Devolve { dados, rev } ou { dados: null } se ainda não existe. */
export async function ler() {
  const arquivo = await acharArquivo();
  if (!arquivo) return { dados: null, rev: null };
  const r = await chamar(`${API}/files/${arquivo.id}?alt=media`);
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
  return { dados: await r.json(), rev: arquivo.rev };
}

/**
 * Salva o onda.json. Se o arquivo mudou desde a leitura, devolve
 * { conflito: true } e quem chamou junta as duas versões antes de tentar de novo.
 * (O Drive não tem "grave só se não mudou": conferimos logo antes de gravar.)
 */
export async function salvar(dados, rev) {
  const arquivo = await acharArquivo();
  if ((arquivo?.rev || null) !== (rev || null)) return { conflito: true };
  const texto = JSON.stringify(dados, null, 2);
  let r;
  if (arquivo) {
    r = await chamar(`${UPLOAD}/files/${arquivo.id}?uploadType=media&fields=id,md5Checksum`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: texto,
    });
  } else {
    const divisa = `onda-${crypto.randomUUID()}`;
    r = await chamar(`${UPLOAD}/files?uploadType=multipart&fields=id,md5Checksum`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${divisa}` },
      body: `--${divisa}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: ARQUIVO, parents: ['appDataFolder'], mimeType: 'application/json' })}\r\n--${divisa}\r\nContent-Type: application/json\r\n\r\n${texto}\r\n--${divisa}--`,
    });
  }
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
  const info = await r.json();
  idDoArquivo = info.id;
  return { rev: info.md5Checksum };
}
