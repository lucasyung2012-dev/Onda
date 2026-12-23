// =============================================================
// telas.js — Monta o HTML de cada tela.
//
// Cada função recebe dados e devolve um texto HTML. Quem decide
// QUANDO e ONDE mostrar é o app.js. Aqui fica só COMO cada tela é.
// =============================================================

import { esc, tempoRelativo, dataHora, hora, dataPorExtenso, dataCurta, numero, corRegiao, semAcento } from './util.js';
import { t, emIngles } from './textos.js';
import * as nuvem from './nuvem.js';
import { perguntarLigado } from './pergunte.js';
import { recorte, desenhosDe, rasgado } from './desenhos.js';

// ---------- Nomes bonitos ----------

// Os nomes passam pelo t() na hora de mostrar (para o inglês funcionar).
const traduzido = (obj) => new Proxy(obj, { get: (alvo, chave) => (typeof alvo[chave] === 'string' ? t(alvo[chave]) : alvo[chave]) });

const CAMADAS = traduzido({
  economia: 'Economia', precos: 'Preços', energia: 'Energia', politica: 'Política', seguranca: 'Segurança',
  tecnologia: 'Tecnologia', midia: 'Mídia', sociedade: 'Sociedade', brasil: 'Brasil',
});
export const IMPACTO = traduzido({
  direto: 'Impacto direto', indireto: 'Impacto indireto', risco: 'Risco potencial', nenhum: 'Sem impacto imediato',
});
const AFIRMACAO = traduzido({
  fato: 'Mais de um veículo conta', declaracao: 'Declaração oficial', alegacao: 'Alegação', nao_confirmado: 'Não confirmado', um_so: 'Só um veículo conta', analise: 'Análise',
});
// ---------- Peças para deixar a leitura leve ----------

/** Tira as marcas de fonte que a IA deixa no meio do texto: "(fonte [3])", "[2]", "(0, 1)". */
export const semMarcas = (s) => String(s || '')
  .replace(/\s*\((?:fontes?|sources?)\s*\[?[\d,\s]+\]?\)/gi, '')
  .replace(/(?:\s+(?:em|in))?\s*\[\d+(?:\s*,\s*\d+)*\](?:\s*(?:,|e|and)\s*\[\d+(?:\s*,\s*\d+)*\])*/g, '') // "nos textos [3] e [4]", "críticas em [5] mostram"
  .replace(/\s*\(\d(?:\s*,\s*\d)+\)/g, '');

/** Endereço de site vira nome: "www12.senado.leg.br" → "Senado"; nomes comuns ficam como estão. */
export const nomeDaFonte = (f) => {
  const m = String(f || '').trim().match(/^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})(?:\/.*)?$/i);
  if (!m) return String(f || '');
  const parte = m[1].split('.').filter((x) => !/^(www\d*|com|org|gov|leg|jus|edu|net|br|en|pt)$/i.test(x))[0] || m[1];
  return parte.length <= 4 ? parte.toUpperCase() : parte[0].toUpperCase() + parte.slice(1);
};

/** Primeira frase de um texto (resumo de reserva quando o robô não mandou um). */
export function primeiraFrase(texto, max = 170) {
  // Tira as marcas de fonte do meio do texto, como "(fonte [0])" ou "[2]".
  const paragrafo = (texto || '').split(/\n+/)[0].replace(/\s*\((fontes?|source)[^)]*\)/gi, '').replace(/\s*\[\d+\]/g, '').trim();
  const achou = paragrafo.match(/^.+?[.!?](\s|$)/);
  let frase = (achou ? achou[0] : paragrafo).trim();
  if (max && frase.length > max) frase = `${frase.slice(0, max).replace(/\s+\S*$/, '')}…`;
  return frase;
}

/** Texto dobrado: mostra os primeiros parágrafos e guarda o resto em "Ler mais". */
function dobrado(texto, { mostrar = 1, rotulo = '' } = {}) {
  const ps = (texto || '').split(/\n+/).filter(Boolean).map((p) => `<p>${esc(semMarcas(p))}</p>`);
  if (ps.length <= mostrar) return `<div class="texto-longo">${ps.join('')}</div>`;
  return `<div class="texto-longo">${ps.slice(0, mostrar).join('')}</div>
    <details class="dobra"><summary>${esc(rotulo || (emIngles() ? 'Read more' : 'Ler mais'))}</summary><div class="texto-longo">${ps.slice(mostrar).join('')}</div></details>`;
}

/** Parte que fica escondida até tocar (fontes, lista completa...). */
export const gaveta = (rotulo, corpo) => `<details class="dobra"><summary>${esc(rotulo)}</summary>${corpo}</details>`;

/** A ideia principal de uma parte, em destaque. */
const ideia = (texto) => (texto ? `<p class="ideia">${esc(texto)}</p>` : '');

/** Menu de partes que gruda no alto ao rolar: um toque leva à parte. */
const menuPartes = (itens) => `
  <nav class="menu-partes" aria-label="${emIngles() ? 'Sections' : 'Partes'}">
    ${itens.map(([id, nome]) => `<a href="#" data-pular="${esc(id)}">${esc(nome)}</a>`).join('')}
  </nav>`;

// ---------- Ícones e cores de cada parte ----------
// Desenhos simples de traço (24 x 24), na cor da parte.
const ICONES = {
  noticia: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  alvo: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  balanca: '<path d="M12 4v16M6 20h12M5 8h14M5 8l-3 6h6zM19 8l-3 6h6z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  aspas: '<path d="M6 17c-1-3 0-8 4-10M15 17c-1-3 0-8 4-10"/><circle cx="7" cy="16" r="2"/><circle cx="16" cy="16" r="2"/>',
  olho: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  mapa: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  livro: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>',
  ampulheta: '<path d="M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9s10 4 10 9"/>',
  engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  grupo: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5M15 15c3 0 6 1.5 6 4"/>',
  lampada: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10z"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  pergunta: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>',
  nota: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  controle: '<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r="1"/><circle cx="18" cy="14" r="1"/>',
  claquete: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 9l1.5-4.5 15.5 0L21 9M8.5 4.5L7 9M13.5 4.5L12 9M18.5 4.5L17 9"/>',
  corrente: '<path d="M4 12h4M16 12h4M8 8h8v8H8z"/>',
};
/** Desenho recortado de cada parte do app (assets/desenhos). */
const RECORTES = {
  noticia: 'newspaper', mapa: 'world-map', pessoa: 'bust-in-silhouette', brasil: 'flag-brazil', ampulheta: 'hourglass-not-done', balanca: 'balance-scale', economia: 'coin', lampada: 'light-bulb', ciencia: 'microscope', engrenagem: 'gear', saude: 'stethoscope', cultura: 'performing-arts', olho: 'eyes', alvo: 'bullseye', esporte: 'soccer-ball', corrente: 'chains', natureza: 'deciduous-tree', livro: 'books', nota: 'guitar', controle: 'video-game', claquete: 'clapper-board', calendario: 'calendar', check: 'check-mark-button', pergunta: 'red-question-mark', estrela: 'star', fala: 'speech-balloon', aspas: 'speech-balloon', numeros: 'bar-chart', grafico: 'chart-increasing', relogio: 'mantelpiece-clock', foto: 'camera', lupa: 'magnifying-glass-tilted-left', casa: 'house', alerta: 'warning', som: 'headphone', fogo: 'fire', aparelho: 'mobile-phone',
};
const iconeParte = (nome, cor) => (RECORTES[nome] ? `<span class="icone-parte figura" style="--cor:${cor}" aria-hidden="true">${recorte(RECORTES[nome])}</span>`
  : `<span class="icone-parte" style="--cor:${cor}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONES[nome] || ICONES.noticia}</svg></span>`);

// ---------- Holograma: o lugar do fato, em três distâncias ----------
// O papel do jornal rasga e aparece a tela digital. O robô manda os traços prontos
// (mundo, país, região). Tocar chega mais perto; os botões vão direto (app.js, data-holo).
function camadaHolo(e, L, i = 0) {
  const [contorno, grade] = (e.extra || '').split('|');
  const [x, y] = e.ponto;
  return `
      <svg class="holo-camada${i ? '' : ' ativa'}" data-n="${i}" style="transform-origin:${(x / L) * 100}% ${(y / L) * 100}%" viewBox="0 0 ${L} ${L}" aria-hidden="true">
        ${contorno ? `<path class="holo-esfera" d="${contorno}"/>` : ''}${grade ? `<path class="holo-grade" d="${grade}"/>` : ''}
        <path class="holo-terra" d="${e.terra}"/>
        ${e.fronteiras ? `<path class="holo-fronteira" d="${e.fronteiras}"/>` : ''}
        ${e.destaque ? `<path class="holo-pais" d="${e.destaque}"/>` : ''}
        <g transform="translate(${x} ${y}) scale(${L / 240})"><circle class="holo-onda" r="7"/><circle class="holo-onda d2" r="7"/><path class="holo-feixe" d="M-1.2 0L-5-46H5L1.2 0z"/><circle class="holo-ponto" r="3.4"/></g>
      </svg>`;
}
/** 49.99, 36.23 → "49,99° N  36,23° L" */
function coordenadas(h) {
  if (!Number.isFinite(h?.lat) || !Number.isFinite(h?.lon)) return '';
  const en = emIngles();
  const g = (v, mais, menos) => `${numero(Number(Math.abs(v).toFixed(2)))}° ${v >= 0 ? mais : menos}`;
  return `${g(h.lat, 'N', 'S')}, ${g(h.lon, en ? 'E' : 'L', en ? 'W' : 'O')}`;
}
export function holograma(h) {
  if (!h?.escalas?.length) return '';
  const en = emIngles();
  const NOMES = { mundo: en ? 'World' : 'Mundo', pais: en ? 'Country' : 'País', regiao: en ? 'Region' : 'Região' };
  const L = h.tamanho || 240;
  // Longe do mar e das fronteiras, a região seria só uma mancha de cor: fica de fora
  const escalas = h.escalas.filter((e) => e.nome !== 'regiao' || e.fronteiras || (e.terra || '').length > 60);
  const onde = coordenadas(h);
  return `
    <div class="holograma janela" style="${rasgado(11, 12)}" role="group" aria-label="${esc(`${en ? 'Map' : 'Mapa'}: ${h.lugar}`)}">
      <button type="button" class="holo-tela" data-holo="mais" aria-label="${en ? 'Move closer on the map' : 'Chegar mais perto no mapa'}">${escalas.map((e, i) => camadaHolo(e, L, i)).join('')}<span class="holo-luz" aria-hidden="true"></span></button>
      <span class="holo-base" aria-hidden="true"></span>
      <p class="holo-lugar"><strong>${esc(h.lugar)}</strong>${onde ? `<span>${onde}</span>` : ''}</p>
      <div class="holo-passos">${escalas.map((e, i) => `<button type="button" data-holo="${i}" aria-pressed="${!i}">${NOMES[e.nome] || e.nome}</button>`).join('')}</div>
    </div>`;
}

// ---------- Selo de checagem ----------
// Nos destaques, o selo diz O QUE SABEMOS sobre a notícia (blocoSelo, abaixo).
// Na aula, um carimbo redondo diz que o texto foi conferido com as fontes.
const NIVEIS = {
  revisado: { cor: '#45D0C4', icone: 'livro', pt: 'Aula revisada', en: 'Lesson reviewed', aroPt: 'REVISADO', aroEn: 'REVIEWED',
    explicaPt: 'Números, datas e afirmações conferidos com as fontes.', explicaEn: 'Numbers, dates and claims checked against the sources.' },
};
const ICONE_SELO = {
  livro: '<path d="M-10-7c4-1.5 7-1.5 10 1 3-2.5 6-2.5 10-1v14c-4-1.5-7-1.5-10 1-3-2.5-6-2.5-10-1z" /><path d="M0-6v14" />',
};

/** O desenho do selo (SVG): borda recortada, aro com texto e ícone no meio. */
function desenhoSelo(n, en, uid) {
  const pontas = 28;
  const borda = Array.from({ length: pontas * 2 }, (_, i) => {
    const r = i % 2 ? 44 : 48;
    const a = (Math.PI * i) / pontas;
    return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  const aro = `${en ? n.aroEn : n.aroPt} · ONDA · ${en ? 'CHECKED' : 'CHECADO'} ·`;
  return `
    <svg class="selo-desenho" viewBox="0 0 100 100" aria-hidden="true" style="--cor:${n.cor}">
      <defs><path id="aro-${uid}" d="M50,50 m-34,0 a34,34 0 1,1 68,0 a34,34 0 1,1 -68,0"/></defs>
      <polygon class="selo-borda" points="${borda}"/>
      <circle class="selo-anel" cx="50" cy="50" r="40"/>
      <circle class="selo-miolo" cx="50" cy="50" r="27"/>
      <text class="selo-aro"><textPath href="#aro-${uid}" startOffset="0" textLength="211" lengthAdjust="spacing">${esc(aro)}</textPath></text>
      <g class="selo-icone" transform="translate(50 50)">${ICONE_SELO[n.icone]}</g>
    </svg>`;
}

let seloContador = 0;
/** Selo completo: desenho + rótulo + detalhes (gaveta). */
export function seloDaAula(revisao) {
  if (!revisao) return '';
  const en = emIngles();
  const n = NIVEIS.revisado;
  const uid = `s${++seloContador}`;
  const fora = revisao?.fora;
  const resumo = fora
    ? `${fora.confirmados} ${en ? 'of' : 'de'} ${fora.total} ${en ? 'facts confirmed outside Wikipedia' : 'dados confirmados fora da Wikipédia'}${fora.divergentes ? ` · ${fora.divergentes} ${en ? 'disputed' : (fora.divergentes === 1 ? 'divergente' : 'divergentes')}` : ''}`
    : `${revisao.conferidas || 0} ${en ? 'checked' : 'conferidas'} · ${revisao.corrigidas || 0} ${en ? 'fixed' : 'corrigidas'}`;

  const partes = [];
  partes.push(blocoRevisao(revisao));
  if (fora) {
    partes.push(`
      <div class="selo-bloco">
        <p class="rotulo" style="color:var(--acento)">${en ? 'Checked outside Wikipedia' : 'Conferido fora da Wikipédia'}</p>
        <p>${en ? 'The lesson is based on Wikipedia, which anyone can edit. So its numbers, dates and facts were checked in other sources:' : 'A aula usa a Wikipédia como base, que qualquer pessoa pode editar. Por isso, os números, as datas e os fatos foram conferidos em outras fontes:'}</p>
        <div class="selo-numeros">
          <div><strong>${fora.confirmados}</strong><span>${en ? 'confirmed' : 'confirmados'}</span></div>
          <div><strong style="color:#F2A65A">${fora.divergentes}</strong><span>${en ? 'disagree' : 'divergentes'}</span></div>
          <div><strong style="color:var(--texto-3)">${fora.semMencao}</strong><span>${en ? 'not mentioned' : 'sem menção'}</span></div>
        </div>
        <div class="selo-paises">${fora.fontes.map((f) => `<a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.nome)}</a>`).join('')}</div>
        ${fora.divergencias?.length ? `<ul class="selo-correcoes">${fora.divergencias.map((d) => `
          <li><p class="subtitulo">${en ? 'Wikipedia' : 'Wikipédia'}: ${esc(d.dado)}</p><p>⚠ ${esc(d.fonte)}: ${esc(d.diz)}</p></li>`).join('')}</ul>` : ''}
      </div>`);
  }
  partes.push(`<p class="subtitulo selo-limite">${en ? 'No check guarantees 100% truth: it measures whether independent sources agree.' : 'Nenhuma checagem garante 100% de verdade: ela mede se fontes independentes concordam.'}</p>`);

  return `
    <details class="carimbo" style="--cor:${n.cor}">
      <summary>
        ${desenhoSelo(n, en, uid)}
        <span class="selo-texto"><strong>${esc(en ? n.en : n.pt)}</strong><small>${esc(resumo)}</small><em>${en ? 'Tap for details' : 'Toque para ver a checagem'}</em></span>
      </summary>
      <div class="selo-detalhes">${partes.join('')}</div>
    </details>`;
}

/** O que o revisor conferiu e mudou no texto. */
function blocoRevisao(revisao) {
  const en = emIngles();
  return `
      <div class="selo-bloco">
        <p class="rotulo" style="color:var(--acento)">${en ? 'Is the text faithful to the sources?' : 'O texto está fiel às fontes?'}</p>
        <p>${en ? `A second AI checked ${revisao.conferidas} claims against the sources and fixed ${revisao.corrigidas}.` : `Uma segunda IA conferiu ${revisao.conferidas} afirmações com as fontes e corrigiu ${revisao.corrigidas}.`}</p>
        ${revisao.itens?.length ? `<ul class="selo-correcoes">${revisao.itens.map((c) => `
          <li><p class="subtitulo">${esc(c.explicacao)}</p><p><s>${esc(c.antes)}</s></p><p>→ ${esc(c.depois)}</p></li>`).join('')}</ul>` : ''}
      </div>`;
}

/**
 * O selo dos destaques: o que sabemos, nunca "é verdade" (regra em
 * coletor/checagem.mjs). Só "varios" é verde. As edições de antes de 23/12
 * usavam outra regra (só contava países) e aparecem como checagem antiga.
 */
export function textoDoSelo(c) {
  if (!c?.nivel) return null;
  const en = emIngles();
  const quem = c.quem || '';
  const outros = c.outros || 0;
  const checador = (c.checagens || []).find((x) => x.desmente)?.checador || '';
  const T = {
    contestado: ['perigo', 'Contestado', 'Disputed', `${checador || 'Uma agência de checagem'} contesta esta história.`, `${checador || 'A fact-checking agency'} disputes this story.`],
    relato: ['atencao', 'Relato de um veículo', 'Single-outlet report',
      quem ? `Quem apurou foi: ${quem}.${outros > 1 ? ` Outros ${outros} repetem.` : ''}` : 'Os jornais citam uma reportagem ou fontes sem nome.',
      quem ? `Reported by ${quem}.${outros > 1 ? ` ${outros} others repeat it.` : ''}` : 'Outlets cite one report or unnamed sources.'],
    lado: ['atencao', 'Versão de um lado', 'One side’s claim', `Quem diz é ${quem || 'um dos envolvidos'}. Não achamos confirmação de fora.`, `The claim comes from ${quem || 'one of the parties'}. We found no outside confirmation.`],
    opostas: ['atencao', 'Versões opostas', 'Conflicting accounts', 'Vários veículos contam, mas um envolvido nega.', 'Several outlets report it, but one party denies it.'],
    varios: ['bom', 'Vários veículos contam', 'Widely reported',
      `${c.veiculos} veículos${c.paises > 1 ? ` de ${c.paises} países` : ''} contam o fato, sem sinal de que copiem um só.`,
      `${c.veiculos} outlets${c.paises > 1 ? ` from ${c.paises} countries` : ''} report it, with no sign of copying a single source.`],
    publicaram: ['neutro', 'Vários veículos publicaram', 'Published by several outlets', 'A origem da informação não foi conferida, ou não ficou clara.', 'Where the information came from was not checked, or is not clear.'],
    pouca: ['neutro', 'Pouca cobertura', 'Little coverage', `Só ${c.veiculos} veículos contaram até agora.`, `Only ${c.veiculos} outlets have reported it so far.`],
    sem: ['neutro', 'Checagem não feita', 'Not checked', 'A checagem falhou hoje. Leia com cuidado.', 'The check failed today. Read with care.'],
    antiga: ['neutro', 'Checagem antiga', 'Old check', 'Neste dia, o Onda só contava em quantos países a notícia saiu. Isso não prova que é verdade.', 'On this day Onda only counted how many countries carried the story. That does not prove it.'],
  };
  const [tom, pt, ing, detPt, detEn] = T[c.regra === 2 || c.nivel === 'contestado' ? c.nivel : 'antiga'] || T.sem;
  // Diz o que foi negado; sem essa informação, não dá a entender que tudo foi negado
  const nega = c.nega ? (en ? ` ${c.nega} denies ${c.negaOQue || 'at least part of it'}.` : ` ${c.nega.charAt(0).toUpperCase()}${c.nega.slice(1)} nega ${c.negaOQue || 'ao menos parte da história'}.`) : c.negado && c.nivel !== 'opostas' ? (en ? ' One party denies it.' : ' Um envolvido nega.') : '';
  return { tom, titulo: en ? ing : pt, detalhe: (en ? detEn : detPt) + nega, antiga: c.regra !== 2 };
}

/** O selo em uma linha, para os cartões. */
export function seloMini(checagem) {
  const x = textoDoSelo(checagem);
  return x && !(x.antiga && x.tom === 'neutro') ? `<span class="sinal ${x.tom}">${esc(x.titulo)}</span>` : '';
}

/** O selo inteiro: aparece uma vez, junto das fontes. */
function blocoSelo(c, revisao) {
  const x = textoDoSelo(c);
  const en = emIngles();
  const checagens = c?.checagens || [];
  const detalhes = [
    checagens.length ? `<p class="rotulo">${en ? 'Fact-checkers' : 'Agências de checagem'}</p><ul class="selo-checagens">${checagens.map((k) => `<li class="${k.desmente ? 'desmente' : ''}"><a href="${esc(k.link)}" target="_blank" rel="noopener noreferrer"><strong>${esc(k.checador)}</strong> ${esc(k.titulo)}</a></li>`).join('')}</ul>` : '',
    revisao ? blocoRevisao(revisao) : '',
    `<p class="subtitulo">${en ? 'No check guarantees the truth: it shows who told the story and whether anyone denies it.' : 'Nenhuma checagem garante a verdade: ela mostra quem contou a história e se alguém nega.'}</p>`,
  ].join('');
  return `
    ${x ? `<div class="selo-frase"><p class="sinal ${x.tom}">${esc(x.titulo)}</p><p>${esc(x.detalhe)}</p></div>` : ''}
    ${linhaAbre(en ? 'How we checked' : 'Como conferimos', revisao ? (en ? `Text checked by another AI: ${revisao.corrigidas} fixes` : `Texto conferido por outra IA: ${revisao.corrigidas} ${revisao.corrigidas === 1 ? 'correção' : 'correções'}`) : '', detalhes)}`;
}

