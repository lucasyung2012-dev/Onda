// =============================================================
// fila.mjs — O robô lendo a sua "fila de temas" na nuvem.
//
// O app guarda as suas sugestões de tema no arquivo onda.json, no seu
// Google Drive (ou no Dropbox, para quem ainda não trocou). O robô não tem
// como tocar em "Entrar com Google", então usa uma autorização própria,
// guardada nos Secrets do GitHub:
//   GOOGLE_CLIENT_SECRET e GOOGLE_REFRESH_TOKEN → Google Drive
//   DROPBOX_REFRESH_TOKEN                       → Dropbox
// As duas só abrem a pasta do Onda. Passo a passo: docs/GOOGLE-DRIVE.md
//
// Com o Google ligado, o Dropbox só é usado se o Drive ainda não tiver o
// onda.json (ou seja, até o primeiro aparelho entrar com o Google).
//
// O robô pega o PRIMEIRO da fila e, depois que o tema do dia fica
// pronto, tira ele da fila (o app vê a mudança na próxima sincronização).
// =============================================================

import { GOOGLE_CLIENT_ID } from '../js/google.js';

const googleConfigurado = () => Boolean(GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);
const dropboxConfigurado = () => Boolean(process.env.DROPBOX_REFRESH_TOKEN);
export const filaConfigurada = () => googleConfigurado() || dropboxConfigurado();

const tokens = {};
/** Troca a chave de renovação por um acesso novo (uma vez por rodada). */
async function token(nome, endereco, campos) {
  if (tokens[nome]) return tokens[nome];
  const r = await fetch(endereco, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', ...campos }) });
  if (!r.ok) throw new Error(`${nome} não aceitou a chave do robô (HTTP ${r.status})`);
  tokens[nome] = (await r.json()).access_token;
  return tokens[nome];
}

// ---------- Google Drive ----------

const DRIVE = 'https://www.googleapis.com/drive/v3';

async function chamarDrive(url, opcoes = {}) {
  const t = await token('Google Drive', 'https://oauth2.googleapis.com/token', {
    client_id: GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(), refresh_token: process.env.GOOGLE_REFRESH_TOKEN.trim(),
  });
  const r = await fetch(url, { ...opcoes, headers: { ...opcoes.headers, Authorization: `Bearer ${t}` } });
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
  return r;
}

const revisaoNoDrive = async (id) => (await (await chamarDrive(`${DRIVE}/files/${id}?fields=md5Checksum`)).json()).md5Checksum;

const google = {
  async ler() {
    const q = new URLSearchParams({ spaces: 'appDataFolder', q: "name = 'onda.json' and trashed = false", orderBy: 'createdTime', fields: 'files(id)', pageSize: '1' });
    const id = (await (await chamarDrive(`${DRIVE}/files?${q}`)).json()).files?.[0]?.id;
    if (!id) return { dados: null };
    const rev = await revisaoNoDrive(id); // antes do conteúdo: se mudar no meio, a gravação percebe
    return { dados: await (await chamarDrive(`${DRIVE}/files/${id}?alt=media`)).json(), rev, id };
  },
  /** Grava e devolve true; false = o arquivo mudou desde a leitura. */
  async salvar(dados, { rev, id }) {
    if (await revisaoNoDrive(id) !== rev) return false;
    await chamarDrive(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados, null, 2),
    });
    return true;
  },
};

// ---------- Dropbox ----------

const APP_KEY = 'su4ar3bli5d9fgs'; // a mesma do app (pública)
const CAMINHO = '/onda.json';
const tokenDropbox = () => token('Dropbox', 'https://api.dropboxapi.com/oauth2/token', { refresh_token: process.env.DROPBOX_REFRESH_TOKEN, client_id: APP_KEY });

const dropbox = {
  async ler() {
    const r = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: { Authorization: `Bearer ${await tokenDropbox()}`, 'Dropbox-API-Arg': JSON.stringify({ path: CAMINHO }) },
    });
    if (r.status === 409) return { dados: null };
    if (!r.ok) throw new Error(`Dropbox respondeu ${r.status}`);
    const info = JSON.parse(r.headers.get('Dropbox-API-Result') || '{}');
    return { dados: await r.json(), rev: info.rev };
  },
  async salvar(dados, { rev }) {
    const r = await fetch('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await tokenDropbox()}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({ path: CAMINHO, mode: { '.tag': 'update', update: rev }, autorename: false, mute: true }),
      },
      body: new TextEncoder().encode(JSON.stringify(dados, null, 2)),
    });
    if (r.status === 409) return false;
    if (!r.ok) throw new Error(`Dropbox respondeu ${r.status}`);
    return true;
  },
};

// ---------- A fila (igual nos dois) ----------

async function ler() {
  if (googleConfigurado()) {
    const doDrive = await google.ler();
    if (doDrive.dados || !dropboxConfigurado()) return { ...doDrive, nuvem: google };
  }
  return { ...(await dropbox.ler()), nuvem: dropbox };
}

/** O primeiro tema da fila (ou null se a fila estiver vazia). */
export async function proximaSugestao() {
  const { dados } = await ler();
  const fila = Object.values(dados?.fila || {})
    .filter((x) => !(dados.apagados || {})[x.id] || x.atualizadoEm > dados.apagados[x.id])
    .sort((a, b) => a.ordem - b.ordem || a.criadoEm.localeCompare(b.criadoEm));
  return fila[0] || null;
}

const normal = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Tira um tema da fila (depois que ele virou o tema do dia), junto com
 * qualquer cópia com o mesmo texto (ex.: sugerida duas vezes, ou no
 * celular e no iPad). Devolve quantos itens saíram.
 */
export async function tirarDaFila(id, texto) {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const lido = await ler();
    const { dados } = lido;
    const iguais = Object.values(dados?.fila || {}).filter((x) => x.id === id || normal(x.texto) === normal(texto)).map((x) => x.id);
    if (!iguais.length) return 0;
    const agora = new Date().toISOString();
    dados.apagados = { ...(dados.apagados || {}) };
    for (const i of iguais) { delete dados.fila[i]; dados.apagados[i] = agora; }
    dados.atualizadoEm = agora;
    if (await lido.nuvem.salvar(dados, lido)) return iguais.length;
    // O app mudou o arquivo no meio: lê de novo e tenta outra vez
  }
  throw new Error('não deu para tirar o tema da fila (o arquivo mudou várias vezes)');
}

/** O arquivo onda.json inteiro (o robô de avisos usa para achar os aparelhos). */
export async function lerOnda() {
  return (await ler()).dados || {};
}
