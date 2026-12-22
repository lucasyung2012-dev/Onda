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
// O ID do cliente abaixo NÃO é secreto. A chave secreta do cliente nunca
// entra aqui: ela é só do robô e mora nos Secrets do GitHub.
// Passo a passo para criar tudo: docs/GOOGLE-DRIVE.md
//
// O robô (coletor/fila.mjs) importa GOOGLE_CLIENT_ID daqui, por isso nada
// de navegador (window, document) pode rodar logo ao carregar o arquivo.
// =============================================================

/** Vazio = o Drive ainda não foi ligado, e o Onda continua no Dropbox. */
export const GOOGLE_CLIENT_ID = '219111069105-vt5r3naq1faej4l4mhe7m65l6ptu4idb.apps.googleusercontent.com';

const ESCOPO = 'https://www.googleapis.com/auth/drive.appdata';
const SCRIPT = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const ARQUIVO = 'onda.json';
const CHAVE_CONTA = 'onda-google';       // { nome, email }: este aparelho usa o Drive
const CHAVE_TOKEN = 'onda-google-token'; // { valor, ate }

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
  if (!configurado() || oauth2()) return Promise.resolve();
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
export const acessoValido = () => (lerLocal(CHAVE_TOKEN)?.ate || 0) - 60000 > Date.now();

/**
 * Desconecta este aparelho (o arquivo no Drive continua lá). De propósito NÃO
 * cancela a permissão no Google: isso derrubaria também os outros aparelhos e o robô.
 */
export async function desconectar() {
  apagarLocal(CHAVE_CONTA);
  apagarLocal(CHAVE_TOKEN);
  idDoArquivo = null;
}

// ---------- Ler e salvar o arquivo ----------

let idDoArquivo = null;

async function chamar(url, opcoes = {}) {
  if (!acessoValido()) throw new PrecisaReconectar();
  const r = await fetch(url, {
    cache: 'no-store', ...opcoes,
    headers: { ...opcoes.headers, Authorization: `Bearer ${lerLocal(CHAVE_TOKEN).valor}` },
  });
  if (r.status === 401) { apagarLocal(CHAVE_TOKEN); throw new PrecisaReconectar(); }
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
