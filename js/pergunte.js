// =============================================================
// pergunte.js — Pergunte ao Onda (ideia 5, 29/11/2026).
//
// Um chat dentro do destaque e do destaque do caderno. A pergunta vai
// para o "porteiro" (Cloudflare Worker gratuito, worker/pergunte.js),
// que guarda a chave do Groq e responde só com o texto do Onda daquele
// dia. Enquanto PORTEIRO estiver vazio, o botão "Perguntar" não aparece.
// =============================================================

import { emIngles } from './textos.js';
import { esc } from './util.js';

// Endereço do Worker (não é segredo; a chave fica lá dentro). Ex.: 'https://onda-pergunte.SEU-NOME.workers.dev'
export const PORTEIRO = '';

const LIMITE_DIA = 10;
const CONTA = 'onda-perguntas';
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
function usadasHoje() { try { const c = JSON.parse(localStorage.getItem(CONTA)) || {}; return c.dia === hoje() ? c.n : 0; } catch { return 0; } }
function contarUma() { try { localStorage.setItem(CONTA, JSON.stringify({ dia: hoje(), n: usadasHoje() + 1 })); } catch { /* modo privado */ } }

const SUGESTOES = {
  pt: ['Explica como se eu tivesse 12 anos', 'Quem são os lados e o que cada um diz?', 'Isso afeta o Brasil?'],
  en: ['Explain it like I am 12', 'Who are the sides and what does each say?', 'Does this affect Brazil?'],
};

/** Abre o chat. alvo = { tipo: 'analise' | 'caderno', data, titulo } */
export function abrirPergunte(alvo) {
  if (!PORTEIRO) return;
  const en = emIngles();
  document.querySelector('.pergunte-veu')?.remove();
  const historico = [];
  const veu = document.createElement('div');
  veu.className = 'pergunte-veu';
  veu.innerHTML = `
    <div class="pergunte-caixa" role="dialog" aria-modal="true" aria-label="${en ? 'Ask Onda' : 'Pergunte ao Onda'}">
      <div class="pergunte-topo"><div><strong>${en ? 'Ask Onda' : 'Pergunte ao Onda'}</strong><small>${esc(alvo.titulo)}</small></div><button type="button" class="pergunte-fechar" aria-label="${en ? 'Close' : 'Fechar'}">✕</button></div>
      <div class="pergunte-mensagens" aria-live="polite">
        <div class="balao onda">${en ? 'Ask anything about this story. I answer only with what is in today’s Onda.' : 'Pergunte o que quiser sobre esta notícia. Eu respondo só com o que está no Onda de hoje.'}</div>
      </div>
      <div class="pergunte-sugestoes">${SUGESTOES[en ? 'en' : 'pt'].map((s) => `<button type="button">${esc(s)}</button>`).join('')}</div>
      <form class="pergunte-form"><input type="text" maxlength="300" placeholder="${en ? 'Type your question…' : 'Escreva sua pergunta…'}" aria-label="${en ? 'Your question' : 'Sua pergunta'}"><button type="submit" aria-label="${en ? 'Send' : 'Enviar'}">➜</button></form>
      <p class="pergunte-aviso">${en ? 'Written by AI from the day’s articles; it can be wrong.' : 'Escrito por IA a partir das matérias do dia; pode errar.'} <span class="pergunte-conta"></span></p>
    </div>`;
  document.body.append(veu);
  const msgs = veu.querySelector('.pergunte-mensagens');
  const input = veu.querySelector('input');
  const conta = veu.querySelector('.pergunte-conta');
  const atualizarConta = () => { const resta = LIMITE_DIA - usadasHoje(); conta.textContent = en ? `${resta} questions left today.` : `Restam ${resta} perguntas hoje.`; };
  atualizarConta();
  const fechar = () => veu.remove();
  veu.addEventListener('click', (e) => { if (e.target === veu || e.target.closest('.pergunte-fechar')) fechar(); });

  async function enviar(texto) {
    texto = texto.trim();
    if (texto.length < 3) return;
    if (usadasHoje() >= LIMITE_DIA) { msgs.insertAdjacentHTML('beforeend', `<div class="balao onda">${en ? 'That was your 10 questions for today. Tomorrow there is more!' : 'Essas foram as suas 10 perguntas de hoje. Amanhã tem mais!'}</div>`); return; }
    msgs.insertAdjacentHTML('beforeend', `<div class="balao eu">${esc(texto)}</div>`);
    const pensando = document.createElement('div');
    pensando.className = 'balao onda'; pensando.innerHTML = '<span class="digitando"><i></i><i></i><i></i></span>';
    msgs.append(pensando); msgs.scrollTop = msgs.scrollHeight;
    input.value = '';
    try {
      const r = await fetch(PORTEIRO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: alvo.tipo, data: alvo.data, pergunta: texto, historico }) });
      const j = await r.json();
      if (!r.ok || j.erro) throw new Error(j.erro || 'erro');
      contarUma(); atualizarConta();
      historico.push({ quem: 'eu', texto }, { quem: 'onda', texto: j.resposta });
      pensando.innerHTML = `${esc(j.resposta)}${j.fontes?.length ? `<div class="pergunte-fontes">${j.fontes.map((f) => `<span>${esc(f)}</span>`).join('')}</div>` : ''}`;
    } catch (erro) {
      pensando.textContent = erro.message && erro.message !== 'erro' && erro.message !== 'Failed to fetch' ? erro.message : (en ? 'Could not answer now. Try again in a moment.' : 'Não deu para responder agora. Tente de novo daqui a pouco.');
    }
    msgs.scrollTop = msgs.scrollHeight;
  }
  veu.querySelectorAll('.pergunte-sugestoes button').forEach((b) => b.addEventListener('click', () => { b.remove(); enviar(b.textContent); }));
  veu.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); enviar(input.value); });
}
