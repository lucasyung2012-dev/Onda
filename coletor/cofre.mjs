// =============================================================
// cofre.mjs — O cadeado do Onda (29/11/2026).
//
// Tranca e destranca os dados com a SENHA DO ONDA (Secret ONDA_SENHA).
// Quem abrir o repositório ou o site sem a senha vê só bytes embaralhados;
// o app pede a senha e destranca no próprio aparelho.
//
//   node coletor/cofre.mjs abrir            destranca os dados (no começo do robô)
//   node coletor/cofre.mjs fechar           tranca de novo (antes de salvar)
//   node coletor/cofre.mjs fechar _site     tranca a cópia do site (publicação)
//
// Sem ONDA_SENHA, não faz nada: tudo segue aberto, como antes.
//
// Como tranca: a senha vira chave por PBKDF2-SHA256 (600 mil voltas). Cada
// arquivo vira: "ONDA1" + nonce (12 bytes) + AES-256-GCM. O nonce sai de um
// HMAC do próprio conteúdo: arquivo que não mudou tranca IGUAL, então o Git não
// acha diferença e o repositório não cresce a cada rodada.
//
// Trocar a senha: ponha a nova em ONDA_SENHA e a velha em ONDA_SENHA_ANTIGA.
// Só apague a ANTIGA depois que uma rodada de "Analisar destaque" (não só a
// coleta) salvar: é ela que tranca de novo os arquivos da main com a senha nova.
// =============================================================

import { pbkdf2Sync, createHmac, createCipheriv, createDecipheriv } from 'node:crypto';
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const MAGICO = Buffer.from('ONDA1');
const SAL = 'onda-cofre-v1:lucasyung2012-dev';
const VOLTAS = 600000;

// O que tranca: notícias, análises, temas, cadernos, histórias, desafio, boletim, áudio…
const PASTAS = ['data/analises', 'data/analises-en', 'data/temas', 'data/temas-en', 'data/cadernos', 'data/noticias', 'data/app'];
// O que fica aberto: dados públicos que não dizem nada sobre o Onda de ninguém
const ABERTOS = new Set(['indicadores.json', 'aviso-enviado.json']);

/** As duas chaves que saem da senha: a do cadeado (AES) e a do nonce (HMAC). */
export function chavesDaSenha(senha) {
  const bits = pbkdf2Sync(String(senha).normalize("NFC").trim().toLowerCase(), SAL, VOLTAS, 64, 'sha256');
  return { aes: bits.subarray(0, 32), mac: bits.subarray(32, 64) };
}

const trancado = (buf) => buf.length >= MAGICO.length + 28 && buf.subarray(0, MAGICO.length).equals(MAGICO);

export function trancar(buf, chaves, nome = '') {
  if (trancado(buf)) return buf;
  const nonce = createHmac('sha256', chaves.mac).update(nome).update('\0').update(buf).digest().subarray(0, 12);
  const c = createCipheriv('aes-256-gcm', chaves.aes, nonce);
  const dados = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGICO, nonce, dados, c.getAuthTag()]);
}

export function destrancar(buf, chaves) {
  if (!trancado(buf)) return buf;
  const nonce = buf.subarray(5, 17);
  const tag = buf.subarray(buf.length - 16);
  const d = createDecipheriv('aes-256-gcm', chaves.aes, nonce);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(buf.subarray(17, buf.length - 16)), d.final()]);
}

async function arquivos(pasta) {
  const lista = [];
  const entradas = await readdir(pasta, { withFileTypes: true }).catch(() => []);
  for (const e of entradas) {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) lista.push(...(await arquivos(caminho)));
    else if (e.isFile() && !ABERTOS.has(e.name)) lista.push(caminho);
  }
  return lista;
}

async function principal() {
  const [modo, base] = process.argv.slice(2);
  if (!['abrir', 'fechar'].includes(modo)) { console.error('Uso: node coletor/cofre.mjs abrir|fechar [pasta-base]'); process.exit(2); }
  if (!process.env.ONDA_SENHA) { console.log('Cofre desligado (sem ONDA_SENHA): os dados seguem abertos.'); return; }
  const raiz = base ? join(RAIZ, base) : RAIZ;
  const nova = chavesDaSenha(process.env.ONDA_SENHA);
  const antiga = process.env.ONDA_SENHA_ANTIGA ? chavesDaSenha(process.env.ONDA_SENHA_ANTIGA) : null;
  let n = 0;
  for (const pasta of PASTAS) {
    if (!(await stat(join(raiz, pasta)).catch(() => null))) continue;
    for (const arq of await arquivos(join(raiz, pasta))) {
      const buf = await readFile(arq);
      const nome = relative(raiz, arq).replaceAll('\\', '/');
      if (modo === 'abrir') {
        if (!trancado(buf)) continue;
        let claro;
        try { claro = destrancar(buf, nova); } catch {
          if (!antiga) throw new Error(`não abriu ${nome}: a senha mudou? (ponha a antiga em ONDA_SENHA_ANTIGA por uma rodada)`);
          claro = destrancar(buf, antiga);
        }
        await writeFile(arq, claro); n++;
      } else {
        if (trancado(buf)) continue;
        await writeFile(arq, trancar(buf, nova, nome)); n++;
      }
    }
  }
  console.log(`Cofre: ${n} arquivo(s) ${modo === 'abrir' ? 'destrancado(s)' : 'trancado(s)'}${base ? ` em ${base}` : ''}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((erro) => { console.error('O cofre falhou:', erro.message); process.exit(1); });
}
