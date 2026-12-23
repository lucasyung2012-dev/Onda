// =============================================================
// aula.js — A aula do dia como um álbum de recortes.
//
// Cada parte tem um jeito próprio de mexer, em vez de um cartão igual:
//   palpite e teste → tiras de papel e carimbo      palavras → baralho
//   como funciona   → quadrinhos                    números  → desenhados
//   história        → régua que você arrasta        mitos    → papel que rasga
//   fim             → a figurinha do tema, para colar no álbum
//
// Os desenhos saem do próprio texto (desenhos.js), sem IA.
// =============================================================

import { esc, dataCurta } from './util.js';
import { t, emIngles } from './textos.js';
import { desenhosDe, recorte, rasgado } from './desenhos.js';
import { som } from './ondas.js';
import { menosMovimento } from './config.js';
import * as meus from './meus.js';
import {
  semMarcas, nomeDaFonte, gaveta, marcaFora, seloDaAula, blocoMidia, telaTemaV1, diasSeguidos, tamanhoDaAula,
  holograma, botaoOuvir, caixaDe, nomeCaixa, IMPACTO, primeiraFrase, caixinhas,
} from './telas.js';

// ---------- Papel ----------

/** Contorno de papel rasgado em cima e embaixo (sempre o mesmo para a mesma semente). */
const foto = (url, classe = '', semente = 3) => (url ? `<div class="foto-jornal ${classe}"><div style="${rasgado(semente, 9)}"><img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.closest('.foto-jornal').remove()"></div></div>` : '');
const paragrafos = (texto) => (texto || '').split(/\n+/).filter(Boolean).map((p) => `<p>${esc(semMarcas(p))}</p>`).join('');
const extra = (titulo, corpo) => (corpo?.trim() ? gaveta(titulo, corpo) : '');

/** Passa a caneta marca-texto nas palavras-chave que aparecem na frase. */
function marcaTexto(frase, termos) {
  let html = esc(frase);
  for (const termo of termos.slice(0, 3)) {
    // "Célula-tronco" também marca "Células-tronco"
    const raiz = esc(termo).split(/[-‑\s]+/).map((x) => `${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?`).join('[-‑\\s]');
    html = html.replace(new RegExp(`(?<![\\p{L}>])(${raiz})(?![\\p{L}<])`, 'iu'), '<mark>$1</mark>');
  }
  return html;
}

// ---------- Números desenhados ----------

