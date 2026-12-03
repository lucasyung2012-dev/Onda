// =============================================================
// cofre.js — O cadeado do Onda, no aparelho (29/11/2026).
//
// O robô tranca os dados com a senha do Onda (coletor/cofre.mjs). Aqui o
// aparelho destranca: a senha vira a mesma chave (PBKDF2-SHA256, 600 mil
// voltas) e cada arquivo trancado ("ONDA1" + nonce + AES-256-GCM) é aberto
// na hora de ler. Arquivo aberto (sem cadeado) passa direto: o app funciona
// dos dois jeitos durante a troca.
//
// O aparelho guarda a CHAVE (não a senha): por 90 dias se "lembrar" estiver
// ligado; senão, só até fechar o app.
// =============================================================

const SAL = 'onda-cofre-v1:lucasyung2012-dev';
const VOLTAS = 600000;
const GUARDA = 'onda-chave';
const DIAS = 90;
const MAGICO = [79, 78, 68, 65, 49]; // "ONDA1"

let chave = null; // CryptoKey em memória

export class PrecisaSenha extends Error { constructor() { super('CADEADO'); this.name = 'PrecisaSenha'; } }

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const importar = (bruta) => crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['decrypt']);

export function trancado(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return u8.length >= 33 && MAGICO.every((b, i) => u8[i] === b);
}

/** A chave guardada no aparelho (ou null). */
async function chaveGuardada() {
  if (chave) return chave;
  for (const lugar of [localStorage, sessionStorage]) {
    try {
      const g = JSON.parse(lugar.getItem(GUARDA));
      if (g?.k && (!g.ate || g.ate > Date.now())) { chave = await importar(deB64(g.k)); return chave; }
      if (g) lugar.removeItem(GUARDA); // venceu
    } catch { /* sem armazenamento */ }
  }
  return null;
}

/** Abre um arquivo: se tiver cadeado, destranca; senão, devolve como veio. */
export async function abrir(buffer) {
  const u8 = new Uint8Array(buffer);
  if (!trancado(u8)) return u8;
  const k = await chaveGuardada();
  if (!k) throw new PrecisaSenha();
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(5, 17) }, k, u8.subarray(17)));
  } catch {
    esquecer(); // a senha mudou: pede de novo
    throw new PrecisaSenha();
  }
}

/** Tenta a senha: confere destrancando um arquivo de verdade; se der certo, guarda a chave. */
export async function entrar(senha, { lembrar = true, teste } = {}) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(senha).normalize('NFC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(SAL), iterations: VOLTAS, hash: 'SHA-256' }, base, 512));
  const bruta = bits.slice(0, 32);
  const k = await importar(bruta);
  const u8 = new Uint8Array(teste);
  // O teste tem de ser um arquivo trancado de verdade (03/12: uma página de erro aberta faria qualquer senha "passar")
  if (!trancado(u8)) throw new Error('sem arquivo trancado para conferir a senha');
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(5, 17) }, k, u8.subarray(17)); // senha errada → erro aqui
  chave = k;
  try {
    const guarda = JSON.stringify({ k: b64(bruta), ate: lembrar ? Date.now() + DIAS * 864e5 : 0 });
    (lembrar ? localStorage : sessionStorage).setItem(GUARDA, guarda);
  } catch { /* modo privado: vale só nesta sessão */ }
}

/** "Trancar este aparelho": apaga a chave. */
export function esquecer() {
  chave = null;
  try { localStorage.removeItem(GUARDA); sessionStorage.removeItem(GUARDA); } catch { /* nada */ }
}

/** O aparelho tem chave guardada? (para mostrar "Trancar este aparelho") */
export function temChave() {
  try { return Boolean(localStorage.getItem(GUARDA) || sessionStorage.getItem(GUARDA)); } catch { return false; }
}
