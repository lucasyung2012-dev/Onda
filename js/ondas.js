// =============================================================
// ondas.js — Os sons do Onda.
//
// São gravações de verdade (assets/sons), curtas, de papel e de mar:
// Cada nome tem várias gravações (rasgo-1, rasgo-2…) e a mesma nunca toca
// duas vezes seguidas. Origem de cada uma: assets/LICENCAS.md.
// Desligam em Configurações e se calam enquanto a voz do Onda fala.
// =============================================================

import { ler, menosMovimento } from './config.js';

const Contexto = window.AudioContext || window.webkitAudioContext;
/** nome: [volume, quantas gravações] */
const SONS = {
  mar: [0.55, 2], rasgo: [0.8, 3], carimbo: [1, 3], pagina: [0.6, 3], carta: [0.5, 5], cola: [0.9, 3], amassa: [0.6, 2], ficha: [0.6, 3], moeda: [0.45, 2], leque: [0.55, 2], dado: [0.55, 3], premio: [0.7, 2], abre: [0.7, 1], tique: [0.4, 2], embaralha: [0.5, 1], jornal: [0.55, 2], passos: [0.7, 1],
};
const ultima = {};
function sortear(nome) {
  const n = SONS[nome][1];
  let i = 1 + Math.floor(Math.random() * n);
  if (n > 1 && i === ultima[nome]) i = (i % n) + 1;
  ultima[nome] = i;
  return `${nome}-${i}`;
}
const gravacoes = {};
let ctx = null;
let vozFalando = () => false;

/** O app avisa como saber se a voz está tocando. */
export function calarQuando(funcao) { vozFalando = funcao; }

const carregar = (nome) => (gravacoes[nome] ||= fetch(`assets/sons/${nome}.mp3`)
  .then((r) => r.arrayBuffer()).then((b) => new Promise((ok, erro) => { ctx.decodeAudioData(b, ok, erro); }))
  .catch(() => { delete gravacoes[nome]; return null; }));

/** Toca um som (só depois de um toque seu: é regra dos navegadores). */
export async function som(nome) {
  if (!Contexto || ler().som === 'desligado' || document.hidden || vozFalando()) return;
  try {
    // "ambient": respeita a chave de silencioso do iPhone e não para a música de outro app
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    ctx ||= new Contexto();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const pedido = performance.now();
    const gravacao = await carregar(sortear(nome));
    if (!gravacao || performance.now() - pedido > 700) return; // chegou tarde: melhor calar
    const fonte = ctx.createBufferSource();
    const ganho = ctx.createGain();
    fonte.buffer = gravacao;
    fonte.playbackRate.value = nome === 'mar' ? 1 : 0.94 + Math.random() * 0.12; // nunca duas batidas idênticas
    ganho.gain.value = SONS[nome][0];
    fonte.connect(ganho).connect(ctx.destination);
    fonte.start();
  } catch { /* sem som: tudo bem */ }
}
/** Deixa os sons da aula prontos (chamado num toque). */
export function aquecer() {
  if (!Contexto || ler().som === 'desligado') return;
  try { ctx ||= new Contexto(); Object.entries(SONS).forEach(([nome, [, n]]) => { for (let i = 1; i <= n; i++) carregar(`${nome}-${i}`); }); } catch { /* sem som */ }
}

/** Números que sobem até o valor (só os inteiros simples). */
export function contar(raiz) {
  if (menosMovimento()) return;
  raiz.querySelectorAll('.conquistas strong').forEach((el) => {
    const fim = Number(el.textContent);
    if (!(fim > 1)) return;
    const inicio = performance.now();
    const passo = (agora) => {
      const p = Math.min(1, (agora - inicio) / 700);
      el.textContent = Math.round(fim * (1 - (1 - p) ** 3));
      if (p < 1 && el.isConnected) requestAnimationFrame(passo);
      else el.textContent = fim;
    };
    requestAnimationFrame(passo);
  });
}
