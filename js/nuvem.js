// =============================================================
// nuvem.js — Escolhe onde os seus dados ficam: Google Drive ou Dropbox.
//
// O Google Drive é o principal. O Dropbox continua funcionando para quem
// ainda não trocou (e enquanto GOOGLE_CLIENT_ID estiver vazio em google.js).
// O resto do app fala só com este arquivo, sem saber qual dos dois é.
// =============================================================

import * as google from './google.js';
import * as dropbox from './dropbox.js';

/** Onde este aparelho está conectado. Sem conexão, onde ele vai se conectar. */
const atual = () => (google.conectado() || (google.configurado() && !dropbox.conectado()) ? google : dropbox);

export const usaGoogle = () => atual() === google;
export const nome = () => (usaGoogle() ? 'Google Drive' : 'Dropbox');
export const configurado = () => atual().configurado();
export const conectado = () => atual().conectado();
/** Ainda no Dropbox, mas o Drive já está pronto para receber os dados. */
export const podeTrocar = () => google.configurado() && dropbox.conectado() && !google.conectado();
/** O acesso ao Google venceu e precisa de um toque. */
export const precisaReconectar = () => google.conectado() && google.precisaReconectar();

export const ler = () => atual().ler();
export const salvar = (dados, rev) => atual().salvar(dados, rev);
export const desconectar = () => atual().desconectar();
export const nomeDaConta = () => atual().nomeDaConta();
