// =============================================================
// ondas.js — Os sons do Onda.
//
// São gravações de verdade (assets/sons), curtas, de papel e de mar:
//   pagina, carta, cola, carimbo, amassa, rasgo, mar
// Papel: Kenney (CC0) e BigSoundBank (CC0). Mar: BigSoundBank (CC0).
// Desligam em Configurações e se calam enquanto a voz do Onda fala.
// =============================================================

import { ler, menosMovimento } from './config.js';

const Contexto = window.AudioContext || window.webkitAudioContext;
const VOLUME = { mar: 0.55, rasgo: 0.8, carimbo: 1, pagina: 0.6, carta: 0.5, cola: 0.9, amassa: 0.6 };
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
    const gravacao = await carregar(nome);
    if (!gravacao || performance.now() - pedido > 700) return; // chegou tarde: melhor calar
    const fonte = ctx.createBufferSource();
    const ganho = ctx.createGain();
    fonte.buffer = gravacao;
    fonte.playbackRate.value = nome === 'mar' ? 1 : 0.94 + Math.random() * 0.12; // nunca duas batidas idênticas
    ganho.gain.value = VOLUME[nome] || 0.6;
    fonte.connect(ganho).connect(ctx.destination);
    fonte.start();
  } catch { /* sem som: tudo bem */ }
}
/** Deixa os sons da aula prontos (chamado num toque). */
export function aquecer() {
  if (!Contexto || ler().som === 'desligado') return;
  try { ctx ||= new Contexto(); Object.keys(VOLUME).forEach(carregar); } catch { /* sem som */ }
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