/** Números e datas em negrito: o olho acha a informação no meio do texto (recebe texto já protegido por esc). */
const comNumeros = (html) => html.replace(/(^|[\s(“"])((?:US\$|R\$|€|£)?\s?\d+(?:[.,]\d+)*(?:\s?%)?(?: (?:mil|milhões|milhão|bilhões|bilhão|trilhões|trilhão|anos|meses|dias|horas|mortos|feridos|pessoas|votos|países|million|billion|trillion|years|months|days|hours|dead|people|votes|countries)\b)?(?: a \d+\b)?)(?=[\s.,;:)”"!?]|$)/g, (tudo, antes, n, onde) => (/^\s?(?:1[5-9]|20)\d{2}$/.test(n) || /^ de (?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/i.test(html.slice(onde + tudo.length)) ? tudo : `${antes}<b>${n}</b>`)); // ano e dia do mês ficam normais

/** O mesmo texto em blocos menores: parágrafo comprido quebra a cada duas frases. Nada é cortado. */
function emBlocos(x) {
  return semMarcas(x).split(/\n+/).filter(Boolean).flatMap((p) => {
    if (p.split(/\s+/).length <= 50) return [p.trim()];
    const frases = p.split(/(?<=[a-zà-ú0-9)”"]{2}[.!?]["”]?)\s+(?=["“]?[A-ZÀ-Ú])/);
    const blocos = [];
    for (let i = 0; i < frases.length; i += 2) blocos.push(frases.slice(i, i + 2).join(' '));
    return blocos;
  });
}

/** Fileira que desliza de lado; com um item só, ele ocupa a largura toda. */
const fileira = (itens, rotulo, classe = '') => (itens.length ? `<div class="fileira ${classe} ${itens.length === 1 ? 'um-so' : ''}" role="group" aria-label="${esc(rotulo)}" ${itens.length > 1 ? 'tabindex="0"' : ''}>${itens.join('')}</div>` : '');

/** Fim da leitura: o que ainda falta ler hoje. */
export function continuar(passos, atual) {
  const outros = passos.filter((p) => p.id !== atual);
  if (!outros.length) return '';
  const en = emIngles();
  return `<section class="parte continuar" data-lido="${esc(atual)}"><h2>${en ? 'Keep going' : 'Continue por aqui'}</h2>
    <div class="continuar-lista">${outros.map((p) => `<a href="${esc(p.href)}" style="--cor:${p.cor}">${iconeParte(p.icone, p.cor)}<span><small>${esc(p.nome)}</small><strong>${esc(p.titulo)}</strong></span>${p.feito ? `<em>${en ? 'Done' : 'Feito'}</em>` : ''}</a>`).join('')}</div></section>`;
}

/** Início: a sua leitura do dia em bolinhas que se completam. */
export function trilhaDoDia(passos) {
  if (passos.length < 2) return '';
  const en = emIngles();
  const feitos = passos.filter((p) => p.feito).length;
  return `<nav class="trilha" aria-label="${en ? 'Your reading today' : 'Sua leitura de hoje'}">
    <p><strong>${en ? 'Your reading today' : 'Sua leitura de hoje'}</strong><span>${feitos === passos.length ? (en ? 'All done!' : 'Tudo feito!') : `${feitos} ${en ? 'of' : 'de'} ${passos.length}`}</span></p>
    <div>${passos.map((p) => `<a href="${esc(p.href)}" class="${p.feito ? 'feito' : ''}" style="--cor:${p.cor}">${iconeParte(p.feito ? 'check' : p.icone, p.cor)}<span>${esc(p.nome)}</span>${p.feito ? `<span class="so-leitor">${en ? '(done)' : '(feito)'}</span>` : ''}</a>`).join('')}</div></nav>`;
}

/** Linha que abre com um toque, com uma prévia do que há dentro. */
const linhaAbre = (titulo, previa, corpo) => (corpo ? `
  <details class="linha-abre"><summary><span><strong>${titulo}</strong>${previa ? `<small>${esc(previa)}</small>` : ''}</span></summary><div class="linha-abre-corpo">${corpo}</div></details>` : '');

/** O texto só repete o efeito ("não muda o seu dia")? Então aparece uma vez só. */
const soOEfeito = (x) => /^(?:n[ãa]o muda o seu dia(?: a dia)?|it does not change your (?:day|daily life))\.?$/i.test(String(x || '').trim());

/** O efeito no seu dia, em palavras (o número fica em "Ver as notas"). */
export function efeitoNoDia(nota, tipo = '') {
  const en = emIngles();
  const n = Number(nota?.nota ?? nota);
  if (tipo === 'nenhum' || n === 0) return en ? 'It does not change your day' : 'Não muda o seu dia';
  if (tipo === 'risco') return en ? 'It could change your day' : 'Pode mudar o seu dia';
  if (!Number.isFinite(n)) return '';
  const i = n <= 2 ? 0 : n <= 4 ? 1 : n <= 6 ? 2 : 3;
  return (en ? ['It barely changes your day', 'It changes your day a little', 'It changes part of your day', 'It changes your day']
    : ['Quase não muda o seu dia', 'Muda pouco o seu dia', 'Muda uma parte do seu dia', 'Muda o seu dia'])[i];
}

/** "8 matérias de 4 veículos": "Estadão · Esportes" e "Estadão" são um veículo só. */
const veiculoDe = (nome) => String(nome || '').split(' · ')[0] // igual a veiculoDe em coletor/checagem.mjs
  .replace(/^(BBC|DW|RFI|g1|Folha|Estadão|Veja|CartaCapital|Gazeta do Povo) .*$/, '$1').replace(/ \((inglês|espanhol)\)$/, '');
const contarVeiculos = (fontes) => new Set((fontes || []).filter((f) => !f.antes).map((f) => veiculoDe(f.fonte))).size;
function contagemFontes(fontes) {
  const en = emIngles();
  const m = (fontes || []).filter((f) => !f.antes).length; const v = contarVeiculos(fontes);
  return en ? `${m} ${m === 1 ? 'article' : 'articles'} from ${v} ${v === 1 ? 'outlet' : 'outlets'}` : `${m} ${m === 1 ? 'matéria' : 'matérias'} de ${v} ${v === 1 ? 'veículo' : 'veículos'}`;
}

/** Marquinha de um dado conferido fora da Wikipédia: ✓ confirmado ou ⚠ divergente. */
export function marcaFora(c) {
  if (!c || c.status === 'sem_mencao') return '';
  const en = emIngles();
  if (c.status === 'confirmado') return `<small class="marca-fora ok" title="${en ? 'Also confirmed by' : 'Também confirmado por'} ${esc(nomeDaFonte(c.fonte))}">✓ ${esc(nomeDaFonte(c.fonte))}</small>`;
  return `<small class="marca-fora diverge">⚠ ${esc(nomeDaFonte(c.fonte))}${c.diz ? `: ${esc(c.diz)}` : ''}</small>`;
}

/** Fatos rápidos: quadradinhos com rótulo e valor. */
function fatosRapidos(lista) {
  const itens = lista.filter((f) => f.valor);
  if (!itens.length) return '';
  return `<div class="fatos-rapidos" style="--qtd:${itens.length}">${itens.map((f) => `<div><small>${esc(f.rotulo)}</small><strong>${esc(f.valor)}</strong>${marcaFora(f.checagem)}</div>`).join('')}</div>`;
}

// Cor de cada tema na aba Explorar
const COR_TEMA = {
  conflitos: '#C2554F', diplomacia: '#4F86C6', economia: '#2E9E5B', energia: '#D98B3A', politica: '#8A7FD1',
  tecnologia: '#1FA594', clima: '#5A9E3A', direitos: '#C2557A', midia: '#B07ACC', saude: '#3FA3C9', outros: '#6B7F92',
};

// Ícone desenhado para cada assunto (traço simples, cor do texto)
const ICONES_TEMA = {
  conflitos: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  diplomacia: '<path d="M3 12l4-4 4 3 3-3 7 4"/><path d="M7 8l-4 4 6 6 2-2M21 12l-6 6-2-2"/><path d="M11 16l2 2"/>',
  economia: '<path d="M4 20V4M4 20h16"/><path d="M7 15l4-4 3 3 5-6"/><path d="M15 8h4v4"/>',
  energia: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
  politica: '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10"/><path d="M2 10l10-6 10 6z"/>',
  tecnologia: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  clima: '<path d="M5 19c8 0 14-6 14-15C10 4 5 9 5 15c0 1.5.4 2.8 1 4"/><path d="M5 19c2-4 5-7 9-9"/>',
  direitos: '<path d="M12 3v18M6 21h12M4 7h16"/><path d="M6 7l-3 6a3 3 0 0 0 6 0zM18 7l-3 6a3 3 0 0 0 6 0z"/>',
  midia: '<path d="M3 10v4h3l7 4V6L6 10z"/><path d="M17 8a5 5 0 0 1 0 8M20 5a9 9 0 0 1 0 14"/>',
  saude: '<path d="M20.8 6.6a5 5 0 0 0-8.8-2.4 5 5 0 0 0-8.8 2.4C2.5 11 12 20 12 20s9.5-9 8.8-13.4z"/><path d="M7 11h3l1.5-2.5 2 5 1.5-2.5h2"/>',
  outros: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
};
function iconeTema(id, tamanho = 54) {
  return `<svg class="ilustra" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES_TEMA[id] || ICONES_TEMA.outros}</svg>`;
}

/** Logotipo da fonte (o ícone do próprio site dela); se falhar, as iniciais. */
function logoFonte(nome, dominio) {
  const iniciais = nome.replace(/^The /, '').split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const img = dominio
    ? `<img src="https://www.google.com/s2/favicons?domain=${esc(dominio)}&sz=64" alt="" loading="lazy" referrerpolicy="no-referrer" onload="if(this.naturalWidth<24)this.remove()" onerror="this.remove()">`
    : '';
  // Sem ícone, as iniciais numa cor que é sempre a mesma para cada jornal
  const cor = ['#13628A', '#A34A00', '#6A4BB0', '#1E6B49', '#A3304F', '#0A5F6B'][[...nome].reduce((s, c) => s + c.charCodeAt(0), 0) % 6];
  return `<span class="logo-fonte" style="background:${cor};color:#fff"><span>${esc(iniciais)}</span>${img}</span>`;
}

// ---------- Peças reaproveitadas ----------

/**
 * Imagem com crédito. Sem foto (ou se a foto falhar), aparece uma
 * ilustração na cor da região. Nunca usamos foto inventada.
 * A foto entra com um "fade" quando termina de carregar.
 */
function imagem({ url, credito, regiao, nomeRegiao, classe = '', comCredito = true }) {
  const foto = url
    ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.add('carregou')" onerror="this.remove()">`
      + (comCredito && credito ? `<span class="credito">Foto: ${esc(credito)}</span>` : '')
    : '';
  return `<div class="imagem ${classe}" style="--cor:${corRegiao(regiao)}"><span class="sem-foto">${esc(nomeRegiao || 'Mundo')}</span>${foto}</div>`;
}

function etiquetaRegiao(regiao, dados, extra = '') {
  return `<span class="etiqueta regiao ${extra}" style="--cor:${corRegiao(regiao)}">${esc(dados.nomesRegioes[regiao] || regiao)}</span>`;
}
function etiquetaTema(tema, dados, extra = '') {
  if (!tema || tema === 'outros') return '';
  return `<span class="etiqueta ${extra}">${esc(dados.nomesTemas[tema] || tema)}</span>`;
}

/** Cabeçalho comum das telas */
function cabecalho(rotulo, titulo, subtitulo = '', classeRotulo = '') {
  return `
    <p class="rotulo ${classeRotulo}">${t(rotulo)}</p>
    <h1 class="titulo-tela">${t(titulo)}</h1>
    ${subtitulo ? `<p class="subtitulo">${subtitulo}</p>` : ''}`;
}

/** A manchete no idioma do app (a tradução vem de coletor/manchetes.mjs; o original fica na lista de fontes). */
export const tituloDe = (fato) => (!emIngles() && fato?.tituloPt) || fato?.titulo || '';
/** "3 veículos" ou o nome do único que contou. */
const quemContou = (f) => (f.fontes > 1 ? `${f.fontes} ${emIngles() ? 'outlets' : 'veículos'}` : esc(veiculoDe(f.materias?.[0]?.fonte)));

/** Uma notícia em uma linha: caderno (opcional), manchete, quem contou e foto pequena. */
function linhaNoticia({ titulo, meta = '', caderno = '', area = '', imagem: foto = '', fato = '', href = '', resumo = '', grande = false }) {
  const abre = href ? `<a href="${href}"` : `<button type="button" data-fato="${esc(fato)}"`;
  const [, , icone, cor] = caixaDe(caderno || area || 'geopolitica');
  return `<li${grande ? ' class="li-grande"' : ''}>${abre} class="linha-noticia${grande ? ' grande' : ''}"><span class="linha-texto">${caderno ? `<small class="de-caderno" style="--cor:${caixaDe(caderno)[3]}">${esc(nomeCaixa(caderno))}</small>` : ''}<strong>${esc(titulo)}</strong>${resumo ? `<span class="resuminho">${esc(resumo)}</span>` : ''}${meta ? `<small>${meta}</small>` : ''}</span><span class="linha-foto" style="--cor:${cor}">${iconeParte(icone, '#fff')}${foto ? `<img src="${esc(foto)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span></${href ? 'a' : 'button'}></li>`;
}
/** O resumo que o próprio veículo publicou, quando está na mesma língua do título mostrado. */
export function resuminho(f) {
  const texto = resumoLimpo(f.resumo).trim();
  const idioma = f.resumoIdioma || f.materias?.[0]?.idioma;
  if (texto.length < 50 || texto.startsWith(tituloDe(f)) || /(?:REUTERS|AFP|AP|Getty(?: Images)?|EFE|Estadão Conteúdo|Agência \w+)\s*\/|\b(?:Foto|Photo|Crédito):/.test(texto)) return ''; // legenda de foto não é resumo
  return f.tituloPt && !emIngles() && idioma !== 'pt' ? '' : texto;
}
const linhaDoFato = (f, extra = {}) => linhaNoticia({ titulo: tituloDe(f), resumo: resuminho(f), area: f.area, meta: `${quemContou(f)} · ${tempoRelativo(f.maisRecente)}`, imagem: f.imagem, fato: f.id, ...extra });

/** Lista com as primeiras à vista e o resto atrás de "Ver mais". */
function listaNoticias(fatos, quantas = 8) {
  const en = emIngles();
  const resto = fatos.slice(quantas);
  return `<ul class="linhas-noticias">${fatos.slice(0, quantas).map(linhaComRitmo).join('')}</ul>
    ${resto.length ? `<details class="ver-mais"><summary>${en ? `See ${resto.length} more` : `Ver mais ${resto.length}`}</summary><ul class="linhas-noticias">${resto.map(linhaComRitmo).join('')}</ul></details>` : ''}`;
}
/** De quatro em quatro, uma notícia com a foto grande: a lista não fica toda igual. */
const linhaComRitmo = (f, i) => linhaDoFato(f, { grande: i % 4 === 2 && Boolean(f.imagem) });

/** Linha de uma lista de fatos (Buscar, gavetas). */
function itemFato(fato, dados, i) {
  return `
    <li style="--i:${Math.min(i, 10)}">
      <button class="item" type="button" data-fato="${esc(fato.id)}">
        <div>
          <h3>${esc(tituloDe(fato))}</h3>
          <div class="meta">
            <span class="${fato.fontes > 1 ? 'forte' : ''}">${quemContou(fato)}</span>
            <span>·</span><span>${esc(dados.nomesRegioes[fato.regioes[0]] || '')}</span>
            <span>·</span><span>${tempoRelativo(fato.maisRecente)}</span>
          </div>
        </div>
        ${imagem({ url: fato.imagem, regiao: fato.regioes[0], nomeRegiao: dados.nomesRegioes[fato.regioes[0]], comCredito: false })}
      </button>
    </li>`;
}

export function listaDeFatos(fatos, dados, limite) {
  if (!fatos.length) return '<p class="vazio">' + t('Nada por aqui.') + '</p>';
  const resto = fatos.length - limite;
  return `
    <ul class="lista cascata">${fatos.slice(0, limite).map((f, i) => itemFato(f, dados, i)).join('')}</ul>
    ${resto > 0 ? `<button class="botao largo mais" type="button" data-mais>Mostrar mais (${numero(resto)})</button>` : ''}`;
}

// ---------- HOJE ----------

/** "Bom dia", "Boa tarde" ou "Boa noite", pela hora de Brasília. */
function saudacao() {
  const horaBR = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date())) % 24;
  if (emIngles()) return horaBR < 5 ? 'Good evening' : horaBR < 12 ? 'Good morning' : horaBR < 18 ? 'Good afternoon' : 'Good evening';
  return horaBR < 5 ? 'Boa noite' : horaBR < 12 ? 'Bom dia' : horaBR < 18 ? 'Boa tarde' : 'Boa noite';
}

// ---------- Abas do jornal ----------
// Geopolítica é o Hoje de sempre (destaque, análise, tema). As outras áreas
// mostram as notícias e os artigos das fontes de cada uma.
export const AREAS_JORNAL = ['geopolitica', 'brasil', 'economia', 'esporte', 'ciencia', 'tecnologia', 'saude', 'educacao', 'musica', 'cultura', 'games', 'cinema'];

/** Título de jornal com a pílula do caderno (cor e ícone). */
const rotuloCaderno = (a) => `<span class="rotulo-caderno" style="--cor:${caixaDe(a)[3]}">${esc(nomeCaixa(a))}</span>`;

/** A linha de onda desenhada (marca do Onda): embaixo do nome e entre as seções. */
export const ondaDesenho = (classe = 'onda-linha') => `<svg class="${classe}" viewBox="0 0 600 24" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12 C 50 0, 100 0, 150 12 S 250 24, 300 12 S 400 0, 450 12 S 550 24, 600 12"/></svg>`;

/** Grade dos cadernos: ícone, cor, quantas notícias e a manchete de cada um. */
function gradeCadernos(cadernos, { pequena = false, atual = '' } = {}) {
  const en = emIngles();
  return `<div class="grade-cadernos${pequena ? ' pequena' : ''}">${AREAS_JORNAL.map((a) => {
    const [, , icone, cor] = caixaDe(a);
    const top = (cadernos?.[a] || [])[0];
    return `
      <a class="ilha-caderno${a === atual ? ' atual' : ''}" href="#area/${a}" style="--cor:${cor}">
        <span class="ilha-topo">${iconeParte(icone, '#fff')}<strong>${esc(nomeCaixa(a))}</strong></span>
        ${!pequena && top ? `<span class="ilha-manchete">${esc(top.titulo)}</span>` : ''}
        ${!pequena ? `<small>${top ? (en ? 'Open section' : 'Abrir caderno') : (en ? 'Arriving soon' : 'Chegando')}</small>` : ''}
      </a>`;
  }).join('')}</div>`;
}

/** Cabeçalho dos cadernos: volta para a primeira página e troca de caderno. */
export function trocaCaderno(atual, cadernos = null) {
  const en = emIngles();
  return `
    <div class="troca-caderno">
      <a class="volta-primeira" href="#hoje"><span class="icone i-voltar" aria-hidden="true"></span>${en ? 'Home' : 'Início'}</a>
      <details class="menu-cadernos">
        <summary>${en ? 'Sections' : 'Cadernos'}<span class="icone i-seta" aria-hidden="true"></span></summary>
        ${gradeCadernos(cadernos, { pequena: true, atual })}
      </details>
    </div>`;
}

// ---------- Páginas de leitura (destaque e destaque do caderno) ----------

/** Capa de revista: a foto inteira com o título, a linha fina e os logos por cima. */
function capaLeitura({ area = 'geopolitica', imagem: foto = '', credito = '', chapeu = '', titulo = '', frase = '', meta = '', selo = '' }) {
  const en = emIngles();
  return `
    <header class="capa-leitura" style="--cor:${caixaDe(area)[3]}">
      ${foto ? `<img class="capa-leitura-foto" src="${esc(foto)}" alt="" referrerpolicy="no-referrer" onload="this.classList.add('carregou')" onerror="this.remove()">` : `<span class="farol-sem-foto">${iconeParte(caixaDe(area)[2], '#fff')}</span>`}
      <button class="voltar-flutuante" type="button" data-voltar aria-label="${en ? 'Back' : 'Voltar'}"><span class="icone i-voltar" aria-hidden="true"></span></button>
      ${credito ? `<span class="credito">${en ? 'Photo' : 'Foto'}: ${esc(credito)}</span>` : ''}
      <div class="capa-leitura-texto">
        <p class="heroi-chapeu">${area === 'geopolitica' ? '' : rotuloCaderno(area)}<span>${chapeu}</span></p>
        <h1>${esc(titulo)}</h1>
        ${frase ? `<p class="heroi-linha-fina">${esc(frase)}</p>` : ''}
        ${meta || selo ? `<p class="capa-meta">${selo}${meta ? `<span>${esc(meta)}</span>` : ''}</p>` : ''}
      </div>
    </header>`;
}

// ---------- Fotos e vídeos ----------
// O vídeo aparece só como capa (a imagem do YouTube) com o play; ele só
// carrega quando a pessoa toca (assim a tela fica leve e não gasta dados).

/** Capa de vídeo do YouTube que vira o vídeo ao tocar. */
export function videoLeve(v, { grande = false } = {}) {
  if (!v?.id) return '';
  const en = emIngles();
  return `
    <button class="video-leve${grande ? ' grande' : ''}" type="button" data-video="${esc(v.id)}" aria-label="${en ? 'Play video' : 'Ver o vídeo'}: ${esc(v.titulo)}">
      <img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">
      <span class="play" aria-hidden="true"></span>
      <span class="video-info"><strong>${esc(String(v.titulo).replace(/\s+\|\s+[^|]*$/, ''))}</strong><small>${esc(v.canal)}${v.publicado ? ` · ${tempoRelativo(v.publicado)}` : ''}</small></span>
    </button>`;
}

/** Seção "Fotos e vídeo": os vídeos e uma galeria (toque na foto para ver grande). */
export function blocoMidia(midia, fotosDasMaterias = [], { cor = 'var(--acento)', titulo = '', semTitulo = false } = {}) {
  const en = emIngles();
  const videos = midia?.videos || [];
  const fotos = [...fotosDasMaterias, ...(midia?.fotos || [])].filter((f, i, a) => f?.url && a.findIndex((x) => x.url === f.url) === i).slice(0, 10);
  if (!videos.length && !fotos.length) return '';
  return `
    <section class="${semTitulo ? '' : 'cartao-parte '}bloco-midia" style="--cor:${cor}">
      ${semTitulo ? '' : `<div class="bloco-cabeca">${iconeParte('olho', cor)}<h2>${titulo || (en ? 'Photos and video' : 'Fotos e vídeo')}</h2></div>`}
      ${videos.map((v, i) => videoLeve(v, { grande: i === 0 })).join('')}
      ${fotos.length ? `<div class="galeria">${fotos.map((f) => `
        <figure><button type="button" class="foto-botao" data-foto="${esc(f.url)}" data-legenda="${esc(f.legenda || '')}" data-credito="${esc(f.credito || '')}"><img src="${esc(f.url)}" alt="${esc(f.legenda || '')}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></button>
          <figcaption>${f.legenda ? `<span class="legenda">${esc(f.legenda.replace(/\s*(?:in context at\s*)?(?:https?:\/\/|www\.)\S+/gi, ''))}</span>` : ''}${f.link ? `<a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.credito)}</a>` : esc(f.credito || '')}</figcaption></figure>`).join('')}</div>` : ''}
    </section>`;
}

/** Resumo sem restos de HTML (alguns feeds mandam pedaços de tag no resumo). */
const resumoLimpo = (s) => String(s || '')
  .replace(/<\/?[a-zA-Z][^>]*>?/g, ' ')
  .replace(/[\w:-]+="[^"]*"/g, ' ')
  .replace(/\s*\/?>/g, ' ')
  .replace(/\s{2,}/g, ' ').trim();

/** Topo de cada caderno: voltar, trocar de caderno, o nome e a hora. */
export function faixaCaderno(area, subtitulo = '') {
  return `
    <header class="topo-caderno" style="--cor:${caixaDe(area)[3]}">
      <span class="cabeca-papel" style="${rasgado(17, 10)}" aria-hidden="true"></span>${RECORTES[caixaDe(area)[2]] ? `<span class="caderno-figura" aria-hidden="true">${recorte(RECORTES[caixaDe(area)[2]])}</span>` : ''}
      ${trocaCaderno(area)}
      <h1>${esc(nomeCaixa(area))}</h1>
      ${subtitulo ? `<p>${subtitulo}</p>` : ''}
      ${marAnimado()}
    </header>`;
}

/** O mesmo topo dos cadernos, para Buscar, Temas e Meu Onda. */
/** O céu do Onda muda com a hora: amanhecer, dia, entardecer e noite. */
function ceu() {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date())) % 24;
  return h >= 5 && h < 8 ? 'amanhecer' : h >= 8 && h < 16 ? 'dia' : h >= 16 && h < 19 ? 'entardecer' : 'noite';
}
/** Topo das três abas: título em cima do mar. */
const topoMar = (titulo, sub = '', { cor = '', corpo = '', figuras = [] } = {}) => `
    <header class="topo-mar ${cor ? 'com-cor' : `ceu-${ceu()}`}"${cor ? ` style="--cor:${cor}"` : ''}>
      ${cor ? '' : `<span class="astro" aria-hidden="true"></span>${ceu() === 'noite' ? '<span class="estrelas" aria-hidden="true"></span>' : ''}`}
      ${figuras.length ? `<div class="topo-figuras" aria-hidden="true">${figuras.map((f, i) => recorte(f, `f${i}`)).join('')}</div>` : ''}
      <h1>${titulo}</h1>${sub ? `<p>${sub}</p>` : ''}${corpo}${marAnimado()}
    </header>`;
/** Cabeçalho do Início: jornal à esquerda; à direita o papel rasga e mostra, em holograma, onde o dia aconteceu. */
function cabecalhoJornal(dados, mapa) {
  const en = emIngles();
  const mundo = mapa?.[0].escalas[0];
  const janela = mundo ? `<a class="cabeca-janela janela" href="${esc(mapa[1])}" aria-label="${esc(`${en ? 'On the map today' : 'No mapa hoje'}: ${mapa[0].lugar}`)}">${camadaHolo(mundo, mapa[0].tamanho || 240)}<span class="holo-luz" aria-hidden="true"></span><span class="cabeca-lugar">${esc(lugarCurto(mapa[0].lugar))}</span></a>`
    : `<div class="cabeca-figura" aria-hidden="true">${recorte('newspaper')}</div>`;
  return `
    <header class="cabeca-jornal ceu-${ceu()}">
      <span class="cabeca-papel" style="${rasgado(21, 9)}" aria-hidden="true"></span>
      <h1>${saudacao()}</h1>${janela}
      ${mundo ? `<span class="cabeca-recortes" aria-hidden="true">${recorte('newspaper', 'f0')}${recorte('ship', 'f1')}</span>` : ''}
      <p class="cabeca-data"><span>${esc(dataPorExtenso(dados.dataReferencia))}</span><span>${en ? 'Updated at' : 'Atualizado às'} ${hora(dados.geradoEm)}</span></p>
    </header>`;
}
/** Números seus, com ícone e cor. */
const conquistas = (lista) => `<ul class="conquistas">${lista.map(([n, nome, icone, cor]) => `<li class="${n ? '' : 'zero'}" style="--cor:${cor}">${iconeParte(icone, cor)}<strong>${n}</strong><span>${nome}</span></li>`).join('')}</ul>`;
const atalhoCor = (href, titulo, sub, icone, cor) => `<a class="atalho-cor" href="${href}" style="--cor:${cor}">${iconeParte(icone, '#fff')}<strong>${titulo}</strong><small>${sub}</small></a>`;
/** Tela vazia que convida a fazer alguma coisa. */
const vazioVivo = (icone, titulo, texto, href, botao) => `<div class="vazio-vivo">${iconeParte(icone, 'var(--acento)')}<strong>${titulo}</strong><p>${texto}</p>${href ? `<a class="botao" href="${href}">${botao}</a>` : ''}</div>`;
const topoSimples = (titulo, sub = '', cor = 'var(--acento)') => `
    <header class="topo-caderno topo-simples" style="--cor:${cor}"><h1>${titulo}</h1>${sub ? `<p>${sub}</p>` : ''}</header>`;


/** O mar animado do topo: três camadas de onda que se mexem devagar. */
const marAnimado = () => `
  <svg class="mar-ondas" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
    <path class="onda-1" d="M0 58 Q 150 24 300 58 T 600 58 T 900 58 T 1200 58 T 1500 58 T 1800 58 T 2100 58 T 2400 58 V120 H0 Z"/>
    <path class="onda-2" d="M0 76 Q 150 50 300 76 T 600 76 T 900 76 T 1200 76 T 1500 76 T 1800 76 T 2100 76 T 2400 76 V120 H0 Z"/>
    <path class="onda-3" d="M0 96 Q 150 80 300 96 T 600 96 T 900 96 T 1200 96 T 1500 96 T 1800 96 T 2100 96 T 2400 96 V120 H0 Z"/>
  </svg>`;

/** Logos das fontes, um por cima do outro (como avatares), e quantas são. */
function logosFontes(nomes = [], dados, total = 0) {
  const unicos = nomes.filter((x, i) => nomes.findIndex((y) => veiculoDe(y) === veiculoDe(x)) === i).slice(0, 4);
  if (!unicos.length) return '';
  const en = emIngles();
  const n = total || new Set(nomes.map(veiculoDe)).size;
  return `<span class="logos-fontes">${unicos.map((nome) => logoFonte(nome, dados.dominios?.[nome])).join('')}<small>${n} ${n === 1 ? (en ? 'outlet' : 'veículo') : (en ? 'outlets' : 'veículos')}</small></span>`;
}

/** Título de seção do jornal: chapéu pequeno com a onda + título grande. */
const tituloSecao = (chapeu, titulo, link = '') => `
  <div class="secao-jornal-cabeca">
    <div><span class="chapeu">${ondaDesenho('onda-mini')}${chapeu}</span><h2>${titulo}</h2></div>
    ${link}
  </div>`;

/** A foto grande com o título por cima (Início e topo de cada caderno). */
function manchete({ area, href = '', fato = '', imagem: foto = '', credito = '', chapeu = '', titulo, frase = '', efeito = '', selo = '', meta = '', rotulo = true }) {
  const en = emIngles();
  const [abre, fecha] = href ? [`<a class="heroi-capa" href="${href}">`, '</a>'] : [`<button class="heroi-capa" type="button" data-fato="${esc(fato)}">`, '</button>'];
  return `
    <section class="heroi heroi-leve" style="--cor:${caixaDe(area)[3]}">${abre}
      ${foto ? `<img src="${esc(foto)}" alt="" referrerpolicy="no-referrer" onload="this.classList.add('carregou')" onerror="this.remove()">` : `<span class="farol-sem-foto">${iconeParte(caixaDe(area)[2], '#fff')}</span>`}
      <div class="heroi-texto">
        <p class="heroi-chapeu">${rotulo ? rotuloCaderno(area) : ''}<span>${chapeu}</span></p>
        <h2>${esc(titulo)}</h2>
        ${frase ? `<p class="heroi-linha-fina">${esc(frase)}</p>` : ''}
        ${efeito ? `<p class="heroi-efeito">${esc(efeito)}</p>` : ''}
        ${selo || meta ? `<p class="capa-meta">${selo}${meta ? `<span>${meta}</span>` : ''}</p>` : ''}
      </div>
      ${credito ? `<span class="credito">${en ? 'Photo' : 'Foto'}: ${esc(credito)}</span>` : ''}
    ${fecha}</section>`;
}

const cabecaSecao = (titulo, link = '') => `<div class="cabeca-simples"><h2>${titulo}</h2>${link}</div>`;

/**
 * INÍCIO: o dia inteiro em poucas telas. Cada notícia aparece uma vez só.
 *   Destaque do dia (rodízio dos cadernos) → Geopolítica do dia → Também hoje
 *   → Tema do dia → Cadernos → o resto (números, histórias, desafio, globo)
 *   em linhas que abrem com um toque.
 */
