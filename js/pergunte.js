// =============================================================
// pergunte.js — Pergunte ao Onda (ideia 5, 29/11/2026).
//
// Um chat dentro do destaque e do destaque do caderno. A pergunta vai
// direto ao Groq, com a chave do Groq guardada SÓ neste aparelho (Configurações
// › Pergunte ao Onda), ou para um "porteiro" (worker/pergunte.js), se PORTEIRO
// for preenchido. Sem nenhum dos dois, o botão "Perguntar" não aparece.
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

// ---------- Chave do Groq só neste aparelho (sem servidor; 30/11) ----------
// A chave fica no navegador deste aparelho (nunca no código, no GitHub ou no
// site). Quem abrir o Onda em outro aparelho não vê o botão "Perguntar".
const CHAVE_GROQ = 'onda-groq';
export function temChaveGroq() { try { return Boolean(localStorage.getItem(CHAVE_GROQ)); } catch { return false; } }
export const perguntarLigado = () => Boolean(PORTEIRO) || temChaveGroq();

/** Confere a chave com o Groq (lista de modelos) e, se valer, guarda no aparelho. */
export async function salvarChaveGroq(chave) {
  chave = String(chave || '').trim();
  if (!/^gsk_[A-Za-z0-9]{20,}$/.test(chave)) throw new Error('formato');
  const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${chave}` } });
  if (!r.ok) throw new Error(r.status === 401 ? 'recusada' : 'sem conexão');
  localStorage.setItem(CHAVE_GROQ, chave);
}
export function apagarChaveGroq() { try { localStorage.removeItem(CHAVE_GROQ); } catch { /* nada */ } }

/** O texto do Onda que a IA pode usar (o mesmo do porteiro, montado aqui no aparelho). */
function contexto(alvo) {
  const v = alvo.obj || {};
  if (alvo.tipo === 'analise') {
    const d = v.destaque || {};
    const lados = (d.comoCadaLadoVe?.lados || []).map((l) => `- ${l.lado}: ${l.comoConta}`).join('\n');
    return {
      texto: [`Título: ${d.titulo}`, `Em uma frase: ${d.emUmaFrase}`, `O que aconteceu: ${d.oQueAconteceu}`, `Por que importa: ${d.porQueImporta}`,
        `Como chega no Brasil: ${d.chegaEmVoce?.texto || ''}`, lados && `Como cada lado conta:\n${lados}`,
        d.oQueNaoSabemos && `O que ainda não sabemos: ${d.oQueNaoSabemos}`, (d.quemDisse || []).length && `Quem disse: ${d.quemDisse.map((q) => `${q.quem}: ${q.disse}`).join(' | ')}`]
        .filter(Boolean).join('\n'),
      fontes: (d.fontesUsadas || []).map((f) => f.fonte),
    };
  }
  return {
    texto: [`Caderno: ${v.nomeCaderno}`, `Título: ${v.titulo}`, `Em uma frase: ${v.emUmaFrase}`, `O que aconteceu: ${v.oQueAconteceu}`, `Por que importa: ${v.porQueImporta || ''}`, `Para você: ${v.chegaEmVoce?.texto || ''}`,
      v.contexto && `Contexto: ${v.contexto}`, (v.comoCadaLadoVe?.lados || []).length && `Como cada lado conta: ${v.comoCadaLadoVe.lados.map((l) => `${l.lado}: ${l.comoConta}`).join(' | ')}`,
      (v.numeros || []).length && `Números: ${v.numeros.map((n) => `${n.valor}: ${n.significado}`).join(' | ')}`, v.oQueNaoSabemos && `O que ainda não sabemos: ${v.oQueNaoSabemos}`, (v.quemDisse || []).length && `Quem disse: ${v.quemDisse.map((q) => `${q.quem}: ${q.disse}`).join(' | ')}`].filter(Boolean).join('\n'),
    fontes: (v.fontesUsadas || []).map((f) => f.fonte),
  };
}

/** Pergunta direto ao Groq, com a chave deste aparelho. Devolve { resposta, fontes }. */
async function perguntarDireto(alvo, pergunta, historico) {
  const chave = localStorage.getItem(CHAVE_GROQ);
  const ctx = contexto(alvo);
  const sistema = `Você é o Onda, um jornal que explica o mundo para um estudante brasileiro de uns 13 anos.
Responda SÓ com base no TEXTO DO ONDA abaixo. Se a resposta não estiver nele, diga com simplicidade que as matérias de hoje não dizem isso; nunca invente fato, número, data ou citação.
Quando um fato vier de um jornal só, diga "segundo o jornal X". Não dê opinião sobre quem tem razão: mostre como cada lado vê.
${emIngles() ? 'Answer in English' : 'Português do Brasil'}, frases curtas, até 120 palavras. Responda em JSON: {"resposta": "<texto>", "fontes": ["<nomes de veículos da lista de fontes que sustentam a resposta>"]}

TEXTO DO ONDA:
${ctx.texto.slice(0, 7000)}

FONTES: ${ctx.fontes.join(', ')}`;
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-20b', temperature: 0.2, max_tokens: 900, reasoning_effort: 'low',
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: sistema }, ...historico.slice(-4).map((m) => ({ role: m.quem === 'eu' ? 'user' : 'assistant', content: m.texto })), { role: 'user', content: pergunta }],
    }),
  });
  if (r.status === 401) throw new Error(emIngles() ? 'The Groq key on this device was refused. Check it in Settings.' : 'A chave do Groq deste aparelho foi recusada. Confira em Configurações.');
  if (r.status === 429) throw new Error(emIngles() ? 'Too many questions right now. Try again in a minute.' : 'Muita pergunta agora. Tente daqui a um minuto.');
  if (!r.ok) throw new Error('erro');
  const json = JSON.parse((await r.json()).choices[0].message.content);
  return { resposta: String(json.resposta || '').slice(0, 1500), fontes: (Array.isArray(json.fontes) ? json.fontes : []).filter((f) => ctx.fontes.includes(f)).slice(0, 4) };
}

/** Abre o chat. alvo = { tipo: 'analise' | 'caderno', data, titulo } */
export function abrirPergunte(alvo) {
  if (!perguntarLigado()) return;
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
      let j;
      if (PORTEIRO) {
        const r = await fetch(PORTEIRO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: alvo.tipo, data: alvo.data, pergunta: texto, historico }) });
        j = await r.json();
        if (!r.ok || j.erro) throw new Error(j.erro || 'erro');
      } else j = await perguntarDireto(alvo, texto, historico); // chave do Groq só neste aparelho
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