const ESCALA = { mil: 1e3, milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9, trilhao: 1e12, trilhoes: 1e12, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
function lerNumero(valor) {
  const s = String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const m = s.match(/(\d[\d.,]*)\s*(%|[a-z]+)?/);
  if (!m) return null;
  const cru = emIngles() ? m[1].replace(/,/g, '') : m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.');
  const n = parseFloat(cru);
  if (!Number.isFinite(n)) return null;
  const resto = s.slice(m.index + m[0].length).trim();
  return { n: n * (ESCALA[m[2]] || 1), unidade: ESCALA[m[2]] ? resto.replace(/^(de|of) /, '') : `${m[2] || ''} ${resto}`.trim(), porcento: m[2] === '%', ano: !m[2] && n >= 1000 && n <= 2100, intervalo: /\d\s*[-‑–]\s*\d/.test(s) };
}

function desenhoDoNumero(item, todos, caderno) {
  const x = lerNumero(item.valor);
  const [icone] = desenhosDe(`${item.valor} ${item.significado}`, 1, { caderno });
  if (!x || x.ano || x.intervalo) return `<div class="num-solto">${recorte(x ? 'calendar' : icone, 'g')}</div>`;
  if (x.porcento && x.n <= 100) {
    return `<div class="num-cem" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<i${i < Math.round(x.n) ? ` class="sim" style="--i:${i}"` : ''}></i>`).join('')}</div>`;
  }
  // Irmãos com a mesma unidade viram barras para comparar
  const irmaos = todos.map((o) => ({ o, y: lerNumero(o.valor) })).filter(({ y }) => y && y.unidade && y.unidade === x.unidade && !y.porcento);
  if (irmaos.length > 1 && x.n > 60) {
    const maior = Math.max(...irmaos.map(({ y }) => y.n));
    return `<div class="num-barras">${irmaos.map(({ o, y }, i) => `<div class="${o === item ? 'esta' : ''}" style="--h:${Math.max(8, (y.n / maior) * 100)}%;--i:${i}"><span>${esc(o.valor.replace(/ (de|of) .*/, ''))}</span></div>`).join('')}</div>`;
  }
  if (Number.isInteger(x.n) && x.n > 1 && x.n <= 60) {
    const gente = /pacient|pessoa|mulher|crianc|atleta|jogador|people|patient/.test(x.unidade);
    // "4 pacientes … entre as nove": mostra as nove e marca as quatro
    const total = gente ? Math.max(x.n, ...todos.map((o) => lerNumero(o.valor)).filter((y) => y && y.unidade === x.unidade && y.n <= 60).map((y) => y.n)) : x.n;
    const quem = gente ? 'bust-in-silhouette' : icone;
    return `<div class="num-conta" style="--colunas:${total <= 10 ? 5 : 8}" aria-hidden="true">${Array.from({ length: total }, (_, i) => recorte(quem, i < x.n ? '' : 'apagado', `--i:${i}`)).join('')}</div>`;
  }
  return `<div class="num-solto">${recorte(icone, 'g')}</div>`;
}

// ---------- A figurinha e o álbum ----------

const ALBUM = 'onda-album';
/** As datas dos temas que você já colou (as aulas terminadas antes do álbum também contam). */
export const coladas = () => [...new Set([...coladasAqui(), ...meus.feitos('figurinha')])];
/** As coladas neste aparelho (as do outro chegam pela nuvem, em meus.js). */
export function coladasAqui() {
  try {
    const guardada = JSON.parse(localStorage.getItem(ALBUM));
    if (guardada) return guardada;
    // Primeira vez: entram as aulas que você já tinha terminado. Depois, só o que você colar.
    const lista = new Set();
    for (let i = 0; i < localStorage.length; i++) {
      const m = localStorage.key(i).match(/^onda-aula-(\d{4}-\d\d-\d\d)$/);
      const total = m && Number(localStorage.getItem(`onda-aula-total-${m[1]}`));
      if (total && Number(localStorage.getItem(m[0])) >= total - 1) lista.add(m[1]);
    }
    localStorage.setItem(ALBUM, JSON.stringify([...lista]));
    return [...lista];
  } catch { return []; }
}
function colar(data) {
  try { localStorage.setItem(ALBUM, JSON.stringify([...new Set([...coladasAqui(), data])])); } catch { /* sem memória */ }
  meus.marcarFeito('figurinha', data);
}
/** Número da figurinha: a ordem em que o tema saiu. */
const numeroDe = (data, temas) => { const datas = [...new Set([...temas.map((x) => x.data), data])].sort(); return datas.indexOf(data) + 1; };
const curto = (titulo) => String(titulo).split(/\s*[:–—]\s+/)[0];

/** Desenho da figurinha, pelo nome curto do tema ("Sistema de saúde" não é engrenagem). */
const desenhoDoTema = (titulo, caixa) => desenhosDe(curto(titulo), 1, { caderno: caixa, evitar: caixa === 'tecnologia' ? [] : ['gear', 'television'] })[0];

function figurinha({ data, titulo, imagem, caixa }, temas, classe = '') {
  const desenho = desenhoDoTema(titulo, caixa);
  // Mapas e gráficos (SVG da Wikipédia) ficam ilegíveis cortados: aí o desenho ocupa a figurinha
  const foto = imagem && !/\.svg/i.test(imagem) ? imagem : '';
  return `<div class="figurinha ${classe}${foto ? '' : ' so-desenho'}" style="--cor:${caixaDe(caixa)[3]}">
    <span class="fig-num">${numeroDe(data, temas)}</span>
    <div class="fig-foto">${foto ? `<img src="${esc(foto)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.figurinha').classList.add('so-desenho');this.remove()">` : ''}</div>
    ${recorte(desenho, 'fig-desenho')}<strong>${esc(curto(titulo))}</strong></div>`;
}

export function telaAlbum(temas = []) {
  const en = emIngles();
  const tem = new Set(coladas());
  const quantas = temas.filter((x) => tem.has(x.data)).length;
  const paginas = caixinhas(temas).map(([c, lista]) => [c, [...lista].sort((x, y) => x.data.localeCompare(y.data)), lista.filter((x) => tem.has(x.data)).length]);
  const proxima = temas.find((x) => !tem.has(x.data)); // a mais nova que falta
  return `<div class="tela tela-album">
    <button class="voltar-texto" type="button" data-voltar><span class="icone i-voltar" aria-hidden="true"></span>${t('Voltar')}</button>
    <header class="album-capa">
      ${recorte('globe-showing-americas')}${recorte('star')}
      <h1>${en ? 'Sticker album' : 'Álbum de figurinhas'}</h1>
      <p class="album-conta"><strong>${quantas}</strong> ${en ? `of ${temas.length} stuck` : `de ${temas.length} coladas`}</p>
      <div class="album-barra" aria-hidden="true"><i style="width:${temas.length ? (quantas / temas.length) * 100 : 0}%"></i></div>
      <p>${en ? 'Finish a lesson to win its sticker. Tap an empty spot to start that lesson.' : 'Termine uma aula para ganhar a figurinha dela. Toque num espaço vazio para começar aquela aula.'}</p>
      ${proxima ? `<a class="tecla" href="#tema/${esc(proxima.data)}">${en ? 'Win no.' : 'Ganhar a nº'} ${numeroDe(proxima.data, temas)}: ${esc(curto(proxima.titulo))}</a>` : ''}
    </header>
    <nav class="album-indice" aria-label="${en ? 'Album pages' : 'Páginas do álbum'}">${paginas.map(([c, lista, n]) => `<button type="button" data-album="${c}" style="--cor:${caixaDe(c)[3]}">${recorte(desenhosDe('', 1, { caderno: c })[0])}<span>${esc(nomeCaixa(c))}</span><small>${n}/${lista.length}</small></button>`).join('')}</nav>
    ${paginas.map(([c, lista, n]) => `<section class="album-pagina" id="album-${c}" style="--cor:${caixaDe(c)[3]}">
      <header>${recorte(desenhosDe('', 1, { caderno: c })[0])}<h2>${esc(nomeCaixa(c))}</h2><span>${n === lista.length ? (en ? 'Complete!' : 'Completa!') : `${n} ${en ? 'of' : 'de'} ${lista.length}`}</span></header>
      <div class="album-grade">${lista.map((x) => `<a href="#tema/${esc(x.data)}">${tem.has(x.data) ? figurinha({ ...x, caixa: c }, temas) : `<div class="fig-vaga">${recorte(desenhoDoTema(x.titulo, c))}<span>${numeroDe(x.data, temas)}</span><strong>${esc(curto(x.titulo))}</strong></div>`}</a>`).join('')}</div></section>`).join('')}
  </div>`;
}

// ---------- A aula ----------

export function telaAula(tema, temasAnteriores = [], { lidas = [] } = {}) {
  if (!tema?.titulo) return `<div class="tela"><p class="vazio">Tema não encontrado.</p></div>`;
  if (tema.formato !== 2) return telaTemaV1(tema);
  const en = emIngles();
  const caixa = tema.caixa || temasAnteriores.find((x) => x.data === tema.dataReferencia)?.caixa || 'outros';
  const des = (texto, n = 1, o = {}) => desenhosDe(texto, n, { caderno: caixa, ...o });
  const fotos = [...new Set([tema.imagem?.url, ...(tema.midia?.fotos || []).map((f) => f.url)].filter(Boolean))];
  let usada = 0;
  const outraFoto = () => fotos[++usada % Math.max(1, fotos.length)] || '';
  const slides = [];
  const slide = (tipo, titulo, entra, corpo) => slides.push({ tipo, titulo, entra, corpo });
  const h = (texto) => `<h2>${esc(texto)}</h2>`;

  const pergunta = (q, qi, conta = '') => `
    <div class="quiz" data-quiz="${qi}">
      ${conta ? `<p class="quiz-conta">${conta}</p>` : ''}
      ${recorte(des(`${q.pergunta} ${q.opcoes.join(' ')}`, qi === 'p' ? 1 : qi + 1).at(-1), 'quiz-figura')}
      <p class="quiz-pergunta">${esc(q.pergunta)}</p>
      <div class="tiras">${q.opcoes.map((o, oi) => `<button type="button" class="quiz-opcao tira" style="${rasgado(oi + 2 + String(qi).length, 5)};--i:${oi}" data-resposta="${oi}" data-correta="${q.correta}">${esc(o)}</button>`).join('')}</div>
      <p class="quiz-explicacao" hidden>${esc(q.explicacao || '')}</p>
      ${conta && qi < tema.teste.length - 1 ? `<button type="button" class="tecla quiz-prox" data-quiz-prox>${en ? 'Next question' : 'Próxima pergunta'}</button>` : ''}
    </div>`;

  // 1. Palpite
  if (tema.palpite) slide('palpite', en ? 'Take a guess' : 'Dê um palpite', 'cai', `${h(en ? 'Take a guess' : 'Dê um palpite')}${pergunta(tema.palpite, 'p')}`);

  // 2. O básico: a frase inteira na folha, com as palavras-chave marcadas
  const termos = (tema.glossario || []).map((g) => g.termo);
  const fatos = (tema.fatosRapidos || []).filter((f) => f.valor);
  slide('basico', en ? 'The basics' : 'O básico', 'folha', `
    ${h(en ? 'The basics' : 'O básico')}
    ${foto(outraFoto(), 'inclinada', 5)}
    <p class="frase-marcada">${marcaTexto(semMarcas(tema.emUmaFrase), termos)}</p>
    ${tema.paraComecarIdeia ? `<p>${esc(semMarcas(tema.paraComecarIdeia))}</p>` : ''}
    ${tema.paraComecar ? extra(en ? 'Read more' : 'Ler mais', paragrafos(tema.paraComecar)) : ''}
    ${fatos.length ? `<ul class="etiquetas-papel">${fatos.map((f, i) => `<li style="--i:${i}">${recorte(des(`${f.valor} ${f.rotulo}`)[0])}<div><small>${esc(f.rotulo)}</small><strong>${esc(f.valor)}</strong>${marcaFora(f.checagem)}</div></li>`).join('')}</ul>` : ''}
    ${tema.holograma ? extra(en ? 'On the map' : 'No mapa', holograma(tema.holograma)) : ''}
    ${tema.midia?.videos?.length || tema.midia?.fotos?.length ? extra(en ? 'Photos and video' : 'Fotos e vídeo', blocoMidia(tema.midia, [], { cor: '#E07A5F' })) : ''}`);

  // 3. Palavras-chave: um baralho. Toque vira; "próxima" manda para o fundo
  if (termos.length) {
    const usados = [];
    slide('palavras', en ? 'Key words' : 'Palavras-chave', 'vira', `
      ${h(en ? 'Key words' : 'Palavras-chave')}
      <div class="baralho" data-r-n="0">${tema.glossario.map((g, i) => {
        const [d] = des(`${g.termo} ${g.definicao}`, 1, { evitar: usados }); usados.push(d);
        return `<button type="button" class="carta" data-r="virar" aria-expanded="false" style="--k:${i}"${i ? ' tabindex="-1" aria-hidden="true"' : ''}><span class="carta-frente">${recorte(d, 'g')}<strong>${esc(g.termo)}</strong></span><span class="carta-verso"><strong>${esc(g.termo)}</strong><span>${esc(semMarcas(g.definicao))}</span></span></button>`;
      }).join('')}</div>
      <div class="baralho-pe"><span data-r-conta>1 ${en ? 'of' : 'de'} ${termos.length}</span><button type="button" class="tecla" data-r="passar">${en ? 'Next word' : 'Próxima palavra'}</button></div>`);
  }

  // 4. Como funciona: quadrinhos
  if (tema.comoFunciona) {
    const partes = tema.comoFunciona.split(/\n+/).map((x) => semMarcas(x).trim()).filter(Boolean);
    slide('funciona', en ? 'How it works' : 'Como funciona', 'empurra', `
      ${h(en ? 'How it works' : 'Como funciona')}
      ${tema.comoFuncionaIdeia ? `<p class="ideia-aula">${esc(semMarcas(tema.comoFuncionaIdeia))}</p>` : ''}
      <div class="gibi">${partes.map((x, i) => `<figure class="quadro q${i % 4}"><div class="cena">${des(x, 3).map((d, k) => recorte(d, `c${k}`)).join('')}<b>${i + 1}</b></div><figcaption>${esc(x)}</figcaption></figure>`).join('')}</div>
      ${tema.exemplo ? `<div class="exemplo"><h3>${en ? 'A real example' : 'Um exemplo de verdade'}</h3><p>${esc(semMarcas(tema.exemplo))}</p></div>` : ''}
      ${extra(en ? 'Who is who' : 'Quem é quem', (tema.atores || []).map((x) => `<p><strong>${esc(x.nome)}</strong><br>${esc(semMarcas(x.quer))}</p>`).join(''))}`);
  }

  // 5. Números desenhados
  if (tema.numeros?.length) {
    slide('numeros', en ? 'In numbers' : 'Em números', 'cresce', `
      ${h(en ? 'In numbers' : 'Em números')}
      <div class="trocas">${tema.numeros.map((n, i) => `<div class="troca" data-r-i="${i}"${i ? ' hidden' : ''}>
        ${desenhoDoNumero(n, tema.numeros, caixa)}
        <strong class="numerao">${esc(n.valor)}</strong><p>${esc(semMarcas(n.significado))}</p>${marcaFora(n.checagem)}${n.fonte ? `<small>${en ? 'Source' : 'Fonte'}: ${esc(nomeDaFonte(n.fonte))}</small>` : ''}</div>`).join('')}</div>
      <div class="pontos-troca" role="group">${tema.numeros.map((n, i) => `<button type="button" data-r="trocar" data-i="${i}" aria-pressed="${!i}" aria-label="${esc(n.valor)}">${i + 1}</button>`).join('')}</div>`);
  }

  // 6. História: arraste a régua
  if (tema.historia) {
    const datas = tema.linhaDoTempo || [];
    slide('historia', en ? 'How we got here' : 'Como chegamos aqui', 'rola', `
      ${h(en ? 'How we got here' : 'Como chegamos aqui')}
      ${tema.historiaIdeia ? `<p class="ideia-aula">${esc(semMarcas(tema.historiaIdeia))}</p>` : ''}
      ${datas.length ? `<div class="filme">
        ${datas.map((l, i) => `<div class="troca" data-r-i="${i}"${i ? ' hidden' : ''}>${recorte(des(l.oQue)[0], 'g')}<strong class="ano-grande">${esc(l.quando)}</strong><p>${esc(semMarcas(l.oQue))}</p>${marcaFora(l.checagem)}</div>`).join('')}
        ${datas.length > 1 ? `<label class="regua-tempo"><span class="so-leitor">${en ? 'Drag through time' : 'Arraste no tempo'}</span><input type="range" min="0" max="${datas.length - 1}" step="1" value="0" data-r-tempo aria-valuetext="${esc(datas[0].quando)}"><span aria-hidden="true"><b>${esc(datas[0].quando)}</b><em>${en ? 'drag' : 'arraste'}</em><b>${esc(datas.at(-1).quando)}</b></span></label>` : ''}</div>` : ''}
      ${extra(en ? 'The full story' : 'A história completa', paragrafos(tema.historia))}`);
  }

  // 7. Formas de ver: quem fala e o balão
  if (tema.vertentes?.length) {
    const vistos = [];
    const caras = tema.vertentes.map((v) => { const [d] = des(`${v.nome} ${v.quemDefende}`, 1, { evitar: vistos }); vistos.push(d); return d; });
    slide('visoes', en ? 'Ways of seeing it' : 'As formas de ver', 'vira', `
      ${h(en ? 'Who is right?' : 'Quem tem razão?')}
      <div class="trocas">${tema.vertentes.map((v, i) => `<div class="troca" data-r-i="${i}"${i ? ' hidden' : ''}><blockquote class="fala" style="--ponta:${((i + 0.5) / tema.vertentes.length) * 100}%"><strong>${esc(v.nome)}</strong><p>${esc(semMarcas(v.pensa))}</p></blockquote></div>`).join('')}</div>
      <div class="caras" role="group" style="--n:${tema.vertentes.length}">${tema.vertentes.map((v, i) => `<button type="button" data-r="trocar" data-i="${i}" aria-pressed="${!i}" aria-label="${esc(v.nome)}">${recorte(caras[i])}</button>`).join('')}</div>
      <div class="trocas detalhe">${tema.vertentes.map((v, i) => `<div class="troca" data-r-i="${i}"${i ? ' hidden' : ''}>${v.quemDefende ? `<p><b>${en ? 'Who holds it' : 'Quem defende'}</b>${esc(semMarcas(v.quemDefende))}</p>` : ''}${v.criticas ? `<p><b>${en ? 'Weak point' : 'Ponto fraco'}</b>${esc(semMarcas(v.criticas))}</p>` : ''}</div>`).join('')}</div>
      ${extra(en ? 'Where they clash' : 'Onde elas brigam', tema.ondeBrigam ? `<p>${esc(semMarcas(tema.ondeBrigam))}</p>` : '')}`);
  }

  // 8. Mitos: rasgue o papel para ver a verdade
  if (tema.mitos?.length) {
    slide('mitos', en ? 'Tear up the myth' : 'Rasgue o mito', 'cai', `
      ${h(en ? 'Tear up the myth' : 'Rasgue o mito')}
      <div class="papeis-mito">${tema.mitos.map((m, i) => { const frase = `<span>${esc(semMarcas(m.mito))}</span>`; return `
        <div class="papel-mito" style="--g:${[-1.2, 0.9, -0.6][i % 3]}deg"><div class="verdade" tabindex="-1"><s>${esc(semMarcas(m.mito))}</s><b>${en ? 'Actually' : 'Na verdade'}</b><p>${esc(semMarcas(m.verdade))}</p></div>
          <button type="button" class="mentira" data-r="rasgar"><span class="so-leitor">${en ? 'Myth: ' : 'Mito: '}</span><span class="metade a">${frase}</span><span class="metade b" aria-hidden="true">${frase}</span></button></div>`; }).join('')}</div>`);
  }

  // 9. E você: a rota da notícia até a sua casa
  if (tema.eHoje || tema.cadeia?.length || tema.chegaEmVoce?.texto) {
    const c = tema.chegaEmVoce || {};
    const efeito = c.texto ? [IMPACTO[c.tipo] || (en ? 'For you' : 'Para você'), semMarcas(c.texto)] : c.tipo === 'nenhum' ? [en ? 'It does not change your day' : 'Não muda o seu dia', en ? 'But it helps you understand the world.' : 'Mas ajuda a entender o mundo.'] : null;
    const vistos = [];
    slide('voce', en ? 'All the way to you' : 'Do mundo até você', 'folha', `
      ${h(en ? 'All the way to you' : 'Do mundo até você')}
      <ol class="rota">${(tema.cadeia || []).map((p, i) => { const [d] = des(p.passo, 1, { evitar: vistos }); vistos.push(d); return `<li style="--i:${i}">${recorte(d)}<p>${esc(semMarcas(p.passo))}</p></li>`; }).join('')}
        ${efeito ? `<li class="chegada" style="--i:${(tema.cadeia || []).length}">${recorte('house')}<p><strong>${esc(efeito[0])}</strong>${esc(efeito[1])}</p></li>` : ''}</ol>
      ${extra(en ? 'In the news now' : 'Nas notícias de agora', tema.eHoje ? paragrafos(tema.eHoje) : '')}`);
  }

  // 10. Teste
  if (tema.teste?.length) slide('teste', en ? 'Quick quiz' : 'Teste rápido', 'empurra', `${h(en ? 'Did it stick?' : 'Ficou na cabeça?')}${tema.teste.map((q, qi) => pergunta(q, qi, `${qi + 1} ${en ? 'of' : 'de'} ${tema.teste.length}`)).join('')}`);

  // 11. Fim: a figurinha
  const pontos = tema.pontos?.length ? tema.pontos : [tema.emUmaFrase, tema.historiaIdeia, tema.comoFuncionaIdeia].filter(Boolean);
  const ligacoes = (tema.ligacoes || []).filter((l) => l && typeof l === 'object' && l.data).map((l) => ({ ...l, ant: temasAnteriores.find((x) => x.data === l.data) })).filter((l) => l.ant);
  const seguidos = diasSeguidos(lidas);
  const nFontes = (tema.fontes || []).length;
  const jaTem = coladas().includes(tema.dataReferencia);
  const eu = { data: tema.dataReferencia, titulo: tema.titulo, imagem: tema.imagem?.url, caixa };
  slide('fim', en ? 'Lesson complete' : 'Aula concluída', 'cresce', `
    ${h(jaTem ? (en ? 'Lesson complete' : 'Aula concluída') : (en ? 'You won a sticker' : 'Você ganhou uma figurinha'))}
    <div class="premio${jaTem ? ' colada' : ''}" data-r-tema="${esc(tema.dataReferencia)}"><div class="vaga"><span>${numeroDe(tema.dataReferencia, temasAnteriores)}</span></div>${figurinha(eu, temasAnteriores, 'grande')}</div>
    <button type="button" class="tecla cheia" data-r="colar"${jaTem ? ' hidden' : ''}>${en ? 'Stick it in the album' : 'Colar no álbum'}</button>
    <a class="tecla cheia" href="#album"${jaTem ? '' : ' hidden'} data-r-album>${en ? 'Open the album' : 'Abrir o álbum'}</a>
    <p class="seguidos" data-seguidos>${seguidos > 1 ? (en ? `${seguidos} days in a row` : `${seguidos} dias seguidos`) : (en ? 'Come back tomorrow to start a streak' : 'Volte amanhã para começar uma sequência')}</p>
    ${pontos.length ? `<h3>${en ? 'Remember' : 'Para lembrar'}</h3><ul class="lembretes">${pontos.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    ${extra(t('Para pensar'), tema.paraPensar ? `<p>${esc(tema.paraPensar)}</p>` : '')}
    ${extra(en ? 'Related topics' : 'Temas ligados', ligacoes.map((l) => `<a class="ligacao" href="#tema/${esc(l.data)}"><strong>${esc(l.ant.titulo)}</strong><small>${esc(l.porque)}</small></a>`).join(''))}
    ${extra(en ? 'How we checked' : 'Como conferimos', seloDaAula(tema.revisao))}
    ${gaveta(en ? `The ${nFontes} sources` : `As ${nFontes} fontes`, `<ul class="fontes-aula">${(tema.fontes || []).map((f) => `<li><a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer"><strong>${esc(f.fonte)}</strong>${esc(f.titulo)}</a></li>`).join('')}</ul>`)}
    <a class="texto-corrido" href="#tema/${esc(tema.dataReferencia)}/texto">${en ? 'Read it all as text' : 'Ler tudo como texto'}</a>`);

  const { minutos } = tamanhoDaAula(tema);
  const total = slides.length + 1;
  const daCapa = des(`${tema.titulo} ${tema.pergunta} ${tema.emUmaFrase}`, 3);
  return `
    <div class="tela aula-cartoes" data-aula="${esc(tema.dataReferencia)}" data-total="${total}">
      <div class="aula-barra">
        <button type="button" class="aula-sair" data-voltar aria-label="${en ? 'Close the lesson' : 'Fechar a aula'}"><span class="icone i-fechar" aria-hidden="true"></span></button>
        <div class="progresso-aula" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i${i ? '' : ' class="feito"'}></i>`).join('')}</div>
        ${botaoOuvir('aula', { pequeno: true })}
      </div>
      <div class="trilho-aula">
        <section class="cartao-aula s-capa atual" data-cartao="0" data-entra="folha">
          <div class="capa-arte">${foto(fotos[0], 'da-capa', 7)}${daCapa.map((d, i) => recorte(d, `solto s${i}`, `--i:${i + 2}`)).join('')}</div>
          <p class="capa-caderno">${esc(nomeCaixa(caixa))}, ${esc(dataCurta(tema.dataReferencia))}${tema.sugeridoPorVoce ? (en ? ', your pick' : ', pedido seu') : ''}</p>
          <h1>${esc(tema.titulo)}</h1>
          <p class="capa-pergunta">${esc(tema.pergunta)}</p>
          <button type="button" class="tecla cheia" data-aula-ir="1">${en ? `Start, ${minutos} min` : `Começar, ${minutos} min`}</button>
          <p class="capa-credito">${tema.imagem ? `<a href="${esc(tema.imagem.link)}" target="_blank" rel="noopener noreferrer">${en ? 'Image' : 'Imagem'}: ${esc(tema.imagem.credito)}</a>` : ''}<a href="#tema/${esc(tema.dataReferencia)}/texto">${en ? 'Read as text' : 'Ler como texto'}</a></p>
        </section>
        ${slides.map((s, i) => `<section class="cartao-aula s-${s.tipo}" data-cartao="${i + 1}" data-entra="${s.entra}" aria-label="${esc(s.titulo)}">${s.corpo}</section>`).join('')}
      </div>
      <div class="aula-nav">
        <button class="tecla vazada" type="button" data-aula-ir="-1" aria-label="${en ? 'Previous' : 'Anterior'}"><span class="icone i-voltar" aria-hidden="true"></span></button>
        <button class="tecla" type="button" data-aula-ir="1">${en ? 'Continue' : 'Continuar'}</button>
      </div>
    </div>`;
}

// ---------- Os toques ----------

function trocar(slide, i) {
  slide.querySelectorAll('.troca').forEach((x) => { x.hidden = Number(x.dataset.rI) !== i; });
  slide.querySelectorAll('[data-r="trocar"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i)));
}

const TOQUES = {
  virar(b) { b.setAttribute('aria-expanded', String(b.classList.toggle('virada'))); som('carta'); },
  passar(b) {
    const slide = b.closest('.cartao-aula');
    const monte = slide.querySelector('.baralho');
    const cartas = [...monte.children];
    const primeira = cartas.find((c) => c.style.getPropertyValue('--k') === '0');
    if (monte.classList.contains('passando')) return;
    monte.classList.add('passando');
    primeira.classList.add('sai');
    som('carta');
    setTimeout(() => {
      primeira.classList.remove('sai', 'virada');
      primeira.setAttribute('aria-expanded', 'false');
      cartas.forEach((c) => {
        const k = (Number(c.style.getPropertyValue('--k')) - 1 + cartas.length) % cartas.length;
        c.style.setProperty('--k', String(k));
        c.toggleAttribute('aria-hidden', k > 0); if (k) c.setAttribute('aria-hidden', 'true');
        c.tabIndex = k ? -1 : 0;
      });
      monte.dataset.rN = String((Number(monte.dataset.rN) + 1) % cartas.length);
      slide.querySelector('[data-r-conta]').textContent = `${Number(monte.dataset.rN) + 1} ${emIngles() ? 'of' : 'de'} ${cartas.length}`;
      monte.classList.remove('passando');
    }, menosMovimento() ? 0 : 260);
  },
  trocar(b) { som(b.closest('.s-numeros') ? 'ficha' : 'pagina'); trocar(b.closest('.cartao-aula'), Number(b.dataset.i)); },
  rasgar(b) { const m = b.closest('.papel-mito'); if (m.classList.contains('rasgado')) return; m.classList.add('rasgado'); m.querySelector('.verdade').focus({ preventScroll: true }); b.disabled = true; som('rasgo'); },
  colar(b) {
    const premio = b.closest('.cartao-aula').querySelector('.premio');
    colar(premio.dataset.rTema);
    premio.classList.add('colada', 'agora');
    setTimeout(() => som('cola'), menosMovimento() ? 0 : 330);
    b.hidden = true;
    const album = b.parentElement.querySelector('[data-r-album]');
    album.hidden = false;
    album.focus({ preventScroll: true });
  },
};
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-r]'); if (b) TOQUES[b.dataset.r]?.(b); });
document.addEventListener('input', (e) => {
  if (!e.target.matches?.('[data-r-tempo]')) return;
  const slide = e.target.closest('.cartao-aula');
  const i = Number(e.target.value);
  trocar(slide, i);
  e.target.setAttribute('aria-valuetext', slide.querySelector(`.troca[data-r-i="${i}"] .ano-grande`)?.textContent || '');
  som('tique');
});
// O brilho da figurinha acompanha o dedo
document.addEventListener('pointermove', (e) => {
  const f = e.target.closest?.('.figurinha.grande');
  if (!f) return;
  const r = f.getBoundingClientRect();
  f.style.setProperty('--px', ((e.clientX - r.left) / r.width).toFixed(2));
  f.style.setProperty('--py', ((e.clientY - r.top) / r.height).toFixed(2));
}, { passive: true });

/** Bate o carimbo na resposta. */
export function carimbar(quiz, acertou) {
  const c = document.createElement('span');
  c.className = `batida ${acertou ? 'sim' : 'nao'}`;
  c.textContent = emIngles() ? (acertou ? 'Correct' : 'Not quite') : (acertou ? 'Certo' : 'Quase');
  (quiz.querySelector('.quiz-explicacao') || quiz).prepend(c);
  som(acertou ? 'carimbo' : 'amassa');
  if (acertou) setTimeout(() => som('moeda'), 170);
}