export function telaPrimeiraPagina(analise, dados, { capas = null, destaqueCaderno = null, tema = null, indicadores = null, temas = null, aviso = '', historiasHtml = '', desafioHtml = '', globo = [], gostos = [], chegaHtml = '', passos = [] } = {}) {
  const en = emIngles();
  const cadernos = capas?.cadernos || {};
  const geo = analise?.status === 'ok' ? analise.destaque : null;
  const dc = destaqueCaderno?.status === 'ok' ? destaqueCaderno : null;
  const ptPrimeiro = (lista = []) => lista.find((f) => f.tituloPt || f.materias?.some((m) => m.idioma === 'pt')) || lista[0];

  const topo = `
    ${cabecalhoJornal(dados, geo?.holograma?.escalas ? [geo.holograma, '#analise'] : tema?.holograma?.escalas ? [tema.holograma, `#tema/${tema.dataReferencia}`] : null)}
    ${aviso ? avisoAtraso(aviso) : ''}`;

  // 1. Destaque do dia; sem ele, a geopolítica ocupa o lugar
  const capaGeo = geo && { area: 'geopolitica', href: '#analise', imagem: geo.imagem, credito: geo.credito, chapeu: t('Destaque do dia'), titulo: geo.titulo, frase: geo.emUmaFrase, efeito: efeitoNoDia(geo.notas?.voce, geo.chegaEmVoce?.tipo), selo: seloMini(geo.checagem) };
  const destaque = dc ? manchete({
    area: dc.area, href: '#destaque', imagem: dc.imagem || dc.midia?.fotos?.[0]?.url, credito: dc.imagem ? dc.credito : dc.midia?.fotos?.[0]?.credito, chapeu: en ? 'Story of the day' : 'Destaque do dia',
    titulo: dc.titulo, frase: dc.emUmaFrase, efeito: dc.notas ? efeitoNoDia(dc.notas.voce, dc.chegaEmVoce?.tipo) : '', selo: seloMini(dc.checagem),
  }) : capaGeo ? manchete(capaGeo) : '';

  // 2. Geopolítica do dia (quando o destaque é de outro caderno)
  const geopolitica = geo && dc ? `
    <a class="cartao-lado" href="#analise">
      <span><small class="de-caderno" style="--cor:${caixaDe('geopolitica')[3]}">${en ? 'Geopolitics of the day' : 'Geopolítica do dia'}</small><strong>${esc(geo.titulo)}</strong><small>${esc(capaGeo.efeito)}</small>${capaGeo.selo}</span>
      ${geo.imagem ? `<img src="${esc(geo.imagem)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    </a>` : '';

  // 3. Também hoje: 4 manchetes, sem repetir as de cima nem as dos cadernos de baixo
  const tambem = (analise?.tambemImporta || []).slice(0, 4);
  const hojeHtml = tambem.length ? `
    <section class="parte-inicio parte-hoje">${cabecaSecao(en ? 'Also today' : 'Também hoje')}
      <div class="cartazes">${tambem.map((x) => `<button type="button" class="cartaz" data-fato="${esc(x.fatoId)}"><span class="linha-foto" style="--cor:${caixaDe('geopolitica')[3]}">${iconeParte('mapa', '#fff')}${x.imagem ? `<img src="${esc(x.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span><span class="cartaz-texto"><small>${esc(dados.nomesRegioes[x.regioes?.[0]] || '')}</small><strong>${esc(x.tituloPt)}</strong>${x.porQueImporta ? `<span>${esc(x.porQueImporta)}</span>` : ''}</span></button>`).join('')}</div>
    </section>` : '';

  // 4. Tema do dia
  const temaOk = tema?.status === 'ok';
  const temaHtml = temaOk ? `
    <section class="parte-inicio parte-tema">${cabecaSecao(t('Tema do dia'), `<a class="link-secao" href="#temas">${en ? 'All topics' : 'Todos os temas'}</a>`)}
      <a class="cartao-lado" href="#tema/${esc(tema.dataReferencia)}">
        <span><strong>${esc(tema.titulo)}</strong><small>${esc(tema.pergunta)}</small><small class="tempo-aula">${en ? 'Lesson' : 'Aula'} · ${tamanhoDaAula(tema).minutos} min</small></span>
        ${tema.imagem?.url ? `<img src="${esc(tema.imagem.url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      </a>
    </section>` : '';

  // 5. Cadernos: todos com foto e manchete (os seus favoritos primeiro), sem repetir o que já saiu acima
  const jaSaiu = new Set([geo?.fatoId, dc?.fatoId, ...tambem.map((x) => x.fatoId)].filter(Boolean));
  const comNoticia = [...gostos, ...AREAS_JORNAL].filter((a, i, l) => l.indexOf(a) === i && AREAS_JORNAL.includes(a) && (cadernos[a] || []).length);
  // Um cartão largo a cada quatro pequenos, sem deixar cartão sozinho na linha
  const total = comNoticia.length;
  // No iPad são quatro por linha: alguns largos completam a conta, para a última linha nunca ficar com buraco
  const largos = [0, 5, 6, 11].slice(0, total < 4 ? 0 : (4 - (total % 4)) % 4 || (total >= 12 ? 4 : 0));
  const grande = (i) => (i % 5 === 0 && i !== total - 2) || (total % 5 === 4 && i === total - 1);
  const cadernosHtml = `
    <section class="parte-inicio">${cabecaSecao(en ? 'Sections' : 'Cadernos')}
      <div class="mosaico">${comNoticia.map((a, i) => { const novas = cadernos[a].filter((f) => !jaSaiu.has(f.id)); const f = ptPrimeiro(novas.length ? novas : cadernos[a]); return `<a class="mosaico-peca${grande(i) ? ' grande' : ''}${largos.includes(i) ? ' largo' : ''}" href="#area/${a}" style="--cor:${caixaDe(a)[3]}">${f.imagem ? `<img src="${esc(f.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="mosaico-nome">${iconeParte(caixaDe(a)[2], '#fff')}${esc(nomeCaixa(a))}</span><strong>${esc(tituloDe(f))}</strong></a>`; }).join('')}</div>
    </section>`;

  // 6. O resto, atrás de um toque
  const nums = ['dolar', 'gasolina-sp', 'ipca', 'euro', 'selic', 'petroleo'].map((id) => (indicadores?.indicadores || []).find((i) => i.id === id)).filter(Boolean);
  const numerosHtml = nums.length ? `
    <section class="parte-inicio parte-numeros">${cabecaSecao(en ? 'The world in numbers' : 'O mundo em números', `<a class="link-secao" href="#indicadores">${en ? 'See all' : 'Ver todos'}</a>`)}
      <div class="mares janela" style="${rasgado(8, 10)}">${nums.map((i) => `<a class="mare-cartao ${classeVariacao(i.comparacao)}" href="#indicadores/${esc(i.id)}"><span>${esc(t(i.nome))}</span><strong>${valorFormatado(i, i.ultimo.valor)}</strong>${selo(i.comparacao)}${miniGrafico(i)}</a>`).join('')}</div>
    </section>` : '';
  return `
    <div class="tela inicio">
      ${topo}
      <div class="inicio-grade">
        <div class="coluna"><div>${destaque}${geopolitica}${trilhaDoDia(passos)}</div>${temaHtml}${secaoGlobo(globo)}</div>
        <div class="coluna">${hojeHtml}${numerosHtml}</div>
        <div class="linha-toda">${cadernosHtml}</div>
        <div class="linha-toda dupla">${chegaHtml}${desafioHtml}</div>
        <div class="linha-toda">${historiasHtml}</div>
      </div>
      <p class="rodape-assinatura">Onda · ${en ? 'free, no ads' : 'grátis e sem anúncios'}</p>
    </div>`;
}

/** Página do Destaque do dia (caderno do rodízio). */
export function telaDestaqueCaderno(dc, dados, passos = null) {
  const en = emIngles();
  if (dc?.status !== 'ok') return `<div class="tela"><p class="vazio">${en ? 'No story of the day yet.' : 'O destaque do dia ainda não chegou.'}</p></div>`;
  // A mesma página da geopolítica. Os destaques curtos (antes de 23/12) têm menos partes.
  return telaAnalise({ destaque: dc, dataReferencia: dc.dataReferencia, geradoEm: dc.geradoEm, ia: dc.ia || {} }, dados, { caderno: true, passos });
}

export function telaArea(area, dadosArea, dados, { indicadoresHtml = '' } = {}) {
  const en = emIngles();
  const topo = faixaCaderno(area, dadosArea ? `${en ? 'Updated at' : 'Atualizado às'} ${hora(dadosArea.geradoEm)}` : '');
  if (!dadosArea) return `<div class="tela">${topo}<p class="carregando">${en ? 'Loading…' : 'Carregando…'}</p></div>`;
  if (!dadosArea.fatos?.length) return `<div class="tela">${topo}<p class="vazio">${en ? 'No stories in the last 24 hours yet. The collector runs every 3 hours.' : 'Ainda não há notícias desta área nas últimas 24 horas. A coleta roda a cada 3 horas.'}</p></div>`;

  // Artigos (revistas, centros de pesquisa, especialistas) ficam numa linha própria
  const ehArtigo = (f) => f.materias.every((m) => m.tipo && m.tipo !== 'noticia');
  const noticias = dadosArea.fatos.filter((f) => !ehArtigo(f));
  const artigos = dadosArea.fatos.filter(ehArtigo).slice(0, 8);
  const principal = noticias.find((f) => f.imagem) || noticias[0];
  const resto = noticias.filter((f) => f !== principal);
  return `
    <div class="tela area-tela">
      ${topo}
      <div class="caderno-grade">
        <div>
          ${principal ? manchete({ area, fato: principal.id, imagem: principal.imagem, credito: principal.credito, chapeu: en ? 'Headline' : 'Manchete', rotulo: false, titulo: tituloDe(principal), frase: principal.tituloPt && !en ? '' : primeiraFrase(resumoLimpo(principal.resumo), 130), meta: `${quemContou(principal)} · ${tempoRelativo(principal.maisRecente)}` }) : ''}
          ${indicadoresHtml ? linhaAbre(en ? 'The numbers today' : 'Os números de hoje', en ? 'dollar, inflation, interest rates' : 'dólar, inflação, juros', indicadoresHtml) : ''}
          ${linhaAbre(en ? 'Read slowly' : 'Para ler com calma', artigos.length ? (en ? `${artigos.length} articles from magazines and researchers` : `${artigos.length} artigos de revistas e pesquisadores`) : '', artigos.length ? `<ul class="linhas-noticias">${artigos.map((f) => linhaDoFato(f)).join('')}</ul>` : '')}
        </div>
        ${resto.length ? `<section class="parte-inicio">${cabecaSecao(en ? 'More news' : 'Mais notícias')}${listaNoticias(resto)}</section>` : ''}
      </div>
      <p class="aviso-ia">${en ? 'Chosen automatically by number of outlets and time; no AI analysis here.' : 'Escolhidas pelo número de veículos e pelo horário; aqui não há análise de IA.'}</p>
    </div>`;
}

/** Caderno de Geopolítica: o destaque com a análise, os outros fatos do dia e o resto. */
export function telaHoje(analise, dados, indicadoresHtml = '', semanaHtml = '') {
  const en = emIngles();
  const topo = faixaCaderno('geopolitica', `${en ? 'Updated at' : 'Atualizado às'} ${hora(dados.geradoEm)}`);
  const indic = indicadoresHtml ? linhaAbre(en ? 'The numbers today' : 'Os números de hoje', en ? 'dollar, oil, inflation' : 'dólar, petróleo, inflação', indicadoresHtml) : '';
  if (analise?.status !== 'ok' || !analise.destaque) return `<div class="tela">${topo}${semAnalise(analise, dados)}${indic}${semanaHtml}</div>`;
  const d = analise.destaque;
  const importa = analise.tambemImporta || [];
  const usados = new Set([d.fatoId, ...importa.map((x) => x.fatoId)]);
  const outros = dados.fatos.filter((f) => !usados.has(f.id) && f.temas[0] !== 'outros').slice(0, 30);
  const deOutroDia = analise.dataReferencia !== dados.dataReferencia;
  return `
    <div class="tela area-tela">
      ${topo}
      <div class="caderno-grade">
        <div>
          ${manchete({ area: 'geopolitica', href: '#analise', imagem: d.imagem, credito: d.credito, chapeu: deOutroDia ? `${t('Destaque de')} ${dataCurta(analise.dataReferencia)}` : t('Destaque do dia'), rotulo: false, titulo: d.titulo, selo: seloMini(d.checagem), meta: contagemFontes(d.fontesUsadas) })}
          <section class="chega-curto"><h2>${t('Como chega em você')}</h2>
            <p><strong>${esc(efeitoNoDia(d.notas?.voce, d.chegaEmVoce?.tipo))}.</strong> ${esc(soOEfeito(d.chegaEmVoce?.texto) ? '' : d.chegaEmVoce?.texto || '')}</p>
            <a class="botao principal largo" href="#analise">${t('Ler a análise completa')}</a></section>
          ${indic}
        </div>
        <section class="parte-inicio">${cabecaSecao(t('Também importa hoje'))}
          <ul class="linhas-noticias">${importa.map((x) => linhaNoticia({ titulo: x.tituloPt, meta: seloMini(x.checagem) || esc(dados.nomesRegioes[x.regioes?.[0]] || ''), imagem: x.imagem, fato: x.fatoId })).join('')}</ul>
          ${outros.length ? `<details class="ver-mais"><summary>${en ? 'More news' : 'Mais notícias'}</summary><ul class="linhas-noticias">${outros.map((f) => linhaDoFato(f)).join('')}</ul></details>` : ''}
          ${semanaHtml}
        </section>
      </div>
    </div>`;
}

function cartaoImporta(t, numeroItem, dados) {
  return `
    <button class="cartao-importa" type="button" data-fato="${esc(t.fatoId)}" style="--i:${numeroItem}">
      <span class="numero">${numeroItem}</span>
      <div>
        <h3>${esc(t.tituloPt)}</h3>
        ${seloMini(t.checagem)}
        <p>${esc(t.porQueImporta)}</p>
      </div>
      ${imagem({ url: t.imagem, regiao: t.regioes[0], nomeRegiao: dados.nomesRegioes[t.regioes[0]], comCredito: false })}
    </button>`;
}

/** Quando ainda não há análise (sem chave da IA ou falha): explica e mostra os fatos confirmados. */
function semAnalise(analise, dados) {
  const motivo = !analise || analise.status === 'sem-chave'
    ? 'A análise automática começa assim que a chave gratuita da IA for configurada no GitHub.'
    : `A análise de hoje ainda não ficou pronta${analise?.ultimoErro ? ' (o robô registrou um problema e tenta de novo amanhã às 7h)' : ''}.`;
  const confirmados = dados.fatos.filter((f) => f.fontes >= 2 && f.temas[0] !== 'outros').slice(0, 5);
  return `
    <div class="cartao sem-analise" style="margin-top:18px">
      <p class="rotulo ouro">${t('Destaque do dia')}</p>
      <h2>A análise do dia ainda não chegou</h2>
      <p>${motivo}</p>
    </div>
    <div class="secao">
      <div class="secao-cabeca"><h2>${t('Fatos confirmados por várias fontes')}</h2></div>
      <p class="subtitulo" style="margin:-6px 0 12px">Sem análise ainda: a ordem abaixo não significa importância.</p>
      <ul class="lista cascata">${confirmados.map((f, i) => itemFato(f, dados, i)).join('')}</ul>
    </div>`;
}

// ---------- ANÁLISE COMPLETA ----------

/**
 * Página de um destaque (geopolítica ou caderno). O texto principal fica todo
 * à vista; falas, números, mapa, fotos e checagem abrem com um toque.
 * Nenhuma parte some: só muda o que aparece primeiro (projeto de 23/12).
 */
// Cada parte da leitura tem o seu ícone e a sua cor, sempre os mesmos
const COR_PARTE = { fato: 'var(--p-azul)', fala: 'var(--p-lilas)', contexto: 'var(--p-verde)', importa: 'var(--p-coral)', voce: 'var(--p-ouro)', lados: 'var(--p-lilas)', olho: 'var(--p-verde)', duvida: 'var(--p-ouro)' };
const ICONE_CAMADA = { economia: 'balanca', precos: 'alvo', energia: 'lampada', politica: 'grupo', seguranca: 'olho', tecnologia: 'engrenagem', midia: 'noticia', sociedade: 'grupo', brasil: 'mapa' };

export function telaAnalise(analise, dados, opcoes = {}) {
  const en = emIngles();
  if (!analise?.destaque) return `<div class="tela"><p class="vazio">${en ? 'No analysis yet.' : 'Ainda não há análise.'}</p></div>`;
  const d = analise.destaque;
  const dc = opcoes.caderno ? d : null;
  const tipo = dc ? 'caderno' : 'analise';
  const fontes = d.fontesUsadas || [];
  const afirmacoes = d.afirmacoes || [];
  const cadeia = d.cadeia || [];
  const chega = d.chegaEmVoce || {};
  const r30 = d.emTrintaSegundos || {};
  const fr = d.fatosRapidos || {};
  const nomesDas = (l) => [...new Set((l || []).map((i) => fontes[i]?.fonte).filter(Boolean))].join(', ');

  // Palavras que abrem: cada termo vira um botão na primeira vez em que aparece no texto
  const semTexto = [];
  const termosDe = {};
  for (const x of d.termos || []) {
    const campo = ['oQueAconteceu', 'contexto', 'porQueImporta'].find((c) => String(d[c] || '').toLowerCase().includes(String(x.termo).toLowerCase()));
    if (campo) (termosDe[campo] ||= []).push(x); else semTexto.push(x);
  }
  const comTermos = (html, campo) => {
    let saida = html;
    for (const x of termosDe[campo] || []) {
      const achar = new RegExp(`(^|[^\\p{L}\\p{N}])(${esc(x.termo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![\\p{L}\\p{N}])`, 'iu');
      let feito = false; let dentro = 0; let nota = `<span class="termo-nota" data-nota="${(d.termos || []).indexOf(x)}" hidden><strong>${esc(x.termo)}:</strong> ${esc(x.explica)}</span>`;
      // Só mexe no texto, nunca dentro de uma marca nem de outro termo já aberto
      saida = saida.split(/(<[^>]+>)/).map((pedaco) => {
        // A explicação abre no fim do parágrafo, para não cortar a frase no meio
        if (feito && nota && pedaco === '</p>') { const fim = nota + pedaco; nota = ''; return fim; }
        if (pedaco[0] === '<') { if (/^<(button|span)\b/.test(pedaco)) dentro++; else if (/^<\/(button|span)>/.test(pedaco)) dentro--; return pedaco; }
        if (feito || dentro || !achar.test(pedaco)) return pedaco;
        feito = true;
        return pedaco.replace(achar, (_, antes, palavra) => `${antes}<button type="button" class="termo" data-termo="${(d.termos || []).indexOf(x)}" aria-expanded="false">${palavra}</button>`);
      }).join('');
      if (!feito) semTexto.push(x);
    }
    return saida;
  };

  const texto = (x) => emBlocos(x).map((p) => `<p>${comNumeros(esc(p))}</p>`).join('');
  // A primeira frase vai na frente, maior: quem só bate o olho já entende a parte
  const comLide = (x, campo) => {
    const [primeiro = '', ...resto] = emBlocos(x);
    const m = primeiro.match(/^(.{30,}?(?:[a-zà-ú0-9)”"]{2}|[A-Z]{2})[.!?]["”]?)\s+(?=["“]?[A-ZÀ-Ú])([\s\S]+)$/);
    const blocos = m ? [m[1], m[2], ...resto] : [primeiro, ...resto];
    return comTermos(blocos.filter(Boolean).map((p, i) => `<p${i ? '' : ' class="lide"'}>${comNumeros(esc(p))}</p>`).join(''), campo);
  };
  const depoisDoLide = (html, extra) => { const i = html.indexOf('</p>') + 4; return extra && i > 3 ? `${html.slice(0, i)}${extra}${html.slice(i)}` : html; };
  const parte = (titulo, corpo, cor, classe = '') => (corpo ? `<section class="parte ${classe}" style="--cor:${cor}"><h2>${titulo}</h2>${corpo}</section>` : '');

  const efeito = efeitoNoDia(d.notas?.voce, chega.tipo) || IMPACTO[chega.tipo] || '';

  // Em 30 segundos
  const linha30 = (rotulo, x, cor) => (x ? `<div style="--cor:${cor}"><dt>${rotulo}</dt><dd>${esc(x)}</dd></div>` : '');
  const resumo = (rapidos) => `
    <section class="trinta"><h2>${en ? 'In 30 seconds' : 'Em 30 segundos'}</h2><dl>
      ${linha30(en ? 'What' : 'O quê', r30.oQue || primeiraFrase(d.oQueAconteceu, 0), COR_PARTE.fato)}
      ${linha30(en ? 'Why' : 'Por quê', r30.porQue || primeiraFrase(d.porQueImporta, 0), COR_PARTE.importa)}
      ${linha30(en ? 'You' : 'Você', efeito || r30.voce || primeiraFrase(chega.texto, 0), COR_PARTE.voce)}
    </dl>${rapidos.length ? `<dl class="rapidos">${rapidos.map(([rotulo, valor]) => linha30(rotulo, valor, 'var(--texto-2)')).join('')}</dl>` : ''}</section>`;

  // Por que importa, com o que ainda não se sabe
  const porque = d.porQueImporta ? `<div class="texto-lido">${comLide(d.porQueImporta, 'porQueImporta')}</div>` : '';
  const naoSabemos = d.oQueNaoSabemos ? `<div class="nao-sabemos"><p><strong>${t('O que ainda não sabemos')}</strong>${esc(semMarcas(d.oQueNaoSabemos))}</p></div>` : '';

  // Como chega em você: a frase de efeito, o texto e, com um toque, o caminho e as notas
  const caminho = cadeia.length > 1 && chega.tipo !== 'nenhum' ? `
    <h3 class="sub-parte">${en ? 'The path to you' : 'O caminho até você'}</h3>
    <ol class="caminho-visual">${cadeia.map((c) => `<li>${iconeParte(ICONE_CAMADA[c.camada] || 'corrente', COR_PARTE.voce)}<p><small>${esc(CAMADAS[c.camada] || c.camada)}</small>${esc(c.passo)}</p></li>`).join('')}</ol>` : '';
  const notas = d.notas ? `
    <dl class="mostradores">${[['geral', en ? 'Importance' : 'Importância'], ['mundo', en ? 'In the world' : 'No mundo'], ['voce', en ? 'For you' : 'Em você']].map(([k, rotulo]) => {
    const n = Math.max(0, Math.min(10, Number(d.notas[k]?.nota) || 0));
    return `<div class="${n >= 7 ? 'alto' : n >= 4 ? 'medio' : 'baixo'}"><dt>${rotulo}</dt><dd><span class="mostrador"><svg viewBox="0 0 64 64" aria-hidden="true"><path pathLength="100" d="M14 50A25 25 0 1 1 50 50"/><path class="cheio" pathLength="100" stroke-dasharray="${n * 10} 200" d="M14 50A25 25 0 1 1 50 50"/></svg><strong>${esc(d.notas[k]?.nota ?? '–')}<span class="so-leitor"> ${en ? 'out of 10' : 'de 10'}</span></strong></span>${d.notas[k]?.porque ? `<span>${esc(d.notas[k].porque)}</span>` : ''}</dd></div>`; }).join('')}</dl>` : '';
  const voce = chega.texto ? `
    ${efeito ? `<p class="efeito">${esc(efeito)}</p>` : ''}${efeito && soOEfeito(chega.texto) ? '' : texto(chega.texto)}
    ${caminho}` : '';

  // Como cada lado vê
  const cl = d.comoCadaLadoVe;
  const figurasUsadas = [];
  const quantos = (l) => new Set(l.fontes.map((f) => f.fonte)).size;
  const lados = cl?.lados?.length ? `
    ${cl.lados.length > 1 ? `<div class="placar-lados" aria-hidden="true">${cl.lados.map((l, i) => `<span class="lado-${i % 4}" style="flex:${quantos(l) || 1}">${quantos(l)}</span>`).join('')}</div><p class="placar-legenda">${en ? 'Outlets telling each side' : 'Quantos veículos contam cada lado'}</p>` : ''}
    <div class="lados">${cl.lados.map((l, i) => {
      // O nome do jornal não escolhe o desenho ("RFI Brasil" punha a bandeira, "Gazeta Esportiva" a medalha)
      const semJornais = l.fontes.reduce((s, f) => s.split(f.fonte).join(' '), `${l.lado}. ${l.comoConta}`);
      const [figura] = desenhosDe(semJornais, 1, { evitar: figurasUsadas });
      figurasUsadas.push(figura);
      return `
      <details name="lados" class="lado lado-${i % 4}"${i ? '' : ' open'}>
        <summary>${recorte(figura)}<span><strong>${esc(l.lado)}</strong><small>${plural(new Set(l.fontes.map((f) => f.fonte)).size, en ? 'outlet' : 'veículo', en ? 'outlets' : 'veículos')}</small></span></summary>
        <div class="lado-corpo"><p>${esc(l.comoConta)}</p>
          ${l.destaca ? `<p class="lado-destaca"><small>${en ? 'Emphasizes' : 'O que destaca'}</small>${esc(l.destaca)}</p>` : ''}
          <p class="lado-fontes"><small>${en ? 'Who tells it this way' : 'Quem conta assim'}</small>${l.fontes.map((f) => `<a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.fonte)}${f.estatal ? ` (${en ? 'state' : 'estatal'})` : ''}</a>`).join('')}</p></div>
      </details>`; }).join('')}</div>
      <div class="acordo">
        ${cl.ondeConcordam ? `<div class="sim"><p><strong>${en ? 'Where they agree' : 'Onde concordam'}</strong>${esc(cl.ondeConcordam)}</p></div>` : ''}
        ${cl.ondeDivergem ? `<div class="nao"><p><strong>${en ? 'Where they split' : 'Onde discordam'}</strong>${esc(cl.ondeDivergem)}</p></div>` : ''}
      </div>
      ${cl.faltaOlhar ? `<p class="subtitulo">${en ? 'Missing view' : 'Olhar que falta'}: ${esc(cl.faltaOlhar)}</p>` : ''}` : '';

  // Para aprofundar: tudo o que abre com um toque
  // "Não confirmado" com um veículo só quer dizer isso mesmo: um veículo conta
  const tipoDe = (a) => (a.tipo === 'nao_confirmado' && (a.fontes || []).length === 1 ? 'um_so' : a.tipo);
  const conta = (tipos) => afirmacoes.filter((a) => tipos.includes(tipoDe(a))).length;
  const previaFatos = [plural(conta(['fato']), en ? 'fact' : 'fato', en ? 'facts' : 'fatos'), conta(['um_so']) ? `${conta(['um_so'])} ${en ? 'from one outlet' : 'de um veículo só'}` : '', plural(conta(['alegacao', 'declaracao']), en ? 'claim' : 'versão', en ? 'claims' : 'versões'),
    plural(conta(['nao_confirmado']), en ? 'unconfirmed' : 'não confirmado', en ? 'unconfirmed' : 'não confirmados'), plural(conta(['analise']), en ? 'analysis' : 'análise', en ? 'analyses' : 'análises')].filter(Boolean).join(', ');
  const falas = d.quemDisse || [];
  const fotosDaPagina = new Set([...(dc?.fotos || []), ...(d.midia?.fotos || [])].map((f) => f.url)).size;
  const videos = d.midia?.videos?.length || 0;
  const dataFato = d.dataDoFato ? dataCurta(d.dataDoFato) : '';
  const quando = fr.quando || dataFato;
  // O que antes ficava em gavetas e agora aparece ao longo da leitura
  const jaDito = [d.titulo, d.emUmaFrase, r30.oQue].join(' ').toLowerCase();
  const rapidos = [[en ? 'Where' : 'Onde', fr.onde], [en ? 'When' : 'Quando', quando], [en ? 'Who' : 'Quem', fr.quem]]
    // Só o que o título e o resumo ainda não disseram ("sem data clara" não informa nada)
    .filter(([, v]) => v && !/^(?:sem data|no clear date|unclear)/i.test(v) && !String(v).split(/\s*,\s*/).every((x) => jaDito.includes(x.toLowerCase())));
  const numerosHtml = fileira((d.numeros || []).map((x) => `<div class="numero-cartao"><strong>${esc(x.valor)}</strong><p>${esc(x.significado)}</p></div>`), en ? 'In numbers' : 'Em números', 'numeros');
  const iniciais = (nome) => String(nome).split(/\s+/).filter((x) => /^[A-ZÀ-Ú]/.test(x)).slice(0, 2).map((x) => x[0]).join('') || String(nome).slice(0, 1).toUpperCase();
  const falasHtml = fileira(falas.map((q) => `
      <figure class="balao"><blockquote>${q.literal && !/["“”]/.test(q.disse) ? `“${esc(q.disse)}”` : esc(q.disse)}</blockquote>
        <figcaption><span class="balao-rosto" aria-hidden="true">${esc(iniciais(q.quem))}</span><span><strong>${esc(q.quem)}</strong>${q.cargo ? `<small>${esc(q.cargo)}</small>` : ''}<small>${q.literal ? '' : `${en ? 'Summary' : 'Resumo'} · `}${esc(nomesDas(q.fontes))}</small></span></figcaption></figure>`), en ? 'Who said what' : 'Quem disse o quê', 'falas');
  // Cada sinal: "se isto acontecer" e, embaixo, o que quer dizer (com a seta da tensão na geopolítica)
  const SETA_SINAL = { sobe: ['▲', en ? 'Tension up' : 'Tensão sobe'], desce: ['▼', en ? 'Tension down' : 'Tensão desce'] };
  const acompanharHtml = d.sinais?.length ? `<ul class="de-olho com-sinal">${d.sinais.map((x) => `<li class="${esc(x.direcao || '')}"><strong>${esc(x.se)}</strong>${x.entao ? `<span>${esc(x.entao)}</span>` : ''}${SETA_SINAL[x.direcao] ? `<em><i aria-hidden="true">${SETA_SINAL[x.direcao][0]}</i> ${SETA_SINAL[x.direcao][1]}</em>` : ''}</li>`).join('')}</ul>`
    : d.oQueAcompanhar?.length ? `<ul class="de-olho">${d.oQueAcompanhar.map((x) => `<li>${esc(String(x).replace(/^\p{Ll}/u, (c) => c.toUpperCase()))}</li>`).join('')}</ul>` : '';
  const grupos = [['fato', conta(['fato']), en ? 'Facts' : 'Fatos'], ['versao', conta(['alegacao', 'declaracao']), en ? 'Claims' : 'Versões'], ['um-so', conta(['um_so']), en ? 'One outlet' : 'Um veículo só'], ['falta', conta(['nao_confirmado']), en ? 'Unconfirmed' : 'Não confirmado'], ['analise', conta(['analise']), en ? 'Analysis' : 'Análise']].filter((g) => g[1]);
  const barraFatos = grupos.length ? `<div class="barra-fatos" aria-hidden="true">${grupos.map(([c, n]) => `<i class="${c}" style="flex:${n}"></i>`).join('')}</div><p class="barra-legenda">${grupos.map(([c, n, nome]) => `<span class="${c}">${nome} <b>${n}</b></span>`).join('')}</p>` : '';
  const fatosHtml = linhaAbre(en ? 'Facts and claims' : 'Fatos e versões', previaFatos, !afirmacoes.length ? '' : barraFatos + afirmacoes.map((a) => `
      <div class="fato-versao ${a.tipo}"><small>${esc(AFIRMACAO[tipoDe(a)] || '')}</small><p>${esc(a.texto)}</p>${a.fontes?.length ? `<small class="de-onde">${esc(nomesDas(a.fontes))}</small>` : ''}</div>`).join(''));
  const verHtml = [
    linhaAbre(en ? 'Photos and video' : 'Fotos e vídeo', [plural(fotosDaPagina, en ? 'photo' : 'foto', en ? 'photos' : 'fotos'), plural(videos, en ? 'video' : 'vídeo', en ? 'videos' : 'vídeos')].filter(Boolean).join(', '), blocoMidia(d.midia, dc?.fotos || [], { semTitulo: true })),
  ].join('');

  const continuarHtml = opcoes.passos ? continuar(opcoes.passos, dc ? 'destaque' : 'geo') : '';
  const lista = (l) => `<ul>${l.map((f) => `
    <li><a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${logoFonte(f.fonte, dados.dominios?.[f.fonte])}<span><strong>${esc(f.fonte)}</strong>${f.titulo ? `<span>${esc(f.titulo)}</span>` : ''}${f.pais || f.estatal ? `<small>${esc([f.pais, f.estatal && (en ? 'state media' : 'estatal')].filter(Boolean).join(', '))}</small>` : ''}</span></a></li>`).join('')}</ul>`;
  const doDia = fontes.filter((f) => !f.antes); const antes = fontes.filter((f) => f.antes);
  // As matérias lidas só para comparar os lados também são fontes: ficam à vista
  const jaNaLista = new Set(fontes.map((f) => f.link));
  const dosLados = [...new Map((cl?.lados || []).flatMap((l) => l.fontes).filter((f) => f.link && !jaNaLista.has(f.link)).map((f) => [f.link, f])).values()];
  const origem = `
    ${blocoSelo(d.checagem, d.revisao)}
    ${linhaAbre(t('Fontes'), contagemFontes(fontes), `<div class="fontes-fim">${lista(doDia)}${antes.length ? gaveta(en ? 'From earlier days, for context' : 'De dias anteriores, para o contexto', lista(antes)) : ''}${dosLados.length ? gaveta(en ? 'Read only to compare the sides' : 'Lidas só para comparar os lados', lista(dosLados)) : ''}</div>`)}`;

  // Quatro folhas, cada uma com o seu formato: notícia, pergunta e resposta, debate e radar
  const semLados = !lados;
  const mapaHtml = d.holograma?.escalas?.length ? holograma(d.holograma) : '';
  // A seta do radar: comparada com as notícias dos dias anteriores, que ficam à vista
  const RUMO = { piorou: ['▲', en ? 'It got worse' : 'Piorou'], igual: ['▬', en ? 'About the same' : 'Está igual'], melhorou: ['▼', en ? 'It got better' : 'Melhorou'] };
  const comparadas = (d.seta?.antes || []).map((i) => fontes[i]).filter(Boolean);
  const setaHtml = RUMO[d.seta?.direcao] && comparadas.length ? `<section class="rumo ${esc(d.seta.direcao)}">
      <span class="rumo-seta" aria-hidden="true">${RUMO[d.seta.direcao][0]}</span>
      <div><h2>${RUMO[d.seta.direcao][1]}</h2><p>${esc(d.seta.porque)}</p>
      <details><summary>${en ? 'Compared with' : 'Comparado com'} ${plural(comparadas.length, en ? 'earlier story' : 'notícia de antes', en ? 'earlier stories' : 'notícias de antes')}</summary>${comparadas.map((f) => `<a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.titulo)}<small>${esc(f.fonte)}, ${dataCurta(String(f.publicadoEm).slice(0, 10))}</small></a>`).join('')}</details></div></section>` : '';
  const datasHtml = d.linhaDoTempo?.length ? `<ol class="quadro-datas">${d.linhaDoTempo.map((x) => `<li><strong>${esc(x.quando)}</strong><span>${esc(x.oQue)}</span></li>`).join('')}</ol>` : '';
  const perguntasHtml = (d.perguntas || []).map((x) => parte(esc(x.pergunta), `<div class="texto-lido">${comLide(x.resposta, '')}</div>`, 'var(--caderno)', 'do-tema')).join('');
  // Fato do próprio dia não precisa de aviso ("ocorreu e foi noticiado no mesmo dia")
  const obsData = d.dataDoFatoObs && !/mesmo dia|same day/i.test(d.dataDoFatoObs) && !(d.dataDoFato && d.dataDoFato === dados.dataReferencia) ? `<p class="subtitulo">${esc(d.dataDoFatoObs)}</p>` : '';
  const folhas = [
    { nome: en ? 'The facts' : 'O fato', tipo: 'noticia', cor: '#1C6FA8', corpo: [
      parte(t('O que aconteceu'), d.oQueAconteceu ? `<div class="texto-lido abre">${depoisDoLide(comLide(d.oQueAconteceu, 'oQueAconteceu'), numerosHtml)}</div>` : '', COR_PARTE.fato),
      semLados ? parte(en ? 'Who said what' : 'Quem disse o quê', falasHtml, COR_PARTE.fala) : '',
      obsData || verHtml ? `<div class="parte">${obsData}${verHtml}</div>` : '',
      dc ? mapaHtml : ''] },
    { nome: en ? 'The why' : 'O porquê', tipo: 'explica', cor: '#A34A00', corpo: [
      parte(en ? 'What came before?' : 'O que veio antes?', d.contexto ? `<div class="texto-lido">${comLide(d.contexto, 'contexto')}</div>${datasHtml}` : datasHtml, COR_PARTE.contexto),
      perguntasHtml,
      parte(en ? 'Why does it matter?' : 'Por que importa?', porque, COR_PARTE.importa),
      naoSabemos,
      'TERMOS',
      dc ? parte(en ? 'What comes next?' : 'O que vem agora?', acompanharHtml, COR_PARTE.olho, 'vem-agora') : '',
      semLados && fatosHtml ? `<div class="parte">${fatosHtml}</div>` : ''] },
    { nome: en ? 'The sides' : 'Os lados', tipo: 'debate', cor: '#6A4BB0', corpo: semLados ? [] : [
      parte(t('Como cada lado vê'), lados, COR_PARTE.lados),
      parte(en ? 'In their words' : 'Quem disse o quê', falasHtml, COR_PARTE.fala, 'vozes'),
      fatosHtml ? `<div class="parte">${fatosHtml}</div>` : ''] },
    dc ? { nome: en ? 'You' : 'Você', tipo: 'pratica', cor: `color-mix(in srgb, ${caixaDe(dc.area)[3]} 64%, #0B1A26)`, corpo: [parte(t('Como chega em você'), voce, COR_PARTE.voce, 'para-voce'), notas ? parte(en ? 'How big is it?' : 'O tamanho disso', notas, COR_PARTE.voce) : ''] }
      : { nome: 'Radar', tipo: 'radar', cor: '#0A5F6B', corpo: [
        mapaHtml, setaHtml,
        notas ? parte(en ? 'The size of it' : 'O tamanho disso', notas, 'var(--luz)') : '',
        parte(t('Como chega em você'), voce, 'var(--ambar)', 'para-voce'),
        parte(en ? 'Signals to follow' : 'Sinais para acompanhar', acompanharHtml, 'var(--luz)', 'sinais')] },
  ].map((f) => ({ ...f, corpo: f.corpo.map((x) => (x !== 'TERMOS' ? x : semTexto.length
    ? parte(en ? 'Words to know' : 'Palavras para entender', `<dl class="palavras">${semTexto.map((x) => `<div><dt>${esc(x.termo)}</dt><dd>${esc(x.explica)}</dd></div>`).join('')}</dl>`, COR_PARTE.contexto) : '')).join('') })).filter((f) => f.corpo);

  const mais = `${opcoes.botao || ''}${botaoPerguntar(tipo)}${dc ? `<a class="botao" href="#area/${esc(dc.area)}">${en ? 'Section' : 'Caderno'} ${esc(nomeCaixa(dc.area))}</a>` : ''}`;
  return `
    <div class="tela tela-leitura pagina-destaque ${dc ? 'do-caderno' : 'da-geopolitica'}" style="--caderno:${caixaDe(dc ? dc.area : 'geopolitica')[3]}">
      ${capaLeitura({
        area: dc ? dc.area : 'geopolitica',
        imagem: d.imagem || (dc && d.midia?.fotos?.[0]?.url) || '', credito: d.imagem || !dc ? d.credito : d.midia?.fotos?.[0]?.credito,
        chapeu: dc ? (en ? 'Story of the day' : 'Destaque do dia') : analise.dataReferencia === dados.dataReferencia ? (en ? 'Geopolitics of the day' : 'Geopolítica do dia') : `${t('Destaque de')} ${dataCurta(analise.dataReferencia)}`,
        titulo: d.titulo, frase: d.emUmaFrase, selo: seloMini(d.checagem),
        meta: `${plural(fontes.filter((f) => !f.antes).length, en ? 'article' : 'matéria', en ? 'articles' : 'matérias')} · ${dataCurta(analise.dataReferencia)}`,
      })}
      <div class="acoes-linha">${botaoOuvir(tipo)}${botaoCompartilhar(tipo)}${opcoes.guardar || ''}${mais ? `<details class="menu-mais"><summary aria-label="${en ? 'More options' : 'Mais opções'}"><span aria-hidden="true">•••</span></summary><div>${mais}</div></details>` : ''}</div>
      ${opcoes.historia || ''}
      ${resumo(rapidos)}
      <div class="leitura-grade"><article class="corpo-destaque">
        ${folhas.length > 1 ? `<nav class="pags" aria-label="${en ? 'Pages of this story' : 'Folhas desta notícia'}">${folhas.map((f, i) => `<button type="button" data-pag="${i}" aria-pressed="${!i}" style="--cor:${f.cor}">${f.nome}</button>`).join('')}</nav>` : ''}
        ${folhas.map((f, i) => `<div class="pag pag-${f.tipo}"${i ? ' hidden' : ''} style="--cor:${f.cor}">${f.corpo}${folhas[i + 1] ? `<button type="button" class="pag-proxima" data-pag="${i + 1}" style="--cor:${folhas[i + 1].cor}"><small>${en ? 'Next page' : 'Próxima folha'}</small><strong>${folhas[i + 1].nome}</strong></button><button type="button" class="ir-fontes" data-pag="${folhas.length - 1}" data-fontes>${t('Fontes')}: ${contagemFontes(fontes)}</button>` : ''}</div>`).join('')}
      </article>
      <div class="leitura-lado">${parte(en ? 'Where it came from' : 'De onde veio', origem, COR_PARTE.fato, 'origem')}</div></div>
      ${continuarHtml}

      ${opcoes.comOutros && analise.tambemImporta?.length ? `
        <section class="secao">
          <div class="secao-cabeca"><h2>${t('Também importou neste dia')}</h2></div>
          <div class="importa cascata">${analise.tambemImporta.map((x, i) => cartaoImporta(x, i + 2, dados)).join('')}</div>
        </section>` : ''}

      <p class="aviso-ia">${en ? `Written by AI (${esc(analise.ia?.modelo || '')}) from the articles listed. It can be wrong: check the sources.` : `Texto feito por IA (${esc(analise.ia?.modelo || '')}) a partir das matérias listadas. Pode ter erro: confira nas fontes.`}</p>
    </div>`;
}

// ---------- EXPLORAR ----------

const MODOS = ['regioes', 'assuntos', 'fontes'];

export function telaExplorar(dados, modo, busca, historico = {}) {
  const en = emIngles();
  const pos = MODOS.indexOf(modo);
  // "Em alta agora": os fatos mais repercutidos (com foto) do momento
  const emAlta = dados.fatos.filter((f) => f.fontes >= 3 && f.imagem && f.temas[0] !== 'outros').slice(0, 8);
  return `
    <div class="tela">
      ${topoSimples(t('Buscar'), en ? 'Today’s news and earlier editions' : 'As notícias de hoje e as edições anteriores')}
      <label class="busca busca-grande"><span class="icone i-busca" aria-hidden="true"></span>
        <span class="sr-only">${en ? 'Search' : 'Buscar'}</span>
        <input id="campo-busca" type="search" placeholder="${en ? 'China, oil, elections…' : 'China, petróleo, eleições…'}" value="${esc(busca)}" autocomplete="off" enterkeyhint="search">
      </label>
      ${!busca && emAlta.length ? `
        <div class="secao" style="margin-top:6px">
          ${cabecaSecao(en ? 'Trending now' : 'Em alta agora')}
          <ul class="linhas-noticias">${emAlta.slice(0, 4).map((f) => linhaDoFato(f)).join('')}</ul>
        </div>` : ''}
      <div class="segmentos" style="--qtd:3;--pos:${pos};margin-top:18px" role="group" aria-label="${en ? 'Organize by' : 'Organizar por'}">
        <span class="indicador"></span>
        <button type="button" data-modo="regioes" aria-pressed="${modo === 'regioes'}">${t('Regiões')}</button>
        <button type="button" data-modo="assuntos" aria-pressed="${modo === 'assuntos'}">${t('Assuntos')}</button>
        <button type="button" data-modo="fontes" aria-pressed="${modo === 'fontes'}">${t('Fontes')}</button>
      </div>
      <div id="explorar-corpo">${corpoExplorar(dados, modo, busca, 30, historico)}</div>
    </div>`;
}

export function corpoExplorar(dados, modo, busca, limite = 30, historico = {}) {
  if (busca && busca.trim().length >= 2) return resultadosBusca(dados, busca, limite, historico);
  if (modo === 'fontes') return gradeFontes(dados);
  const campo = modo === 'regioes' ? 'regioes' : 'temas';
  const nomes = modo === 'regioes' ? dados.nomesRegioes : dados.nomesTemas;
  const grupos = {};
  for (const f of dados.fatos) for (const v of f[campo]) (grupos[v] ||= []).push(f);
  // A manchete do cartão é um fato que tem ESTA região como a principal (não a mesma notícia em três regiões)
  for (const v of Object.keys(grupos)) { const k = grupos[v].findIndex((f) => f[campo][0] === v); if (k > 0) grupos[v].unshift(...grupos[v].splice(k, 1)); }
  const ordem = Object.keys(grupos).sort((a, b) => grupos[b].length - grupos[a].length);
  return `
    <div class="grade-regioes cascata">
      ${ordem.map((id, i) => {
        const cor = modo === 'regioes' ? corRegiao(id) : (COR_TEMA[id] || COR_TEMA.outros);
        // Regiões ganham o mapa da região; assuntos, um ícone próprio.
        const arte = modo === 'regioes'
          ? `<img class="mapa" src="assets/regioes/${esc(id)}.svg" alt="" loading="lazy" onerror="this.remove()">`
          : iconeTema(id);
        return `
          <button class="cartao-regiao" type="button" data-gaveta="${modo === 'regioes' ? 'regiao' : 'assunto'}/${esc(id)}" style="--cor:${cor};--i:${Math.min(i, 10)}">
            ${arte}
            <div><strong>${esc(nomes[id] || id)}</strong><div class="conta">${numero(grupos[id].length)} fatos</div></div>
            <span class="manchete">${esc(tituloDe(grupos[id][0]))}</span>
          </button>`;
      }).join('')}
    </div>`;
}

function gradeFontes(dados) {
  const contagem = {};
  for (const f of dados.fatos) for (const m of f.materias) {
    const c = (contagem[m.fonte] ||= { nome: m.fonte, pais: m.pais, estatal: m.estatal, total: 0 });
    c.total++;
  }
  const porPais = {};
  for (const c of Object.values(contagem)) (porPais[c.pais] ||= []).push(c);
  const paises = Object.keys(porPais).sort((a, b) => a.localeCompare(b, 'pt'));
  return paises.map((pais) => `
    <div class="grupo-fontes">
      <p class="rotulo">${esc(pais)}</p>
      <div class="grade-fontes cascata">
        ${porPais[pais].sort((a, b) => b.total - a.total).map((c, i) => `
          <button class="cartao-fonte" type="button" data-gaveta="fonte/${encodeURIComponent(c.nome)}" style="--i:${Math.min(i, 8)}">
            ${logoFonte(c.nome, dados.dominios?.[c.nome])}
            <strong>${esc(c.nome)}</strong>
            <small>${c.total} ${emIngles() ? 'stories' : 'notícias'}${c.estatal ? ` · <span style="color:var(--alerta)">${t('Estatal')}</span>` : ''}</small>
          </button>`).join('')}
      </div>
    </div>`).join('');
}

/** "Gaveta": os fatos de uma região, de um assunto ou de uma fonte. */
export function telaGaveta(dados, tipo, id, sub, limite) {
  const { fatos, titulo, cor, campoSub, nomesSub } = dadosDaGaveta(dados, tipo, id);
  const filtrados = sub ? fatos.filter((f) => f[campoSub].includes(sub)) : fatos;

  let chips = '';
  if (campoSub) {
    const conta = {};
    fatos.forEach((f) => f[campoSub].forEach((v) => { if (v !== id) conta[v] = (conta[v] || 0) + 1; }));
    const ordem = Object.keys(conta).sort((a, b) => conta[b] - conta[a]);
    chips = `
      <div class="chips">
        <button class="chip" type="button" data-sub="" aria-pressed="${!sub}">Todos<b>${fatos.length}</b></button>
        ${ordem.map((v) => `<button class="chip" type="button" data-sub="${esc(v)}" aria-pressed="${sub === v}">${esc(nomesSub[v] || v)}<b>${conta[v]}</b></button>`).join('')}
      </div>`;
  }

  return `
    <div class="tela">
      <div class="cabeca-gaveta" style="--cor:${cor}">
        <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Buscar')}</button>
        <h1 class="titulo-tela">${esc(titulo)}</h1>
        <p class="subtitulo">${numero(fatos.length)} fatos nas últimas 24 h · os mais repercutidos primeiro</p>
      </div>
      ${chips}
      <div id="lista-gaveta">${listaDeFatos(filtrados, dados, limite)}</div>
    </div>`;
}

export function dadosDaGaveta(dados, tipo, id) {
  if (tipo === 'regiao') {
    return { fatos: dados.fatos.filter((f) => f.regioes.includes(id)), titulo: dados.nomesRegioes[id] || id, cor: corRegiao(id), campoSub: 'temas', nomesSub: dados.nomesTemas };
  }
  if (tipo === 'assunto') {
    return { fatos: dados.fatos.filter((f) => f.temas.includes(id)), titulo: dados.nomesTemas[id] || id, cor: COR_TEMA[id] || COR_TEMA.outros, campoSub: 'regioes', nomesSub: dados.nomesRegioes };
  }
  const nome = decodeURIComponent(id);
  return { fatos: dados.fatos.filter((f) => f.materias.some((m) => m.fonte === nome)), titulo: nome, cor: 'var(--acento)', campoSub: 'regioes', nomesSub: dados.nomesRegioes };
}

// ---------- TEMAS ----------

/** Aba Temas: o tema do dia e os temas anteriores (que vão se acumulando). */
/** Quantos minutos de leitura tem a aula. */
export function tamanhoDaAula(tema) {
  // O tempo de quem lê os cartões sem abrir os "Ler mais" (180 palavras por minuto) e responde às perguntas
  const lista = (l, n, campos) => (Array.isArray(l) ? l : []).slice(0, n).map((x) => campos.map((c) => x?.[c] || '').join(' ')).join(' ');
  const texto = [tema.pergunta, tema.emUmaFrase, tema.paraComecarIdeia, tema.comoFuncionaIdeia, tema.comoFunciona, tema.historiaIdeia, tema.chegaEmVoce?.texto,
    lista(tema.glossario, 9, ['definicao']), lista(tema.mitos, 9, ['mito', 'verdade']), lista(tema.cadeia, 9, ['passo']), lista(tema.numeros, 9, ['valor', 'significado']), lista(tema.linhaDoTempo, 5, ['quando', 'oQue']),
    lista(tema.vertentes, 8, ['pensa', 'quemDefende', 'criticas']), lista(tema.teste, 3, ['pergunta', 'explicacao']), (tema.pontos || []).join(' ')].join(' ');
  const perguntas = (tema.teste?.length || 0) + (tema.palpite ? 1 : 0);
  return { minutos: Math.max(3, Math.round(texto.split(/\s+/).length / 180 + perguntas * 0.4)) };
}

/** Agrupa os temas por caixinha; a caixinha com o tema mais recente vem primeiro. */
export function caixinhas(temas) {
  const grupos = new Map();
  for (const x of temas) {
    const c = CAIXAS[x.caixa] ? x.caixa : 'outros';
    if (!grupos.has(c)) grupos.set(c, []);
    grupos.get(c).push(x);
  }
  return [...grupos.entries()];
}

/** Os seus números numa linha; o que está em zero não aparece. */
const linhaDeNumeros = (lista) => {
  const tem = lista.filter(([n]) => n > 0);
  return tem.length ? `<p class="linha-numeros">${tem.map(([n, varios, um]) => `<span><strong>${n}</strong> ${n === 1 ? um : varios}</span>`).join('')}</p>` : '';
};

export function telaTemas(tema, indice, filaHtml = '', { progresso = 0, total = 0, seguidos = 0, lidas = 0, albumHtml = '' } = {}) {
  const en = emIngles();
  const temHoje = tema?.status === 'ok';
  const anteriores = (indice?.temas || []).filter((x) => !temHoje || x.data !== tema.dataReferencia);
  const caixaHoje = temHoje && (tema.caixa || (indice?.temas || []).find((x) => x.data === tema.dataReferencia)?.caixa);
  let capa;
  if (temHoje) {
    const { minutos } = tamanhoDaAula(tema);
    const comecou = progresso > 0;
    capa = `
      <section class="heroi heroi-tema" style="--cor:${caixaDe(caixaHoje || 'geopolitica')[3]}">
        <a class="heroi-capa" href="#tema/${esc(tema.dataReferencia)}">
          ${tema.imagem?.url ? `<img src="${esc(tema.imagem.url)}" alt="" referrerpolicy="no-referrer" onload="this.classList.add('carregou')" onerror="this.remove()">` : ''}
          <div class="heroi-texto">
            <p class="heroi-chapeu">${caixaHoje ? chipCaixa(caixaHoje) : ''}<span>${t('Tema do dia')} · ${esc(dataCurta(tema.dataReferencia))}${tema.sugeridoPorVoce ? ` · ${en ? 'your pick' : 'pedido seu'}` : ''}</span></p>
            <h2>${esc(tema.titulo)}</h2>
            <p class="heroi-linha-fina">${esc(tema.pergunta)}</p>
            <span class="tema-info-linha"><span>${en ? 'Sticker' : 'Figurinha'}</span><span>${minutos} min</span>${tema.teste?.length ? `<span>${en ? 'quiz' : 'teste'}</span>` : ''}<span>${en ? 'audio' : 'áudio'}</span></span>
          </div>
        </a>
        ${comecou && total ? `<div class="progresso-tema"><span style="--p:${Math.round((progresso / Math.max(1, total - 1)) * 100)}%"></span><small>${en ? `Card ${progresso + 1} of ${total}` : `Cartão ${progresso + 1} de ${total}`}</small></div>` : ''}
        <div class="heroi-acoes">
          <a class="botao principal" href="#tema/${esc(tema.dataReferencia)}">${comecou ? (en ? 'Continue the lesson' : 'Continuar a aula') : (en ? 'Start the lesson' : 'Começar a aula')} <span class="icone i-seta" aria-hidden="true"></span></a>
          ${botaoOuvir('aula')}
        </div>
      </section>`;
  } else {
    capa = `
      <div class="tema-do-dia" style="margin-top:18px">
        <p class="rotulo">${t('Tema do dia')}</p>
        <h2>${en ? 'The first topic arrives with the first analysis' : 'O primeiro tema chega com a primeira análise'}</h2>
        <p>${en ? 'Every day at 7 a.m., Onda picks a subject to understand the world and explains it from the beginning to you.' : 'Todo dia, às 7h, o Onda escolhe um assunto para entender o mundo e explica do começo até você.'}</p>
      </div>`;
  }

  return `
    <div class="tela tela-temas">
      ${topoMar(t('Temas'), en ? 'One subject a day, explained from the beginning' : 'Um assunto por dia, explicado do começo', { cor: '#FFC93C', figuras: ['books', 'light-bulb', 'globe-showing-americas'], corpo: conquistas([[seguidos, en ? 'in a row' : seguidos === 1 ? 'dia seguido' : 'dias seguidos', 'calendario', '#FFD166'], [lidas, en ? 'finished' : lidas === 1 ? 'aula feita' : 'aulas feitas', 'check', '#6FD0B0'], [(indice?.temas || []).length, en ? 'to explore' : 'para explorar', 'livro', '#B7A8F5']]) })}
      ${capa}
      ${albumHtml}
      <section class="secao-jornal">
        ${cabecaSecao(en ? 'Topic queue' : 'Fila de temas')}
        ${filaHtml.replace(/<div class="secao">\s*<div class="secao-cabeca">[\s\S]*?<\/div>/, '<div>')}
      </section>
      <section class="secao-jornal">
        ${cabecaSecao(t('Temas anteriores'), `<span class="link-secao">${anteriores.length}</span>`)}
        ${anteriores.length
          ? caixinhas(anteriores).map(([c, lista]) => `
            <div class="caixinha" style="--cor:${caixaDe(c)[3]}">
              <div class="caixinha-cabeca">${iconeParte(caixaDe(c)[2], caixaDe(c)[3])}<h3>${esc(nomeCaixa(c))}</h3><span>${lista.length}</span></div>
              <div class="carrossel caixinha-temas">${lista.map((x, i) => `
                <a class="cartao-tema" href="#tema/${esc(x.data)}" style="--i:${Math.min(i, 10)};--cor:${caixaDe(c)[3]}">
                  <div class="cartao-tema-img">${x.imagem ? `<img src="${esc(x.imagem)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span>${esc(x.titulo.slice(0, 1))}</span></div>
                  <div class="cartao-tema-texto"><small>${esc(dataCurta(x.data))}</small><strong>${esc(x.titulo)}</strong></div>
                </a>`).join('')}</div>
            </div>`).join('')
          : `<p class="vazio">${t('Os temas vão se acumulando aqui, um por dia.')}</p>`}
      </section>
    </div>`;
}

/** Corta um texto longo para caber numa pílula. */
function curto(texto, max = 28) {
  return texto.length > max ? `${texto.slice(0, max - 1).trim()}…` : texto;
}

// ---------- Caixinhas dos temas (a área de cada um) ----------
// A mesma lista mora no robô (coletor/tema.mjs). [nome, nome em inglês, ícone, cor]
export const CAIXAS = {
  geopolitica: ['Geopolítica', 'Geopolitics', 'mapa', '#13628A'],
  brasil: ['Brasil', 'Brazil', 'brasil', '#1F9D55'],
  historia: ['História', 'History', 'ampulheta', '#B7791F'],
  economia: ['Economia', 'Economy', 'economia', '#5B4BC4'],
  ciencia: ['Ciência', 'Science', 'ciencia', '#1FA594'],
  tecnologia: ['Tecnologia', 'Technology', 'engrenagem', '#4F86C6'],
  saude: ['Saúde', 'Health', 'saude', '#C2557A'],
  cultura: ['Cultura', 'Culture', 'cultura', '#D98B3A'],
  esporte: ['Esporte', 'Sports', 'esporte', '#2E8B57'],
  'meio-ambiente': ['Meio ambiente', 'Environment', 'natureza', '#5A8F29'],
  educacao: ['Educação', 'Education', 'livro', '#2B7BB9'],
  musica: ['Música', 'Music', 'nota', '#D6457A'],
  games: ['Games e internet', 'Games & internet', 'controle', '#7B4FD6'],
  cinema: ['Cinema e séries', 'Film & TV', 'claquete', '#C2412D'],
  outros: ['Outros', 'Other', 'livro', '#6B7F92'],
};
export const caixaDe = (c) => CAIXAS[c] || CAIXAS.outros;
export const nomeCaixa = (c) => caixaDe(c)[emIngles() ? 1 : 0];
const chipCaixa = (c) => `<span class="chip-caixa" style="--cor:${caixaDe(c)[3]}">${iconeParte(caixaDe(c)[2], caixaDe(c)[3])}${esc(nomeCaixa(c))}</span>`;

/** Dias seguidos em que alguma aula foi lida até o fim (contando hoje). */
export function diasSeguidos(lidas = []) {
  const dias = new Set(lidas);
  const d = new Date();
  const fmt = (x) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(x);
  let n = 0;
  while (dias.has(fmt(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}


/** Tela do tema no modo texto (tudo numa página só): mini-aula (formato 2) ou explicação antiga. */
export function telaTema(tema, temasAnteriores = []) {
  if (!tema?.titulo) return `<div class="tela"><p class="vazio">Tema não encontrado.</p></div>`;
  if (tema.formato !== 2) return telaTemaV1(tema);

  const paragrafos = (texto) => (texto || '').split(/\n+/).filter(Boolean).map((p) => `<p>${esc(semMarcas(p))}</p>`).join('');
  const en = emIngles();
  const lerCapitulo = en ? 'Read the chapter' : 'Ler o capítulo';
  const blocos = [];
  // curto = nome no menu de capítulos
  const CURTO = {
    'As vertentes': en ? 'Views' : 'Vertentes', 'Onde há debate': 'Debate', 'E hoje?': en ? 'Today' : 'Hoje',
    'Como chega em você': en ? 'You' : 'Você', 'Teste rápido': en ? 'Quiz' : 'Teste',
    'Ligações com outros temas': en ? 'Links' : 'Ligações', 'Para ir além: as fontes': en ? 'Sources' : 'Fontes',
  };
  // Ícone e cor de cada capítulo
  const VISUAL = {
    'Para começar do zero': ['livro', '#8A7FD1'], 'Como chegamos aqui': ['ampulheta', '#E9B949'],
    'Como funciona por dentro': ['engrenagem', '#4F86C6'], 'Você sabia?': ['lampada', '#F2A65A'], 'Did you know?': ['lampada', '#F2A65A'],
    'O que cada lado quer': ['grupo', '#C2557A'], 'As vertentes': ['balanca', '#45D0C4'], 'Onde há debate': ['balanca', '#45D0C4'],
    'E hoje?': ['calendario', '#5DBB73'], 'Como chega em você': ['pessoa', '#E9B949'], 'Teste rápido': ['pergunta', '#B49CF2'],
    'Ligações com outros temas': ['corrente', '#6B7F92'], 'Para ir além: as fontes': ['link', '#6B7F92'],
  };
  const bloco = (titulo, corpo, curto) => {
    const [icone, cor] = VISUAL[titulo] || ['noticia', 'var(--acento)'];
    blocos.push({ titulo: t(titulo), corpo, curto: curto || CURTO[titulo] || t(titulo), icone, cor });
  };

  if (tema.paraComecar) {
    bloco('Para começar do zero', `${dobrado(tema.paraComecar, { mostrar: 1, rotulo: lerCapitulo })}
      ${tema.glossario?.length ? `<p class="rotulo" style="margin-top:14px">${en ? 'Key words (tap)' : 'Palavras-chave (toque)'}</p><div class="glossario">${tema.glossario.map((g) => `
        <details><summary>${esc(g.termo)}</summary><p>${esc(g.definicao)}</p></details>`).join('')}</div>` : ''}`, en ? 'Basics' : 'O básico');
  }
  if (tema.historia) {
    // Linha do tempo na horizontal (deslize) e o texto longo na gaveta
    bloco('Como chegamos aqui', `${ideia(tema.historiaIdeia || primeiraFrase(tema.historia))}
      ${tema.linhaDoTempo?.length ? `<div class="linha-horizontal">${tema.linhaDoTempo.map((l, i) => `
        <div class="marco" style="--i:${i}"><span class="quando">${esc(l.quando)}</span><p>${esc(l.oQue)}</p>${marcaFora(l.checagem)}${l.fonte ? `<small>${esc(l.fonte)}</small>` : ''}</div>`).join('')}</div>` : ''}
      ${gaveta(lerCapitulo, `<div class="texto-longo">${paragrafos(tema.historia)}</div>`)}`, en ? 'History' : 'História');
  }
  if (tema.comoFunciona) {
    bloco('Como funciona por dentro', `${ideia(tema.comoFuncionaIdeia || primeiraFrase(tema.comoFunciona))}
      ${tema.numeros?.length ? `<div class="numeros">${tema.numeros.map((n) => `
        <div class="numero-caixa"><strong>${esc(n.valor)}</strong><p>${esc(n.significado)}</p>${marcaFora(n.checagem)}${n.fonte ? `<small>${esc(n.fonte)}</small>` : ''}</div>`).join('')}</div>` : ''}
      ${gaveta(lerCapitulo, `<div class="texto-longo">${paragrafos(tema.comoFunciona)}</div>`)}`, en ? 'How it works' : 'Como funciona');
  }
  // Você sabia?: as curiosidades da aula, num cartão próprio
  if (tema.voceSabia?.length) {
    bloco(en ? 'Did you know?' : 'Você sabia?', `<ul class="voce-sabia">${tema.voceSabia.map((v, i) => `<li>${esc(v)}${marcaFora(tema.voceSabiaChecagem?.[i])}</li>`).join('')}</ul>`, en ? 'Did you know' : 'Você sabia');
  }
  if (tema.atores?.length) {
    // Quem é quem: etiquetas; tocando, abre o que cada um quer
    bloco('O que cada lado quer', `<p class="subtitulo" style="margin-bottom:10px">${en ? 'Tap a name to see what they want.' : 'Toque num nome para ver o que ele quer.'}</p>
      <div class="quem-e-quem">${tema.atores.map((a) => `
      <details class="ator-chip"><summary>${esc(a.nome)}</summary><p><span class="rotulo acento">${en ? 'Wants' : 'Quer'}</span> ${esc(a.quer)}</p>${a.porque ? `<p class="subtitulo">${esc(a.porque)}</p>` : ''}</details>`).join('')}</div>`, en ? 'Who is who' : 'Quem é quem');
  }
  // As vertentes: cartões lado a lado (deslize), cada um com o que pensa,
  // quem defende, por quê, o que os críticos dizem e as fontes.
  if (tema.vertentes?.length) {
    const en = emIngles();
    const cartoes = tema.vertentes.map((v, i) => `
      <article class="vertente" style="--i:${i}">
        <p class="rotulo">${en ? 'View' : 'Visão'} ${i + 1}/${tema.vertentes.length}</p>
        <h3>${esc(v.nome)}</h3>
        <p class="vertente-pensa">${esc(v.pensa)}</p>
        ${v.quemDefende ? `<p><span class="rotulo acento">${en ? 'Who holds it' : 'Quem defende'}</span> ${esc(v.quemDefende)}</p>` : ''}
        ${v.porQue ? `<p><span class="rotulo acento">${en ? 'Why' : 'Por quê'}</span> ${esc(v.porQue)}</p>` : ''}
        ${v.criticas ? `<p class="vertente-critica"><span class="rotulo">${en ? 'What critics say' : 'O que os críticos dizem'}</span> ${esc(v.criticas)}</p>` : ''}
        ${v.hoje ? `<p><span class="rotulo ouro">${en ? 'How it shows up today' : 'Como aparece hoje'}</span> ${esc(semMarcas(v.hoje))}</p>` : ''}
        ${v.fontes?.length ? `<ul class="guardada-fontes">${v.fontes.map((f) => `<li><a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.fonte)}</a></li>`).join('')}</ul>` : ''}
      </article>`).join('');
    bloco('As vertentes', `
      <p class="subtitulo" style="margin-bottom:10px">${en ? `${tema.vertentes.length} ways of seeing this topic, without taking sides. Swipe to see them all; you decide.` : `${tema.vertentes.length} formas de enxergar o tema, sem dar razão a nenhuma. Deslize para ver todas; quem decide é você.`}</p>
      <div class="vertentes">${cartoes}</div>
      ${tema.ondeConcordam ? `<div class="afirmacao" style="--cor:var(--a-fato);margin-top:12px"><span class="tipo">${en ? 'Where they agree' : 'Onde todos concordam'}</span><p>${esc(tema.ondeConcordam)}</p></div>` : ''}
      ${tema.ondeBrigam ? `<div class="afirmacao" style="--cor:var(--a-analise);margin-top:8px"><span class="tipo">${en ? 'Where they clash' : 'Onde está a briga'}</span><p>${esc(tema.ondeBrigam)}</p></div>` : ''}
      ${(tema.mitos || []).map((m) => `<div class="mito"><p><span class="etiqueta estatal">${en ? 'Myth' : 'Mito'}</span> ${esc(m.mito)}</p><p><span class="etiqueta pronta">${en ? 'Fact' : 'Verdade'}</span> ${esc(m.verdade)}</p>${marcaFora(m.checagem)}</div>`).join('')}`);
  } else if (tema.debate?.length || tema.mitos?.length) {
    // Temas antigos (antes das vertentes) continuam aparecendo como eram.
    bloco('Onde há debate', `
      ${(tema.debate || []).map((d) => `<div class="afirmacao" style="--cor:var(--a-analise);margin-bottom:8px"><span class="tipo">${esc(d.quemDefende || 'Visão')}</span><p><strong>${esc(d.visao)}</strong></p>${d.argumento ? `<small>${esc(d.argumento)}</small>` : ''}</div>`).join('')}
      ${(tema.mitos || []).map((m) => `<div class="mito"><p><span class="etiqueta estatal">Mito</span> ${esc(m.mito)}</p><p><span class="etiqueta pronta">Verdade</span> ${esc(m.verdade)}</p></div>`).join('')}`);
  }
  if (tema.eHoje) bloco('E hoje?', `<div class="texto-longo">${paragrafos(tema.eHoje)}</div>`);
  if (tema.cadeia?.length) {
    bloco('Como chega em você', `<ol class="cadeia">
      ${tema.cadeia.map((c, i) => `<li class="elo"><span class="ponto">${i + 1}</span><div class="caixa"><span class="camada">${esc(CAMADAS[c.camada] || c.camada)}</span><p>${esc(c.passo)}</p></div></li>`).join('')}
      <li class="elo voce"><span class="ponto">★</span><div class="caixa"><span class="camada">Você · ${esc(IMPACTO[tema.chegaEmVoce?.tipo] || '')}</span><p>${esc(tema.chegaEmVoce?.texto || '')}</p></div></li></ol>`);
  }
  if (tema.teste?.length) {
    bloco('Teste rápido', tema.teste.map((q, qi) => `
      <div class="quiz" data-quiz="${qi}">
        <p class="quiz-pergunta">${qi + 1}. ${esc(q.pergunta)}</p>
        ${q.opcoes.map((o, oi) => `<button type="button" class="quiz-opcao" data-resposta="${oi}" data-correta="${q.correta}">${esc(o)}</button>`).join('')}
        <p class="quiz-explicacao" hidden>${esc(q.explicacao || '')}</p>
      </div>`).join(''));
  }
  // Ligações no formato novo ({ data, porque }). As antigas (só o título) ligavam o
  // tema a todos os anteriores, sem relação (28/11), e por isso não aparecem mais.
  const ligacoes = (tema.ligacoes || []).filter((l) => l && typeof l === 'object' && l.data)
    .map((l) => ({ ...temasAnteriores.find((t) => t.data === l.data), porque: l.porque })).filter((l) => l.titulo);
  if (ligacoes.length) {
    bloco('Ligações com outros temas', `<div class="temas-lista">${ligacoes.map((t) => `
      <a class="tema-item" href="#tema/${esc(t.data)}" style="text-decoration:none;color:inherit"><span><strong style="display:block;font-weight:600">${esc(t.titulo)}</strong><small style="white-space:normal">${esc(t.porque || '')}</small></span><small>${esc(dataCurta(t.data))}</small></a>`).join('')}</div>`);
  }
  const nFontes = (tema.fontes || []).length;
  bloco('Para ir além: as fontes', gaveta(en ? `See the ${nFontes} sources` : `Ver as ${nFontes} fontes`, `<ul class="fontes-usadas">${(tema.fontes || []).map((f, i) => `
    <li><a class="fonte-usada" href="${esc(f.link)}" target="_blank" rel="noopener noreferrer"><span class="idx">${i + 1}</span><div><strong>${esc(f.fonte)}</strong><p>${esc(f.titulo)}</p></div><span class="icone i-externo" aria-hidden="true"></span></a></li>`).join('')}</ul>`));

  const { minutos } = tamanhoDaAula(tema);

  return `
    <div class="tela aula">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Temas')}</button>
      <div class="tema-do-dia aula-capa" style="margin-top:8px">
        ${tema.imagem ? `<img class="aula-imagem" src="${esc(tema.imagem.url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onload="this.classList.add('carregou')" onerror="this.remove()">` : ''}
        <div class="aula-capa-texto">
          <p class="rotulo">${t('Tema do dia')} · ${esc(dataCurta(tema.dataReferencia))}${tema.sugeridoPorVoce ? ` · ${emIngles() ? 'your suggestion' : 'sugerido por você'}` : ''}</p>
          <h2>${esc(tema.titulo)}</h2>
          <p style="font-family:var(--fonte-titulo);font-size:18px;color:#fff">${esc(tema.pergunta)}</p>
          <p class="aula-duracao">${en ? `${blocos.length} chapters · ${minutos} min` : `${blocos.length} capítulos · ${minutos} min de leitura`}</p>
        </div>
        ${tema.imagem ? `<a class="credito" href="${esc(tema.imagem.link)}" target="_blank" rel="noopener noreferrer">Imagem: ${esc(tema.imagem.credito)}</a>` : ''}
      </div>
      <div class="leitura-topo">
      <div>
        <div class="uma-frase"><p class="rotulo ouro">${t('A resposta em uma frase')}</p><p>${esc(tema.emUmaFrase)}</p></div>
        ${seloDaAula(tema.revisao)}
      </div>
      ${tema.fatosRapidos?.length || tema.holograma ? `
        <div class="cartao-parte onde-foi" style="--cor:var(--acento)">
          <div class="bloco-cabeca">${iconeParte('mapa', 'var(--acento)')}<h2>${en ? 'Quick facts' : 'Fatos rápidos'}</h2></div>
          ${fatosRapidos(tema.fatosRapidos || [])}
          ${holograma(tema.holograma)}
        </div>` : ''}
      </div>
      <div class="leitura">
      ${menuPartes(blocos.map((b, i) => [`bloco-${i}`, `${i + 1} ${b.curto}`]))}
      <div class="leitura-corpo">
      ${blocos.map((b, i) => `
        <section class="bloco cartao-parte" id="bloco-${i}" style="--cor:${b.cor}">
          <div class="bloco-cabeca">${iconeParte(b.icone, b.cor)}<h2>${b.titulo}</h2></div>${b.corpo}
        </section>`).join('')}
      ${tema.paraPensar ? `<div class="uma-frase" style="margin-top:24px"><p class="rotulo ouro">${t('Para pensar')}</p><p>${esc(tema.paraPensar)}</p></div>` : ''}
      </div>
      </div>
      <p class="aviso-ia"><span class="icone i-ia" aria-hidden="true"></span>${esc(tema.ia?.aviso || '')} Gerada em ${dataHora(tema.geradoEm)}.</p>
    </div>`;
}

/** Explicação de um tema no formato antigo (até 20/11/2026). */
export function telaTemaV1(tema) {
  if (!tema?.titulo) return `<div class="tela"><p class="vazio">Tema não encontrado.</p></div>`;
  const paragrafos = (texto) => texto.split(/\n+/).filter(Boolean).map((p) => `<p>${esc(semMarcas(p))}</p>`).join('');
  const bloco = (num, titulo, corpo) => `
    <section class="bloco entrar-lado">
      <div class="bloco-cabeca"><span class="num">${num}</span><h2>${t(titulo)}</h2></div>${corpo}
    </section>`;
  let n = 0;
  return `
    <div class="tela">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Temas')}</button>
      <div class="tema-do-dia" style="margin-top:8px">
        <p class="rotulo">${t('Tema do dia')} · ${esc(dataCurta(tema.dataReferencia))}${tema.sugeridoPorVoce ? ` · ${emIngles() ? 'your suggestion' : 'sugerido por você'}` : ''}</p>
        <h2>${esc(tema.titulo)}</h2>
        <p style="font-family:var(--fonte-titulo);font-size:18px;color:#fff">${esc(tema.pergunta)}</p>
      </div>
      <div class="uma-frase"><p class="rotulo ouro">${t('A resposta em uma frase')}</p><p>${esc(tema.emUmaFrase)}</p></div>

      ${bloco(++n, 'A explicação', `<div class="texto-longo">${paragrafos(tema.explicacao)}</div>`)}
      ${tema.linhaDoTempo.length ? bloco(++n, 'Linha do tempo', `
        <ol class="cadeia">${tema.linhaDoTempo.map((l) => `
          <li class="elo"><span class="ponto" style="width:28px;font-size: 12px">•</span><div class="caixa"><span class="camada">${esc(l.quando)}</span><p>${esc(l.oQue)}</p>${l.fonte ? `<small class="subtitulo">${esc(l.fonte)}</small>` : ''}</div></li>`).join('')}
        </ol>`) : ''}
      ${tema.atores.length ? bloco(++n, 'Quem está envolvido', `
        <div class="temas-lista">${tema.atores.map((a) => `<div class="tema-item" style="display:block"><strong style="font-weight:600">${esc(a.nome)}</strong><p class="subtitulo" style="font-size:14px;margin-top:2px">${esc(a.papel)}</p></div>`).join('')}</div>`) : ''}
      ${bloco(++n, 'Como chega em você', `
        <ol class="cadeia">
          ${tema.cadeia.map((c, i) => `<li class="elo"><span class="ponto">${i + 1}</span><div class="caixa"><span class="camada">${esc(CAMADAS[c.camada] || c.camada)}</span><p>${esc(c.passo)}</p></div></li>`).join('')}
          <li class="elo voce"><span class="ponto">★</span><div class="caixa"><span class="camada">Você · ${esc(IMPACTO[tema.chegaEmVoce.tipo])}</span><p>${esc(tema.chegaEmVoce.texto)}</p></div></li>
        </ol>`)}
      ${tema.eHoje ? bloco(++n, 'E hoje?', `<div class="texto-longo">${paragrafos(tema.eHoje)}</div>`) : ''}
      ${tema.paraPensar ? `<div class="uma-frase" style="margin-top:24px"><p class="rotulo ouro">${t('Para pensar')}</p><p>${esc(tema.paraPensar)}</p></div>` : ''}
      ${bloco(++n, `As fontes (${tema.fontes.length})`, `
        <ul class="fontes-usadas">${tema.fontes.map((f, i) => `
          <li><a class="fonte-usada" href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">
            <span class="idx">${i + 1}</span><div><strong>${esc(f.fonte)}</strong><p>${esc(f.titulo)}</p></div><span class="icone i-externo" aria-hidden="true"></span>
          </a></li>`).join('')}</ul>`)}
      <p class="aviso-ia"><span class="icone i-ia" aria-hidden="true"></span>${esc(tema.ia?.aviso || '')} Gerado em ${dataHora(tema.geradoEm)}.</p>
    </div>`;
}

// ---------- HISTÓRICO EM CALENDÁRIO ----------
// Cada dia guarda, automaticamente, a edição do Onda (destaque + 5 fatos)
// e o que você acompanhou. Toque num dia para ver tudo de forma compacta.

// Nome do mês e letras da semana no idioma escolhido
const nomeMes = (ano, m) => new Intl.DateTimeFormat(emIngles() ? "en-US" : "pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(ano, m - 1, 15)));
const SEMANA = () => (emIngles() ? ["S", "M", "T", "W", "T", "F", "S"] : ["D", "S", "T", "Q", "Q", "S", "S"]);

/** Calendário de um mês. mes = "AAAA-MM". */
function calendario({ mes, dia, diasEdicao, diasMeus, hoje }) {
  const [ano, m] = mes.split('-').map(Number);
  const primeiroDiaSemana = new Date(Date.UTC(ano, m - 1, 1)).getUTCDay(); // 0 = domingo
  const diasNoMes = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const celulas = [];
  for (let i = 0; i < primeiroDiaSemana; i++) celulas.push('<span></span>');
  for (let d = 1; d <= diasNoMes; d++) {
    const data = `${mes}-${String(d).padStart(2, '0')}`;
    const futuro = data > hoje;
    const classes = [
      diasEdicao.has(data) ? 'tem-edicao' : '',
      diasMeus.has(data) ? 'tem-meus' : '',
      data === dia ? 'escolhido' : '',
      data === hoje ? 'hoje' : '',
    ].join(' ');
    celulas.push(`<button type="button" class="dia ${classes}" data-dia="${data}" ${futuro ? 'disabled' : ''} aria-label="${d}">${d}</button>`);
  }
  const anterior = m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, '0')}`;
  const proximo = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`;
  return `
    <div class="calendario cartao">
      <div class="cal-topo">
        <button type="button" class="botao-icone" data-mes="${anterior}" aria-label="Mês anterior" style="--icone:var(--i-voltar)"></button>
        <strong>${nomeMes(ano, m)}</strong>
        <button type="button" class="botao-icone" data-mes="${proximo}" aria-label="Próximo mês" style="--icone:var(--i-seta)" ${proximo > hoje.slice(0, 7) ? 'disabled' : ''}></button>
      </div>
      <div class="cal-semana">${SEMANA().map((l) => `<span>${l}</span>`).join("")}</div>
      <div class="cal-dias">${celulas.join('')}</div>
      <div class="cal-legenda"><span class="l-edicao">${t('edição do Onda')}</span><span class="l-meus">${t('você acompanhou')}</span></div>
    </div>`;
}

/** Foto grande de um recorte; sem foto (ou se ela falhar), fica o desenho do assunto na cor da região. */
function fotoPapel(item, dados) {
  const regiao = item.regioes?.[0];
  return `<span class="papel-foto" style="--cor:${corRegiao(regiao)}">${recorte(desenhosDe(item.titulo || '', 1, { caderno: 'geopolitica' })[0])}${item.imagem ? `<img src="${esc(item.imagem)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
}

/** O dia escolhido, compacto: destaque, os 5 fatos e o que você acompanhou. */
function diaCompacto({ dia, edicao, carregando, meusDoDia, dados }) {
  const titulo = `<h3 class="dia-titulo">${esc(dataPorExtenso(dia))}</h3>`;
  let corpo;
  if (carregando) corpo = '<p class="vazio" style="padding:16px">Carregando…</p>';
  else if (!edicao) corpo = '<p class="subtitulo" style="margin:4px 0 8px">' + t('Sem edição do Onda neste dia.') + '</p>';
  else {
    const d = edicao.destaque;
    corpo = `
      <a class="noticia-papel grande" href="#edicao/${esc(dia)}">${fotoPapel(d, dados)}
        <span class="papel-texto"><small>${emIngles() ? 'Geopolitics of the day' : 'Geopolítica do dia'}</small><strong>${esc(d.titulo)}</strong><small>${esc(efeitoNoDia(d.notas?.voce, d.chegaEmVoce?.tipo))}</small></span></a>
      <div class="papeis-noticia">${(edicao.tambemImporta || []).map((x) => `
        <button type="button" class="noticia-papel" data-fato="${esc(x.fatoId)}">${fotoPapel({ ...x, titulo: x.tituloPt }, dados)}
          <span class="papel-texto"><small>${esc(dados.nomesRegioes[x.regioes[0]] || '')}</small><strong>${esc(x.tituloPt)}</strong></span></button>`).join('')}</div>`;
  }
  const meus = meusDoDia.length ? `
    <h3 class="grupo-papel">${t('Você acompanhou')}</h3>
    <div class="papeis-noticia">${meusDoDia.map((it) => linhaMeu(it, dados, 0)).join('')}</div>` : '';
  return `<div class="dia-compacto entrar-lado">${titulo}${corpo}${meus}</div>`;
}

/** Calendário + dia escolhido (usado no Meu Onda e em "Edições anteriores"). */
export function areaHistorico(params) {
  return `<div id="historico">${calendario(params)}${diaCompacto(params)}</div>`;
}

export function telaEdicoes(historicoHtml) {
  return `
    <div class="tela">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>
      ${cabecalho('Arquivo', 'Edições anteriores', 'Todo dia o Onda guarda o destaque e os outros 5 fatos. Toque num dia.')}
      <div style="margin-top:16px">${historicoHtml}</div>
    </div>`;
}

/** Folha de um fato guardado numa edição (pode não estar mais no "hoje"). */
export function folhaArquivo(item, dados, botao = '') {
  const regiao = item.regioes[0];
  return `
    ${imagem({ url: item.imagem, credito: item.credito, regiao, nomeRegiao: dados.nomesRegioes[regiao], classe: 'grande' })}
    <div class="etiquetas">${item.regioes.slice(0, 2).map((r) => etiquetaRegiao(r, dados)).join('')}${etiquetaTema(item.temas[0], dados)}</div>
    <h2>${esc(item.tituloPt)}</h2>
    ${botao}
    <div class="uma-frase" style="margin:0 0 12px"><p class="rotulo ouro">${t('Por que importa')}</p><p style="font-size:16px">${esc(item.porQueImporta)}</p></div>
    ${item.resumo ? `<p class="resumo">${esc(item.resumo)}</p>` : ''}
    <div class="secao-cabeca" style="margin-top:22px"><h2 style="font-size:18px">${t('Como cada fonte contou')}</h2><span>${(item.materias || []).length}</span></div>
    <ul class="materias">
      ${(item.materias || []).map((m) => `
        <li class="materia">
          <div class="fonte"><strong>${esc(m.fonte)}</strong><span class="etiqueta">${esc(m.pais)}</span>${m.estatal ? '<span class="etiqueta estatal">' + t('Estatal') + '</span>' : ''}</div>
          <p class="visao">${esc(m.visao || '')}</p>
          <a href="${esc(m.link)}" target="_blank" rel="noopener noreferrer">${esc(m.titulo)}<span class="icone i-externo" aria-hidden="true"></span></a>
          <time datetime="${esc(m.publicadoEm)}">${dataHora(m.publicadoEm)}</time>
        </li>`).join('')}
    </ul>`;
}

// ---------- ACOMPANHAR ----------

/** Desenho do marcador de página (o ícone do "Guardar"). Cheio quando já está guardada. */
const marcador = (cheio) => `<svg class="marcador" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z" fill="${cheio ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

/** Botão "Guardar": sem limite, só para não perder a notícia. */
export function botaoGuardar(id, guardado) {
  return `<button class="botao guardar ${guardado ? 'ativo' : ''}" type="button" data-guardar="${esc(id)}" aria-pressed="${guardado}">${marcador(guardado)}<span>${guardado ? t('Guardada') : t('Guardar')}</span></button>`;
}

/** Botões de estrela "Acompanhar" e "Guardar". `cheio` = o Acompanhar já chegou ao limite de hoje. */
export function botaoAcompanhar(id, ativo, contagem, limite, cheio, guardado = false, comGuardar = true) {
  if (ativo) {
    return `<div class="acompanhar-linha">
      <button class="botao acompanhar ativo" type="button" data-acompanhar="${esc(id)}"><span class="estrela" aria-hidden="true">★</span>${t('Acompanhando')}</button>
      ${comGuardar ? botaoGuardar(id, guardado) : ''}
      <a class="botao principal" href="#analise-minha/${esc(id)}">${t('Minha análise')} <span class="icone i-seta" aria-hidden="true"></span></a>
    </div>`;
  }
  return `<div class="acompanhar-linha">
    <button class="botao acompanhar" type="button" data-acompanhar="${esc(id)}" ${cheio ? 'data-cheio' : ''}><span class="estrela" aria-hidden="true">☆</span>${t('Acompanhar')}</button>
    ${comGuardar ? botaoGuardar(id, guardado) : ''}
    <span class="subtitulo">${contagem}/${limite} ${emIngles() ? 'today' : 'hoje'}</span>
  </div>`;
}

/** Uma notícia guardada: foto, título, resumo e as fontes com link (abre mesmo semanas depois). */
function linhaGuardada(item, dados) {
  const en = emIngles();
  const fontes = (item.materias || []).slice(0, 4);
  return `
    <article class="noticia-papel grande">${fotoPapel(item, dados)}
      <div class="papel-texto"><small>${en ? 'Saved on' : 'Guardada em'} ${esc(dataCurta(String(item.guardadaEm || item.data).slice(0, 10)))}${item.origem === 'destaque' ? (en ? ', geopolitics of the day' : ', geopolítica do dia') : ''}</small>
      <strong>${esc(item.titulo)}</strong>
      ${item.resumo ? `<p>${esc(item.resumo)}</p>` : ''}
      ${fontes.length ? `<p class="papel-fontes"><small>${en ? 'Read at' : 'Leia em'}</small>${fontes.map((m) => `<a href="${esc(m.link)}" target="_blank" rel="noopener">${esc(m.fonte)}</a>`).join('')}</p>` : ''}
      <button class="botao-texto" type="button" data-tirar-guardada="${esc(item.id)}">${en ? 'Remove' : 'Tirar das guardadas'}</button></div>
    </article>`;
}

// ---------- MEU ONDA ----------

/** Primeira linha do texto, para mostrar na lista. */
function previa(texto, max = 110) {
  const linha = (texto || '').split('\n').map((l) => l.replace(/[#*]/g, '').trim()).find(Boolean) || '';
  return linha.length > max ? `${linha.slice(0, max - 1)}…` : linha;
}

/** Uma notícia acompanhada, em recorte. A primeira de cada semana é a grande. */
function linhaMeu(item, dados, i) {
  const en = emIngles();
  const m = item.minha || {};
  const resumo = m.texto ? previa(m.texto) : m.palpite ? `${en ? 'Your guess' : 'Palpite'}: ${previa(m.palpite)}` : (en ? 'No analysis yet' : 'Ainda sem análise');
  return `
    <a class="noticia-papel${i ? '' : ' grande'}" href="#analise-minha/${esc(item.id)}">${fotoPapel(item, dados)}
      <span class="papel-texto"><small>${esc(dataCurta(item.data))}</small><strong>${esc(item.titulo)}</strong><small class="${m.texto ? 'com-analise' : ''}">${m.texto ? '✓ ' : ''}${esc(resumo)}</small></span></a>`;
}

/** "Esta semana", "Semana passada" ou "16/11 – 22/11" para agrupar as anteriores. */
function nomeDaSemana(dataIso, hojeIso) {
  const segunda = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d; };
  const s = segunda(dataIso); const h = segunda(hojeIso);
  const diff = Math.round((h - s) / (7 * 86400000));
  if (diff === 0) return emIngles() ? 'This week' : 'Esta semana';
  if (diff === 1) return emIngles() ? 'Last week' : 'Semana passada';
  const fim = new Date(s); fim.setUTCDate(fim.getUTCDate() + 6);
  return `${dataCurta(s.toISOString().slice(0, 10))} – ${dataCurta(fim.toISOString().slice(0, 10))}`;
}

export function telaMeu({ situacao, nomeConta, hoje, anteriores, todos, limite, dados, historico, aba, dataHoje, guardadas = [], aulasLidas = [] }) {
  const aulasSeguidas = diasSeguidos(aulasLidas);
  const en = emIngles();
  // Seus números
  const analises = todos.filter((i) => i.minha?.texto).length;
  const dias = new Set(todos.map((i) => i.data));
  let seguidos = 0;
  for (let d = new Date(`${dataHoje}T12:00:00Z`); dias.has(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() - 1)) seguidos++;
  let conta;
  if (!situacao.configurado) {
    conta = `<p class="subtitulo">${en ? 'Saved only on this device.' : 'Salvo só neste aparelho.'}</p>`;
  } else if (!situacao.conectado) {
    const pasta = situacao.usaGoogle
      ? (en ? 'Onda only sees its own hidden folder, never your other files.' : 'O Onda só enxerga uma pasta escondida dele, nunca os seus outros arquivos.')
      : (en ? 'Onda only sees its own folder, inside Apps.' : 'O Onda só enxerga a pasta dele, dentro de Apps.');
    conta = `<div class="cartao meu-cartao"><div class="avatar"><span class="icone i-pessoa" aria-hidden="true"></span></div>
      <h2>${en ? `Connect your ${situacao.nuvem}` : `Conecte o seu ${situacao.nuvem}`}</h2><p>${en ? 'So what you follow and your analyses look the same on your phone and iPad.' : 'Assim o que você acompanha e as suas análises ficam iguais no celular e no iPad.'} ${pasta}</p>
      <button class="botao principal" type="button" data-nuvem="${situacao.usaGoogle ? 'google' : 'dropbox'}" style="margin-top:6px">${situacao.usaGoogle ? t('Entrar com Google') : t('Conectar o Dropbox')}</button></div>`;
  } else if (situacao.reconectar) {
    conta = `<div class="cartao meu-cartao"><h2>${t('Reconecte o Google Drive')}</h2>
      <p>${en ? 'Google asks for a confirmation from time to time. Everything is still saved on this device and goes to Drive when you reconnect.' : 'O Google pede para confirmar de vez em quando. Tudo continua salvo neste aparelho e vai para o Drive quando você reconectar.'}</p>
      <button class="botao principal" type="button" data-nuvem="google" style="margin-top:6px">${t('Toque para reconectar')}</button></div>`;
  } else {
    const quando = situacao.ultimaSincronizacao ? `${en ? 'synced at' : 'sincronizado às'} ${hora(situacao.ultimaSincronizacao.toISOString())}` : (en ? 'syncing…' : 'sincronizando…');
    conta = `<div class="conta-compacta">
      <span class="ponto-sync ${situacao.ultimoErro ? 'erro' : ''}"></span>
      <span>${situacao.nuvem} · ${situacao.ultimoErro ? `<span style="color:var(--perigo)">${en ? 'not synced' : 'sem sincronizar'}: ${esc(situacao.ultimoErro)}</span>` : quando}</span>
      <button class="botao-texto" type="button" data-nuvem="sincronizar">${t('Sincronizar')}</button>
    </div>${situacao.podeTrocar ? `<div class="cartao meu-cartao" style="margin-top:12px"><h2>${t('O Onda agora usa o Google Drive')}</h2>
      <p>${en ? 'Your data comes along. The old file stays in Dropbox as a backup.' : 'Os seus dados vão junto. O arquivo antigo fica no Dropbox, como cópia de segurança.'}</p>
      <button class="botao principal" type="button" data-nuvem="google" style="margin-top:6px">${t('Entrar com Google')}</button></div>` : ''}`;
  }

  const abas = [['hoje', en ? 'Following' : 'Acompanhando'], ['guardadas', en ? 'Saved' : 'Guardadas'], ['calendario', en ? 'Calendar' : 'Calendário']];
  const abaAtual = abas.some(([a]) => a === aba) ? aba : 'hoje';
  let corpo;
  if (abaAtual === 'hoje') {
    // Hoje primeiro; depois as semanas anteriores
    const grupos = {};
    for (const it of anteriores) (grupos[nomeDaSemana(it.data, dataHoje)] ||= []).push(it);
    corpo = `
      <h3 class="grupo-papel">${en ? 'Today' : 'Hoje'}<span>${en ? `${hoje.length} of ${limite}` : `${hoje.length} de ${limite}`}</span></h3>
      ${hoje.length
        ? `<div class="papeis-noticia">${hoje.map((it, i) => linhaMeu(it, dados, i)).join('')}</div>`
        : vazioVivo('olho', en ? 'Nothing followed today' : 'Nada acompanhado hoje', en ? 'Open a story and tap ☆ Follow to keep an eye on it.' : 'Abra uma notícia e toque em ☆ Acompanhar para ficar de olho nela.', '#primeira', en ? 'See today\'s stories' : 'Ver as notícias de hoje')}
      ${Object.entries(grupos).map(([semana, lista]) => `
        <h3 class="grupo-papel">${esc(semana)}<span>${plural(lista.length, en ? 'story' : 'notícia', en ? 'stories' : 'notícias')}</span></h3>
        <div class="papeis-noticia">${lista.map((it, i) => linhaMeu(it, dados, i)).join('')}</div>`).join('')}`;
  } else if (abaAtual === 'guardadas') {
    corpo = guardadas.length
      ? `<div class="papeis-noticia">${guardadas.map((it) => linhaGuardada(it, dados)).join('')}</div>`
      : vazioVivo('noticia', en ? 'Nothing saved yet' : 'Nada guardado ainda', en ? 'Tap Save on any story to keep it here forever, with no daily limit.' : 'Toque em Guardar em qualquer notícia para ela ficar aqui para sempre, sem limite por dia.', '#primeira', en ? 'See today\'s stories' : 'Ver as notícias de hoje');
  } else {
    corpo = `<p class="subtitulo" style="margin-bottom:12px">${en ? 'Each day keeps the Onda edition and what you followed.' : 'Cada dia guarda sozinho a edição do Onda e o que você acompanhou.'}</p>${historico}`;
  }

  // Os últimos 7 dias: a gota enche no dia em que você fez a aula
  const semana = Array.from({ length: 7 }, (_, i) => { const d = new Date(`${dataHoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 6 + i); return d; }).map((d) => {
    const feita = aulasLidas.includes(d.toISOString().slice(0, 10));
    const nome = d.toLocaleDateString(en ? 'en-US' : 'pt-BR', { weekday: 'long', timeZone: 'UTC' });
    return `<li class="${feita ? 'cheia' : ''}"><i aria-hidden="true">${feita ? '<b>✓</b>' : ''}</i><span aria-hidden="true">${nome.slice(0, 3)}</span><span class="so-leitor">${nome}: ${feita ? (en ? 'lesson done' : 'aula feita') : (en ? 'no lesson' : 'sem aula')}</span></li>`;
  }).join('');
  // A sincronização fica logo abaixo dos quatro atalhos, antes das notícias (pedido de 23/12)
  const blocoConta = `<section class="secao-jornal">
        ${cabecaSecao(en ? 'Phone and iPad' : 'Celular e iPad')}
        ${conta}
      </section>`;

  return `
    <div class="tela tela-meu">
      ${topoMar(t('Meu Onda'), aulasSeguidas > 1 ? (en ? `${aulasSeguidas} lessons in a row. Keep the tide up!` : `${aulasSeguidas} aulas seguidas. Mantenha a maré alta!`) : (en ? 'Do today\'s lesson to raise the tide' : 'Faça a aula de hoje para a maré subir'), { figuras: ['trophy', 'star'], cor: '#0B6E72', corpo: `<ol class="semana-gotas">${semana}</ol>` })}
      ${conquistas([[aulasSeguidas, en ? 'lessons in a row' : aulasSeguidas === 1 ? 'aula seguida' : 'aulas seguidas', 'livro', 'var(--p-lilas)'], [hoje.length, en ? 'followed today' : 'acompanhando hoje', 'olho', 'var(--p-azul)'], [guardadas.length, en ? 'saved' : guardadas.length === 1 ? 'guardada' : 'guardadas', 'noticia', 'var(--p-coral)'], [analises, en ? 'analyses' : analises === 1 ? 'análise' : 'análises', 'lampada', 'var(--p-ouro)'], [seguidos, en ? 'days following' : seguidos === 1 ? 'dia seguido' : 'dias seguidos', 'calendario', 'var(--p-verde)']])}
      <nav class="atalhos-cor" aria-label="${en ? 'Shortcuts' : 'Atalhos'}">
        ${atalhoCor('#semana', en ? 'Your week' : 'Sua semana', en ? 'the last 7 days' : 'resumo dos últimos 7 dias', 'calendario', '#13628A')}
        ${atalhoCor('#temas', en ? 'Topic queue' : 'Fila de temas', en ? 'suggest what to learn' : 'sugira o que aprender', 'lampada', '#5B4BC4')}
        ${atalhoCor('#edicoes', en ? 'Earlier editions' : 'Edições anteriores', en ? 'every day so far' : 'todos os dias até hoje', 'noticia', '#A8472F')}
        ${atalhoCor('#config', t('Configurações'), en ? 'theme, language, alerts' : 'tema, idioma, avisos', 'engrenagem', '#3D5566')}
      </nav>
      ${blocoConta}
      <section class="secao-jornal">
        ${cabecaSecao(en ? 'Your stories' : 'Suas notícias')}
        <div class="segmentos" style="--qtd:3;--pos:${abas.findIndex(([a]) => a === abaAtual)}" role="group">
          <span class="indicador"></span>
          ${abas.map(([a, nome]) => `<button type="button" data-aba-meu="${a}" aria-pressed="${a === abaAtual}">${nome}</button>`).join('')}
        </div>
        <div style="margin-top:14px">${corpo}</div>
      </section>
      ${situacao.conectado ? `<button class="botao-texto" type="button" data-nuvem="desconectar" style="margin-top:28px">${t('Desconectar este aparelho')}</button>` : ''}
    </div>`;
}

// ---------- MINHA ANÁLISE ----------
// Opcional, para exercitar o raciocínio: um palpite curto (antes de ler a IA)
// e uma caixa de texto livre, onde você escreve ou cola a resposta da IA.

export function telaMinhaAnalise(item, dados) {
  if (!item) return `<div class="tela"><button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Meu Onda')}</button><p class="vazio">Essa notícia não está mais na sua lista.</p></div>`;
  const m = item.minha || {};
  const regiao = item.regioes?.[0];
  return `
    <div class="tela editor" data-item="${esc(item.id)}">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Meu Onda')}</button>
      <div class="etiquetas" style="margin-top:6px">${regiao ? etiquetaRegiao(regiao, dados) : ''}</div>
      <h1 class="titulo-tela" style="font-size:24px;margin-top:8px">${esc(item.titulo)}</h1>
      <p class="subtitulo">Acompanhando desde ${esc(dataCurta(item.data))} · <span id="estado-salvo">${m.texto || m.palpite ? 'salvo' : 'nada escrito ainda'}</span></p>

      <section class="bloco">
        <div class="bloco-cabeca"><span class="num">1</span><h2>${t('Meu palpite')}</h2></div>
        <label class="campo"><small>Opcional. Antes de ler qualquer análise: em uma frase, como você acha que isso chega em você?</small>
          <textarea data-campo="palpite" rows="2" placeholder="Ex.: pode encarecer a gasolina daqui a algumas semanas">${esc(m.palpite || '')}</textarea></label>
      </section>

      <section class="bloco">
        <div class="bloco-cabeca"><span class="num">2</span><h2>${t('Peça a análise a uma IA')}</h2></div>
        <p class="subtitulo" style="margin-bottom:10px">O prompt já leva a notícia, as fontes e tudo que a análise precisa ter: o que aconteceu, quem é afetado, os efeitos, como chega em você e as notas.</p>
        <button class="botao principal" type="button" data-copiar-prompt>${t('Copiar prompt')}</button>
      </section>

      <section class="bloco">
        <div class="bloco-cabeca"><span class="num">3</span><h2>${t('Minha análise')}</h2></div>
        <label class="campo"><small>Cole aqui a resposta da IA, escreva do seu jeito, ou os dois. Fica salvo.</small>
          <textarea data-campo="texto" rows="14" placeholder="Cole ou escreva aqui">${esc(m.texto || '')}</textarea></label>
      </section>

      <button class="botao largo" type="button" data-acompanhar="${esc(item.id)}" style="margin-top:20px">${t('Deixar de acompanhar')}</button>

      ${(item.materias || []).length ? `<div class="secao"><div class="secao-cabeca"><h2 style="font-size:18px">${t('Fontes')}</h2></div>
        <ul class="fontes-usadas">${item.materias.map((f, i) => `<li><a class="fonte-usada" href="${esc(f.link)}" target="_blank" rel="noopener noreferrer"><span class="idx">${i + 1}</span><div><strong>${esc(f.fonte)}</strong><p>${esc(f.titulo)}</p></div><span class="icone i-externo" aria-hidden="true"></span></a></li>`).join('')}</ul></div>` : ''}
    </div>`;
}

// ---------- FOLHA DA NOTÍCIA ----------

const plural = (n, um, varios) => (n ? `${n} ${n === 1 ? um : varios}` : '');
export function folhaFato(fato, dados, contexto = {}) {
  const en = emIngles();
  const materias = [...fato.materias].sort((a, b) => (a.publicadoEm || '').localeCompare(b.publicadoEm || ''));
  const regiao = fato.regioes[0];
  const titulo = contexto.tituloPt || tituloDe(fato);
  const resumo = resumoLimpo(fato.resumo);
  const de = fato.resumoDe || fato.materias[0]?.fonte || '';
  const outraLingua = !en && (fato.resumoIdioma || fato.materias[0]?.idioma) !== 'pt';
  const aMais = fato.materias.filter((m) => m.resumo);
  return `
    ${imagem({ url: fato.imagem, credito: fato.credito, regiao, nomeRegiao: dados.nomesRegioes[regiao], classe: 'grande' })}
    <h2>${esc(titulo)}</h2>
    <p class="folha-meta">${logosFontes(fato.materias.map((m) => m.fonte), dados, fato.fontes)}<span>${tempoRelativo(fato.maisRecente)}</span></p>
    <div class="folha-acoes">${contexto.botao || ''}${botaoOuvir('fato', { pequeno: true })}</div>
    ${contexto.porQueImporta ? `<div class="importa-caixa"><strong>${t('Por que importa')}</strong><p>${esc(contexto.porQueImporta)}</p></div>` : ''}
    ${resumo ? `<section class="folha-parte"><h3>${en ? 'In short' : 'Em poucas palavras'}</h3><small>${en ? 'From' : 'Texto de'} ${esc(de)}${outraLingua ? ', na língua original' : ''}</small><p class="folha-resumo"${outraLingua ? ` lang="${esc(fato.resumoIdioma || fato.materias[0]?.idioma || '')}"` : ''}>${esc(resumo)}</p></section>` : ''}
    ${aMais.length ? `<section class="folha-parte"><h3>${en ? 'What others add' : 'O que outros contam'}</h3>
      <div class="outros-contam">${aMais.map((m) => `<a href="${esc(m.link)}" target="_blank" rel="noopener noreferrer"><span>${logoFonte(m.fonte, dados.dominios?.[m.fonte])}<strong>${esc(m.fonte)}</strong></span><p>${esc(resumoLimpo(m.resumo))}</p></a>`).join('')}</div></section>` : ''}
    <div class="etiquetas">${fato.regioes.slice(0, 2).map((r) => etiquetaRegiao(r, dados)).join('')}${etiquetaTema(fato.temas[0], dados)}</div>
    <section class="fontes-fim">
      <h3>${t('Fontes')}</h3>
      <p>${fato.fontes === 1 ? (en ? 'Only one outlet so far: no independent confirmation yet.' : 'Só um veículo publicou até agora: ainda sem confirmação independente.') : (en ? `${fato.fontes} outlets from ${fato.paises} countries.` : `${fato.fontes} veículos de ${plural(fato.paises, 'país', 'países')}.`)}</p>
      <ul>${materias.map((m) => `
        <li><a href="${esc(m.link)}" target="_blank" rel="noopener noreferrer">${logoFonte(m.fonte, dados.dominios?.[m.fonte])}<span><strong>${esc(m.fonte)}</strong><span>${esc(m.titulo)}</span><small>${esc(m.pais)}${m.estatal ? `, ${en ? 'state-run' : 'estatal'}` : ''}${m.tipo === 'analise' ? `, ${t('Análise').toLowerCase()}` : m.tipo === 'institucional' ? ', institucional' : ''}, ${m.semData ? (en ? 'no date given' : 'sem data informada') : dataHora(m.publicadoEm)}</small></span></a></li>`).join('')}</ul>
      ${gaveta(en ? 'Who these outlets are' : 'Quem são esses veículos', `<dl class="quem-fontes">${materias.filter((m, i, l) => m.visao && l.findIndex((x) => x.fonte === m.fonte) === i).map((m) => `<div><dt>${esc(m.fonte)}</dt><dd>${esc(m.visao)}</dd></div>`).join('')}</dl>`)}
      <small class="folha-consulta">${en ? 'Checked at' : 'Consultado em'} ${dataHora(dados.geradoEm)}${en ? '' : ' (Brasília)'}</small>
    </section>`;
}

export function telaErro(mensagem) {
  return `<div class="tela"><div class="cartao sem-analise" style="margin-top:24px"><h2>Não deu para carregar</h2><p>${esc(mensagem)}</p><button class="botao principal" type="button" data-recarregar style="margin-top:8px">Tentar de novo</button></div></div>`;
}

// ---------- CONFIGURAÇÕES ----------

export function telaConfig(config, { conectado = false, roboLigado = false, saudeHtml = '', avisosHtml = '', meuJornalHtml = '', trancarHtml = '', pergunteHtml = '' } = {}) {
  // Grupo de opções lado a lado (como um seletor). Cada botão grava uma escolha.
  const opcoes = (chave, lista) => `
    <div class="opcoes" role="group">
      ${lista.map(([valor, rotulo]) => `<button type="button" data-config="${chave}" data-valor="${valor}" aria-pressed="${config[chave] === valor}">${t(rotulo)}</button>`).join('')}
    </div>`;
  const interruptor = (chave, ligado, rotulo, dica) => `
    <button type="button" class="interruptor" data-config="${chave}" data-valor="${chave === 'som' ? (ligado ? 'desligado' : 'ligado') : ligado ? 'normal' : (chave === 'contraste' ? 'alto' : 'reduzido')}" aria-pressed="${ligado}">
      <span><strong>${t(rotulo)}</strong><small>${dica}</small></span><i aria-hidden="true"></i>
    </button>`;
  const en = config.idioma === 'en';
  return `
    <div class="tela">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>
      <h1 class="titulo-tela">${t('Configurações')}</h1>
      <a class="link-boletim" href="#sobre"><span class="icone i-ia" aria-hidden="true"></span><span><strong>${en ? 'About Onda' : 'Sobre o Onda'}</strong><small>${en ? 'Where the news comes from, how the robot works, the padlock' : 'De onde vêm as notícias, como o robô trabalha, o cadeado'}</small></span><span aria-hidden="true">›</span></a>
      ${meuJornalHtml}
      ${trancarHtml}
      ${pergunteHtml}

      <section class="grupo-config">
        <h2>${t('Aparência')}</h2>
        ${opcoes('aparencia', [['auto', 'Automático'], ['escuro', 'Noite'], ['claro', 'Dia']])}
        <p class="subtitulo">${en ? 'Automatic follows your phone (dark at night, light during the day).' : 'Automático segue o celular (escuro à noite, claro de dia).'}</p>
      </section>

      <section class="grupo-config">
        <h2>${t('Idioma')}</h2>
        ${opcoes('idioma', [['pt', 'Português'], ['en', 'English']])}
        <p class="subtitulo">${en ? 'Menus and buttons switch now. The daily analysis and topics are translated by the robot each morning.' : 'Menus e botões mudam na hora. A análise e o tema do dia são traduzidos pelo robô toda manhã.'}</p>
      </section>

      <section class="grupo-config">
        <h2>${en ? 'Sounds' : 'Sons'}</h2>
        ${interruptor('som', config.som !== 'desligado', en ? 'Lesson sounds' : 'Sons da aula', en ? 'Paper, stamp and sea while you do the lesson.' : 'Papel, carimbo e mar durante a aula.')}
      </section>

      <section class="grupo-config">
        <h2>${t('Acessibilidade')}</h2>
        <p class="rotulo" style="margin-bottom:8px">${t('Tamanho da letra')}</p>
        ${opcoes('letra', [['p', 'A−'], ['m', 'A'], ['g', 'A+'], ['gg', 'A++']])}
        <p class="previa-letra">${en ? 'This is how the text will look.' : 'É assim que o texto vai ficar.'}</p>
        ${interruptor('contraste', config.contraste === 'alto', 'Mais contraste', en ? 'Brighter text and stronger borders.' : 'Textos mais fortes e bordas mais visíveis.')}
        ${interruptor('movimento', config.movimento === 'reduzido', 'Menos movimento', en ? 'Turns off animations and transitions.' : 'Desliga animações e transições.')}
      </section>

      ${conectado ? `<section class="grupo-config">
        <h2>${en ? 'Topic queue: link the robot' : 'Fila de temas: ligar o robô'}</h2>
        <p class="subtitulo">${roboLigado ? (en ? '✓ The robot is already reading your queue.' : '✓ O robô já está lendo a sua fila.') : nuvem.usaGoogle() ? (en ? 'Done once: the robot needs its own permission to read your Google Drive. The step-by-step is in' : 'Faça uma vez só: o robô precisa de uma autorização própria para ler o seu Google Drive. O passo a passo está em') + ' <a href="https://github.com/lucasyung2012-dev/Onda/blob/main/docs/GOOGLE-DRIVE.md" target="_blank" rel="noopener noreferrer">docs/GOOGLE-DRIVE.md</a>.' : (en ? 'Done once: copy the key below and save it in GitHub → Onda → Settings → Secrets and variables → Actions → New repository secret, with the name DROPBOX_REFRESH_TOKEN. It only opens the Onda folder in your Dropbox. Never paste it anywhere else.' : 'Faça uma vez só: copie a chave abaixo e salve no GitHub → Onda → Settings → Secrets and variables → Actions → New repository secret, com o nome DROPBOX_REFRESH_TOKEN. Ela só abre a pasta do Onda no seu Dropbox. Não cole em nenhum outro lugar.')}</p>
        ${nuvem.usaGoogle() ? '' : `<button class="botao" type="button" data-chave-robo>${en ? 'Copy robot key' : 'Copiar a chave do robô'}</button>`}
      </section>` : ''}
      ${avisosHtml}
      ${saudeHtml}
      <section class="grupo-config">
        <h2>${t('Sobre o Onda')}</h2>
        <p class="subtitulo">${en ? 'Onda — from the world to you. Free, open source:' : 'Onda — do mundo até você. Gratuito e de código aberto:'} <a href="https://github.com/lucasyung2012-dev/Onda" target="_blank" rel="noopener noreferrer">github.com/lucasyung2012-dev/Onda</a></p>
      </section>
    </div>`;
}

// ---------- FILA DE TEMAS SUGERIDOS ----------

/**
 * Você sugere assuntos; o robô transforma o primeiro da fila no tema do
 * próximo dia (às 7h). `itens` = [{ id, texto, data }] com a data prevista.
 */
export function secaoFila(itens, { conectado, roboLigado, reconectar = false }) {
  const en = emIngles();
  const aviso = !conectado
    ? `<p class="subtitulo">${en ? `Connect ${nuvem.nome()} in My Onda to use the queue.` : `Conecte o ${nuvem.nome()} no Meu Onda para usar a fila.`}</p>`
    : reconectar
      ? `<p class="subtitulo">${en ? 'Google Drive needs a tap to reconnect. Until then, this list may be out of date and the robot does not see new suggestions.' : 'O Google Drive precisa de um toque para reconectar. Até lá, esta lista pode estar desatualizada e o robô não vê as sugestões novas.'}</p>
        <button class="botao principal" type="button" data-nuvem="google" style="margin-bottom:12px">${t('Toque para reconectar')}</button>`
    : !roboLigado
      ? `<p class="subtitulo">${en ? `Last step: link the robot to your ${nuvem.nome()} in Settings, so it can read the queue.` : `Falta um passo: ligar o robô ao seu ${nuvem.nome()}, em Configurações, para ele conseguir ler a fila.`} <a href="#config">${t('Configurações')}</a></p>`
      : '';
  return `
    <div class="secao">
      <div class="secao-cabeca"><h2>${en ? 'Topic queue' : 'Fila de temas'}</h2><span>${itens.length}</span></div>
      <p class="subtitulo" style="margin:-6px 0 12px">${en
        ? 'Suggest something you want to learn. The first in line becomes the topic of the next day (or today, if before 7 a.m.). With an empty queue, the AI picks.'
        : 'Sugira algo que você quer aprender. O primeiro da fila vira o tema do próximo dia (ou de hoje, se for antes das 7h). Com a fila vazia, a IA escolhe sozinha.'}</p>
      ${aviso}
      <form class="sugerir" data-sugerir>
        <input id="campo-sugestao" type="text" maxlength="200" placeholder="${en ? 'e.g. How do US elections work?' : 'Ex.: Como funcionam as eleições nos EUA?'}" ${conectado ? '' : 'disabled'} enterkeyhint="send">
        <button class="botao principal" type="submit" ${conectado ? '' : 'disabled'}>${en ? 'Add' : 'Sugerir'}</button>
      </form>
      ${itens.length ? `<ol class="fila">${itens.map((x, i) => `
        <li class="fila-item">
          <span class="fila-data">${esc(x.rotuloData)}</span>
          <span class="fila-texto">${esc(x.texto)}</span>
          <span class="fila-acoes">
            <button type="button" class="botao-icone" data-fila="subir" data-id="${esc(x.id)}" aria-label="${en ? 'Move up' : 'Subir'}" style="--icone:var(--i-subir)" ${i === 0 ? 'disabled' : ''}></button>
            <button type="button" class="botao-icone" data-fila="descer" data-id="${esc(x.id)}" aria-label="${en ? 'Move down' : 'Descer'}" style="--icone:var(--i-descer)" ${i === itens.length - 1 ? 'disabled' : ''}></button>
            <button type="button" class="botao-icone" data-fila="tirar" data-id="${esc(x.id)}" aria-label="${en ? 'Remove' : 'Tirar da fila'}" style="--icone:var(--i-fechar)"></button>
          </span>
        </li>`).join('')}</ol>` : ''}
    </div>`;
}

// ---------- PAINEL DE INDICADORES ----------
// Tela principal: grade Brasil / Mundo. Ao tocar, a página do indicador
// com gráfico (períodos e toque para ver o valor) e "comparar com uma data".

const fmtNumero = (v, casas = 2) => new Intl.NumberFormat(emIngles() ? 'en-US' : 'pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(v);
export const valorFormatado = (ind, v) => `${ind.prefixo || ''}${fmtNumero(v)}${ind.sufixo || ''}`;

/** Data do dado: "19/11/2026", "out/2026" (mensal) ou "2025" (anual). */
export function dataIndicador(ind, iso) {
  if (ind.frequencia === 'anual') return iso.slice(0, 4);
  if (ind.frequencia === 'mensal') {
    return new Intl.DateTimeFormat(emIngles() ? 'en-US' : 'pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  }
  const [a, m, d] = iso.split('-');
  return emIngles() ? `${m}/${d}/${a}` : `${d}/${m}/${a}`;
}

/** Selo de variação: ▲ / ▼ com cor (subiu = âmbar, caiu = turquesa). */
export function selo(variacao, grande = false) {
  const n = variacao.porcento ?? variacao.pontos;
  if (n === null || n === undefined) return '';
  const classe = n > 0 ? 'sobe' : n < 0 ? 'desce' : 'igual';
  const seta = n > 0 ? '▲' : n < 0 ? '▼' : '•';
  const valor = new Intl.NumberFormat(emIngles() ? 'en-US' : 'pt-BR', { maximumFractionDigits: 2 }).format(Math.abs(n));
  return `<span class="selo ${classe} ${grande ? 'grande' : ''}">${seta} ${valor}${variacao.porcento !== undefined ? '%' : ' p.p.'}</span>`;
}

const periodoTexto = (c) => (c.periodo === 'ano anterior' ? (emIngles() ? 'vs. previous year' : 'vs. ano anterior') : (emIngles() ? 'in 30 days' : 'em 30 dias'));

// Símbolo grande e transparente no fundo de cada cartão
const DESENHOS = {
  gota: '<path d="M12 2.5C9 7 5.5 10.5 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10.5 15 7 12 2.5z"/>',
  grao: '<path d="M12 21V8M12 8c0-3 2-5 5-5 0 3-2 5-5 5zM12 8C12 5 10 3 7 3c0 3 2 5 5 5zM12 14c0-3 2-5 5-5 0 3-2 5-5 5zM12 14c0-3-2-5-5-5 0 3 2 5 5 5z"/>',
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  chama: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-4 3-6 4-9 1 1.5 1.5 3 1.5 4.5C12.5 9 14 7 14 4.5c3 2.5 4.5 6 4.5 10 0 3.6-2.5 6.5-6.5 6.5z"/>',
  bomba: '<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M5 10h10M15 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
};
const SIMBOLOS = { dolar: '$', euro: '€', selic: '%', ipca: '%', juroseua: '%', yuan: '¥', petroleo: 'gota', wti: 'gota', commodities: 'grao', pibmundo: 'globo', inflacaomundo: 'chama', gasolina: 'bomba', 'gasolina-br': 'bomba' };
function simbolo(id) {
  const s = SIMBOLOS[id] || '•';
  if (DESENHOS[s]) return `<svg class="marca-fundo desenho" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DESENHOS[s]}</svg>`;
  return `<span class="marca-fundo" aria-hidden="true">${s}</span>`;
}

/** Curva suave passando pelos pontos (em vez de "zigue-zague"). */
function caminhoSuave(p) {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i - 1] || p[i]; const [x1, y1] = p[i]; const [x2, y2] = p[i + 1]; const [x3, y3] = p[i + 2] || p[i + 1];
    d += ` C${(x1 + (x2 - x0) / 6).toFixed(1)} ${(y1 + (y2 - y0) / 6).toFixed(1)} ${(x2 - (x3 - x1) / 6).toFixed(1)} ${(y2 - (y3 - y1) / 6).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d;
}

/** Mini gráfico dos últimos 30 dias (ou dos últimos pontos, nos mensais e anuais). */
function miniGrafico(ind) {
  const pts = ind.frequencia === 'diaria' ? pontosDoPeriodo(ind, '30d') : ind.serie.slice(-12);
  if (pts.length < 2) return '';
  const vs = pts.map(([, v]) => v); const min = Math.min(...vs); const max = Math.max(...vs);
  const xy = pts.map(([, v], i) => [(i / (pts.length - 1)) * 100, max === min ? 12 : 22 - ((v - min) / (max - min)) * 20]);
  return `<svg class="mini-grafico" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d="${caminhoSuave(xy)}" vector-effect="non-scaling-stroke"/></svg>`;
}

const classeVariacao = (c) => { const n = c.porcento ?? c.pontos; return n > 0 ? 'sobe' : n < 0 ? 'desce' : ''; };

/** Faixa compacta no Hoje. */
export function resumoIndicadores(dados) {
  if (!dados?.indicadores?.length) return '';
  const en = emIngles();
  return `
    <div class="secao">
      <div class="secao-cabeca"><h2>${en ? 'The world in numbers' : 'O mundo em números'}</h2><a href="#indicadores">${en ? 'See all' : 'Ver todos'}</a></div>
      <div class="faixa-indicadores">
        ${dados.indicadores.filter((ind) => !ind.oculto).map((ind) => `
          <a class="mini-indicador ${classeVariacao(ind.comparacao)}" href="#indicadores/${esc(ind.id)}">
            ${simbolo(ind.id)}
            <span class="nome">${esc(t(ind.nome))}</span>
            <strong>${valorFormatado(ind, ind.ultimo.valor)}</strong>
            ${selo(ind.comparacao)}
            ${miniGrafico(ind)}
          </a>`).join('')}
      </div>
    </div>`;
}

/** Tela principal do painel: abas Brasil / Mundo e cartões. */
export function telaIndicadores(dados, grupoEscolhido = 'brasil') {
  const en = emIngles();
  const titulo = en ? 'The world in numbers' : 'O mundo em números';
  if (!dados?.indicadores?.length) {
    return `<div class="tela">${cabecalho('Indicadores', titulo)}<p class="vazio">${en ? 'Could not load the indicators. Check your connection.' : 'Não deu para carregar os indicadores. Confira a conexão.'}</p></div>`;
  }
  const grupo = grupoEscolhido === 'mundo' ? 'mundo' : 'brasil';
  const lista = dados.indicadores.filter((i) => i.grupo === grupo && !i.oculto);
  const direto = dados.direto ? (en ? ' (read straight from the sources)' : ' (lido direto das fontes)') : '';
  return `
    <div class="tela">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>
      ${cabecalho('Indicadores', titulo, en ? 'Official numbers that show how events abroad reach Brazil. Tap one to see more. Context, not investment advice.' : 'Números oficiais que mostram como o que acontece lá fora chega ao Brasil. Toque num deles para ver mais. É contexto, não dica de investimento.')}
      <div class="segmentos" style="--qtd:2;--pos:${grupo === 'mundo' ? 1 : 0};margin-top:14px" role="group">
        <span class="indicador"></span>
        <button type="button" data-grupo-ind="brasil" aria-pressed="${grupo === 'brasil'}">${en ? 'Brazil' : 'Brasil'}</button>
        <button type="button" data-grupo-ind="mundo" aria-pressed="${grupo === 'mundo'}">${en ? 'World' : 'Mundo'}</button>
      </div>
      <div class="grade-indicadores cascata" style="margin-top:14px">
        ${lista.map((ind, i) => `
          <a class="cartao-indicador ${classeVariacao(ind.comparacao)}" href="#indicadores/${esc(ind.id)}" style="--i:${i}">
            ${simbolo(ind.id)}
            <span class="nome">${esc(t(ind.nome))}</span>
            <strong class="valor">${valorFormatado(ind, ind.ultimo.valor)}</strong>
            ${selo(ind.comparacao)}
            <small>${periodoTexto(ind.comparacao)} · ${esc(dataIndicador(ind, ind.ultimo.data))}</small>
            ${miniGrafico(ind)}
          </a>`).join('')}
      </div>
      <p class="aviso-ia">${en ? 'Updated' : 'Atualizado'} ${dataHora(dados.geradoEm)}${direto}.</p>
    </div>`;
}

/** Os pontos do período escolhido (30d, 6m, 1a, 5a ou tudo). */
export function pontosDoPeriodo(ind, periodo) {
  const dias = { '30d': 31, '6m': 183, '1a': 366, '5a': 1830 }[periodo];
  if (!dias || ind.frequencia === 'anual') return ind.serie;
  const ultimo = new Date(`${ind.ultimo.data}T12:00:00Z`).getTime();
  const corte = new Date(ultimo - dias * 86400000).toISOString().slice(0, 10);
  return ind.serie.filter(([d]) => d >= corte);
}

/** Gráfico do período: curva suave, degradê, linhas de grade e o ponto de hoje. O app mostra o valor do ponto tocado. */
function graficoIndicador(ind, pontos) {
  if (pontos.length < 2) return '';
  const L = 320; const A = 130; const m = 8;
  const valores = pontos.map(([, v]) => v);
  const min = Math.min(...valores); const max = Math.max(...valores);
  const x = (i) => m + (i / (pontos.length - 1)) * (L - 2 * m);
  const y = (v) => (max === min ? A / 2 : m + (1 - (v - min) / (max - min)) * (A - 2 * m - 10));
  const xy = pontos.map(([, v], i) => [x(i), y(v)]);
  const linha = caminhoSuave(xy);
  const area = `${linha} L${x(pontos.length - 1).toFixed(1)} ${A} L${x(0).toFixed(1)} ${A} Z`;
  const subiu = pontos[pontos.length - 1][1] >= pontos[0][1];
  const grade = [0.25, 0.5, 0.75].map((f) => `<line class="grafico-grade" x1="0" x2="${L}" y1="${(A * f).toFixed(1)}" y2="${(A * f).toFixed(1)}" vector-effect="non-scaling-stroke"/>`).join('');
  const [xf, yf] = xy[xy.length - 1];
  const id = `grad-${esc(ind.id)}`;
  return `
    <div class="grafico grafico-interativo ${subiu ? 'sobe' : 'desce'}" data-grafico="${esc(ind.id)}">
      <div class="grafico-dica" hidden></div>
      <div class="grafico-caixa">
      <svg viewBox="0 0 ${L} ${A}" preserveAspectRatio="none" role="img" aria-label="${emIngles() ? 'Chart' : 'Gráfico'}">
        <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--cor-grafico);stop-opacity:.42"/><stop offset="1" style="stop-color:var(--cor-grafico);stop-opacity:0"/></linearGradient></defs>
        ${grade}
        <path d="${area}" fill="url(#${id})"/><path d="${linha}" class="grafico-linha" vector-effect="non-scaling-stroke"/>
        <line class="grafico-cursor" x1="0" x2="0" y1="0" y2="${A}" vector-effect="non-scaling-stroke" visibility="hidden"/>
      </svg>
      <span class="grafico-ponto" style="left:${((xf / L) * 100).toFixed(2)}%;top:${((yf / A) * 100).toFixed(2)}%"></span>
      </div>
      <div class="grafico-legenda"><span>${esc(dataIndicador(ind, pontos[0][0]))}</span><span>${emIngles() ? 'min' : 'mín.'} ${valorFormatado(ind, min)} · ${emIngles() ? 'max' : 'máx.'} ${valorFormatado(ind, max)}</span><span>${esc(dataIndicador(ind, pontos[pontos.length - 1][0]))}</span></div>
    </div>`;
}

/**
 * Página de um indicador.
 * `escolha` = { periodo, dataComparar } — o que você escolheu nos botões e no calendário.
 */
export function telaIndicador(ind, explicacao, noticias, escolha) {
  const en = emIngles();
  if (!ind) return `<div class="tela"><p class="vazio">${en ? 'Indicator not found.' : 'Indicador não encontrado.'}</p></div>`;
  const c = ind.comparacao;
  const n = c.porcento ?? c.pontos;
  const ex = explicacao || {};
  const periodos = ind.frequencia === 'anual'
    ? [['tudo', en ? 'All' : 'Tudo']]
    : [['30d', en ? '30 days' : '30 dias'], ['6m', en ? '6 months' : '6 meses'], ['1a', en ? '1 year' : '1 ano'], ['5a', en ? '5 years' : '5 anos']];
  const periodo = periodos.some(([p]) => p === escolha.periodo) ? escolha.periodo : periodos[Math.min(2, periodos.length - 1)][0];

  return `
    <div class="tela pagina-indicador" data-indicador="${esc(ind.id)}">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${en ? 'Indicators' : 'Indicadores'}</button>
      ${ind.id.startsWith('gasolina') ? `
      <div class="segmentos" style="--qtd:2;--pos:${ind.id === 'gasolina' ? 0 : 1};margin-top:10px" role="group">
        <span class="indicador"></span>
        <a class="aba-link" href="#indicadores/gasolina" aria-pressed="${ind.id === 'gasolina'}">São Paulo</a>
        <a class="aba-link" href="#indicadores/gasolina-br" aria-pressed="${ind.id === 'gasolina-br'}">${en ? 'Brazil' : 'Brasil'}</a>
      </div>` : ''}
      <div class="indicador-capa ${n > 0 ? 'sobe' : n < 0 ? 'desce' : ''}">
        ${simbolo(ind.id)}
        <p class="rotulo">${esc(t(ind.nome))} · ${ind.grupo === 'mundo' ? (en ? 'World' : 'Mundo') : (en ? 'Brazil' : 'Brasil')}</p>
        <p class="valor-gigante">${valorFormatado(ind, ind.ultimo.valor)}</p>
        <p class="subtitulo">${esc(ind.unidade)} · ${en ? 'data from' : 'dado de'} ${esc(dataIndicador(ind, ind.ultimo.data))}${ind.erro ? (en ? ' · not updated today' : ' · não atualizado hoje') : ''}</p>
        <div class="de-para">
          ${selo(c, true)}
          <span>${periodoTexto(c)}</span>
        </div>
        <p class="de-para-valores">${valorFormatado(ind, c.de.valor)} <small>(${esc(dataIndicador(ind, c.de.data))})</small> → <strong>${valorFormatado(ind, ind.ultimo.valor)}</strong></p>
      </div>

      <div class="segmentos periodos" style="--qtd:${periodos.length};--pos:${periodos.findIndex(([p]) => p === periodo)}" role="group" aria-label="${en ? 'Period' : 'Período'}">
        <span class="indicador"></span>
        ${periodos.map(([p, nome]) => `<button type="button" data-periodo="${p}" aria-pressed="${p === periodo}">${nome}</button>`).join('')}
      </div>
      <div id="grafico-area">${graficoIndicador(ind, pontosDoPeriodo(ind, periodo))}</div>

      <div class="cartao comparar">
        <p class="rotulo">${en ? 'Compare with a date' : 'Comparar com uma data'}</p>
        <input type="date" id="data-comparar" min="${esc(ind.serie[0][0])}" max="${esc(ind.ultimo.data)}" value="${esc(escolha.dataComparar || c.de.data)}">
        <div id="resultado-comparar">${resultadoComparacao(ind, escolha.dataComparar || c.de.data)}</div>
      </div>

      <div class="explica-cartoes">
        ${ex.oQueE ? `<div class="cartao"><p class="rotulo">${en ? 'What it is' : 'O que é'}</p><p>${esc(ex.oQueE)}</p></div>` : ''}
        ${ex.mundo ? `<div class="cartao"><p class="rotulo">${en ? 'What moves it' : 'O que mexe nele'}</p><p>${esc(ex.mundo)}</p></div>` : ''}
        ${ex.voce ? `<div class="cartao voce"><p class="rotulo ouro">${en ? 'How it reaches you' : 'Como chega em você'}</p><p>${esc(ex.voce)}</p></div>` : ''}
      </div>

      ${noticias.length ? `<div class="secao"><div class="secao-cabeca"><h2>${en ? "In today's news" : 'Nas notícias de hoje'}</h2></div>
        ${noticias.map((f) => `<button type="button" class="linha-compacta" data-fato="${esc(f.id)}"><span class="n">•</span><span><strong>${esc(f.titulo)}</strong><small>${f.fontes} ${en ? 'sources' : 'fontes'}</small></span><span class="icone i-seta" aria-hidden="true"></span></button>`).join('')}</div>` : ''}

      <p class="fonte-indicador">${en ? 'Source' : 'Fonte'}: <a href="${esc(ind.link)}" target="_blank" rel="noopener noreferrer">${esc(ind.fonte)}</a></p>
    </div>`;
}

/** "Em 15/10/2026: R$ 5,05 → hoje R$ 5,89 (▲ 16,6%)" */
export function resultadoComparacao(ind, dataIso) {
  const en = emIngles();
  let ponto = null;
  for (const p of ind.serie) { if (p[0] <= dataIso) ponto = p; else break; }
  if (!ponto) return `<p class="subtitulo">${en ? 'No data before this date.' : 'Sem dado antes dessa data.'}</p>`;
  const [d, v] = ponto;
  const atual = ind.ultimo.valor;
  const variacao = ind.taxa ? { pontos: Math.round((atual - v) * 100) / 100 } : { porcento: Math.round(((atual - v) / v) * 1000) / 10 };
  const outroDia = d !== dataIso ? `<small> (${en ? 'closest data' : 'dado mais próximo'}: ${esc(dataIndicador(ind, d))})</small>` : '';
  return `
    <div class="comparacao-linha">
      <div><span class="subtitulo">${en ? 'On that date' : 'Naquela data'}</span><strong>${valorFormatado(ind, v)}</strong>${outroDia}</div>
      <span class="seta-comparar">→</span>
      <div><span class="subtitulo">${en ? 'Latest' : 'Agora'}</span><strong>${valorFormatado(ind, atual)}</strong></div>
      ${selo(variacao, true)}
    </div>`;
}

/**
 * Etapa 7 — Busca em tudo: as notícias de hoje, as edições anteriores
 * (destaque e os 5 de cada dia), os temas e as suas análises.
 */
function resultadosBusca(dados, busca, limite, { edicoes = [], temas = [], meus = [] }) {
  const en = emIngles();
  const termo = semAcento(busca.trim().toLowerCase());
  const tem = (...textos) => textos.some((x) => x && semAcento(String(x).toLowerCase()).includes(termo));

  const hoje = dados.fatos.filter((f) => tem(f.titulo, ...f.materias.map((m) => m.titulo)));
  const dias = edicoes.filter((e) => tem(e.titulo, ...(e.outros || [])));
  const aulas = temas.filter((x) => tem(x.titulo, x.pergunta));
  const minhas = meus.filter((i) => tem(i.titulo, i.minha?.texto, i.minha?.palpite));
  const total = hoje.length + dias.length + aulas.length + minhas.length;

  const bloco = (titulo, qtd, corpo) => (qtd ? `<div class="secao" style="margin-top:20px"><div class="secao-cabeca"><h2 style="font-size:17px">${titulo}</h2><span>${qtd}</span></div>${corpo}</div>` : '');
  const linha = (href, n, titulo, sub) => `<a class="linha-compacta" href="${href}"><span class="n">${n}</span><span><strong>${esc(titulo)}</strong><small>${sub}</small></span><span class="icone i-seta" aria-hidden="true"></span></a>`;

  return `
    <p class="subtitulo" style="margin:14px 0 4px">${total} ${en ? 'result(s) for' : 'resultado(s) para'} “${esc(busca)}”</p>
    ${bloco(en ? 'Past editions' : 'Edições anteriores', dias.length, dias.map((e) => {
      const outro = (e.outros || []).find((o) => tem(o));
      return linha(`#edicao/${esc(e.data)}`, '★', tem(e.titulo) ? e.titulo : outro, `${esc(dataCurta(e.data))} · ${tem(e.titulo) ? (en ? 'story of the day' : 'destaque do dia') : (en ? 'also mattered' : 'também importou')}`);
    }).join(''))}
    ${bloco(en ? 'Topics' : 'Temas', aulas.length, aulas.map((x) => linha(`#tema/${esc(x.data)}`, '◆', x.titulo, `${esc(dataCurta(x.data))} · ${esc(x.pergunta || '')}`)).join(''))}
    ${bloco(en ? 'Your analyses' : 'Suas análises', minhas.length, minhas.map((i) => linha(`#analise-minha/${esc(i.id)}`, '☆', i.titulo, `${esc(dataCurta(i.data))} · ${i.minha?.texto ? (en ? 'with your analysis' : 'com a sua análise') : (en ? 'followed' : 'acompanhada')}`)).join(''))}
    ${bloco(en ? 'Today’s news' : 'Notícias de hoje', hoje.length, listaDeFatos(hoje, dados, limite))}
    ${total ? '' : `<p class="vazio">${en ? 'Nothing found. Try another word.' : 'Nada encontrado. Tente outra palavra.'}</p>`}`;
}

// ---------- SAÚDE DO ONDA ----------
// Mostra quando cada robô trabalhou pela última vez e o que falhou.
// `itens` = [{ nome, quando (ISO), ok (true/false/null), detalhe }]

export function secaoSaude(itens) {
  const en = emIngles();
  return `
    <section class="grupo-config">
      <h2>${en ? 'Onda health' : 'Saúde do Onda'}</h2>
      <p class="subtitulo">${en ? 'When each robot last worked and what failed.' : 'Quando cada robô trabalhou pela última vez e o que falhou.'}</p>
      <div class="saude">
        ${itens.map((x) => `
          <div class="saude-item ${x.ok === false ? 'ruim' : x.ok === null ? 'atencao' : 'bom'}">
            <span class="saude-ponto" aria-hidden="true"></span>
            <div><strong>${esc(x.nome)}</strong><small>${x.quando ? `${en ? 'last' : 'última vez'}: ${dataHora(x.quando)}` : (en ? 'no data' : 'sem dado')}${x.detalhe ? ` · ${esc(x.detalhe)}` : ''}</small></div>
          </div>`).join('')}
      </div>
      <a class="link-boletim" href="#robo"><span class="icone i-ia" aria-hidden="true"></span><span><strong>${en ? 'Robot report' : 'Boletim do robô'}</strong><small>${en ? 'What came out well today and what needs you' : 'O que saiu bem hoje e o que precisa de você'}</small></span><span aria-hidden="true">›</span></a>
    </section>`;
}

// ---------- SOBRE O ONDA ----------
// O que é, de onde vêm as notícias, como o robô trabalha, o cadeado e os limites.

/** A página "Sobre o Onda". fontes = lista de data/fontes.json (para contar fontes e países). */
export function telaSobre(fontes = []) {
  const en = emIngles();
  const nFontes = fontes.length;
  const nPaises = new Set(fontes.map((f) => f.pais)).size;
  const nCadernos = AREAS_JORNAL.length;
  const bloco = (icone, cor, titulo, corpo) => `
    <section class="sobre-bloco" style="--cor:${cor}">
      <div class="bloco-cabeca">${iconeParte(icone, cor)}<h2>${titulo}</h2></div>
      ${corpo}
    </section>`;
  const lista = (itens) => `<ul class="sobre-lista">${itens.map((i) => `<li>${i}</li>`).join('')}</ul>`;
  const numeros = nFontes ? `
    <div class="sobre-numeros">
      <div><strong>${nFontes}</strong><span>${en ? 'sources' : 'fontes'}</span></div>
      <div><strong>${nPaises}</strong><span>${en ? 'countries' : 'países'}</span></div>
      <div><strong>${nCadernos}</strong><span>${en ? 'sections' : 'cadernos'}</span></div>
    </div>` : '';
  return `
    <div class="tela tela-sobre">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>
      <header class="sobre-capa">
        ${ondaDesenho('sobre-onda')}
        <h1>${en ? 'About Onda' : 'Sobre o Onda'}</h1>
        <p>${en ? 'A newspaper that explains the world, from the world to you: what happened, why it matters, how each side tells it and how it reaches your day.' : 'Um jornal que explica o mundo, do mundo até você: o que aconteceu, por que importa, como cada lado conta e como chega no seu dia a dia.'}</p>
      </header>
      ${numeros}
      ${bloco('noticia', '#4F86C6', en ? 'Where the news comes from' : 'De onde vêm as notícias', `
        <p>${en ? `Every 3 hours the robot reads ${nFontes || 'over a hundred'} newspapers, TV channels and agencies from ${nPaises || 'dozens of'} countries, from Brazil, the US, Europe, Asia, Africa and the Middle East, including state media (always marked as such). Stories that several sources tell together become one "fact".` : `A cada 3 horas, o robô lê ${nFontes || 'mais de cem'} jornais, TVs e agências de ${nPaises || 'dezenas de'} países: Brasil, EUA, Europa, Ásia, África e Oriente Médio, incluindo mídia estatal (sempre marcada como estatal). Notícias que várias fontes contam juntas viram um "fato".`}</p>
        <a class="botao" href="#explorar">${en ? 'See all the news and sources' : 'Ver todas as notícias e fontes'} <span class="icone i-seta" aria-hidden="true"></span></a>`)}
      ${bloco('alvo', '#8A7FD1', en ? 'How the robot works' : 'Como o robô trabalha', lista(en ? [
        '<b>5 a.m. every day</b> (with a backup run at 7): it picks the story of the day, the section story and the topic of the day.',
        '<b>Fact check:</b> who told the story? One outlet that others repeat, one side only, or several on their own? Does anyone deny it? The seal says that, never "it is true".',
        '<b>One AI writes, another reviews</b> sentence by sentence against the sources, and numbers that are not in the sources are removed.',
        '<b>Topic of the day:</b> a lesson built from Wikipedia and checked against other references (official sites, the UN, think tanks).',
        '<b>Also:</b> stories that continue over days, the daily challenge, photos and videos, a map of the place, audio with a neural voice and the English version.',
      ] : [
        '<b>Todo dia às 5h</b> (com uma rodada de reserva às 7h): escolhe o destaque do dia, o destaque do caderno e o tema do dia.',
        '<b>Checagem:</b> quem contou a história? Um veículo que os outros repetem, só um lado, ou vários por conta própria? Alguém nega? O selo diz isso, nunca "é verdade".',
        '<b>Uma IA escreve, outra revisa</b> frase por frase contra as fontes, e número que não está nas fontes sai.',
        '<b>Tema do dia:</b> uma aula montada a partir da Wikipedia e conferida em outras referências (sites oficiais, ONU, centros de análise).',
        '<b>E mais:</b> histórias que continuam entre os dias, o desafio do dia, fotos e vídeos, o mapa do lugar, o áudio com voz neural e a versão em inglês.',
      ]))}
      ${bloco('balanca', '#45D0C4', en ? 'Every side, no taking sides' : 'Todos os lados, sem tomar partido', `
        <p>${en ? 'The analysis shows how each side tells the same story, what each one emphasizes and leaves out, and separates facts from versions and opinions. Onda does not tell you who is right.' : 'A análise mostra como cada lado conta a mesma história, o que cada um destaca e deixa de fora, e separa fatos de versões e opiniões. O Onda não diz quem tem razão.'}</p>`)}
      ${bloco('pessoa', '#E9B949', en ? 'The padlock' : 'O cadeado', lista(en ? [
        'Everything the robot writes is <b>locked with the Onda password</b> (AES-256). Without it, the files on GitHub and on the site are just scrambled bytes.',
        'The password <b>never leaves your device</b>: it unlocks the data right here, and the device keeps the key for 90 days.',
        'Lending or selling the device? Settings › Padlock › <b>Lock this device</b>.',
      ] : [
        'Tudo o que o robô escreve fica <b>trancado com a senha do Onda</b> (AES-256). Sem ela, os arquivos no GitHub e no site são só bytes embaralhados.',
        'A senha <b>não sai do seu aparelho</b>: é ele que destranca os dados, e guarda a chave por 90 dias.',
        'Vai emprestar ou vender o aparelho? Configurações › Cadeado › <b>Trancar este aparelho</b>.',
      ]))}
      ${bloco('check', '#5DBB73', en ? 'What is yours' : 'O que é seu', lista(en ? [
        `Saved news, your analyses, your topic queue, the stories you follow and your challenge progress go to <b>your own ${nuvem.nome()}</b> (only the Onda folder), the same on every device.`,
        'The Groq key for "Ask Onda" stays <b>only on the device</b> where you pasted it.',
      ] : [
        `Notícias guardadas, as suas análises, a fila de temas, as histórias que você segue e o seu desafio vão para <b>o seu ${nuvem.nome()}</b> (só a pasta do Onda), iguais em todos os aparelhos.`,
        'A chave do Groq do "Pergunte ao Onda" fica <b>só no aparelho</b> onde você colou.',
      ]))}
      ${bloco('olho', '#F2A65A', en ? 'Limits' : 'Os limites', lista(en ? [
        'Texts are written by AI and <b>can be wrong</b>: every analysis lists its sources so you can check.',
        'Onda summarizes and explains; it does not replace reading the sources or give advice.',
        'Free, no ads, no tracking.',
      ] : [
        'Os textos são escritos por IA e <b>podem errar</b>: toda análise traz as fontes para você conferir.',
        'O Onda resume e explica; não substitui ler as fontes nem dá conselho.',
        'Grátis, sem anúncios e sem rastrear ninguém.',
      ]))}
      <p class="sobre-assinatura">Onda · ${en ? 'made by Lucas' : 'feito pelo Lucas'} · ${en ? 'from the world to you' : 'do mundo até você'}</p>
    </div>`;
}

// ---------- CADEADO (js/cofre.js) ----------

/** A tela de quem abre o Onda sem a senha. */
export function telaCadeado() {
  const en = emIngles();
  return `
    <div class="tela-cadeado">
      <div class="cadeado-mar" aria-hidden="true">
        <svg class="o1" viewBox="0 0 400 60" preserveAspectRatio="none"><path d="M0 30 Q 50 0 100 30 T 200 30 T 300 30 T 400 30 V60 H0Z" fill="#0E7C80"/></svg>
        <svg class="o2" viewBox="0 0 400 60" preserveAspectRatio="none"><path d="M0 30 Q 50 55 100 30 T 200 30 T 300 30 T 400 30 V60 H0Z" fill="#45D0C4"/></svg>
      </div>
      <form class="cadeado-form" id="form-cadeado" autocomplete="off">
        <div class="cadeado-selo" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="#45D0C4" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-6a9 9 0 0 1 18 0v6"/><rect x="9" y="21" width="30" height="21" rx="6" fill="rgba(69,208,196,.15)"/><circle cx="24" cy="30.5" r="2.6" fill="#45D0C4" stroke="none"/><path d="M24 33v4"/></svg></div>
        <h1><small>Onda · ${en ? 'from the world to you' : 'do mundo até você'}</small>${en ? 'This Onda is private' : 'Este Onda é privado'}</h1>
        <p class="cadeado-sub">${en ? 'Type the Onda password to open it. Ask whoever sent you the link.' : 'Digite a senha do Onda para abrir. Peça a senha para quem te mandou o link.'}</p>
        <label class="cadeado-campo"><span>${en ? 'Onda password' : 'Senha do Onda'}</span>
          <span class="cadeado-linha"><input id="senha-onda" type="password" placeholder="${en ? 'your secret phrase' : 'sua frase secreta'}" autocapitalize="off" spellcheck="false" enterkeyhint="go">
          <button type="button" class="cadeado-olho" data-olho aria-label="${en ? 'Show password' : 'Mostrar a senha'}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></span>
        </label>
        <p class="cadeado-erro" role="alert"></p>
        <div class="cadeado-lembrar"><span>${en ? 'Remember on this device' : 'Lembrar neste aparelho'}<small>${en ? 'Will not ask again for 90 days' : 'Não pede de novo por 90 dias'}</small></span><button type="button" class="cadeado-chave" data-lembrar aria-pressed="true" aria-label="${en ? 'Remember on this device' : 'Lembrar neste aparelho'}"></button></div>
        <button class="cadeado-abrir" type="submit">${en ? 'Open Onda' : 'Abrir o Onda'}</button>
        <p class="cadeado-rodape">${en ? 'The password never leaves your device: it unlocks the data right here.' : 'A senha não sai do seu aparelho: é ele que destranca os dados.'}</p>
      </form>
    </div>`;
}

/** Em Configurações: a chave do Groq só deste aparelho (para o "Perguntar"). */
export function grupoPergunte(temChave) {
  const en = emIngles();
  return `
      <section class="grupo-config">
        <h2>${en ? 'Ask Onda' : 'Pergunte ao Onda'}</h2>
        <p class="subtitulo">${en ? 'Paste a Groq key to turn on the "Ask" button. It stays ONLY on this device: not in the code, not on GitHub, not on the site. Tip: create a separate key just for this, so you can delete it without touching the robot.' : 'Cole uma chave do Groq para ligar o botão "Perguntar". Ela fica SÓ neste aparelho: nem no código, nem no GitHub, nem no site. Dica: crie uma chave separada só para isso, para poder apagar sem mexer no robô.'}</p>
        ${temChave ? `
        <p class="chave-groq-ok">${en ? '✓ Key saved on this device' : '✓ Chave guardada neste aparelho'}</p>
        <button type="button" class="botao" data-apagar-groq>${en ? 'Delete the key from this device' : 'Apagar a chave deste aparelho'}</button>` : `
        <div class="chave-groq">
          <input id="chave-groq" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="gsk_…" aria-label="${en ? 'Groq key' : 'Chave do Groq'}">
          <button type="button" class="botao" data-salvar-groq>${en ? 'Save' : 'Salvar'}</button>
        </div>`}
      </section>`;
}

/** Em Configurações: apagar a chave deste aparelho. */
export function grupoTrancar() {
  const en = emIngles();
  return `
      <section class="grupo-config">
        <h2>${en ? 'Padlock' : 'Cadeado'}</h2>
        <p class="subtitulo">${en ? 'This device keeps the key to open Onda. Lock it if you lend or sell the device.' : 'Este aparelho guarda a chave para abrir o Onda. Tranque se for emprestar ou vender o aparelho.'}</p>
        <button type="button" class="botao" data-trancar>${en ? 'Lock this device' : 'Trancar este aparelho'}</button>
      </section>`;
}

// ---------- MEU JORNAL (ideia 4): assuntos preferidos e cidade ----------

// Capitais (para o tempo de hoje, pelo Open-Meteo: gratuito e sem chave)
export const CIDADES = [
  ['Rio Branco', -9.97, -67.81], ['Maceió', -9.67, -35.74], ['Macapá', 0.03, -51.07], ['Manaus', -3.12, -60.02], ['Salvador', -12.97, -38.5],
  ['Fortaleza', -3.73, -38.53], ['Brasília', -15.79, -47.88], ['Vitória', -20.32, -40.34], ['Goiânia', -16.69, -49.26], ['São Luís', -2.53, -44.3],
  ['Cuiabá', -15.6, -56.1], ['Campo Grande', -20.47, -54.62], ['Belo Horizonte', -19.92, -43.94], ['Belém', -1.46, -48.5], ['João Pessoa', -7.12, -34.86],
  ['Curitiba', -25.43, -49.27], ['Recife', -8.05, -34.88], ['Teresina', -5.09, -42.8], ['Rio de Janeiro', -22.91, -43.17], ['Natal', -5.79, -35.21],
  ['Porto Alegre', -30.03, -51.23], ['Porto Velho', -8.76, -63.9], ['Boa Vista', 2.82, -60.67], ['Florianópolis', -27.6, -48.55], ['São Paulo', -23.55, -46.63],
  ['Aracaju', -10.91, -37.07], ['Palmas', -10.18, -48.33],
].sort((a, b) => a[0].localeCompare(b[0], 'pt'));

/** Grupo "Meu jornal" nas Configurações. */
export function grupoMeuJornal(gostos = [], cidade = '') {
  const en = emIngles();
  return `
      <section class="grupo-config">
        <h2>${en ? 'My favorites' : 'Meus cadernos favoritos'}</h2>
        <p class="subtitulo">${en ? 'Pick what you like most: those sections come first on Home. Nothing disappears.' : 'Escolha do que você mais gosta: esses cadernos vêm primeiro no Início. Nada some.'}</p>
        <div class="gostos">${AREAS_JORNAL.map((a) => `<button type="button" class="gosto" data-gosto="${a}" aria-pressed="${gostos.includes(a)}">${esc(nomeCaixa(a))}</button>`).join('')}</div>
        <label class="cidade-escolha"><span>${en ? 'Your city (for today’s weather)' : 'Sua cidade (para o tempo de hoje)'}</span>
          ${seletorCidade(cidade)}
        </label>
      </section>`;
}

/** "Chega em você": o que tem efeito DIRETO no dia a dia (destaque, caderno, tema). */
export function secaoChegaEmVoce(itens, cidade) {
  const en = emIngles();
  return `
    <section class="parte-inicio parte-chega">${cabecaSecao(en ? 'It reaches you' : 'Chega em você', cidade ? `<a class="link-secao" href="#config">${en ? 'Change city' : 'Trocar cidade'}</a>` : '')}
      <div class="janela painel-dia" style="${rasgado(7, 10)}">
        ${cidade ? `<div id="tempo-cidade" data-cidade="${esc(cidade)}"><p class="dia-carregando">${esc(cidade)}: ${en ? 'loading the weather…' : 'carregando o tempo…'}</p></div>`
          : `<div class="dia-sem-cidade">${iconeCeu(2)}<p><strong>${en ? 'Will it rain today?' : 'Vai chover hoje?'}</strong>${en ? 'Pick your city to see the day hour by hour.' : 'Escolha a sua cidade para ver o dia hora a hora.'}</p>${seletorCidade('')}</div>`}
        <div class="dia-noticias"><h3>${en ? 'From today’s news' : 'Das notícias de hoje'}</h3>
          ${itens.length ? itens.map((i) => `<a href="${esc(i.href)}"><small>${esc(i.rotulo)}${i.indireto ? (en ? ' · later on' : ' · mais para a frente') : ''}</small><strong>${esc(i.texto)}</strong><span>${esc(i.titulo)}</span></a>`).join('')
            : `<p>${en ? 'None of today’s stories changes your routine.' : 'Nenhum dos destaques de hoje muda a sua rotina.'}</p>`}</div>
      </div>
    </section>`;
}

const seletorCidade = (cidade) => `<select id="cidade-onda" aria-label="${emIngles() ? 'Your city' : 'A sua cidade'}"><option value="">${emIngles() ? 'Pick a city' : 'Escolher cidade'}</option>${CIDADES.map(([nome]) => `<option${nome === cidade ? ' selected' : ''}>${esc(nome)}</option>`).join('')}</select>`;

/** O céu em traço de luz (códigos do Open-Meteo). */
function iconeCeu(cod) {
  const nuvem = '<path d="M20 44h27a11 11 0 0 0 1-22 16 16 0 0 0-30-3 12.5 12.5 0 0 0 2 25z"/>';
  const gotas = '<path class="gota" d="M23 50l-3 8M34 50l-3 8M45 50l-3 8"/>';
  const sol = '<circle cx="32" cy="32" r="11"/><path d="M32 8v7M32 49v7M8 32h7M49 32h7M15 15l5 5M44 44l5 5M15 49l5-5M44 20l5-5"/>';
  const d = cod >= 95 ? `${nuvem}<path class="raio" d="M34 46l-7 9h8l-5 8"/>` : cod >= 51 ? nuvem + gotas : cod >= 45 ? '<path d="M10 22h44M16 32h40M8 42h44"/>' : cod >= 2 ? nuvem : sol;
  return `<svg class="ceu${cod < 2 ? ' sol' : ''}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

/** O painel do tempo: agora, a dica do dia e as próximas horas (resposta do Open-Meteo). */
export function painelTempo(cidade, r) {
  const en = emIngles();
  const d = r?.daily;
  if (!d?.temperature_2m_max) return '';
  const cod = r.current?.weather_code ?? d.weather_code?.[0] ?? 0;
  const ceu = cod >= 95 ? (en ? 'Thunderstorms' : 'Tempestade') : cod >= 61 ? (en ? 'Rain' : 'Chuva') : cod >= 51 ? (en ? 'Drizzle' : 'Garoa') : cod >= 45 ? (en ? 'Fog' : 'Neblina') : cod >= 2 ? (en ? 'Cloudy' : 'Nublado') : (en ? 'Clear sky' : 'Céu limpo');
  const min = Math.round(d.temperature_2m_min[0]); const max = Math.round(d.temperature_2m_max[0]);
  const agora = Math.round(r.current?.temperature_2m ?? max);
  const h = r.hourly;
  const inicio = Math.max(0, (h?.time || []).findIndex((x) => x.slice(0, 13) >= String(r.current?.time || '').slice(0, 13)));
  const horas = (h?.time || []).slice(inicio, inicio + 16).map((x, i) => ({ hora: Number(x.slice(11, 13)), t: Math.round(h.temperature_2m[inicio + i]), chuva: h.precipitation_probability?.[inicio + i] ?? 0 }));
  const pior = horas.filter((_, i) => i % 2 === 0).reduce((a, b) => (b.chuva > (a?.chuva ?? -1) ? b : a), null);
  const dica = pior?.chuva >= 50 ? (en ? `Take an umbrella: rain is most likely around ${pior.hora}:00 (${pior.chuva}%).` : `Leve guarda-chuva: a chuva é mais provável por volta das ${pior.hora}h (${pior.chuva}%).`)
    : max >= 32 ? (en ? 'Hot day: drink water and avoid the midday sun.' : 'Dia quente: beba água e evite o sol do meio-dia.')
    : min <= 14 ? (en ? 'Take a coat: it gets cold.' : 'Leve um casaco: vai fazer frio.')
    : (en ? 'Quiet weather: no strong sign of rain.' : 'Tempo tranquilo: sem sinal forte de chuva.');
  return `
    <div class="dia-agora">${iconeCeu(cod)}<p><strong>${agora}°</strong><span>${esc(cidade)}</span><span>${ceu} · ${min}° ${en ? 'to' : 'a'} ${max}°</span></p></div>
    <p class="dia-dica">${dica}</p>
    ${horas.length > 3 ? `<ol class="dia-horas" aria-label="${en ? 'Next hours: chance of rain and temperature' : 'Próximas horas: chance de chuva e temperatura'}">${horas.filter((_, i) => i % 2 === 0).map((x) => `<li><span>${x.t}°</span><i style="--c:${Math.max(3, x.chuva)}%" class="${x.chuva >= 50 ? 'molha' : ''}"></i><b>${x.chuva}%</b><small>${x.hora}h</small></li>`).join('')}</ol><p class="dia-legenda">${en ? 'Bars: chance of rain' : 'Barras: chance de chuva'} · Open-Meteo</p>` : ''}`;
}

// ---------- GLOBO VIVO (js/globo.js) ----------

const lugarCurto = (l) => String(l || '').split(',')[0].trim(); // "Ponte de Kerch, Crimeia, Rússia" → "Ponte de Kerch"

/** Os destaques da semana com lugar no mapa (índice das edições). */
export function pontosDoGlobo(edicoes, hoje) {
  return (edicoes || []).filter((e) => typeof e.lat === 'number').slice(0, 7)
    .map((e) => ({ data: e.data, lat: e.lat, lon: e.lon, lugar: e.lugar, titulo: e.titulo, imagem: e.imagem, hoje: e.data === hoje }));
}

/** O planeta de girar, os botões dos dias e o cartão do ponto (Início e tela do globo). */
function corpoGlobo(pontos, escolhido = null) {
  const en = emIngles();
  return `<div class="globo-caixa"><svg id="globo" viewBox="0 0 360 360" role="group" aria-label="${en ? 'Globe with this week’s stories' : 'Globo com os destaques da semana'}"><text x="180" y="185" text-anchor="middle" class="globo-carregando">${en ? 'Loading the planet…' : 'Carregando o planeta…'}</text></svg></div>
      <div class="globo-dias">${pontos.map((p, i) => `<button type="button" data-globo-dia="${i}">${p.hoje ? (en ? 'Today' : 'Hoje') : p.data.split('-').reverse().slice(0, 2).join('/')}</button>`).join('')}</div>
      ${pontos.length > 1 ? `<button type="button" class="globo-passeio" data-globo-passeio>${en ? 'Tour the week' : 'Passear pela semana'}</button>` : ''}
      <div id="globo-cartao" aria-live="polite">${cartaoGlobo(escolhido)}</div>`;
}

/** Início: o globo já na tela, para girar ali mesmo. */
export function secaoGlobo(pontos) {
  if (!pontos?.length) return '';
  const en = emIngles();
  return `
    <section class="parte-inicio parte-globo">${cabecaSecao(en ? 'The world this week' : 'O mundo esta semana', `<a class="link-secao" href="#globo">${en ? 'Full screen' : 'Tela cheia'}</a>`)}
      <div class="janela janela-globo" style="${rasgado(6, 10)}"><p>${en ? 'Drag to spin. Tap a lit point to see what happened there.' : 'Arraste para girar. Toque num ponto aceso para ver o que aconteceu ali.'}</p>
      ${corpoGlobo(pontos, pontos[0])}</div>
    </section>`;
}

/** Cartão do ponto escolhido no globo. */
export function cartaoGlobo(p) {
  const en = emIngles();
  if (!p) return `<div class="globo-cartao vazio-globo"><div><small>${en ? 'Tap a point' : 'Toque num ponto'}</small><strong>${en ? 'Drag the globe and tap a lit point to open that day’s story.' : 'Arraste o globo e toque num ponto aceso para abrir o destaque daquele dia.'}</strong></div></div>`;
  return `
    <a class="globo-cartao" href="#edicao/${esc(p.data)}">
      ${p.imagem ? `<img src="${esc(p.imagem)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      <div><small>${p.data.split('-').reverse().slice(0, 2).join('/')} · ${esc(lugarCurto(p.lugar))}${p.hoje ? (en ? ' · today' : ' · hoje') : ''}</small><strong>${esc(p.titulo)}</strong></div>
      <span aria-hidden="true">›</span>
    </a>`;
}

/** A tela do globo (o desenho entra depois, em js/globo.js). */
export function telaGlobo(pontos) {
  const en = emIngles();
  const voltar = `<button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>`;
  if (!pontos.length) return `<section class="tela tela-globo">${voltar}<h1 class="titulo-tela">${en ? 'The world this week' : 'O mundo esta semana'}</h1><p class="vazio">${en ? 'No stories with a place yet.' : 'Ainda não há destaques com lugar no mapa.'}</p></section>`;
  return `
    <section class="tela tela-globo">
      ${voltar}
      <h1 class="titulo-tela">${en ? 'The world this week' : 'O mundo esta semana'}</h1>
      <p class="subtitulo">${en ? 'Red = today; yellow = earlier this week. Drag to spin.' : 'Vermelho = hoje; amarelo = dias anteriores. Arraste para girar.'}</p>
      ${corpoGlobo(pontos)}
    </section>`;
}

// ---------- DESAFIO DO DIA (coletor/desafio.mjs) ----------
// 3 perguntas sobre o dia, aposta da semana, sequência, nível e conquistas
// em pixel. O progresso fica no aparelho (o app calcula em progressoDesafio).

const NIVEIS_DESAFIO = [[0, 'Grumete', 'Deckhand'], [10, 'Marinheiro', 'Sailor'], [30, 'Navegador', 'Navigator'], [60, 'Imediato', 'First mate'], [100, 'Capitão', 'Captain'], [160, 'Almirante', 'Admiral']];
export function nivelDesafio(acertos) {
  let i = 0;
  NIVEIS_DESAFIO.forEach(([min], k) => { if (acertos >= min) i = k; });
  const [, pt, en] = NIVEIS_DESAFIO[i];
  const prox = NIVEIS_DESAFIO[i + 1];
  return { numero: i + 1, nome: emIngles() ? en : pt, faltam: prox ? prox[0] - acertos : 0, proximo: prox ? (emIngles() ? prox[2] : prox[1]) : '', parte: prox ? (acertos - NIVEIS_DESAFIO[i][0]) / (prox[0] - NIVEIS_DESAFIO[i][0]) : 1 };
}

// Cada conquista é uma figurinha recortada
const FIGURA_CONQUISTA = { primeiro: 'ship', tres: 'fire', sete: 'calendar', perfeito: 'star', trinta: 'trophy', profeta: 'eyes' };
const CONQUISTAS = [
  ['primeiro', 'Primeiro desafio', 'First challenge', (p) => p.dias >= 1],
  ['tres', '3 dias seguidos', '3-day streak', (p) => p.melhorSequencia >= 3],
  ['sete', '7 dias seguidos', '7-day streak', (p) => p.melhorSequencia >= 7],
  ['perfeito', '3 de 3', 'Perfect day', (p) => p.perfeitos >= 1],
  ['trinta', '30 acertos', '30 right', (p) => p.acertos >= 30],
  ['profeta', 'Profeta (3 apostas)', 'Prophet (3 bets)', (p) => p.apostasCertas >= 3],
];

/** O cartão do desafio na primeira página. */
/** A ordem das opções na tela. A IA põe quase sempre a certa em primeiro: embaralha, sempre igual no mesmo dia. */
function ordemOpcoes(data, n, total) {
  let x = [...`${data}-${n}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 233280, 7 + n * 1013);
  const lista = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) { x = (x * 9301 + 49297) % 233280; const k = Math.floor((x / 233280) * (i + 1)); [lista[i], lista[k]] = [lista[k], lista[i]]; }
  return lista;
}

/** Os botões das opções de uma pergunta (data-desafio-op guarda a posição original). */
function opcoesDesafio(desafio, q, n, resposta) {
  const respondida = resposta !== undefined;
  return ordemOpcoes(desafio.dataReferencia, n, q.opcoes.length).map((i, k) => {
    const classe = respondida ? (i === q.certa ? ' certa' : i === resposta ? ' errada' : '') : '';
    return `<button type="button" class="desafio-op${classe}" style="${rasgado(k + 3 + n * 4, 5)}" ${respondida ? 'disabled' : `data-desafio-op="${i}"`}><b aria-hidden="true">${'ABCD'[k] || ''}</b><span>${esc(q.opcoes[i])}</span></button>`;
  }).join('');
}

/** Os últimos 7 dias do desafio: quantas acertou em cada um. */
const semanaDesafio = (p) => `<ol class="desafio-semana">${(p.semana || []).map((d) => { const nome = new Date(`${d.data}T12:00:00Z`).toLocaleDateString(emIngles() ? 'en-US' : 'pt-BR', { weekday: 'long', timeZone: 'UTC' }); return `<li class="${d.jogou ? (d.perfeito ? 'cheio' : 'jogou') : ''}${d.data === p.data ? ' hoje' : ''}"><i aria-hidden="true">${d.jogou ? d.acertos : ''}</i><span aria-hidden="true">${nome.slice(0, 3)}</span><span class="so-leitor">${nome}: ${d.jogou ? (emIngles() ? `${d.acertos} right` : `${d.acertos} certas`) : (emIngles() ? 'not played' : 'não jogou')}</span></li>`; }).join('')}</ol>`;

/** O carimbo, a explicação e o botão de seguir, depois da resposta. */
function explicaDesafio(q, resposta, ultima) {
  const en = emIngles();
  const certo = resposta === q.certa;
  return `<div class="desafio-explica" role="status" tabindex="-1"><strong class="${certo ? 'sim' : 'nao'}">${certo ? (en ? 'Right!' : 'Acertou!') : (en ? 'Almost' : 'Quase')}</strong><p>${esc(q.explicacao)}</p><a href="${esc(q.link)}">${en ? 'Read the story' : 'Ler a matéria'}</a></div>
          <button type="button" class="desafio-proxima" data-desafio-proxima>${ultima ? (en ? 'See result' : 'Ver resultado') : (en ? 'Next' : 'Próxima')}</button>`;
}

export function secaoDesafio(desafio, p, { verExplicacao = null } = {}) {
  if (!desafio?.perguntas?.length || desafio.dataReferencia !== p.data) return '';
  const en = emIngles();
  const total = desafio.perguntas.length;
  const resp = p.hoje?.respostas || [];
  const n = verExplicacao ?? resp.length;
  const feito = n >= total;
  const q = feito ? null : { ...desafio.perguntas[n], ...((en && desafio.perguntas[n].en) || {}) };
  const placar = `<div class="jogo-placar">${recorte('fire', p.sequencia ? '' : 'apagado')}<p><strong>${p.sequencia}</strong>${en ? 'day streak' : p.sequencia === 1 ? 'dia seguido' : 'dias seguidos'}</p>${semanaDesafio(p)}</div>`;
  const corpo = feito
    ? `<div class="jogo-fim">${recorte(p.hoje.acertos === total ? 'trophy' : 'party-popper')}<p><strong>${p.hoje.acertos}/${total}</strong>${p.hoje.acertos === total ? (en ? 'Perfect! See you tomorrow.' : 'Perfeito! Até amanhã.') : (en ? 'Done for today. More tomorrow.' : 'Feito por hoje. Amanhã tem mais.')}</p></div><a class="desafio-proxima" href="#desafio">${en ? 'Review the answers' : 'Rever as respostas'}</a>`
    : `${recorte(desenhosDe(`${q.pergunta} ${q.opcoes.join(' ')}`)[0], 'desafio-figura')}<p class="jogo-qual">${en ? `Question ${n + 1} of ${total}` : `Pergunta ${n + 1} de ${total}`}</p><h3>${esc(q.pergunta)}</h3><div class="desafio-opcoes">${opcoesDesafio(desafio, q, n, resp[n])}</div>${resp[n] === undefined ? '' : explicaDesafio(q, resp[n], n + 1 >= total)}`;
  return `
    <section class="parte-inicio parte-desafio">${cabecaSecao(en ? 'Challenge of the day' : 'Desafio do dia', `<a class="link-secao" href="#desafio">${en ? 'Bets and achievements' : 'Apostas e conquistas'}</a>`)}
      <div class="jogo cor-${n % 3}">${corpo}${placar}</div>
    </section>`;
}

/** A tela do desafio. p = progresso (do aparelho); verExplicacao = índice da pergunta recém-respondida. */
export function telaDesafio(desafio, p, { verExplicacao = null } = {}) {
  const en = emIngles();
  const voltar = `<button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>`;
  const titulo = en ? 'Challenge of the day' : 'Desafio do dia';
  if (!desafio?.perguntas?.length || desafio.dataReferencia !== p.data) {
    return `<section class="tela tela-desafio">${voltar}<h1 class="titulo-tela">${titulo}</h1><p class="vazio">${en ? 'Today’s challenge has not arrived yet. It comes with the morning story.' : 'O desafio de hoje ainda não chegou. Ele sai junto com o destaque, de manhã.'}</p></section>`;
  }
  // No inglês, a versão traduzida pelo robô (a resposta certa fica na mesma posição)
  const CADERNO_EN = { 'Geopolítica': 'Geopolitics', 'Tema do dia': 'Topic of the day', 'Brasil': 'Brazil', 'Economia': 'Economy', 'Esporte': 'Sports', 'Ciência': 'Science', 'Tecnologia': 'Technology', 'Saúde': 'Health', 'Educação': 'Education', 'Música': 'Music', 'Cultura': 'Culture', 'Games e internet': 'Games & internet', 'Cinema e séries': 'Movies & series' };
  const qs = desafio.perguntas.map((q) => (en ? { ...q, ...(q.en || {}), caderno: CADERNO_EN[q.caderno] || q.caderno } : q));
  const resp = p.hoje?.respostas || [];
  const atual = verExplicacao ?? resp.length; // a pergunta na tela
  const passos = qs.map((q, i) => { const r = i < resp.length ? (resp[i] === q.certa ? 'certo' : 'errou') : i === atual ? 'agora' : ''; return `<li class="${r}"${i === atual ? ' aria-current="step"' : ''}>${r === 'certo' ? '✓' : r === 'errou' ? '✕' : i + 1}<span class="so-leitor">${r === 'certo' ? (en ? ' right' : ' certa') : r === 'errou' ? (en ? ' wrong' : ' errada') : ''}</span></li>`; }).join('');
  let corpo = '';
  if (atual < qs.length) {
    const q = qs[atual];
    const respondida = resp.length > atual;
    const opcoes = opcoesDesafio(desafio, q, atual, respondida ? resp[atual] : undefined);
    corpo = `
      <div class="desafio-pergunta cor-${atual % 3}">
        <ol class="desafio-passos">${passos}</ol>
        ${recorte(desenhosDe(`${q.pergunta} ${q.opcoes.join(' ')}`)[0], 'desafio-figura')}
        <p class="desafio-caderno">${esc(q.caderno)}</p>
        <h2>${esc(q.pergunta)}</h2>
        <div class="desafio-opcoes">${opcoes}</div>
        ${respondida ? explicaDesafio(q, resp[atual], atual + 1 >= qs.length) : ''}
      </div>`;
  } else {
    const a = p.hoje.acertos;
    const frase = a === qs.length ? (en ? 'Perfect! See you tomorrow.' : 'Perfeito! Até amanhã.') : a ? (en ? 'Nice! Your streak goes on.' : 'Boa! A sequência continua.') : (en ? 'Tomorrow there is more. Your streak goes on.' : 'Amanhã tem mais. A sequência continua.');
    corpo = `
      <div class="desafio-fim">${recorte(a === qs.length ? 'trophy' : 'party-popper')}<div><strong>${a}/${qs.length}</strong><p>${frase}</p></div></div>
      <div class="desafio-revisao">${qs.map((q, i) => `
        <div class="desafio-rev ${resp[i] === q.certa ? 'ok' : 'erro'}"><small>${esc(q.caderno)}</small><strong>${esc(q.pergunta)}</strong><p>${esc(q.opcoes[q.certa])}. ${esc(q.explicacao)}</p></div>`).join('')}</div>`;
  }
  // Apostas: a aberta (com Sim/Não) e as já conferidas
  const apostas = desafio.apostas || [];
  const aberta = apostas.find((x) => !x.resultado);
  const conferidas = apostas.filter((x) => x.resultado).slice(-3).reverse();
  const meu = (id) => p.apostas[id];
  const dm = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
  const htmlAberta = aberta ? `
        <div class="bilhete">
          <div class="bilhete-topo">${recorte('hourglass-not-done')}<p><strong>${en ? 'Bet of the week' : 'Aposta da semana'}</strong>${en ? 'Checked on' : 'Confere em'} ${dm(aberta.prazo)}</p></div>
          <h2>${esc((en && aberta.perguntaEn) || aberta.pergunta)}</h2>
          <div class="desafio-aposta-botoes">${['sim', 'nao'].map((v) => `<button type="button" data-aposta="${esc(aberta.id)}|${v}" aria-pressed="${meu(aberta.id) === v}">${v === 'sim' ? (en ? 'Yes' : 'Sim') : (en ? 'No' : 'Não')}</button>`).join('')}</div>
          <p>${en ? 'On the deadline, the robot checks the news and tells you if you got it.' : 'No prazo, o robô confere nas notícias e te diz se você acertou.'}</p>
        </div>` : '';
  const htmlConferidas = conferidas.map((x) => {
    const voto = meu(x.id);
    const r = x.resultado === 'incerto' ? (en ? 'Could not confirm' : 'Não deu para confirmar') : x.resultado === 'sim' ? (en ? 'It happened' : 'Aconteceu') : (en ? 'It did not happen' : 'Não aconteceu');
    const selo = !voto || x.resultado === 'incerto' ? '' : voto === x.resultado ? `<b class="ok">${en ? 'you got it' : 'você acertou'}</b>` : `<b class="erro">${en ? 'you missed' : 'você errou'}</b>`;
    return `<div class="desafio-aposta-velha"><strong>${esc((en && x.perguntaEn) || x.pergunta)}</strong><span>${r} ${selo}</span>${x.porque ? `<small>${esc(x.porque)}</small>` : ''}</div>`;
  }).join('');
  const apostaHtml = aberta || conferidas.length ? `<div class="desafio-aposta">${htmlAberta}${htmlConferidas ? `<details class="apostas-velhas"><summary>${en ? 'Past bets' : 'Apostas que já fecharam'}</summary>${htmlConferidas}</details>` : ''}</div>` : '';
  const conquistas = CONQUISTAS.map(([id, pt, ingl, ok]) => `<li class="${ok(p) ? '' : 'falta'}">${recorte(FIGURA_CONQUISTA[id])}<span>${en ? ingl : pt}${ok(p) ? '' : `<span class="so-leitor"> (${en ? 'not yet' : 'ainda não'})</span>`}</span></li>`).join('');
  return `
    <section class="tela tela-desafio">
      ${voltar}
      <h1 class="titulo-tela">${titulo}</h1>
      <div class="desafio-placar janela" style="${rasgado(3, 9)}">
        <div class="placar-dias${p.sequencia ? '' : ' zero'}">${recorte('fire')}<p><strong>${p.sequencia}</strong>${en ? 'day streak' : p.sequencia === 1 ? 'dia seguido' : 'dias seguidos'}</p></div>
        <div class="placar-nivel">${recorte('ship')}<p><strong>${esc(p.nivel.nome)}</strong>${p.nivel.proximo ? (en ? `${p.nivel.faltam} right to ${esc(p.nivel.proximo)}` : `${p.nivel.faltam === 1 ? 'Falta 1 acerto' : `Faltam ${p.nivel.faltam} acertos`} para ${esc(p.nivel.proximo)}`) : (en ? 'Top level' : 'Nível máximo')}</p>
          <div class="mar-nivel" aria-hidden="true"><i style="width:${Math.max(4, Math.round(p.nivel.parte * 100))}%"></i></div></div>
        ${semanaDesafio(p)}
      </div>
      <div class="desafio-corpo">${corpo}</div>
      ${apostaHtml}
      <h2 class="desafio-sub">${en ? 'Achievements' : 'Conquistas'}</h2>
      <ul class="desafio-conquistas">${conquistas}</ul>
      <p class="aviso-ia"><span class="icone i-ia" aria-hidden="true"></span>${en ? 'Questions written by AI from today’s Onda texts; the robot checks that each right answer is in the text. Your progress syncs through Google Drive, if connected.' : 'Perguntas escritas por IA a partir dos textos de hoje do Onda; o robô confere se a resposta certa está no texto. O seu progresso vai junto no Google Drive, se estiver conectado.'}</p>
    </section>`;
}

// ---------- CARTÃO PARA COMPARTILHAR (js/compartilhar.js) ----------

/** Botão "Perguntar" (só aparece depois que o porteiro da Cloudflare estiver no ar). */
export function botaoPerguntar(tipo) {
  if (!perguntarLigado()) return '';
  const en = emIngles();
  return `<button class="botao" type="button" data-perguntar="${tipo}"><span class="icone i-ia" aria-hidden="true"></span>${en ? 'Ask' : 'Perguntar'}</button>`;
}

export function botaoCompartilhar(tipo) {
  const en = emIngles();
  return `<button class="botao" type="button" data-compartilhar="${tipo}"><svg class="icone-svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg><span>${en ? 'Share' : 'Compartilhar'}</span></button>`;
}

const dataBR = (iso) => iso.split('-').reverse().join('/');
const fotosDe = (principal, midia, extras = []) => [principal, ...extras.map((f) => f.url), ...(midia?.fotos || []).map((f) => f.url)].filter(Boolean);

/** O que vai no cartão do destaque de geopolítica (hoje ou de um dia antigo). */
export function cartaoDoDestaque(analise) {
  const en = emIngles();
  const d = analise.destaque; const r = d.emTrintaSegundos || {};
  return {
    titulo: d.titulo, data: dataBR(analise.dataReferencia), dataIso: analise.dataReferencia,
    fotos: fotosDe(d.imagem, d.midia), credito: d.credito, cor: caixaDe('geopolitica')[3],
    selo: { nivel: d.checagem?.nivel, fontes: contarVeiculos(d.fontesUsadas) },
    linhas: [
      { rotulo: en ? 'What' : 'O quê', texto: r.oQue || primeiraFrase(d.oQueAconteceu) },
      { rotulo: en ? 'Why' : 'Por quê', texto: r.porQue || primeiraFrase(d.porQueImporta) },
      { rotulo: en ? 'For you' : 'E você', texto: r.voce || d.chegaEmVoce?.texto, cor: '#FFD166' },
    ],
    link: `${location.origin}${location.pathname}#edicao/${analise.dataReferencia}`,
  };
}

/** O que vai no cartão do destaque do caderno. */
export function cartaoDoCaderno(dc) {
  const en = emIngles();
  return {
    titulo: dc.titulo, data: dataBR(dc.dataReferencia), dataIso: dc.dataReferencia,
    fotos: fotosDe(dc.imagem, dc.midia, dc.fotos || []), credito: dc.credito, cor: caixaDe(dc.area)[3],
    selo: { nivel: dc.checagem?.nivel, fontes: contarVeiculos(dc.fontesUsadas) },
    chamada: en ? `Story of the day · ${nomeCaixa(dc.area)}` : `Destaque do dia · ${nomeCaixa(dc.area)}`,
    linhas: [
      { rotulo: en ? 'What' : 'O quê', texto: dc.emUmaFrase },
      { rotulo: en ? 'Why' : 'Por quê', texto: primeiraFrase(dc.porQueImporta || '') },
      { rotulo: en ? 'For you' : 'E você', texto: dc.chegaEmVoce?.texto, cor: '#FFD166' },
    ],
    link: `${location.origin}${location.pathname}#destaque`,
  };
}

// ---------- HISTÓRIAS QUE CONTINUAM ----------
// Os destaques ligados entre os dias, como capítulos (coletor/historias.mjs).

const dataDiaMes = (d) => d.split('-').reverse().slice(0, 2).join('/');
// No inglês, usa o texto traduzido quando existe (o robô traduz o nome, o título e a ligação)
// O robô às vezes batiza a história em inglês: em português, vale o título do primeiro capítulo
const pareceIngles = (x) => /\b(?:the|of|new|and|forms|over|after|with|says)\b/i.test(x) && !/\b(?:de|da|do|e|em|que|para|com|no|na)\b/i.test(x);
const nomeH = (h) => (emIngles() ? h.nomeEn || h.nome : pareceIngles(h.nome) ? h.capitulos.find((c) => !pareceIngles(c.titulo))?.titulo || h.nome : h.nome);
const tituloC = (c) => (emIngles() && c.tituloEn) || c.titulo;
const fraseC = (c) => (emIngles() && c.fraseEn) || c.frase;
const porqueC = (c) => (emIngles() && c.porqueEn) || c.porque;
const contaNovos = (h, desde) => (desde ? h.capitulos.filter((c) => c.data > desde).length : 0);

/** Botão Seguir / Seguindo (troca sozinho ao tocar). */
export function botaoSeguir(id, seguindo) {
  const en = emIngles();
  return `<button type="button" class="botao-seguir${seguindo ? ' seguindo' : ''}" data-seguir="${esc(id)}" aria-pressed="${seguindo}">${seguindo ? (en ? 'Following ✓' : 'Seguindo ✓') : (en ? 'Follow this story' : 'Seguir esta história')}</button>`;
}

/** Faixa no destaque: "Capítulo 3 de: Rússia, OTAN e…" → abre a linha do tempo. */
export function faixaHistoria(h, data) {
  const en = emIngles();
  const n = h.capitulos.findIndex((c) => c.data === data) + 1;
  return `
    <a class="faixa-historia" href="#historia/${esc(h.id)}">
      <span class="faixa-historia-num">${en ? 'Ch.' : 'Cap.'} ${n}</span>
      <span><small>${en ? `Story in progress · ${h.capitulos.length} chapters` : `História em andamento · ${h.capitulos.length} capítulos`}</small><strong>${esc(nomeH(h))}</strong></span>
      <span aria-hidden="true">›</span>
    </a>`;
}

/** Seção da primeira página: as histórias em andamento, com os capítulos novos. */
export function secaoHistorias(lista) {
  if (!lista?.length) return '';
  const en = emIngles();
  return `
    <section class="parte-inicio parte-historias">${cabecaSecao(en ? 'Stories that continue' : 'Histórias que continuam')}
      <div class="fios">${lista.map((h) => {
        const ultimo = h.capitulos.at(-1);
        const novos = contaNovos(h, h.desde);
        const foto = [...h.capitulos].reverse().find((c) => c.imagem);
        const mostra = h.capitulos.slice(-3);
        const antes = h.capitulos.length - mostra.length;
        return `
        <article class="fio">
          <a class="fio-capa" href="#historia/${esc(h.id)}">${foto ? `<img src="${esc(foto.imagem)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
            <span class="fio-num"><strong>${h.capitulos.length}</strong>${en ? 'chapters' : 'capítulos'}</span>
            ${novos ? `<span class="fio-novo">${novos} ${en ? 'new' : novos > 1 ? 'novos' : 'novo'}</span>` : h.seguindo ? `<span class="fio-novo segue">${en ? 'Following' : 'Seguindo'}</span>` : ''}
            <h3>${esc(nomeH(h))}</h3></a>
          <ol>${antes > 0 ? `<li class="fio-antes"><a href="#historia/${esc(h.id)}">${en ? `${antes} earlier, since ${dataDiaMes(h.capitulos[0].data)}` : `Mais ${antes} antes, desde ${dataDiaMes(h.capitulos[0].data)}`}</a></li>` : ''}
            ${mostra.map((c) => `<li class="${c === ultimo ? 'ultimo' : ''}"><a href="#edicao/${esc(c.data)}"><small>${dataDiaMes(c.data)}${c === ultimo ? (en ? ' · last chapter' : ' · último capítulo') : ''}</small><strong>${esc(tituloC(c))}</strong>${c === ultimo && porqueC(c) && (en || !pareceIngles(porqueC(c))) ? `<span>${esc(porqueC(c))}</span>` : ''}</a></li>`).join('')}</ol>
        </article>`;
      }).join('')}</div>
    </section>`;
}

/** A página de uma história: capa, "desde a sua última visita" e a linha do tempo. */
export function telaHistoria(h, { desde = null, seguindo = false } = {}) {
  const en = emIngles();
  const caps = [...h.capitulos].reverse(); // o mais novo em cima
  const ultimo = h.capitulos.at(-1);
  const novos = contaNovos(h, desde);
  const hoje = (c) => `#edicao/${c.data}`;
  return `
    <div class="tela tela-historia">
      <header class="historia-capa">
        ${ultimo.imagem ? `<img src="${esc(ultimo.imagem)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        <button class="voltar-flutuante" type="button" data-voltar aria-label="${en ? 'Back' : 'Voltar'}"><span class="icone i-voltar" aria-hidden="true"></span></button>
        <div>
          <small>${en ? 'Story in progress' : 'História em andamento'} · ${h.capitulos.length} ${en ? 'chapters' : 'capítulos'}</small>
          <h1>${esc(nomeH(h))}</h1>
          <p>${en ? 'From' : 'De'} ${dataDiaMes(h.capitulos[0].data)} ${en ? 'to' : 'a'} ${dataDiaMes(ultimo.data)}</p>
        </div>
      </header>
      ${novos ? `<p class="historia-desde"><span class="historia-desde-ponto" aria-hidden="true"></span>${en ? `Since your last visit (${dataDiaMes(desde)}): ${novos} new chapter${novos > 1 ? 's' : ''}` : `Desde a sua última visita (${dataDiaMes(desde)}): ${novos} ${novos > 1 ? 'capítulos novos' : 'capítulo novo'}`}</p>` : ''}
      <ol class="historia-linha">${caps.map((c) => {
        const n = h.capitulos.indexOf(c) + 1;
        const novo = desde && c.data > desde;
        return `
        <li class="historia-cap${novo ? ' novo' : ''}">
          <a href="${hoje(c)}">
            <span class="historia-cap-data">${dataDiaMes(c.data)} · ${en ? 'ch.' : 'cap.'} ${n}${novo ? `<i>${en ? 'new' : 'novo'}</i>` : ''}</span>
            <strong>${esc(tituloC(c))}</strong>
            ${fraseC(c) ? `<p>${esc(fraseC(c))}</p>` : ''}
            ${porqueC(c) && (en || !pareceIngles(porqueC(c))) ? `<small class="historia-liga"><span aria-hidden="true">↳</span> ${esc(porqueC(c))}</small>` : ''}
          </a>
        </li>`;
      }).join('')}</ol>
      <div class="historia-acoes">${botaoSeguir(h.id, seguindo)}</div>
      <p class="aviso-ia"><span class="icone i-ia" aria-hidden="true"></span>${en ? 'The robot links the stories of each day with the help of AI. A link can be wrong: each chapter opens the full analysis with its sources.' : 'O robô liga os destaques dos dias com a ajuda da IA. Uma ligação pode errar: cada capítulo abre a análise completa, com as fontes.'}</p>
    </div>`;
}

// ---------- BOLETIM DO ROBÔ ----------
// O que o robô fez hoje e o que precisa de alguém olhar (coletor/boletim.mjs).
// Vermelho = precisa de você; amarelo = de olho; verde = em dia.

export function telaBoletim(b) {
  const voltar = `<button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>`;
  if (!b?.itens) return `<section class="tela tela-boletim">${voltar}<h1 class="titulo-tela">Boletim do robô</h1><p class="vazio">O boletim ainda não foi gerado. Ele sai na próxima rodada do robô (a cada 3 horas e às 5h).</p></section>`;
  const c = b.contagem || {};
  const NOMES = { voce: 'precisa de você', atencao: 'de olho', ok: 'em dia' };
  const linha = (i) => `
    <${i.link ? `a href="${esc(i.link)}"` : 'div'} class="boletim-item ${esc(i.nivel)}">
      <i class="boletim-ponto" aria-hidden="true"></i>
      <div><strong>${esc(i.titulo)}</strong>${i.detalhe ? `<small>${esc(i.detalhe)}</small>` : ''}</div>
      ${i.link ? '<span aria-hidden="true">›</span>' : ''}
    </${i.link ? 'a' : 'div'}>`;
  const grupo = (nivel) => {
    const lista = b.itens.filter((i) => i.nivel === nivel);
    return lista.length ? `<h2 class="boletim-grupo ${nivel}">${NOMES[nivel]}</h2><div class="boletim-lista">${lista.map(linha).join('')}</div>` : '';
  };
  return `
    <section class="tela tela-boletim">
      ${voltar}
      <h1 class="titulo-tela">Boletim do robô</h1>
      <p class="subtitulo">${esc(dataPorExtenso(b.dataReferencia))} · atualizado ${esc(dataHora(b.geradoEm))}</p>
      <div class="boletim-farol">
        <div class="voce"><strong>${c.voce || 0}</strong><span>${NOMES.voce}</span></div>
        <div class="atencao"><strong>${c.atencao || 0}</strong><span>${NOMES.atencao}</span></div>
        <div class="ok"><strong>${c.ok || 0}</strong><span>${NOMES.ok}</span></div>
      </div>
      ${c.voce ? '' : '<p class="boletim-tudo-certo">Nada vermelho hoje. Pode ler tranquilo.</p>'}
      ${grupo('voce')}${grupo('atencao')}${grupo('ok')}
    </section>`;
}

/** Faixa de aviso no Hoje quando algum robô está atrasado. */
export function avisoAtraso(texto) {
  return `<a class="aviso-atraso" href="#config"><span aria-hidden="true">⚠</span><span>${esc(texto)}</span></a>`;
}

// ---------- SUA SEMANA NO ONDA ----------
// Um resumo dos últimos 7 dias: os destaques, os temas, o que você
// acompanhou e escreveu, e como os principais números se mexeram.

export function telaSemana({ dataHoje, edicoes, temas, meus, indicadores }) {
  const en = emIngles();
  const fim = dataHoje;
  const inicio = new Date(new Date(`${dataHoje}T12:00:00Z`).getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const naSemana = (d) => d >= inicio && d <= fim;
  const dias = (edicoes || []).filter((e) => naSemana(e.data));
  const aulas = (temas || []).filter((x) => naSemana(x.data));
  const minhas = (meus || []).filter((i) => naSemana(i.data));
  const escritas = minhas.filter((i) => i.minha?.texto).length;
  const palpites = minhas.filter((i) => i.minha?.palpite).length;

  // Como os números se mexeram em 7 dias
  const semanaDe = (ind) => {
    let antes = null;
    const alvo = new Date(new Date(`${ind.ultimo.data}T12:00:00Z`).getTime() - 7 * 86400000).toISOString().slice(0, 10);
    for (const p of ind.serie) { if (p[0] <= alvo) antes = p; else break; }
    if (!antes) return null;
    return ind.taxa ? { pontos: Math.round((ind.ultimo.valor - antes[1]) * 100) / 100 } : { porcento: Math.round(((ind.ultimo.valor - antes[1]) / antes[1]) * 1000) / 10 };
  };
  const principais = ['dolar', 'petroleo', 'gasolina', 'juroseua']
    .map((id) => (indicadores?.indicadores || []).find((i) => i.id === id)).filter(Boolean);

  return `
    <div class="tela">
      <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Meu Onda')}</button>
      <div class="semana-capa">
        <p class="rotulo">${en ? 'Your week on Onda' : 'Sua semana no Onda'}</p>
        <h1>${esc(dataCurta(inicio))} – ${esc(dataCurta(fim))}</h1>
        <div class="semana-numeros">
          <div><strong>${dias.length}</strong><span>${en ? 'editions' : 'edições'}</span></div>
          <div><strong>${aulas.length}</strong><span>${en ? 'topics' : 'temas'}</span></div>
          <div><strong>${minhas.length}</strong><span>${en ? 'followed' : 'acompanhadas'}</span></div>
          <div><strong>${escritas}</strong><span>${en ? 'analyses' : 'análises'}</span></div>
        </div>
      </div>

      <div class="secao">
        <div class="secao-cabeca"><h2>${en ? 'Stories of the day' : 'Destaques de cada dia'}</h2><span>${dias.length}</span></div>
        ${dias.length ? dias.map((e) => `<a class="linha-compacta" href="#edicao/${esc(e.data)}"><span class="n" style="font-size:12px">${esc(dataCurta(e.data))}</span><span><strong>${esc(e.titulo)}</strong><small>${esc(efeitoNoDia(e.notas?.voce))}</small></span><span class="icone i-seta" aria-hidden="true"></span></a>`).join('') : `<p class="vazio">${en ? 'No editions this week yet.' : 'Ainda sem edições nesta semana.'}</p>`}
      </div>

      ${aulas.length ? `
        <div class="secao">
          <div class="secao-cabeca"><h2>${en ? 'What you could learn' : 'O que deu para aprender'}</h2><span>${aulas.length}</span></div>
          ${aulas.map((x) => `<a class="linha-compacta" href="#tema/${esc(x.data)}"><span class="n">◆</span><span><strong>${esc(x.titulo)}</strong><small>${esc(x.pergunta || '')}</small></span><span class="icone i-seta" aria-hidden="true"></span></a>`).join('')}
        </div>` : ''}

      ${principais.length ? `
        <div class="secao">
          <div class="secao-cabeca"><h2>${en ? 'Numbers in 7 days' : 'Os números em 7 dias'}</h2><a href="#indicadores">${en ? 'Panel' : 'Painel'}</a></div>
          <div class="grade-indicadores">
            ${principais.map((ind) => { const v = semanaDe(ind); return `
              <a class="cartao-indicador ${v ? ((v.porcento ?? v.pontos) > 0 ? 'sobe' : (v.porcento ?? v.pontos) < 0 ? 'desce' : '') : ''}" href="#indicadores/${esc(ind.id)}" style="min-height:110px">
                <span class="nome">${esc(t(ind.nome))}</span>
                <strong class="valor">${valorFormatado(ind, ind.ultimo.valor)}</strong>
                ${v ? selo(v) : ''}
                <small>${en ? 'in 7 days' : 'em 7 dias'}</small>
              </a>`; }).join('')}
          </div>
        </div>` : ''}

      <div class="secao">
        <div class="secao-cabeca"><h2>${en ? 'You' : 'Você'}</h2></div>
        <div class="cartao semana-voce">
          ${minhas.length
            ? `<p>${en ? `You followed <b>${minhas.length}</b> stories, wrote <b>${escritas}</b> analyses and made <b>${palpites}</b> guesses this week.` : `Você acompanhou <b>${minhas.length}</b> notícias, escreveu <b>${escritas}</b> análises e fez <b>${palpites}</b> palpites nesta semana.`}</p>`
            : `<p>${en ? 'You did not follow any stories this week. Tap ☆ Follow on something that catches your eye.' : 'Você não acompanhou nenhuma notícia nesta semana. Toque em ☆ Acompanhar no que chamar a sua atenção.'}</p>`}
        </div>
      </div>
    </div>`;
}

/** Cartão-atalho para "Sua semana no Onda". */
export function atalhoSemana() {
  const en = emIngles();
  return `<a class="semana-atalho" href="#semana"><span><strong>${en ? 'Your week on Onda' : 'Sua semana no Onda'}</strong><small>${en ? 'The stories, topics and numbers of the last 7 days' : 'Os destaques, temas e números dos últimos 7 dias'}</small></span><span class="icone i-seta" aria-hidden="true"></span></a>`;
}

// ---------- AVISO NO CELULAR (Configurações) ----------

export function secaoAvisos(sit, conectado) {
  const en = emIngles();
  let corpo;
  if (!sit) corpo = `<p class="subtitulo">${en ? 'Checking…' : 'Verificando…'}</p>`;
  else if (sit.precisaInstalar) {
    corpo = `<p class="subtitulo">${en
      ? 'On iPhone and iPad, notifications only work with Onda installed: in Safari, tap Share → Add to Home Screen, then open Onda from the icon and come back here.'
      : 'No iPhone e no iPad, os avisos só funcionam com o Onda instalado: no Safari, toque em Compartilhar → Adicionar à Tela de Início, abra o Onda pelo ícone e volte aqui.'}</p>`;
  } else if (!sit.suportado) {
    corpo = `<p class="subtitulo">${en ? 'This browser cannot receive notifications.' : 'Este navegador não consegue receber avisos.'}</p>`;
  } else if (!conectado) {
    corpo = `<p class="subtitulo">${en ? `Connect ${nuvem.nome()} in My Onda first: the robot finds your device through it.` : `Conecte o ${nuvem.nome()} no Meu Onda primeiro: é por ele que o robô encontra o seu aparelho.`}</p>`;
  } else if (sit.permissao === 'denied') {
    corpo = `<p class="subtitulo">${en ? 'Notifications are blocked. Allow them in Settings → Notifications → Onda.' : 'Os avisos estão bloqueados. Libere em Ajustes → Notificações → Onda.'}</p>`;
  } else if (sit.ativo) {
    corpo = `
      <p class="subtitulo">✓ ${en ? 'On. Every morning, when the story of the day is ready (around 7 a.m.), you get a notification on this device.' : 'Ligado. Toda manhã, quando o destaque do dia ficar pronto (por volta das 7h), chega um aviso neste aparelho.'}</p>
      <button class="botao" type="button" data-avisos="desativar">${en ? 'Turn off on this device' : 'Desligar neste aparelho'}</button>`;
  } else {
    corpo = `
      <p class="subtitulo">${en ? 'Get a notification every morning when the story of the day is ready.' : 'Receba um aviso toda manhã quando o destaque do dia ficar pronto.'}</p>
      <button class="botao principal" type="button" data-avisos="ativar">${en ? 'Turn on notifications' : 'Ativar avisos'}</button>`;
  }
  return `<section class="grupo-config"><h2>${en ? 'Morning notification' : 'Aviso no celular às 7h'}</h2>${corpo}</section>`;
}

// ---------- Ouvir em voz ----------
// O texto que o app lê em voz alta (com a voz do próprio aparelho, de graça).
// Curto e na ordem de uma reportagem de rádio: o principal primeiro.

/** Botão "Ouvir" (o tipo diz o que ler: analise, aula ou fato). */
export function botaoOuvir(tipo, { pequeno = false } = {}) {
  const en = emIngles();
  return `<button class="botao ouvir${pequeno ? ' pequeno' : ''}" type="button" data-ouvir="${tipo}"><span class="icone i-ouvir" aria-hidden="true"></span>${en ? 'Listen' : 'Ouvir'}</button>`;
}

export function textoParaOuvir(tipo, obj) {
  const en = emIngles();
  const partes = [];
  const add = (rotulo, texto) => { if (texto) partes.push(rotulo ? `${rotulo}. ${texto}` : texto); };
  if (tipo === 'analise' && obj?.destaque) {
    const d = obj.destaque;
    const r = d.emTrintaSegundos || {};
    add('', d.titulo);
    add(en ? 'In thirty seconds' : 'Em trinta segundos', [r.oQue, r.porQue].filter(Boolean).join('. '));
    add(en ? 'What happened' : 'O que aconteceu', d.oQueAconteceu);
    if (d.seta) add({ piorou: en ? 'It got worse' : 'Piorou', igual: en ? 'About the same' : 'Está igual', melhorou: en ? 'It got better' : 'Melhorou' }[d.seta.direcao] || '', d.seta.porque);
    add(en ? 'Why it matters' : 'Por que é o destaque do dia', d.porQueImporta);
    add(en ? 'How it reaches you' : 'Como chega em você', r.voce || d.chegaEmVoce?.texto);
    const lados = d.comoCadaLadoVe?.lados || [];
    if (lados.length) add(en ? 'How each side sees it' : 'Como cada lado vê', lados.map((l) => `${l.lado}: ${l.comoConta}`).join('. '));
    add(en ? 'What we still do not know' : 'O que ainda não sabemos', d.oQueNaoSabemos);
    if (d.oQueAcompanhar?.length) add(en ? 'What to follow' : 'O que acompanhar', d.oQueAcompanhar.join('. '));
  } else if (tipo === 'aula' && obj) {
    add('', obj.titulo);
    add('', obj.pergunta);
    add(en ? 'In one sentence' : 'Em uma frase', obj.emUmaFrase);
    add(en ? 'To start' : 'Para começar', obj.paraComecar);
    add(en ? 'How we got here' : 'Como chegamos aqui', obj.historia);
    add(en ? 'How it works' : 'Como funciona', obj.comoFunciona);
    if (obj.numeros?.length) add(en ? 'In numbers' : 'Em números', obj.numeros.map((n) => `${n.valor}: ${n.significado}`).join('. '));
    if (obj.vertentes?.length) add(en ? 'Ways of seeing it' : 'As formas de ver', obj.vertentes.map((v) => `${v.nome}: ${v.pensa}`).join('. '));
    add(en ? 'And today' : 'E hoje', obj.eHoje);
    add(en ? 'How it reaches you' : 'Como chega em você', obj.chegaEmVoce?.texto);
    if (obj.pontos?.length) add(en ? 'To remember' : 'Para lembrar', obj.pontos.join('. '));
    add(en ? 'To think about' : 'Para pensar', obj.paraPensar);
  } else if (tipo === 'caderno' && obj) {
    add('', obj.titulo);
    add('', obj.emUmaFrase);
    add('', obj.oQueAconteceu);
    add(en ? 'The context' : 'O contexto', obj.contexto);
    for (const p of obj.perguntas || []) add('', `${p.pergunta} ${p.resposta}`);
    add(en ? 'Why it matters' : 'Por que importa', obj.porQueImporta);
    if (obj.comoCadaLadoVe?.lados?.length) add(en ? 'How each side sees it' : 'Como cada lado vê', obj.comoCadaLadoVe.lados.map((l) => `${l.lado}: ${l.comoConta}`).join('. '));
    add(en ? 'How it reaches you' : 'Como chega em você', obj.chegaEmVoce?.texto);
    if (obj.oQueAcompanhar?.length) add(en ? 'What to follow' : 'O que acompanhar', obj.oQueAcompanhar.join('. '));
  } else if (tipo === 'fato' && obj) {
    add('', obj.titulo);
    add('', obj.resumo);
    const fontes = [...new Set((obj.materias || []).map((m) => m.fonte))].slice(0, 4);
    if (fontes.length) add(en ? 'Sources' : 'Fontes', fontes.join(', '));
  }
  // Tira o que não se lê bem em voz alta: links, colchetes de fonte e símbolos soltos
  return partes.join('\n').replace(/https?:\/\/\S+/g, '').replace(/\[\d+\]/g, '').replace(/[*_#|•]/g, ' ').replace(/[ \t]+/g, ' ').trim();
}
