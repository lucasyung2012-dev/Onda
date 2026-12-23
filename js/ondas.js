// =============================================================
// ondas.js — Os sons e os efeitos de água do Onda.
//
//   som('onda')  a onda que passa quando o slide ou a aba muda
//   som('gota')  virar uma ficha, trocar de painel
//   som('certo') / som('errado')  as respostas do teste
//   som('mare')  a aula terminou: a onda grande
//
// Nada é baixado: o próprio navegador fabrica cada som na hora (chiado
// filtrado = mar; nota que cai = gota). Os sons se desligam em Configurações
// e ficam quietos enquanto a voz do Onda está falando. Com "Menos movimento",
// as animações não rodam.
// =============================================================

import { ler, menosMovimento } from './config.js';

const Contexto = window.AudioContext || window.webkitAudioContext;
let ctx = null;
let chiado = null;
let vozFalando = () => false;

/** O app avisa como saber se a voz está tocando. */
export function calarQuando(funcao) { vozFalando = funcao; }

function preparar() {
  if (!Contexto) return null;
  // "ambient": respeita a chave de silencioso do iPhone e não para a música de outro app
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* navegador antigo */ }
  ctx ||= new Contexto();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (!chiado) {
    chiado = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const dados = chiado.getChannelData(0);
    let b = 0;
    for (let i = 0; i < dados.length; i++) { b = 0.96 * b + 0.04 * (Math.random() * 2 - 1); dados[i] = b * 6; } // chiado grave, de mar
  }
  return ctx;
}

/** Uma onda: o chiado cresce, abre e se desfaz na areia. */
function mar(quando, dura, volume) {
  const fonte = ctx.createBufferSource();
  const filtro = ctx.createBiquadFilter();
  const ganho = ctx.createGain();
  fonte.buffer = chiado;
  fonte.loop = true;
  filtro.type = 'lowpass';
  filtro.Q.value = 0.6;
  filtro.frequency.setValueAtTime(260, quando);
  filtro.frequency.exponentialRampToValueAtTime(2600, quando + dura * 0.38);
  filtro.frequency.exponentialRampToValueAtTime(320, quando + dura);
  ganho.gain.setValueAtTime(0.0001, quando);
  ganho.gain.exponentialRampToValueAtTime(volume, quando + dura * 0.34);
  ganho.gain.exponentialRampToValueAtTime(0.0001, quando + dura);
  fonte.connect(filtro).connect(ganho).connect(ctx.destination);
  fonte.start(quando, Math.random() * 2);
  fonte.stop(quando + dura + 0.05);
}

/** Uma gota: nota curtinha que escorrega. */
function gota(quando, de, para, volume = 0.09, dura = 0.16) {
  const nota = ctx.createOscillator();
  const ganho = ctx.createGain();
  nota.type = 'sine';
  nota.frequency.setValueAtTime(de, quando);
  nota.frequency.exponentialRampToValueAtTime(para, quando + dura * 0.6);
  ganho.gain.setValueAtTime(0.0001, quando);
  ganho.gain.exponentialRampToValueAtTime(volume, quando + 0.012);
  ganho.gain.exponentialRampToValueAtTime(0.0001, quando + dura);
  nota.connect(ganho).connect(ctx.destination);
  nota.start(quando);
  nota.stop(quando + dura + 0.02);
}

const SONS = {
  onda: (t) => mar(t, 0.95, 0.1),
  gota: (t) => gota(t, 520, 980),
  certo: (t) => { gota(t, 587, 600, 0.09, 0.22); gota(t + 0.11, 784, 800, 0.09, 0.24); gota(t + 0.22, 1175, 1190, 0.08, 0.42); },
  errado: (t) => { gota(t, 300, 190, 0.11, 0.24); gota(t + 0.13, 220, 130, 0.09, 0.3); },
  mare: (t) => { mar(t, 2.8, 0.2); mar(t + 0.9, 2.6, 0.12); [523, 659, 784, 1047, 1319].forEach((f, i) => gota(t + 0.25 + i * 0.13, f, f * 1.01, 0.07, 0.6)); },
};

/** Toca um som (só depois de um toque seu: é regra dos navegadores). */
export function som(nome) {
  if (ler().som === 'desligado' || document.hidden || vozFalando()) return;
  try { if (preparar()) SONS[nome]?.(ctx.currentTime + 0.02); } catch { /* sem som: tudo bem */ }
}

/** Anel de água onde o dedo tocou. */
export function anel(e) {
  if (menosMovimento() || !e.isPrimary) return;
  const alvo = e.target.closest('button, a, summary');
  if (!alvo || alvo.disabled || alvo.closest('.grafico-interativo, .globo')) return;
  const el = document.createElement('span');
  el.className = 'anel-agua';
  el.style.left = `${e.clientX}px`;
  el.style.top = `${e.clientY}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 750);
}

/** Uma onda atravessa a tela (dir: 1 = avançar, -1 = voltar). */
export function passarOnda(dir = 1) {
  if (menosMovimento()) return;
  document.querySelector('.onda-passa')?.remove();
  const el = document.createElement('div');
  el.className = `onda-passa${dir < 0 ? ' volta' : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg viewBox="0 0 120 800" preserveAspectRatio="none"><path d="M60 0 Q 10 50 60 100 T 60 200 T 60 300 T 60 400 T 60 500 T 60 600 T 60 700 T 60 800 H0 V0 Z"/></svg>';
  document.body.append(el);
  setTimeout(() => el.remove(), 900);
}

/** Gotas para o alto, quando você acerta ou termina a aula. */
export function respingo(alvo, quantas = 14) {
  if (menosMovimento() || !alvo) return;
  const r = alvo.getBoundingClientRect();
  for (let i = 0; i < quantas; i++) {
    const el = document.createElement('i');
    el.className = 'pingo';
    const angulo = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const forca = 60 + Math.random() * 130;
    el.style.cssText = `left:${r.left + r.width / 2 + (Math.random() - 0.5) * Math.min(r.width, 200) * 0.7}px;top:${r.top + Math.min(r.height / 2, 60)}px;--x:${Math.cos(angulo) * forca}px;--y:${Math.sin(angulo) * forca}px;--t:${6 + Math.random() * 10}px;--d:${0.7 + Math.random() * 0.6}s`;
    document.body.append(el);
    setTimeout(() => el.remove(), 1400);
  }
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
