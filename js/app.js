// =============================================================
// app.js — O "maestro" do Onda.
//
//   - carrega os dados (notícias do dia + análise do destaque);
//   - descobre a tela pelo endereço (#hoje, #analise, #explorar/regiao/europa…);
//   - abre e fecha a "folha" da notícia (com animação e gesto de arrastar);
//   - reage aos toques (abas, busca, filtros, modo noite/dia);
//   - registra o service worker (app funciona sem internet).
// =============================================================

import * as telas from './telas.js';
import * as meus from './meus.js';
import * as nuvem from './nuvem.js';
import * as google from './google.js';
import * as dropbox from './dropbox.js';
import { gerarPrompt } from './prompt.js';
import * as avisos from './avisos.js';
import * as config from './config.js';
import { abrirCompartilhar } from './compartilhar.js';
import { abrirPergunte, temChaveGroq, salvarChaveGroq, apagarChaveGroq } from './pergunte.js';
import * as cofre from './cofre.js';
import { dataCurta, semAcento } from './util.js';
import { som, aquecer, contar, calarQuando } from './ondas.js';
import { telaAula, telaAlbum, carimbar, coladas, coladasAqui } from './aula.js';
import { carregarIndicadores, EXPLICACOES, explicacoesNoIdioma } from './indicadores.js';
import { t, emIngles, REGIOES_EN, TEMAS_EN } from './textos.js';

// ---------- Estado: o que está acontecendo agora ----------
const estado = {
  dados: null,        // data/app/hoje.json
  analise: null,      // data/app/analise.json
  tema: null,         // data/app/tema.json (tema do dia)
  areas: {},          // abas do jornal já baixadas (data/app/area-<id>.json)
  temas: null,        // data/app/temas.json (índice dos temas anteriores)
  edicoes: null,      // data/app/edicoes.json (índice das edições anteriores)
  arquivos: {},       // edições e temas antigos já baixados (para não baixar de novo)
  edicaoAberta: null, // edição antiga que está na tela (para abrir as notícias dela)
  cal: { mes: null, dia: null }, // mês e dia escolhidos no calendário do histórico
  escolhaIndicador: {}, // período do gráfico e data de comparação de cada indicador
  explorar: { modo: 'regioes', busca: '', limite: 30 },
  gaveta: { chave: '', sub: '', limite: 30 },
};

const conteudo = document.getElementById('conteudo');
const folha = document.getElementById('folha');
const folhaCorpo = document.getElementById('folha-corpo');
const folhaRotulo = document.getElementById('folha-rotulo');
const veu = document.getElementById('veu');
const telaLarga = matchMedia('(min-width: 900px)');

// ---------- Dados ----------

async function lerJson(caminho) {
  const resposta = await fetch(caminho, { cache: 'no-cache' });
  if (!resposta.ok) throw new Error(`${caminho}: o servidor respondeu ${resposta.status}`);
  // Com cadeado, o arquivo vem trancado: o aparelho destranca com a chave guardada
  const bytes = await cofre.abrir(await resposta.arrayBuffer());
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** No idioma inglês, tenta a versão traduzida pelo robô; se não houver, usa a em português. */
async function noIdioma(base) {
  if (emIngles()) {
    const en = await lerJson(`data/app/${base}-en.json`).catch(() => null);
    if (en) return en;
  }
  return lerJson(`data/app/${base}.json`).catch(() => null);
}

async function carregar() {
  const opcional = (c) => lerJson(c).catch(() => null); // sem esses, o app funciona mesmo assim
  const [dados, analise, tema, temas, edicoes, fontes, relatorio, capas, destaqueCaderno, historias, desafio] = await Promise.all([
    lerJson('data/app/hoje.json'),
    noIdioma('analise'),
    noIdioma('tema'),
    opcional('data/app/temas.json'),
    opcional('data/app/edicoes.json'),
    opcional('data/fontes.json'),
    opcional('data/relatorio-coleta.json'),
    opcional('data/app/capas.json'), // manchetes de cada caderno (primeira página)
    opcional('data/app/destaque-caderno.json'), // destaque do dia (caderno do rodízio)
    opcional('data/app/historias.json'), // histórias que continuam (capítulos ligados entre os dias)
    opcional('data/app/desafio.json'), // desafio do dia (3 perguntas e a aposta da semana)
  ]);
  // Domínio de cada fonte (para mostrar o logotipo dela no Explorar)
  dados.dominios = {};
  for (const f of fontes?.fontes || []) {
    const partes = new URL(f.feed).hostname.split('.');
    if (partes.length > 2 && ['www', 'rss', 'feeds', 'feed', 'moxie', 'english', 'en'].includes(partes[0])) partes.shift();
    dados.dominios[f.nome] = partes.join('.');
  }
  Object.assign(estado, { fontes: fontes?.fontes || [], dados, analise, tema, temas, edicoes, relatorio, capas, destaqueCaderno, historias, desafio, areas: {} }); // as abas do jornal baixam de novo quando abrir
}

/** Trocou o idioma: busca de novo a análise e o tema na língua escolhida. */
async function recarregarConteudo() {
  const [analise, tema] = await Promise.all([noIdioma('analise'), noIdioma('tema')]);
  Object.assign(estado, { analise, tema, arquivos: {} });
}

/**
 * Lê o arquivo de um dia antigo. No site publicado ele vem compactado
 * (.json.gz, de 4 a 11 vezes menor) e o navegador descompacta aqui;
 * se não houver a versão compactada (ex.: testando no computador),
 * lê o .json normal.
 */
async function lerDia(caminho) {
  try {
    const r = await fetch(`${caminho}.gz`, { cache: 'no-cache' });
    if (r.ok && 'DecompressionStream' in window) {
      const bytes = await cofre.abrir(await r.arrayBuffer());
      try {
        const texto = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
        return JSON.parse(texto);
      } catch {
        return JSON.parse(new TextDecoder().decode(bytes)); // o servidor já entregou descompactado
      }
    }
  } catch (erro) { if (erro instanceof cofre.PrecisaSenha) throw erro; /* sem a versão compactada: tenta a normal */ }
  return lerJson(caminho);
}

/** Arquivo do dia: guarda todas as versões (vale a última); no site, só a última. */
const ultimaVersao = (doDia) => (doDia?.versoes ? doDia.versoes[doDia.versoes.length - 1] : doDia);

/** Baixa (uma vez só) a edição ou o tema de um dia antigo. */
async function arquivoDoDia(pasta, data) {
  const chave = `${pasta}/${data}/${emIngles() ? 'en' : 'pt'}`;
  if (!estado.arquivos[chave]) {
    const traduzido = emIngles() ? await lerDia(`data/${pasta}-en/${data}.json`).catch(() => null) : null;
    if (traduzido) {
      // A tradução não guarda o mapa (para não duplicar): pega o do português.
      const temMapa = pasta === 'analises' ? traduzido.destaque?.holograma : traduzido.holograma;
      if (!temMapa) {
        const pt = ultimaVersao(await lerDia(`data/${pasta}/${data}.json`).catch(() => null));
        const mapa = pasta === 'analises' ? pt?.destaque?.holograma : pt?.holograma;
        if (mapa && pasta === 'analises') traduzido.destaque = { ...traduzido.destaque, holograma: mapa };
        else if (mapa) traduzido.holograma = mapa;
      }
      estado.arquivos[chave] = traduzido;
    } else {
      estado.arquivos[chave] = ultimaVersao(await lerDia(`data/${pasta}/${data}.json`));
    }
  }
  return estado.arquivos[chave];
}

// ---------- Rotas (o que vem depois do # no endereço) ----------

function rotaAtual() {
  const partes = decodeURI(location.hash.replace(/^#/, '')).split('/').filter(Boolean);
  return { tela: partes[0] || 'hoje', partes };
}

/** Qual aba do rodapé fica acesa para cada tela */
function abaDaTela(tela) {
  if (['analise', 'edicoes', 'edicao', 'indicadores'].includes(tela)) return 'hoje';
  if (tela === 'robo') return 'meu';
  if (tela === 'tema' || tela === 'album') return 'temas';
  if (['area', 'destaque', 'explorar'].includes(tela)) return 'hoje';
  if (tela === 'analise-minha' || tela === 'semana') return 'meu';
  return ['hoje', 'temas', 'explorar', 'meu'].includes(tela) ? tela : 'hoje';
}

function htmlDaRota({ tela, partes }) {
  const { dados, analise } = estado;
  switch (tela) {
    case 'analise': return telas.telaAnalise(analise, dados, { ...(analise?.destaque ? botoesDoDestaque(analise.destaque.fatoId) : {}), historia: faixaDaHistoria(analise?.dataReferencia), passos: passosDoDia() });
    case 'area': return telaDaArea(partes[1]);
    case 'temas': return telas.telaTemas(estado.tema, estado.temas, htmlFila(), opcoesTemas());
    case 'edicoes': return telas.telaEdicoes(htmlHistorico());
    // Telas de dias antigos: baixam o arquivo do dia e depois se desenham.
    case 'edicao': return carregarDepois('analises', partes[1], (ed) => { estado.edicaoAberta = ed; return telas.telaAnalise(ed, dados, { comOutros: true, ...botoesDoDestaque(ed.destaque.fatoId), historia: faixaDaHistoria(ed.dataReferencia) }); });
    case 'tema': {
      // #tema/DATA = aula em cartões; #tema/DATA/texto = tudo numa página só
      const anteriores = estado.temas?.temas || [];
      const montar = (t) => ((estado.temaAberto = t), partes[2] === 'texto' ? telas.telaTema(t, anteriores) : telaAula(t, anteriores, { lidas: lerLidas() }));
      if (estado.tema?.dataReferencia === partes[1]) return montar(estado.tema);
      return carregarDepois('temas', partes[1], montar);
    }
    case 'album': return telaAlbum(estado.temas?.temas || []);
    case 'meu': return htmlMeu();
    case 'indicadores': {
      if (!partes[1]) return telas.telaIndicadores(estado.indicadores, estado.grupoInd);
      const ind = estado.indicadores?.indicadores.find((i) => i.id === partes[1]);
      if (!estado.indicadores) return '<p class="carregando">…</p>';
      return telas.telaIndicador(ind, explicacoesNoIdioma(emIngles())[partes[1]], noticiasDoIndicador(partes[1]), estado.escolhaIndicador[partes[1]] || {});
    }
    case 'semana': return telas.telaSemana({ dataHoje: hojeData(), edicoes: estado.edicoes?.edicoes, temas: estado.temas?.temas, meus: meus.todos(), indicadores: estado.indicadores });
    case 'config': {
      atualizarSituacaoAvisos();
      return telas.telaConfig(config.ler(), { conectado: nuvem.conectado(), roboLigado: Boolean(estado.tema?.filaConectada), saudeHtml: telas.secaoSaude(calcularSaude()), avisosHtml: telas.secaoAvisos(estado.avisoSituacao, nuvem.conectado()), meuJornalHtml: telas.grupoMeuJornal(lerLocal(GOSTOS, []), lerLocal(CIDADE, '')), trancarHtml: cofre.temChave() ? telas.grupoTrancar() : '', pergunteHtml: telas.grupoPergunte(temChaveGroq()) });
    }
    case 'analise-minha': return telas.telaMinhaAnalise(meus.pegar(partes[1]), dados);
    case 'explorar': {
      if (partes.length >= 3) {
        const chave = `${partes[1]}/${partes[2]}`;
        if (estado.gaveta.chave !== chave) estado.gaveta = { chave, sub: '', limite: 30 };
        return telas.telaGaveta(dados, partes[1], partes[2], estado.gaveta.sub, estado.gaveta.limite);
      }
      return telas.telaExplorar(dados, estado.explorar.modo, estado.explorar.busca, historicoParaBusca());
    }
    case 'destaque': return telas.telaDestaqueCaderno(estado.destaqueCaderno, dados, passosDoDia());
    case 'sobre': return telas.telaSobre(estado.fontes);
    case 'globo': {
      setTimeout(iniciarGlobo, 0); // o desenho entra depois que a tela aparece
      return telas.telaGlobo(telas.pontosDoGlobo(estado.edicoes?.edicoes, dados.dataReferencia));
    }
    case 'desafio': {
      const ver = estado.desafioVer ?? null;
      return telas.telaDesafio(estado.desafio, progressoDesafio(), { verExplicacao: ver });
    }
    case 'historia': {
      const h = (estado.historias?.historias || []).find((x) => x.id === partes[1]);
      if (!h) return telas.telaErro('Não achei essa história.');
      const html = telas.telaHistoria(h, { desde: novosDesde(h), seguindo: meus.seguindo().includes(h.id) });
      const vistas = lerLocal(HIST_VISTAS, {}); vistas[h.id] = h.atualizado; gravarLocal(HIST_VISTAS, vistas); // da próxima vez, só o que vier depois é "novo"
      return html;
    }
    case 'robo': {
      // Boletim do robô: baixado só quando você abre (arquivo pequeno, ramo "dados")
      const chave = location.hash;
      lerJson('data/app/boletim.json')
        .then((b) => { if (location.hash === chave) conteudo.innerHTML = telas.telaBoletim(b); })
        .catch(() => { if (location.hash === chave) conteudo.innerHTML = telas.telaBoletim(null); });
      return '<p class="carregando">Carregando…</p>';
    }
    default: setTimeout(() => { preencherTempo(); iniciarGlobo(); }, 0); return telas.telaPrimeiraPagina(analise, dados, { capas: estado.capas, historiasHtml: telas.secaoHistorias(historiasEmAndamento()), desafioHtml: telas.secaoDesafio(estado.desafio, progressoDesafio()), globo: telas.pontosDoGlobo(estado.edicoes?.edicoes, dados.dataReferencia), gostos: lerLocal(GOSTOS, []), chegaHtml: telas.secaoChegaEmVoce(itensChegaEmVoce(), lerLocal(CIDADE, '')), destaqueCaderno: estado.destaqueCaderno, tema: estado.tema, indicadores: estado.indicadores, temas: estado.temas, aviso: mensagemDeAtraso(), passos: passosDoDia() });
  }
}

/** O caderno de Geopolítica: o Hoje de sempre (destaque, análise, também importa, tema). */
function cadernoGeopolitica() {
  // Sexta, sábado e domingo: atalho para "Sua semana no Onda"
  const diaSemana = new Date(`${hojeData()}T12:00:00-03:00`).getUTCDay();
  const semana = [5, 6, 0].includes(diaSemana) ? telas.atalhoSemana() : '';
  return telas.telaHoje(estado.analise, estado.dados, telas.resumoIndicadores(estado.indicadores), semana);
}

/** Acha um fato nas notícias de hoje (geopolítica), nas manchetes dos cadernos ou nas abas já abertas. */
function acharFato(id) {
  return estado.dados.fatos.find((f) => f.id === id)
    || Object.values(estado.capas?.cadernos || {}).flat().find((f) => f.id === id)
    || Object.values(estado.areas).flatMap((a) => a?.fatos || []).find((f) => f.id === id);
}

/** Aba do jornal: baixa o arquivo da área só na primeira vez que abre (o app fica leve). */
function telaDaArea(area) {
  if (area === 'geopolitica') return cadernoGeopolitica();
  if (!telas.AREAS_JORNAL.includes(area)) { location.hash = '#hoje'; return ''; }
  const extra = { indicadoresHtml: area === 'economia' ? telas.resumoIndicadores(estado.indicadores) : '' };
  if (estado.areas[area]) return telas.telaArea(area, estado.areas[area], estado.dados, extra);
  const chave = location.hash;
  lerJson(`data/app/area-${area}.json`)
    .then((d) => { estado.areas[area] = d; if (location.hash === chave) conteudo.innerHTML = telas.telaArea(area, d, estado.dados, extra); })
    // Caderno novo, que a coleta ainda não preencheu: mostra o aviso de "ainda sem notícias"
    .catch(() => { if (location.hash === chave) conteudo.innerHTML = telas.telaArea(area, { fatos: [], totalNoticias: 0, totalFontes: 0, geradoEm: estado.dados.geradoEm }, estado.dados, extra); });
  return telas.telaArea(area, null, estado.dados);
}

/** Mostra "carregando" e, quando o arquivo do dia chegar, desenha a tela. */
function carregarDepois(pasta, data, montar) {
  const chave = location.hash;
  arquivoDoDia(pasta, data)
    .then((arq) => { if (location.hash === chave) { conteudo.innerHTML = montar(arq); iniciarAula(); } })
    .catch(() => { if (location.hash === chave) conteudo.innerHTML = telas.telaErro('Não achei esse dia. Confira a conexão.'); });
  return '<p class="carregando">Carregando…</p>';
}

// ---------- A leitura de hoje: destaque, geopolítica, aula e desafio ----------
const LIDO_HOJE = 'onda-lido-hoje'; // { data, ids }: só do dia (o do outro aparelho vem de meus.js)
const lidoHoje = () => { const l = lerLocal(LIDO_HOJE, null); const data = estado.dados?.dataReferencia; return [...new Set([...(l?.data === data ? l.ids : []), ...meus.leiturasDe(data)])]; };

function passosDoDia() {
  const en = emIngles();
  const lidos = lidoHoje();
  const { analise, destaqueCaderno: dc, tema, desafio, dados } = estado;
  const passos = [];
  if (dc?.status === 'ok') passos.push({ id: 'destaque', nome: en ? 'Story' : 'Destaque', titulo: dc.titulo, href: '#destaque', icone: 'noticia', cor: 'var(--p-azul)' });
  if (analise?.destaque) passos.push({ id: 'geo', nome: en ? 'Geopolitics' : 'Geopolítica', titulo: analise.destaque.titulo, href: '#analise', icone: 'mapa', cor: 'var(--p-coral)' });
  if (tema?.status === 'ok') passos.push({ id: 'aula', nome: en ? 'Lesson' : 'Aula', titulo: tema.titulo, href: `#tema/${tema.dataReferencia}`, icone: 'livro', cor: 'var(--p-verde)', feito: lerLidas().includes(dados.dataReferencia) });
  if (desafio?.perguntas?.length && desafio.dataReferencia === dados.dataReferencia) passos.push({ id: 'desafio', nome: en ? 'Challenge' : 'Desafio', titulo: en ? 'Test what you learned' : 'Teste o que você aprendeu', href: '#desafio', icone: 'controle', cor: 'var(--p-lilas)', feito: (progressoDesafio().hoje?.respostas?.length || 0) >= desafio.perguntas.length });
  return passos.map((p) => ({ ...p, feito: p.feito ?? lidos.includes(p.id) }));
}

/** As folhas da notícia: mostra uma por vez e lembra onde a pessoa parou. */
let paginaAberta = { rota: '', n: 0, vistas: new Set() };
let reverFim = null;
function abrirPag(n) {
  const pags = [...conteudo.querySelectorAll('.pag')];
  if (!pags[n]) return;
  paginaAberta.n = n; paginaAberta.vistas.add(n);
  pags.forEach((p, i) => { p.hidden = i !== n; });
  conteudo.querySelector('.pagina-destaque').classList.toggle('meio', n < pags.length - 1); // fontes e "continue" ficam no fim
  conteudo.querySelectorAll('.pags button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === n)); b.classList.toggle('vista', paginaAberta.vistas.has(i)); });
}
function prepararFolhas() {
  if (paginaAberta.rota !== location.hash) paginaAberta = { rota: location.hash, n: 0, vistas: new Set() };
  if (conteudo.querySelector('.pags')) abrirPag(paginaAberta.n);
}

/** Chegou ao fim da página, tendo aberto todas as folhas? Conta como lida. */
let olheiro = null;
function observarLeitura() {
  olheiro?.disconnect(); reverFim = null;
  prepararFolhas();
  const fim = conteudo.querySelector('[data-lido]');
  if (!fim || !('IntersectionObserver' in window)) return;
  // Pular direto para o fim não é ler: precisa ter ficado pelo menos 20 segundos na página
  const aberta = Date.now();
  let espera = 0;
  const olho = olheiro = new IntersectionObserver((vistos) => {
    clearTimeout(espera);
    if (vistos.at(-1).isIntersecting) espera = setTimeout(marcar, Math.max(0, 20000 - (Date.now() - aberta)));
  });
  const marcar = () => {
    if (!fim.isConnected) return; // já saiu da página
    if (paginaAberta.vistas.size < conteudo.querySelectorAll('.pag').length) return; // ainda há folha fechada
    olho.disconnect();
    gravarLocal(LIDO_HOJE, { data: estado.dados.dataReferencia, ids: [...new Set([...lidoHoje(), fim.dataset.lido])] });
    meus.marcarFeito('leitura', estado.dados.dataReferencia, { parte: fim.dataset.lido });
  };
  olheiro.observe(fim);
  reverFim = () => { olho.unobserve(fim); olho.observe(fim); };
}

// "Voltar" devolve a pessoa ao ponto em que estava. Cada parada do histórico ganha um número
// (history.state.tela), e a posição da rolagem fica guardada nele.
history.scrollRestoration = 'manual';
const posicoes = new Map();
let paradaAtual = ''; let enderecoDesenhado = null;
function qualParada() {
  if (history.state?.tela) return history.state.tela;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  history.replaceState({ ...history.state, tela: id }, '');
  return id;
}
window.addEventListener('scroll', () => { if (location.hash === enderecoDesenhado) posicoes.set(paradaAtual, window.scrollY); }, { passive: true });

/** Desenha a tela do endereço atual, com transição suave. */
function desenhar({ animar = true } = {}) {
  if (!estado.dados) return;
  const rota = rotaAtual();
  const aba = abaDaTela(rota.tela);
  document.querySelectorAll('.abas a').forEach((a) => a.setAttribute('aria-current', a.dataset.aba === aba ? 'page' : 'false'));
  // Abriu Temas ou Meu Onda? Busca na nuvem o que mudou (ex.: o robô tirou um tema da fila).
  if (['temas', 'meu'].includes(rota.tela) && nuvem.conectado()) meus.sincronizar();

  const parada = qualParada();
  const trocar = () => {
    const altura = posicoes.get(parada) || 0;
    enderecoDesenhado = null;
    conteudo.innerHTML = htmlDaRota(rota);
    tempoGuardado(); // já com a altura certa, para o "voltar" cair no lugar
    iniciarAula();
    observarLeitura();
    // No painel de indicadores, rola até o indicador tocado no Hoje
    const foco = rota.tela === 'indicadores' && rota.partes[1] && document.getElementById(`ind-${rota.partes[1]}`);
    if (foco && !altura) foco.scrollIntoView(); else window.scrollTo(0, altura);
    paradaAtual = parada; enderecoDesenhado = location.hash;
  };
  if (animar) setTimeout(() => contar(conteudo), 60);
  // "View Transitions": o navegador anima a troca entre a tela velha e a nova.
  if (animar && document.startViewTransition && !config.menosMovimento() && !document.hidden) {
    const transicao = document.startViewTransition(trocar);
    transicao.ready.catch(() => {}); // se a animação for pulada (app em segundo plano), tudo bem
  } else {
    trocar();
  }
}

// ---------- Folha da notícia ----------

let folhaAberta = false;
let antesDaFolha = null; // para onde o foco volta quando a folha fecha
const focarFolha = () => { conteudo.inert = true; document.querySelector('.topo').inert = true; document.querySelector('.abas').inert = true; folha.querySelector('[data-fechar-folha]').focus({ preventScroll: true }); };
const soltarFoco = () => { conteudo.inert = false; document.querySelector('.topo').inert = false; document.querySelector('.abas').inert = false; antesDaFolha?.focus?.({ preventScroll: true }); antesDaFolha = null; };

function contextoDoFato(id) {
  // Se o fato está no "Também importa", mostramos o título traduzido e o porquê.
  const item = estado.analise?.tambemImporta?.find((t) => t.fatoId === id);
  return item ? { tituloPt: item.tituloPt, porQueImporta: item.porQueImporta } : {};
}

function abrirFolha(id) {
  const fato = acharFato(id);
  // Se o fato não está mais nas últimas 24 h, procura nas edições guardadas.
  const guardado = !fato && [estado.edicaoAberta, estado.analise]
    .flatMap((e) => e?.tambemImporta || [])
    .find((t) => t.fatoId === id && t.materias);
  if (!fato && !guardado) return;
  folhaRotulo.textContent = 'Notícia';
  folhaCorpo.innerHTML = fato
    ? telas.folhaFato(fato, estado.dados, { ...contextoDoFato(id), botao: botaoPara(id) })
    : telas.folhaArquivo(guardado, estado.dados, botaoPara(id));
  folha.dataset.fato = id;
  folhaCorpo.scrollTop = 0;
  folha.hidden = false;
  veu.hidden = false;
  document.body.classList.add('travado');
  requestAnimationFrame(() => requestAnimationFrame(() => { // espera um quadro para a animação acontecer
    folha.classList.add('aberta');
    veu.classList.add('aberto');
  }));
  if (!folhaAberta) { antesDaFolha = document.activeElement; focarFolha(); }
  if (!folhaAberta) history.pushState({ folha: id, tela: paradaAtual }, '', location.href); // "voltar" fecha a folha
  folhaAberta = true;
}

function fecharFolha({ veioDoVoltar = false } = {}) {
  if (!folhaAberta) return;
  folhaAberta = false;
  folha.style.transform = '';
  folha.classList.remove('aberta', 'arrastando');
  veu.classList.remove('aberto');
  document.body.classList.remove('travado');
  soltarFoco();
  setTimeout(() => { if (!folhaAberta) { folha.hidden = true; veu.hidden = true; } }, 380);
  if (!veioDoVoltar && history.state?.folha) history.back();
}

// Arrastar a folha para baixo para fechar (celular)
(() => {
  let inicioY = null;
  let deslocamento = 0;
  folha.addEventListener('pointerdown', (e) => {
    if (telaLarga.matches || !e.target.closest('[data-arrastar]') || e.target.closest('button')) return;
    inicioY = e.clientY;
    deslocamento = 0;
    folha.classList.add('arrastando');
    folha.setPointerCapture(e.pointerId);
  });
  folha.addEventListener('pointermove', (e) => {
    if (inicioY === null) return;
    deslocamento = Math.max(0, e.clientY - inicioY);
    folha.style.transform = `translateY(${deslocamento}px)`;
  });
  const soltar = () => {
    if (inicioY === null) return;
    inicioY = null;
    folha.classList.remove('arrastando');
    if (deslocamento > 110) fecharFolha();
    else folha.style.transform = '';
  };
  folha.addEventListener('pointerup', soltar);
  folha.addEventListener('pointercancel', soltar);
})();

// ---------- Acompanhar e Meu Onda ----------

/** Aviso rápido no rodapé da tela ("Acompanhando!", "Prompt copiado"...). */
function aviso(texto) {
  document.querySelector('.aviso-flutuante')?.remove();
  const el = document.createElement('div');
  el.className = 'aviso-flutuante';
  el.textContent = texto;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

// ---------- Histórias que continuam (coletor/historias.mjs) ----------
const HIST_VISTAS = 'onda-historias-vistas';     // { id: data do último capítulo que você viu }
const HIST_SEGUINDO = 'onda-historias-seguindo'; // [ids]
const lerLocal = (chave, padrao) => { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } };
const gravarLocal = (chave, valor) => { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* modo privado */ } };

/** O dia da sua visita anterior (para marcar o que é "novo desde a última vez"). */
const visitaAnterior = (() => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const v = lerLocal('onda-visitas', null);
  if (v?.data === hoje) return v.anterior || null;
  gravarLocal('onda-visitas', { data: hoje, anterior: v?.data || null });
  return v?.data || null;
})();

/** A partir de que dia os capítulos de uma história contam como novos para você. */
function novosDesde(h) {
  const visto = lerLocal(HIST_VISTAS, {})[h.id];
  const datas = [visto, visitaAnterior].filter(Boolean).sort();
  return datas.at(-1) || null; // sem visita anterior: nada é "novo"
}

/** As histórias com 2+ capítulos ativas nos últimos 10 dias; as que você segue primeiro. */
function historiasEmAndamento() {
  const hoje = estado.dados?.dataReferencia;
  const seguindo = meus.seguindo();
  return (estado.historias?.historias || [])
    .filter((h) => h.capitulos.length >= 2 && hoje && (Date.parse(hoje) - Date.parse(h.atualizado)) / 864e5 <= 10)
    .map((h) => ({ ...h, desde: novosDesde(h), seguindo: seguindo.includes(h.id) }))
    .sort((a, b) => b.seguindo - a.seguindo || b.atualizado.localeCompare(a.atualizado))
    .slice(0, 6);
}

/** A faixa "Capítulo N de ..." no destaque do dia (só se a história tiver 2+ capítulos). */
function faixaDaHistoria(data) {
  const h = (estado.historias?.historias || []).find((x) => x.capitulos.length >= 2 && x.capitulos.some((c) => c.data === data));
  return h ? telas.faixaHistoria(h, data) : '';
}

// ---------- Desafio do dia (coletor/desafio.mjs) ----------
// Progresso no aparelho: { dias: { 'AAAA-MM-DD': { respostas: [i, ...], acertos } }, apostas: { id: 'sim' | 'nao' } }
const DESAFIO = 'onda-desafio';
// Dias jogados e votos nas apostas ficam no arquivo da nuvem (meus.js): iguais em todos os aparelhos.
// A chave DESAFIO é da versão antiga (só no aparelho), importada uma vez abaixo.
const lerDesafioLocal = () => ({ dias: meus.desafioDias(), apostas: meus.apostasVotos() });

// Versão anterior guardava "seguindo" e o desafio só no aparelho: traz para o arquivo sincronizado (uma vez)
try {
  const antigas = { historias: lerLocal(HIST_SEGUINDO, []), desafio: lerLocal(DESAFIO, {}) };
  if (antigas.historias.length || Object.keys(antigas.desafio).length) {
    meus.importarAntigos(antigas);
    localStorage.removeItem(HIST_SEGUINDO); localStorage.removeItem(DESAFIO);
  }
} catch { /* sem armazenamento */ }

/** Sequência, nível, conquistas: tudo calculado do que está guardado no aparelho. */
function progressoDesafio() {
  const local = lerDesafioLocal();
  const data = estado.dados?.dataReferencia;
  const dias = Object.keys(local.dias).filter((d) => local.dias[d].respostas?.length).sort();
  const diaAntes = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
  // Sequência atual: termina hoje ou ontem (ainda dá tempo de jogar hoje)
  let sequencia = 0;
  let cursor = local.dias[data]?.respostas?.length ? data : diaAntes(data);
  while (local.dias[cursor]?.respostas?.length) { sequencia++; cursor = diaAntes(cursor); }
  let melhorSequencia = 0; let corrida = 0; let anterior = null;
  for (const d of dias) { corrida = anterior && diaAntes(d) === anterior ? corrida + 1 : 1; melhorSequencia = Math.max(melhorSequencia, corrida); anterior = d; }
  const acertos = dias.reduce((s, d) => s + (local.dias[d].acertos || 0), 0);
  const perfeitos = dias.filter((d) => local.dias[d].perfeito).length;
  const apostasCertas = (estado.desafio?.apostas || []).filter((a) => a.resultado && a.resultado !== 'incerto' && local.apostas[a.id] === a.resultado).length;
  const semana = [];
  for (let d = data, i = 0; i < 7; i++, d = diaAntes(d)) semana.unshift({ data: d, jogou: Boolean(local.dias[d]?.respostas?.length), acertos: local.dias[d]?.acertos || 0, perfeito: Boolean(local.dias[d]?.perfeito) });
  return { data, semana, hoje: local.dias[data] || null, dias: dias.length, sequencia, melhorSequencia, acertos, perfeitos, apostasCertas, apostas: local.apostas, nivel: telas.nivelDesafio(acertos) };
}

function responderDesafio(i) {
  const d = estado.desafio; const data = estado.dados.dataReferencia;
  if (!d?.perguntas?.length || d.dataReferencia !== data) return;
  const local = lerDesafioLocal();
  const hoje = local.dias[data] || { respostas: [], acertos: 0 };
  const n = hoje.respostas.length;
  if (n >= d.perguntas.length) return;
  hoje.respostas.push(i);
  if (i === d.perguntas[n].certa) hoje.acertos++;
  if (hoje.respostas.length === d.perguntas.length && hoje.acertos === d.perguntas.length) hoje.perfeito = true;
  meus.gravarDesafioDia(data, hoje);
  // Mostra o carimbo e a explicação ali mesmo, no Início ou na tela do desafio
  const noInicio = conteudo.querySelector('.parte-desafio');
  estado.desafioVer = noInicio ? null : n;
  if (noInicio) noInicio.outerHTML = telas.secaoDesafio(d, progressoDesafio(), { verExplicacao: n });
  else conteudo.innerHTML = telas.telaDesafio(d, progressoDesafio(), { verExplicacao: n });
  const explica = conteudo.querySelector('.desafio-explica');
  explica?.focus({ preventScroll: true });
  explica?.scrollIntoView({ block: 'nearest', behavior: config.menosMovimento() ? 'auto' : 'smooth' });
  som(i === d.perguntas[n].certa ? 'carimbo' : 'amassa');
}

// ---------- Globo vivo (js/globo.js) ----------
/** Desenha o globo depois que a tela entra (o d3 e o mapa só baixam aqui). */
function iniciarGlobo() {
  const svg = document.getElementById('globo');
  estado.globo?.parar(); estado.globo = null; olhoGlobo?.disconnect();
  if (!svg) return;
  // No Início, o planeta só é baixado quando está chegando na tela, e para de girar quando sai dela
  olhoGlobo = new IntersectionObserver((v) => {
    const perto = v.at(-1).isIntersecting;
    if (perto && !svg.dataset.pronto) { svg.dataset.pronto = '1'; montarGloboEm(svg); }
    if (estado.globo) estado.globo.visivel = perto;
  }, { rootMargin: '300px' });
  olhoGlobo.observe(svg);
}
let olhoGlobo = null;
function montarGloboEm(svg) {
  const pontos = telas.pontosDoGlobo(estado.edicoes?.edicoes, estado.dados?.dataReferencia);
  import('./globo.js')
    .then(({ montarGlobo }) => montarGlobo(svg, pontos, (p) => {
      const caixa = document.getElementById('globo-cartao');
      if (caixa) caixa.innerHTML = telas.cartaoGlobo(p);
      document.querySelectorAll('[data-globo-dia]').forEach((b) => b.classList.toggle('ativo', pontos[Number(b.dataset.globoDia)] === p));
    }))
    .then((g) => { if (!svg.isConnected) { g.parar(); return; } estado.globo = g; estado.globoPontos = pontos; })
    .catch(() => { svg.innerHTML = '<text x="180" y="185" text-anchor="middle" class="globo-carregando">Sem conexão para desenhar o planeta.</text>'; });
}

// ---------- Meu jornal (ideia 4): assuntos preferidos e cidade, no aparelho ----------
const GOSTOS = 'onda-gostos';
const CIDADE = 'onda-cidade';

/** O que chega DIRETO em você hoje (destaque, destaque do caderno e tema). */
function itensChegaEmVoce() {
  const en = emIngles();
  const itens = [];
  const geo = estado.analise?.status === 'ok' ? estado.analise.destaque : null;
  const dc = estado.destaqueCaderno?.status === 'ok' ? estado.destaqueCaderno : null;
  const tm = estado.tema?.status === 'ok' ? estado.tema : null;
  const chega = (x) => ['direto', 'indireto', 'risco'].includes(x?.chegaEmVoce?.tipo) && x.chegaEmVoce.texto;
  if (chega(geo)) itens.push({ rotulo: en ? 'Geopolitics' : 'Geopolítica', titulo: geo.titulo, texto: geo.chegaEmVoce.texto, indireto: geo.chegaEmVoce.tipo !== 'direto', href: '#analise' });
  if (chega(dc)) itens.push({ rotulo: dc.nomeCaderno, titulo: dc.titulo, texto: dc.chegaEmVoce.texto, indireto: dc.chegaEmVoce.tipo !== 'direto', href: '#destaque' });
  if (chega(tm)) itens.push({ rotulo: en ? 'Topic of the day' : 'Tema do dia', titulo: tm.titulo, texto: tm.chegaEmVoce.texto, indireto: tm.chegaEmVoce.tipo !== 'direto', href: `#tema/${tm.dataReferencia}` });
  return itens;
}

/** Busca o tempo de hoje da sua cidade (Open-Meteo: gratuito, sem chave) e põe na faixa. */
let ultimoTempo = null;
function tempoGuardado() {
  const alvo = document.getElementById('tempo-cidade');
  const vale = alvo && ultimoTempo?.cidade === alvo.dataset.cidade && ultimoTempo.en === emIngles() && Date.now() - ultimoTempo.quando < 20 * 60000;
  if (vale) alvo.innerHTML = ultimoTempo.html;
  return vale;
}
function preencherTempo() {
  if (tempoGuardado()) return;
  const caixa = document.getElementById('tempo-cidade');
  if (!caixa) return;
  const cidade = caixa.dataset.cidade;
  const c = telas.CIDADES.find(([nome]) => nome === cidade);
  if (!c) return;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c[1]}&longitude=${c[2]}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=2&current=temperature_2m,weather_code&hourly=temperature_2m,precipitation_probability`;
  fetch(url).then((r) => r.json())
    .then((r) => { const html = telas.painelTempo(cidade, r); const alvo = document.getElementById('tempo-cidade'); if (!html) throw new Error('sem tempo'); ultimoTempo = { cidade, html, en: emIngles(), quando: Date.now() }; if (alvo?.dataset.cidade === cidade) alvo.innerHTML = html; })
    .catch(() => { const alvo = document.querySelector('#tempo-cidade .dia-carregando'); if (alvo) alvo.textContent = emIngles() ? `${cidade}: no weather right now.` : `${cidade}: não deu para ver o tempo agora.`; });
}

const hojeData = () => estado.dados.dataReferencia;

/** Botão "Acompanhar" já com o estado certo (ativo? limite do dia?). */
/** No destaque, o Guardar fica à vista e o Acompanhar vai no menu ••• */
const botoesDoDestaque = (id) => ({ botao: botaoPara(id, false), guardar: telas.botaoGuardar(id, meus.guardada(id)) });

function botaoPara(id, comGuardar = true) {
  const contagem = meus.doDia(hojeData()).length;
  return telas.botaoAcompanhar(id, meus.acompanhando(id), contagem, meus.LIMITE_POR_DIA, contagem >= meus.LIMITE_POR_DIA, meus.guardada(id), comGuardar);
}

/** Redesenha os botões de uma notícia que estão na tela (depois de acompanhar ou guardar). */
function redesenharBotoes(id, qual) {
  const comFoco = document.activeElement?.dataset?.[qual] === id; // o botão é trocado: o foco do teclado volta para ele
  document.querySelectorAll(`[data-acompanhar="${CSS.escape(id)}"]`).forEach((b) => {
    const linha = b.closest('.acompanhar-linha');
    if (linha) {
      linha.outerHTML = botaoPara(id, !linha.closest('.menu-mais'));
    }
  });
  // O Guardar que fica sozinho na linha de ações do destaque
  document.querySelectorAll(`.acoes-linha > [data-guardar="${CSS.escape(id)}"]`).forEach((b) => { b.outerHTML = telas.botaoGuardar(id, meus.guardada(id)); });
  const novo = document.querySelector(`[data-${qual}="${CSS.escape(id)}"]`);
  novo?.classList.add('pulsar');
  if (comFoco) novo?.focus({ preventScroll: true });
}

/** Guardar (ou tirar dos guardados) uma notícia. Sem limite por dia. */
function alternarGuardar(botao) {
  const id = botao.dataset.guardar;
  if (meus.guardada(id)) {
    meus.tirarDasGuardadas(id);
    aviso(emIngles() ? 'Removed from saved' : 'Tirada das guardadas');
  } else {
    const item = itemParaAcompanhar(id);
    if (!item) return;
    meus.guardar(item);
    aviso(emIngles() ? 'Saved' : 'Guardada no Meu Onda');
  }
  redesenharBotoes(id, 'guardar');
}

/**
 * Junta tudo que sabemos sobre uma notícia para guardar no Meu Onda:
 * título, resumo, região e as fontes com link (para o prompt e para reler depois).
 */
function itemParaAcompanhar(id) {
  const base = { id, data: hojeData() };
  const materias = (lista) => (lista || []).slice(0, 6).map((m) => ({ fonte: m.fonte, pais: m.pais, titulo: m.titulo, link: m.link, publicadoEm: m.publicadoEm }));
  for (const ed of [estado.analise, estado.edicaoAberta]) {
    if (ed?.destaque?.fatoId === id) {
      const d = ed.destaque;
      return { ...base, origem: 'destaque', titulo: d.titulo, resumo: d.emUmaFrase, regioes: d.regioes, temas: d.temas, imagem: d.imagem, materias: materias(d.fontesUsadas) };
    }
  }
  const fato = acharFato(id);
  const importa = [estado.analise, estado.edicaoAberta].flatMap((e) => e?.tambemImporta || []).find((t) => t.fatoId === id);
  if (fato) {
    return { ...base, origem: importa ? 'importa' : 'explorar', titulo: importa?.tituloPt || fato.titulo, resumo: importa?.porQueImporta || fato.resumo, regioes: fato.regioes, temas: fato.temas, imagem: fato.imagem, materias: materias(fato.materias) };
  }
  if (importa) {
    return { ...base, origem: 'importa', titulo: importa.tituloPt, resumo: importa.porQueImporta, regioes: importa.regioes, temas: importa.temas, imagem: importa.imagem, materias: materias(importa.materias) };
  }
  return null;
}

function alternarAcompanhar(botao) {
  const id = botao.dataset.acompanhar;
  if (meus.acompanhando(id)) {
    meus.deixarDeAcompanhar(id);
    aviso('Deixou de acompanhar');
    if (rotaAtual().tela === 'analise-minha') { location.hash = 'meu'; return; }
  } else {
    const item = itemParaAcompanhar(id);
    if (!item) return;
    if (!meus.acompanhar(item)) { aviso(`Limite de ${meus.LIMITE_POR_DIA} por dia atingido`); return; }
    aviso('★ Acompanhando');
  }
  // Atualiza todos os botões dessa notícia que estão na tela
  redesenharBotoes(id, 'acompanhar');
}

function htmlMeu() {
  // Deixa a janelinha do Google pronta para abrir na hora do toque.
  google.preparar().catch(() => {});
  const todos = meus.todos();
  return telas.telaMeu({
    situacao: meus.situacao(),
    nomeConta: estado.nomeConta,
    hoje: todos.filter((i) => i.data === hojeData()),
    anteriores: todos.filter((i) => i.data !== hojeData()),
    limite: meus.LIMITE_POR_DIA,
    dados: estado.dados,
    historico: estado.abaMeu === 'calendario' ? htmlHistorico() : '',
    todos,
    aba: estado.abaMeu,
    dataHoje: hojeData(),
    guardadas: meus.guardadas(),
    aulasLidas: lerLidas(),
  });
}

// ---------- Aviso no celular ----------

/** Descobre se os avisos estão ligados neste aparelho e redesenha Configurações se mudou. */
function atualizarSituacaoAvisos() {
  avisos.situacao().then((s) => {
    const mudou = JSON.stringify(s) !== JSON.stringify(estado.avisoSituacao);
    estado.avisoSituacao = s;
    if (mudou && rotaAtual().tela === 'config') desenhar({ animar: false });
  }).catch(() => {});
}

async function ligarOuDesligarAvisos(acao) {
  const en = emIngles();
  try {
    if (acao === 'ativar') {
      meus.guardarAviso(await avisos.ativar()); // o endereço vai para a nuvem; o robô lê de lá
      aviso(en ? 'Notifications on' : 'Avisos ligados');
    } else {
      const endereco = await avisos.desativar();
      if (endereco) meus.esquecerAviso(endereco);
      aviso(en ? 'Notifications off on this device' : 'Avisos desligados neste aparelho');
    }
  } catch (erro) {
    aviso(erro.message === 'permissao-negada'
      ? (en ? 'Permission denied. Allow it in Settings → Notifications → Onda.' : 'Permissão negada. Libere em Ajustes → Notificações → Onda.')
      : (en ? 'Could not turn on notifications here.' : 'Não deu para ligar os avisos aqui.'));
  }
  estado.avisoSituacao = null;
  atualizarSituacaoAvisos();
}

// ---------- Saúde do Onda ----------

const horasDesde = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 3600000 : Infinity);
const horaBrasilia = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date())) % 24;

/**
 * Estado de cada robô: ok = verde, null = atenção (amarelo), false = atrasado (vermelho).
 * Regras: a coleta roda a cada 3 h; o destaque e o tema saem por volta das 7h.
 */
function calcularSaude() {
  const en = emIngles();
  const hoje = hojeData();
  const cedo = horaBrasilia() < 8; // antes das 8h, o do dia ainda pode estar a caminho
  const r = estado.relatorio;
  const falhas = (r?.porFonte || []).filter((f) => f.status === 'erro').map((f) => f.nome);
  const coletaH = horasDesde(estado.dados?.geradoEm);
  const indFalhas = (estado.indicadores?.indicadores || []).filter((i) => i.erro).map((i) => t(i.nome));
  const indH = horasDesde(estado.indicadores?.geradoEm);
  const a = estado.analise; const tm = estado.tema;
  return [
    {
      nome: en ? 'News collection (every 3 h)' : 'Coleta de notícias (a cada 3 h)',
      quando: estado.dados?.geradoEm,
      ok: coletaH < 6 ? true : coletaH < 12 ? null : false,
      detalhe: r ? `${r.fontesOk} ${en ? 'of' : 'de'} ${r.fontesOk + r.fontesComErro} ${en ? 'sources ok' : 'fontes ok'}${falhas.length ? ` (${en ? 'failed' : 'falharam'}: ${falhas.slice(0, 3).join(', ')}${falhas.length > 3 ? '…' : ''})` : ''}` : '',
    },
    {
      nome: en ? 'Story of the day (7 a.m.)' : 'Destaque do dia (7h)',
      quando: a?.geradoEm,
      ok: a?.dataReferencia === hoje ? true : cedo ? null : false,
      detalhe: a?.ultimoErro && a.dataReferencia !== hoje ? `${en ? 'error' : 'erro'}: ${a.ultimoErro.mensagem}` : (a?.dataReferencia === hoje ? (en ? 'locked until midnight' : 'travado até a meia-noite') : ''),
    },
    {
      nome: en ? 'Topic of the day (7 a.m.)' : 'Tema do dia (7h)',
      quando: tm?.geradoEm,
      ok: tm?.dataReferencia === hoje ? true : cedo ? null : false,
      detalhe: tm?.filaConectada ? (en ? 'reading your queue' : 'lendo a sua fila') : (en ? 'not reading your queue' : 'sem ler a sua fila'),
    },
    {
      nome: en ? 'Indicators (every 3 h)' : 'Indicadores (a cada 3 h)',
      quando: estado.indicadores?.geradoEm,
      ok: indH < 6 ? (indFalhas.length ? null : true) : indH < 12 ? null : false,
      detalhe: indFalhas.length ? `${en ? 'failed' : 'falharam'}: ${indFalhas.join(', ')}` : (estado.indicadores?.direto ? (en ? 'read straight from the sources' : 'lidos direto das fontes') : ''),
    },
  ];
}

/** Texto do aviso no Hoje, se a coleta ou o destaque estiverem atrasados (senão, vazio). */
function mensagemDeAtraso() {
  const [coleta, destaque] = calcularSaude();
  if (coleta.ok === false || destaque.ok === false) {
    return emIngles() ? 'A robot is running late. Tap to see Onda health.' : 'Algum robô está atrasado. Toque para ver a Saúde do Onda.';
  }
  return '';
}

/** O que a busca do Explorar procura além de hoje: edições, temas e as suas análises. */
function historicoParaBusca() {
  return { edicoes: estado.edicoes?.edicoes || [], temas: estado.temas?.temas || [], meus: meus.todos() };
}

// ---------- Painel de indicadores ----------

/** Até 3 notícias de hoje ligadas a um indicador (pelas palavras-chave dele). */
function noticiasDoIndicador(id) {
  const palavras = EXPLICACOES[id]?.palavras || [];
  const combina = (texto) => { const t = ` ${semAcento(texto.toLowerCase())} `; return palavras.some((p) => t.includes(p)); };
  return (estado.dados?.fatos || [])
    .filter((f) => combina(f.titulo) || f.materias.some((m) => combina(m.titulo)))
    .slice(0, 3); // os fatos já vêm dos mais repercutidos para os menos
}

/** Carrega os números sem atrasar a abertura do app; depois redesenha a tela. */
function carregarPainel() {
  carregarIndicadores().then((dados) => {
    estado.indicadores = dados;
    const tela = rotaAtual().tela;
    if (['primeira', 'hoje', 'indicadores', 'config', 'semana'].includes(tela)) {
      const altura = window.scrollY; // quem já estava lendo continua no mesmo lugar
      desenhar({ animar: false });
      window.scrollTo(0, altura);
    }
  });
}

// ---------- Página de um indicador: período, toque no gráfico e comparação ----------

const indicadorAberto = () => {
  const id = document.querySelector('.pagina-indicador')?.dataset.indicador;
  return id ? estado.indicadores?.indicadores.find((i) => i.id === id) : null;
};
const escolhaDe = (id) => (estado.escolhaIndicador[id] ||= {});

/** Troca o período do gráfico (30 dias, 6 meses, 1 ano, 5 anos). */
function trocarPeriodo(botao) {
  const ind = indicadorAberto();
  if (!ind) return;
  escolhaDe(ind.id).periodo = botao.dataset.periodo;
  const seg = botao.closest('.segmentos');
  seg.style.setProperty('--pos', [...seg.querySelectorAll('button')].indexOf(botao));
  seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === botao)));
  // Redesenha só a área do gráfico (a página continua no mesmo lugar)
  const html = telas.telaIndicador(ind, {}, [], escolhaDe(ind.id));
  const temp = document.createElement('div');
  temp.innerHTML = html;
  document.getElementById('grafico-area').innerHTML = temp.querySelector('#grafico-area').innerHTML;
}

// Escolheu uma data no calendário de comparação
document.addEventListener('change', (e) => {
  if (e.target.id !== 'data-comparar' || !e.target.value) return;
  const ind = indicadorAberto();
  if (!ind) return;
  escolhaDe(ind.id).dataComparar = e.target.value;
  document.getElementById('resultado-comparar').innerHTML = telas.resultadoComparacao(ind, e.target.value);
});

// Tocar ou passar o dedo no gráfico mostra o valor daquele dia
function mostrarPonto(e) {
  const caixa = e.target.closest('.grafico-interativo');
  const ind = indicadorAberto();
  if (!caixa || !ind) return;
  const pontos = telas.pontosDoPeriodo(ind, escolhaDe(ind.id).periodo || (ind.frequencia === 'anual' ? 'tudo' : '1a'));
  const svg = caixa.querySelector('svg');
  const r = svg.getBoundingClientRect();
  const fracao = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const i = Math.round(fracao * (pontos.length - 1));
  const [data, valor] = pontos[i];
  const xSvg = 8 + (i / (pontos.length - 1)) * (320 - 16); // mesmas margens do gráfico (telas.js)
  const cursor = svg.querySelector('.grafico-cursor');
  cursor.setAttribute('x1', xSvg); cursor.setAttribute('x2', xSvg); cursor.setAttribute('visibility', 'visible');
  const dica = caixa.querySelector('.grafico-dica');
  dica.hidden = false;
  dica.textContent = `${telas.dataIndicador(ind, data)}: ${telas.valorFormatado(ind, valor)}`;
  dica.style.left = `${Math.min(r.width - 60, Math.max(60, fracao * r.width))}px`;
}
document.addEventListener('pointerdown', mostrarPonto);
document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.target.closest('.grafico-interativo')) mostrarPonto(e); });

// ---------- Fila de temas sugeridos ----------

/** Data prevista de cada tema da fila: hoje (se antes das 7h e sem tema ainda) ou a partir de amanhã. */
function htmlFila() {
  const hoje = hojeData();
  const horaBrasilia = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date()));
  const temaDeHojeJaSaiu = estado.tema?.dataReferencia === hoje;
  const primeiro = new Date(`${hoje}T12:00:00-03:00`);
  // O robô começa às 6h30; sugestões até 6h ainda entram no tema do mesmo dia.
  if (horaBrasilia >= 6 || temaDeHojeJaSaiu) primeiro.setDate(primeiro.getDate() + 1);
  const itens = meus.fila().map((x, i) => {
    const d = new Date(primeiro);
    d.setDate(d.getDate() + i);
    const data = d.toISOString().slice(0, 10);
    const diferenca = Math.round((new Date(`${data}T12:00:00-03:00`) - new Date(`${hoje}T12:00:00-03:00`)) / 86400000);
    const rotuloData = diferenca === 0 ? (emIngles() ? 'Today 7am' : 'Hoje 7h') : diferenca === 1 ? (emIngles() ? 'Tomorrow' : 'Amanhã') : dataCurta(data);
    return { ...x, data, rotuloData };
  });
  if (nuvem.precisaReconectar()) google.preparar().catch(() => {}); // a janelinha abre na hora do toque
  return telas.secaoFila(itens, { conectado: nuvem.conectado(), reconectar: nuvem.precisaReconectar(), roboLigado: Boolean(estado.tema?.filaConectada) });
}

// Enviar uma sugestão de tema (o "Enter" do teclado também funciona)
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-sugerir]')) return;
  e.preventDefault();
  const campo = document.getElementById('campo-sugestao');
  if (meus.sugerirTema(campo.value)) aviso(emIngles() ? 'Added to the queue' : 'Tema na fila');
  else if (campo.value.trim()) aviso(emIngles() ? 'Already in the queue' : 'Esse tema já está na fila');
});

// ---------- Histórico em calendário ----------

/** Monta o calendário e o dia escolhido (baixa a edição do dia se precisar). */
function htmlHistorico() {
  const hoje = hojeData();
  const datas = (estado.edicoes?.edicoes || []).map((e) => e.data);
  const dia = estado.cal.dia || datas[0] || hoje;
  const mes = estado.cal.mes || dia.slice(0, 7);
  const diasEdicao = new Set(datas);
  const diasMeus = new Set(meus.todos().map((i) => i.data));

  let edicao = null;
  let carregando = false;
  if (estado.analise?.dataReferencia === dia && estado.analise.destaque) edicao = estado.analise;
  else if (estado.arquivos[`analises/${dia}/${emIngles() ? 'en' : 'pt'}`]) edicao = estado.arquivos[`analises/${dia}/${emIngles() ? 'en' : 'pt'}`];
  else if (diasEdicao.has(dia)) {
    carregando = true;
    arquivoDoDia('analises', dia).then(atualizarHistorico).catch(() => {});
  }
  estado.edicaoAberta = edicao; // para as notícias do dia abrirem na folha

  return telas.areaHistorico({ mes, dia, diasEdicao, diasMeus, hoje, edicao, carregando, meusDoDia: meus.doDia(dia), dados: estado.dados });
}

function atualizarHistorico() {
  const el = document.getElementById('historico');
  if (el) el.outerHTML = htmlHistorico();
}

// Quando os seus dados mudam (ou sincronizam), a aba Meu Onda se redesenha.
meus.aoMudar(() => {
  const tela = rotaAtual().tela;
  if (tela === 'meu') conteudo.innerHTML = htmlMeu();
  if (tela === 'temas') conteudo.innerHTML = telas.telaTemas(estado.tema, estado.temas, htmlFila(), opcoesTemas());
  if (tela === 'album') { const y = window.scrollY; const antes = conteudo.dataset.coladas; const agora = coladas().length; if (antes !== String(agora)) { conteudo.dataset.coladas = agora; conteudo.innerHTML = telaAlbum(estado.temas?.temas || []); window.scrollTo(0, y); } }
  // No Início, só a faixa "Sua leitura de hoje" muda (o resto da tela fica parado)
  const trilha = conteudo.querySelector('.trilha');
  if (trilha && estado.dados) { const nova = telas.trilhaDoDia(passosDoDia()); if (nova) trilha.outerHTML = nova; }
});

/** Entra no Google Drive, ou renova o acesso. Chamado direto do toque. */
function entrarNoGoogle() { mostrarConexao(meus.conectarGoogle()); }

/** Mostra o resultado da conexão com o Google. */
function mostrarConexao(conexao) {
  conexao
    .then((conectou) => {
      if (conectou === false) return ''; // foi para a página do Google

      const { ultimoErro } = meus.situacao();
      aviso(ultimoErro ? `Google Drive: ${ultimoErro}` : 'Google Drive conectado');
      return nuvem.nomeDaConta();
    })
    .then((nome) => { estado.nomeConta = nome; })
    .catch((erro) => aviso(erro.message))
    .finally(() => { if (rotaAtual().tela === 'meu') conteudo.innerHTML = htmlMeu(); });
}

// ---------- Minha análise: salva enquanto você digita ----------

/** Grava o palpite ou o texto da sua análise. */
function gravarCampo(id, campo, valor) {
  const item = meus.pegar(id);
  if (!item) return;
  meus.atualizar(id, { minha: { ...(item.minha || {}), [campo]: valor } });
  const salvo = document.getElementById('estado-salvo');
  const s = meus.situacao();
  if (salvo) salvo.textContent = s.conectado && !s.reconectar ? `salvo e enviando ao ${s.nuvem}` : 'salvo neste aparelho';
}

// Uma espera para cada campo: digitar no texto não cancela o salvamento do palpite.
const esperaDigitacao = {};
document.addEventListener('input', (e) => {
  const editor = e.target.closest('.editor');
  const campo = e.target.dataset?.campo;
  if (!editor || !campo) return;
  const salvo = document.getElementById('estado-salvo');
  if (salvo) salvo.textContent = 'digitando…';
  clearTimeout(esperaDigitacao[campo]);
  esperaDigitacao[campo] = setTimeout(() => gravarCampo(editor.dataset.item, campo, e.target.value), 600);
});

// ---------- Explorar: atualizações parciais (sem redesenhar a tela toda) ----------

function atualizarExplorarCorpo() {
  const alvo = document.getElementById('explorar-corpo');
  if (alvo) alvo.innerHTML = telas.corpoExplorar(estado.dados, estado.explorar.modo, estado.explorar.busca, estado.explorar.limite, historicoParaBusca());
}

function atualizarGaveta() {
  const rota = rotaAtual();
  conteudo.innerHTML = telas.telaGaveta(estado.dados, rota.partes[1], rota.partes[2], estado.gaveta.sub, estado.gaveta.limite);
}

let esperaBusca = null;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'campo-busca') return;
  clearTimeout(esperaBusca);
  esperaBusca = setTimeout(() => { // espera a pessoa parar de digitar
    estado.explorar.busca = e.target.value;
    estado.explorar.limite = 30;
    atualizarExplorarCorpo();
  }, 220);
});

// ---------- Ouvir em voz ----------
// Usa a voz do próprio aparelho (speechSynthesis): de graça, sem internet
// extra e sem guardar nada. O texto vai em pedaços de frases, porque alguns
// navegadores param de falar no meio de um texto muito longo.
const tocador = document.getElementById('tocador');
const fala = { pedacos: [], i: 0, pausado: false };
const temVoz = 'speechSynthesis' in window;

function vozDoIdioma() {
  const lingua = fala.lingua || (emIngles() ? 'en' : 'pt');
  const vozes = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lingua));
  // No português, prefere a voz do Brasil (e as "naturais"/"premium", que soam melhor)
  // O iPhone também lista vozes de brincadeira (Eddy, Grandma, Rocko…), bem robóticas: ficam por último
  const nota = (v) => (/natural|premium|enhanced|aprimorad|neural/i.test(`${v.name} ${v.voiceURI}`) ? 4 : 0) + (/google|luciana|francisca|samantha|siri/i.test(v.name) ? 2 : 0)
    - (/eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley|eloquence|compact/i.test(`${v.name} ${v.voiceURI}`) ? 3 : 0);
  const preferida = (lista) => [...lista].sort((a, b) => nota(b) - nota(a))[0];
  return preferida(vozes.filter((v) => /br|us/i.test(v.lang))) || preferida(vozes) || null;
}

function falarPedaco() {
  if (fala.i >= fala.pedacos.length) { pararFala(); return; }
  const u = new SpeechSynthesisUtterance(fala.pedacos[fala.i]);
  const voz = vozDoIdioma();
  if (voz) u.voice = voz;
  u.lang = voz?.lang || ((fala.lingua || (emIngles() ? 'en' : 'pt')) === 'en' ? 'en-US' : 'pt-BR');
  u.rate = 0.98;
  u.onend = () => { if (!fala.pausado && fala.pedacos.length) { fala.i++; falarPedaco(); } };
  speechSynthesis.speak(u);
}

function ouvir(texto, titulo, { lingua = '' } = {}) {
  fala.lingua = lingua; // notícia em inglês é lida com voz em inglês
  if (!temVoz) { aviso(emIngles() ? 'This device cannot read aloud' : 'Este aparelho não consegue ler em voz alta'); return; }
  speechSynthesis.cancel();
  if (modoAudio) { audio.pause(); modoAudio = false; }
  ['tocador-voltar', 'tocador-velocidade'].forEach((id) => { document.getElementById(id).hidden = true; });
  document.getElementById('tocador-estado').textContent = emIngles() ? 'Listening' : 'Ouvindo';
  // Pedaços de até ~320 caracteres (frases inteiras): menos pausas picadas
  const frases = texto.replace(/\n+/g, '. ').match(/[^.!?]+[.!?]*/g) || [texto];
  fala.pedacos = [];
  for (const f of frases.map((x) => x.trim()).filter(Boolean)) {
    const ultimo = fala.pedacos.length - 1;
    if (ultimo >= 0 && fala.pedacos[ultimo].length + f.length < 320) fala.pedacos[ultimo] += ` ${f}`;
    else fala.pedacos.push(f);
  }
  fala.i = 0;
  fala.pausado = false;
  document.getElementById('tocador-titulo').textContent = titulo || '';
  tocador.hidden = false;
  atualizarTocador();
  falarPedaco();
}

function pararFala() {
  fala.pedacos = [];
  fala.pausado = false;
  if (temVoz) speechSynthesis.cancel();
  if (modoAudio) { audio.pause(); modoAudio = false; }
  ['tocador-voltar', 'tocador-velocidade'].forEach((id) => { document.getElementById(id).hidden = true; });
  tocador.hidden = true;
}

function atualizarTocador() {
  const b = document.getElementById('tocador-pausa');
  const pausado = modoAudio ? audio.paused : fala.pausado;
  b.style.setProperty('--icone', pausado ? 'var(--i-play)' : 'var(--i-pausa)');
  b.setAttribute('aria-label', pausado ? (emIngles() ? 'Resume' : 'Continuar') : (emIngles() ? 'Pause' : 'Pausar'));
}

// ---------- Áudio gravado pelo robô (voz neural, roteiro de rádio) ----------
// O destaque e o tema de HOJE têm um áudio pronto (coletor/audio.mjs), que
// soa como um podcast. Para os outros dias e as notícias soltas, fica a voz
// do aparelho.
const audio = new Audio();
audio.preload = 'none';
const VELOCIDADES = [1, 1.25, 1.5, 0.85];
let velocidade = 1;
let infoAudio = null; // data/app/audio/info.json (baixado ao tocar "Ouvir")
let modoAudio = false;
calarQuando(() => (modoAudio ? !audio.paused : fala.pedacos.length > 0 && !fala.pausado));
const minutos = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const audiosAbertos = new Map(); // arquivo+versão → endereço local do áudio destrancado
/** Com cadeado, o MP3 vem trancado: baixa, destranca e devolve um endereço local; sem cadeado, null (toca direto). */
async function fonteDoAudio(info) {
  const url = `${info.arquivo}?${encodeURIComponent(info.geradoEm)}`;
  if (audiosAbertos.has(url)) return audiosAbertos.get(url);
  const r = await fetch(url);
  if (!r.ok) throw new Error('sem áudio');
  const buf = await r.arrayBuffer();
  if (!cofre.trancado(buf)) { audiosAbertos.set(url, null); return null; }
  const local = URL.createObjectURL(new Blob([await cofre.abrir(buf)], { type: 'audio/mpeg' }));
  audiosAbertos.set(url, local);
  return local;
}

async function audioPronto(tipo, obj) {
  if (emIngles() || !obj) return null; // o áudio é só em português
  try {
    if (!infoAudio || Date.now() - infoAudio.lido > 10 * 60 * 1000) infoAudio = { ...(await lerJson(`data/app/audio/info.json?${Date.now()}`)), lido: Date.now() };
  } catch { return null; }
  const i = infoAudio[tipo];
  // Só vale o áudio da mesma versão (se o destaque foi refeito, o áudio antigo não serve)
  if (!(i && i.data === obj.dataReferencia && i.geradoEm === obj.geradoEm)) return null;
  try { i.fonte = await fonteDoAudio(i); } catch { return null; }
  return i;
}

function tocarAudio(info) {
  pararFala();
  modoAudio = true;
  audio.src = info.fonte || `${info.arquivo}?${encodeURIComponent(info.geradoEm)}`;
  audio.playbackRate = velocidade;
  audio.play().catch(() => { modoAudio = false; aviso(emIngles() ? 'Could not play the audio' : 'Não deu para tocar o áudio'); tocador.hidden = true; });
  document.getElementById('tocador-titulo').textContent = info.titulo || '';
  document.getElementById('tocador-estado').textContent = emIngles() ? 'Listening' : 'Ouvindo';
  ['tocador-voltar', 'tocador-velocidade'].forEach((id) => { document.getElementById(id).hidden = false; });
  document.getElementById('tocador-velocidade').textContent = `${velocidade}x`.replace('.', ',');
  tocador.hidden = false;
  if ('mediaSession' in navigator) {
    // Controles na tela de bloqueio do celular
    navigator.mediaSession.metadata = new MediaMetadata({ title: info.titulo || 'Onda', artist: 'Onda — do mundo até você', artwork: [{ src: 'assets/icones/icone-512.png', sizes: '512x512', type: 'image/png' }] });
  }
}

audio.addEventListener('timeupdate', () => {
  if (modoAudio && audio.duration) document.getElementById('tocador-estado').textContent = `${minutos(audio.currentTime)} / ${minutos(audio.duration)}`;
});
audio.addEventListener('play', atualizarTocador);
audio.addEventListener('pause', atualizarTocador);
audio.addEventListener('ended', () => pararFala());

document.getElementById('tocador-voltar').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
document.getElementById('tocador-velocidade').addEventListener('click', (e) => {
  velocidade = VELOCIDADES[(VELOCIDADES.indexOf(velocidade) + 1) % VELOCIDADES.length];
  audio.playbackRate = velocidade;
  e.currentTarget.textContent = `${velocidade}x`.replace('.', ',');
});

document.getElementById('tocador-pausa').addEventListener('click', () => {
  if (modoAudio) { if (audio.paused) audio.play(); else audio.pause(); return; }
  // Voz do aparelho: pausa "de verdade" (cancela e, ao continuar, recomeça o pedaço atual; o pause do iPhone falha às vezes)
  fala.pausado = !fala.pausado;
  if (fala.pausado) speechSynthesis.cancel(); else falarPedaco();
  atualizarTocador();
});
document.getElementById('tocador-parar').addEventListener('click', pararFala);
if (temVoz) speechSynthesis.addEventListener?.('voiceschanged', () => {}); // carrega a lista de vozes

/** O que ler para cada botão "Ouvir": o áudio gravado, se houver; senão, a voz do aparelho. */
async function ouvirTipo(tipo) {
  if (tipo === 'analise') {
    const ed = rotaAtual().tela === 'edicao' ? estado.edicaoAberta : estado.analise;
    const pronto = await audioPronto('destaque', ed);
    if (pronto) tocarAudio(pronto); else ouvir(telas.textoParaOuvir('analise', ed), ed?.destaque?.titulo);
  } else if (tipo === 'aula') {
    const tm = rotaAtual().tela === 'tema' ? estado.temaAberto : estado.tema; // na tela Temas, o tema de hoje
    const pronto = await audioPronto('tema', tm);
    if (pronto) tocarAudio(pronto); else ouvir(telas.textoParaOuvir('aula', tm), tm?.titulo);
  } else if (tipo === 'caderno') {
    const pronto = await audioPronto('caderno', estado.destaqueCaderno);
    if (pronto) tocarAudio(pronto); else ouvir(telas.textoParaOuvir('caderno', estado.destaqueCaderno), estado.destaqueCaderno?.titulo);
  } else if (tipo === 'fato') {
    const fato = acharFato(folha.dataset.fato);
    ouvir(telas.textoParaOuvir('fato', fato), fato?.titulo, { lingua: fato?.materias?.[0]?.idioma === 'en' ? 'en' : '' });
  }
}

// ---------- Aula em cartões ----------
// Cada aula lembra o cartão em que você parou; ao chegar no último, a aula
// conta como lida hoje (para a sequência de dias seguidos). Fica no aparelho
// e vai junto na nuvem (meus.js), para celular e iPad ficarem iguais.
const LIDAS = 'onda-aulas-lidas';
const lerLidas = () => [...new Set([...lerLocal(LIDAS, []), ...meus.feitos('aula')])].sort();

/** Onde parou numa aula: vale a posição mais recente, deste aparelho ou do outro. */
function ondeParou(data) {
  const p = meus.paradaDe(data);
  if (p) return { n: p.n, total: p.total };
  return { n: Number(lerLocal(`onda-aula-${data}`, 0)) || 0, total: Number(lerLocal(`onda-aula-total-${data}`, 0)) || 0 };
}

/** O que foi feito neste aparelho antes de 23/12 entra no arquivo sincronizado. */
function levarFeitos() {
  for (const d of lerLocal(LIDAS, [])) meus.marcarFeito('aula', d);
  for (const d of coladasAqui()) meus.marcarFeito('figurinha', d);
  const l = lerLocal(LIDO_HOJE, null);
  for (const parte of l?.ids || []) meus.marcarFeito('leitura', l.data, { parte });
}
levarFeitos();

function irParaCartao(n, { rolar = true } = {}) {
  const aula = document.querySelector('.aula-cartoes');
  if (!aula) return;
  const antes = Number(aula.dataset.atual ?? -1);
  const total = Number(aula.dataset.total);
  n = Math.max(0, Math.min(total - 1, n));
  aula.querySelectorAll('.cartao-aula').forEach((c) => c.classList.toggle('atual', Number(c.dataset.cartao) === n));
  aula.querySelectorAll('.progresso-aula i').forEach((b, i) => b.classList.toggle('feito', i <= n));
  aula.dataset.atual = n;
  document.documentElement.dataset.slide = aula.querySelector('.cartao-aula.atual').className.match(/\bs-(\w+)/)?.[1] || 'capa';
  aula.classList.toggle('no-inicio', n === 0);
  aula.classList.toggle('no-fim', n === total - 1);
  try { localStorage.setItem(`onda-aula-${aula.dataset.aula}`, String(n)); } catch { /* sem memória: tudo bem */ }
  if (antes >= 0 && antes !== n) meus.marcarFeito('parada', aula.dataset.aula, { n, total });
  if (antes >= 0 && antes !== n) {
    aula.dataset.rumo = n > antes ? 'frente' : 'tras';
    aquecer();
    // Cada parte chega com o som dela; para trás, só a página virando
    const chega = { basico: 'jornal', palavras: 'embaralha', funciona: 'abre', numeros: 'ficha', historia: 'tique', visoes: 'leque', mitos: 'amassa', voce: 'passos', teste: 'dado', fim: 'premio' };
    som(antes === 0 && n === 1 ? 'mar' : (n > antes && chega[document.documentElement.dataset.slide]) || 'pagina');
  }
  if (n === total - 1) marcarLida(aula);
  if (rolar) window.scrollTo({ top: 0, behavior: config.menosMovimento() ? 'auto' : 'smooth' });
}

function marcarLida(aula) {
  const hoje = hojeData();
  const lidas = lerLidas();
  if (!lidas.includes(hoje)) {
    lidas.push(hoje);
    try { localStorage.setItem(LIDAS, JSON.stringify(lidas.slice(-400))); } catch { /* sem memória */ }
    meus.marcarFeito('aula', hoje);
  }
  const n = telas.diasSeguidos(lidas);
  const el = aula.querySelector('[data-seguidos]');
  if (el && n > 1) el.textContent = emIngles() ? `${n} days in a row` : `${n} dias seguidos`;
}

/** Abriu uma aula: volta ao cartão em que parou (se já terminou, começa de novo). */
function iniciarAula() {
  const aula = document.querySelector('.aula-cartoes');
  if (!aula) return;
  let { n } = ondeParou(aula.dataset.aula);
  if (n >= Number(aula.dataset.total) - 1) n = 0;
  try { localStorage.setItem(`onda-aula-total-${aula.dataset.aula}`, aula.dataset.total); } catch { /* sem memória */ }
  irParaCartao(n, { rolar: false });
}

/** Para a tela Temas: onde você parou na aula de hoje e os seus números. */
function opcoesTemas() {
  const lidas = lerLidas();
  const data = estado.tema?.dataReferencia;
  let { n: progresso, total } = ondeParou(data);
  if (total && progresso >= total - 1) progresso = 0; // já terminou: começa de novo
  const tem = coladas().filter((d) => estado.temas?.temas?.some((x) => x.data === d)).length;
  const n = estado.temas?.temas?.length || 0;
  const albumHtml = n ? `<a class="porta-album" href="#album"><span class="pilha" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>${emIngles() ? 'Sticker album' : 'Álbum de figurinhas'}</strong><small>${emIngles() ? `${tem} of ${n} stuck` : `${tem} de ${n} coladas`}</small></span></a>` : '';
  return { albumHtml, progresso, total, lidas: lidas.length, seguidos: telas.diasSeguidos(lidas) };
}

// Arrastar o dedo para o lado passa o cartão (menos em cima de listas que deslizam)
let toque = null;
document.addEventListener('touchstart', (e) => {
  const dentro = e.target.closest('.trilho-aula');
  toque = dentro && !e.target.closest('input, .vertentes, .regua, .holograma, .carrossel, .fatos-rapidos')
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!toque) return;
  const dx = e.changedTouches[0].clientX - toque.x;
  const dy = e.changedTouches[0].clientY - toque.y;
  toque = null;
  if (Math.abs(dx) > 60 && Math.abs(dy) < 50) irParaCartao(Number(document.querySelector('.aula-cartoes')?.dataset.atual || 0) + (dx < 0 ? 1 : -1));
}, { passive: true });

// Setas do teclado (iPad com teclado)
document.addEventListener('keydown', (e) => {
  if (!document.querySelector('.aula-cartoes') || e.target.closest?.('input, textarea')) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') irParaCartao(Number(document.querySelector('.aula-cartoes').dataset.atual || 0) + (e.key === 'ArrowRight' ? 1 : -1));
});

// ---------- Menu de partes: marca a parte que está na tela ----------
// No iPad o menu fica fixo ao lado do texto; no celular, desliza para mostrar a parte atual.
let marcando = false;
addEventListener('scroll', () => {
  if (marcando) return;
  marcando = true;
  requestAnimationFrame(() => {
    marcando = false;
    const links = [...document.querySelectorAll('.menu-partes a[data-pular]')];
    if (!links.length) return;
    let atual = links[0];
    for (const a of links) {
      const parte = document.getElementById(a.dataset.pular);
      if (parte && parte.getBoundingClientRect().top < innerHeight * 0.35) atual = a;
    }
    // No fim da página, as últimas partes não chegam ao alto: marca a última
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 8) atual = links[links.length - 1];
    if (atual.classList.contains('ativo')) return;
    links.forEach((a) => a.classList.toggle('ativo', a === atual));
    const menu = atual.parentElement;
    if (menu.scrollWidth > menu.clientWidth + 4) menu.scrollTo({ left: atual.offsetLeft - 24, behavior: 'smooth' });
  });
}, { passive: true });

// ---------- Toques e cliques ----------

document.addEventListener('click', (e) => {
  const alvo = e.target.closest('[data-fato], [data-gaveta], [data-modo], [data-sub], [data-mais], [data-voltar], [data-fechar-folha], [data-recarregar], [data-seguir], [data-compartilhar], [data-desafio-op], [data-globo-dia], [data-globo-passeio], [data-gosto], [data-perguntar], [data-lembrar], [data-olho], [data-trancar], [data-salvar-groq], [data-apagar-groq], [data-desafio-proxima], [data-aposta], [data-acompanhar], [data-nuvem], [data-copiar-prompt], [data-mes], [data-dia], [data-resposta], [data-quiz-prox], [data-lado], [data-pular], [data-config], [data-fila], [data-chave-robo], [data-periodo], [data-grupo-ind], [data-aba-meu], [data-avisos], [data-guardar], [data-tirar-guardada], [data-holo], [data-pag], [data-termo], [data-album], [data-aula-ir], [data-virar], [data-marco], [data-vm], [data-ouvir], [data-video], [data-foto], .visor, #veu');
  if (!alvo) return;
  const idEditor = alvo.closest('.editor')?.dataset.item;

  if (alvo.dataset.avisos) ligarOuDesligarAvisos(alvo.dataset.avisos);
  else if (alvo.dataset.abaMeu) { estado.abaMeu = alvo.dataset.abaMeu; conteudo.innerHTML = htmlMeu(); }
  else if (alvo.dataset.grupoInd) { estado.grupoInd = alvo.dataset.grupoInd; desenhar({ animar: false }); }
  else if (alvo.dataset.periodo) trocarPeriodo(alvo);
  else if (alvo.dataset.fila) {
    const id = alvo.dataset.id;
    if (alvo.dataset.fila === 'tirar') meus.tirarDaFila(id);
    else meus.moverNaFila(id, alvo.dataset.fila === 'subir' ? -1 : 1);
  } else if (alvo.hasAttribute('data-chave-robo')) {
    navigator.clipboard.writeText(dropbox.chaveDoRobo())
      .then(() => aviso(emIngles() ? 'Key copied — paste it only in GitHub Secrets' : 'Chave copiada — cole só nos Secrets do GitHub'))
      .catch(() => aviso('Não deu para copiar neste navegador'));
  } else if (alvo.dataset.config) {
    // Configurações: grava, aplica e redesenha a tela
    config.salvar({ [alvo.dataset.config]: alvo.dataset.valor });
    if (alvo.dataset.config === 'som') som('mar'); // ouve na hora o que ligou
    if (alvo.dataset.config === 'idioma') {
      aplicarIdiomaNosDados();
      traduzirFixos();
      recarregarConteudo().then(() => desenhar({ animar: false })); // análise e tema no idioma novo
    }
    desenhar({ animar: false });
  } else if (alvo.dataset.video) {
    // Vídeo: troca a capa pelo vídeo do YouTube (versão sem cookies), já tocando
    const quadro = document.createElement('div');
    quadro.className = 'video-quadro';
    // (montado peça por peça, sem innerHTML: os textos vêm de fora)
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(alvo.dataset.video)}?autoplay=1&playsinline=1&rel=0`;
    iframe.title = alvo.getAttribute('aria-label') || 'Vídeo';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    quadro.append(iframe);
    alvo.replaceWith(quadro);
  } else if (alvo.dataset.foto) {
    // Foto em tela cheia, com a legenda e o crédito; toque para fechar
    const visor = document.createElement('div');
    visor.className = 'visor';
    const img = document.createElement('img');
    img.src = alvo.dataset.foto;
    img.alt = alvo.dataset.legenda || '';
    img.referrerPolicy = 'no-referrer';
    const texto = document.createElement('p');
    texto.textContent = [alvo.dataset.legenda, alvo.dataset.credito].filter(Boolean).join(' · ');
    visor.append(img, texto);
    document.body.append(visor);
  } else if (alvo.classList.contains('visor')) {
    alvo.remove();
  } else if (alvo.dataset.ouvir) {
    ouvirTipo(alvo.dataset.ouvir);
  } else if (alvo.dataset.aulaIr) {
    // Aula em cartões: próximo / anterior
    irParaCartao(Number(document.querySelector('.aula-cartoes')?.dataset.atual || 0) + Number(alvo.dataset.aulaIr));
  } else if ('virar' in alvo.dataset) {
    // Palavra-chave: vira a peça para mostrar o significado
    alvo.setAttribute('aria-expanded', String(alvo.classList.toggle('virada')));
  } else if (alvo.dataset.marco) {
    // Linha do tempo: mostra o acontecimento do ano tocado
    const cartao = alvo.closest('.paineis');
    cartao.querySelectorAll('.ano').forEach((b) => { b.classList.toggle('ativo', b === alvo); b.setAttribute('aria-pressed', String(b === alvo)); });
    alvo.scrollIntoView({ block: 'nearest', inline: 'center', behavior: config.menosMovimento() ? 'auto' : 'smooth' });
    cartao.querySelectorAll('.marco-painel').forEach((p) => { p.hidden = p.dataset.painel !== alvo.dataset.marco; });
  } else if (alvo.dataset.vm) {
    // Verdade ou mito: marca a escolha e mostra a resposta
    const vm = alvo.closest('.vm');
    if (vm.classList.contains('respondida')) return;
    vm.classList.add('respondida');
    vm.querySelectorAll('[data-vm]').forEach((b) => {
      if (b.dataset.vm === vm.dataset.certo) b.classList.add('certa');
      else if (b === alvo) b.classList.add('errada');
    });
    vm.querySelector('.vm-resposta').hidden = false;
  } else if (alvo.dataset.pular) {
    // Índice da aula: rola até a parte, sem mudar de tela
    e.preventDefault();
    document.getElementById(alvo.dataset.pular)?.scrollIntoView({ behavior: 'smooth' });
  } else if (alvo.dataset.resposta) {
    // Teste rápido: marca a escolhida, mostra a certa e a explicação
    const quiz = alvo.closest('.quiz');
    if (quiz.classList.contains('respondida')) return;
    quiz.classList.add('respondida');
    const correta = alvo.dataset.correta;
    quiz.querySelectorAll('.quiz-opcao').forEach((b) => { if (b.dataset.resposta === correta) b.classList.add('certa'); });
    if (alvo.dataset.resposta !== correta) alvo.classList.add('errada');
    if (quiz.closest('.aula-cartoes')) carimbar(quiz, alvo.dataset.resposta === correta);
    quiz.querySelector('.quiz-explicacao').hidden = false;
  } else if (alvo.hasAttribute('data-quiz-prox')) {
    // A próxima pergunta entra no lugar desta
    const quiz = alvo.closest('.quiz');
    quiz.classList.add('passada');
    quiz.nextElementSibling?.querySelector('.quiz-opcao')?.focus({ preventScroll: true });
    window.scrollTo(0, 0); som('pagina');
  } else if (alvo.dataset.mes) { estado.cal.mes = alvo.dataset.mes; atualizarHistorico(); }
  else if (alvo.dataset.dia) { estado.cal.dia = alvo.dataset.dia; estado.cal.mes = alvo.dataset.dia.slice(0, 7); atualizarHistorico(); }
  else if (alvo.dataset.acompanhar) alternarAcompanhar(alvo);
  else if (alvo.dataset.guardar) alternarGuardar(alvo);
  else if (alvo.dataset.album) { document.getElementById(`album-${alvo.dataset.album}`).scrollIntoView({ block: 'start', behavior: document.documentElement.dataset.movimento === 'reduzido' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); som('pagina'); }
  else if ('termo' in alvo.dataset) {
    const nota = alvo.closest('p').querySelector(`[data-nota="${alvo.dataset.termo}"]`); const abrir = nota.hidden;
    nota.hidden = !abrir; alvo.setAttribute('aria-expanded', String(abrir));
    if (abrir) som('carta');
  }
  else if (alvo.dataset.pag) {
    abrirPag(Number(alvo.dataset.pag)); som('pagina');
    // Volta ao começo da folha, com as abas à vista
    const nav = conteudo.querySelector('.pags');
    const topo = nav.parentElement.getBoundingClientRect().top + window.scrollY - document.querySelector('.topo').getBoundingClientRect().bottom;
    if (window.scrollY > topo || alvo.classList.contains('pag-proxima')) window.scrollTo(0, topo);
    if ('fontes' in alvo.dataset) {
      const origem = conteudo.querySelector('.origem');
      origem.tabIndex = -1; origem.focus({ preventScroll: true }); origem.scrollIntoView({ block: 'center' });
    }
    if (alvo.classList.contains('pag-proxima')) nav.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    reverFim?.();
  }
  else if (alvo.dataset.holo) {
    // Mapa: os botões vão direto; tocar no globo chega mais perto (e, no fim, volta ao mundo)
    const h = alvo.closest('.holograma');
    const camadas = [...h.querySelectorAll('.holo-camada')];
    const antes = camadas.findIndex((c) => c.classList.contains('ativa'));
    const n = alvo.dataset.holo === 'mais' ? (antes + 1) % camadas.length : Number(alvo.dataset.holo);
    camadas.forEach((c, i) => { c.classList.toggle('ativa', i === n); c.classList.toggle('passou', i < n); });
    h.querySelectorAll('.holo-passos button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
    if (n !== antes) som('pagina');
  }
  else if (alvo.dataset.tirarGuardada) { meus.tirarDasGuardadas(alvo.dataset.tirarGuardada); conteudo.innerHTML = htmlMeu(); }
  else if (alvo.dataset.nuvem === 'google') entrarNoGoogle();
  else if (alvo.dataset.nuvem === 'dropbox') dropbox.conectar();
  else if (alvo.dataset.nuvem === 'sincronizar') { meus.sincronizar(); aviso('Sincronizando…'); }
  else if (alvo.dataset.nuvem === 'desconectar') {
    const nome = nuvem.nome();
    nuvem.desconectar().then(() => { estado.nomeConta = ''; conteudo.innerHTML = htmlMeu(); aviso(`${nome} desconectado deste aparelho`); });
  }
  else if (alvo.hasAttribute('data-copiar-prompt')) {
    navigator.clipboard.writeText(gerarPrompt(meus.pegar(idEditor)))
      .then(() => aviso('Prompt copiado — cole na IA'))
      .catch(() => aviso('Não deu para copiar neste navegador'));
  } else if (alvo.dataset.fato) abrirFolha(alvo.dataset.fato);
  else if (alvo.id === 'veu' || alvo.hasAttribute('data-fechar-folha')) fecharFolha();
  else if (alvo.dataset.gaveta) location.hash = `explorar/${alvo.dataset.gaveta}`;
  else if (alvo.hasAttribute('data-recarregar')) location.reload();
  else if (alvo.hasAttribute('data-lembrar')) alvo.setAttribute('aria-pressed', alvo.getAttribute('aria-pressed') !== 'true');
  else if (alvo.hasAttribute('data-olho')) { const i = document.getElementById('senha-onda'); if (i) i.type = i.type === 'password' ? 'text' : 'password'; }
  else if (alvo.hasAttribute('data-salvar-groq')) {
    const campo = document.getElementById('chave-groq');
    alvo.disabled = true;
    salvarChaveGroq(campo?.value)
      .then(() => { aviso('Chave guardada neste aparelho'); desenhar({ animar: false }); })
      .catch((e) => { alvo.disabled = false; aviso(e.message === 'formato' ? 'Isso não parece uma chave do Groq (começa com gsk_)' : e.message === 'recusada' ? 'O Groq recusou essa chave' : 'Sem conexão com o Groq agora'); });
  } else if (alvo.hasAttribute('data-apagar-groq')) { apagarChaveGroq(); aviso('Chave apagada deste aparelho'); desenhar({ animar: false }); }
  else if (alvo.hasAttribute('data-trancar')) { cofre.esquecer(); location.reload(); }
  else if (alvo.dataset.perguntar) {
    // Pergunte ao Onda: sobre o destaque aberto (hoje ou dia antigo) ou o do caderno
    const an = rotaAtual().tela === 'edicao' ? estado.edicaoAberta : estado.analise;
    if (alvo.dataset.perguntar === 'caderno' && estado.destaqueCaderno) abrirPergunte({ tipo: 'caderno', data: estado.destaqueCaderno.dataReferencia, titulo: estado.destaqueCaderno.titulo, obj: estado.destaqueCaderno });
    else if (an?.destaque) abrirPergunte({ tipo: 'analise', data: an.dataReferencia, titulo: an.destaque.titulo, obj: an });
  }
  else if (alvo.dataset.gosto) {
    const lista = lerLocal(GOSTOS, []);
    const ligado = !lista.includes(alvo.dataset.gosto);
    gravarLocal(GOSTOS, ligado ? [...lista, alvo.dataset.gosto] : lista.filter((x) => x !== alvo.dataset.gosto));
    alvo.setAttribute('aria-pressed', ligado);
  }
  else if (alvo.hasAttribute('data-globo-passeio')) estado.globo?.passear();
  else if (alvo.dataset.globoDia !== undefined) { const p = estado.globoPontos?.[Number(alvo.dataset.globoDia)]; if (p) estado.globo?.escolher(p); }
  else if (alvo.dataset.desafioOp !== undefined) responderDesafio(Number(alvo.dataset.desafioOp));
  else if (alvo.hasAttribute('data-desafio-proxima')) {
    estado.desafioVer = null;
    const noInicio = alvo.closest('.parte-desafio');
    if (noInicio) noInicio.outerHTML = telas.secaoDesafio(estado.desafio, progressoDesafio());
    else conteudo.innerHTML = telas.telaDesafio(estado.desafio, progressoDesafio());
    som('pagina');
    document.querySelector('.parte-desafio, .desafio-pergunta, .desafio-fim')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (alvo.dataset.aposta) {
    const [id, voto] = alvo.dataset.aposta.split('|');
    meus.votar(id, voto);
    conteudo.innerHTML = telas.telaDesafio(estado.desafio, progressoDesafio(), { verExplicacao: estado.desafioVer ?? null });
    aviso(voto === 'sim' ? 'Aposta registrada: sim' : 'Aposta registrada: não');
  }
  else if (alvo.dataset.compartilhar) {
    // Cartão para compartilhar: o destaque aberto (hoje ou dia antigo) ou o do caderno
    const tela = rotaAtual().tela;
    const an = tela === 'edicao' ? estado.edicaoAberta : estado.analise;
    if (alvo.dataset.compartilhar === 'caderno' && estado.destaqueCaderno) abrirCompartilhar(telas.cartaoDoCaderno(estado.destaqueCaderno));
    else if (an?.destaque) abrirCompartilhar(telas.cartaoDoDestaque(an));
  }
  else if (alvo.dataset.seguir) {
    const id = alvo.dataset.seguir;
    const seguindo = !meus.seguindo().includes(id);
    meus.seguir(id, seguindo); // vai para a nuvem: o robô avisa de capítulo novo
    alvo.outerHTML = telas.botaoSeguir(id, seguindo);
    aviso(seguindo ? 'Seguindo: ela aparece primeiro no Início' : 'Você parou de seguir esta história');
  }
  else if (alvo.hasAttribute('data-voltar')) {
    const { tela } = rotaAtual();
    const pai = { explorar: 'explorar', tema: 'temas', edicao: 'edicoes' }[tela] || 'hoje';
    if (history.length > 1) history.back();
    else location.hash = pai;
  } else if (alvo.dataset.modo) {
    // Troca Regiões / Assuntos / Fontes: a pílula desliza e o conteúdo muda.
    estado.explorar.modo = alvo.dataset.modo;
    const seg = alvo.closest('.segmentos');
    seg.style.setProperty('--pos', ['regioes', 'assuntos', 'fontes'].indexOf(alvo.dataset.modo));
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === alvo)));
    atualizarExplorarCorpo();
  } else if (alvo.hasAttribute('data-sub')) {
    estado.gaveta.sub = alvo.dataset.sub;
    estado.gaveta.limite = 30;
    atualizarGaveta();
  } else if (alvo.hasAttribute('data-mais')) {
    if (rotaAtual().partes.length >= 3) { estado.gaveta.limite += 30; atualizarGaveta(); }
    else { estado.explorar.limite += 30; atualizarExplorarCorpo(); }
  }
});

// Atalho de noite / dia no topo (grava a escolha nas configurações)
document.getElementById('botao-tema').addEventListener('click', () => {
  const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
  const aplicar = () => config.salvar({ aparencia: novo });
  if (document.startViewTransition && !config.menosMovimento()) document.startViewTransition(aplicar).ready.catch(() => {});
  else aplicar();
  if (rotaAtual().tela === 'config') desenhar({ animar: false });
});

// ---------- Idioma ----------

/** Troca os textos fixos da página (abas, frase do topo) pelo idioma escolhido. */
function traduzirFixos() {
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  document.getElementById('botao-config')?.setAttribute('aria-label', t('Configurações'));
}

/** Nomes de regiões e assuntos no idioma escolhido. */
function aplicarIdiomaNosDados() {
  const d = estado.dados;
  if (!d) return;
  d.nomesPt ||= { regioes: d.nomesRegioes, temas: d.nomesTemas };
  d.nomesRegioes = emIngles() ? REGIOES_EN : d.nomesPt.regioes;
  d.nomesTemas = emIngles() ? TEMAS_EN : d.nomesPt.temas;
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharFolha(); });

// O menu ••• fecha com Esc ou tocando fora
const fecharMenuMais = (foco) => document.querySelectorAll('.menu-mais[open]').forEach((m) => { m.open = false; if (foco) m.querySelector('summary').focus(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenuMais(true); });
document.addEventListener('click', (e) => { if (!e.target.closest('.menu-mais')) fecharMenuMais(false); });

// ---------- Cadeado (js/cofre.js) ----------
function mostrarCadeado() {
  document.body.classList.add('com-cadeado');
  conteudo.innerHTML = telas.telaCadeado();
  setTimeout(() => document.getElementById('senha-onda')?.focus(), 300);
}
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'form-cadeado') return;
  e.preventDefault();
  const form = e.target;
  const botao = form.querySelector('button[type="submit"]');
  const erro = form.querySelector('.cadeado-erro');
  const senha = form.querySelector('#senha-onda').value;
  if (!senha.trim()) return;
  botao.disabled = true; botao.textContent = emIngles() ? 'Unlocking…' : 'Destrancando…'; erro.textContent = ''; form.classList.remove('errou');
  try {
    const r = await fetch('data/app/hoje.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('sem conexão');
    const teste = await r.arrayBuffer();
    await cofre.entrar(senha, { lembrar: form.querySelector('[data-lembrar]').getAttribute('aria-pressed') === 'true', teste });
    location.reload();
  } catch {
    void form.offsetWidth; form.classList.add('errou');
    erro.textContent = emIngles() ? 'Wrong password. Check with whoever gave it to you.' : 'Senha errada. Confira com quem te passou.';
    botao.disabled = false; botao.textContent = emIngles() ? 'Open Onda' : 'Abrir o Onda';
  }
});

// Sua cidade (Configurações › Meu jornal)
document.addEventListener('change', (e) => {
  if (e.target.id !== 'cidade-onda') return;
  gravarLocal(CIDADE, e.target.value);
  const painel = conteudo.querySelector('.parte-chega'); // escolheu no Início: mostra o tempo ali mesmo
  if (painel) { painel.outerHTML = telas.secaoChegaEmVoce(itensChegaEmVoce(), e.target.value); preencherTempo(); }
  aviso(e.target.value ? `Cidade: ${e.target.value}` : 'Sem cidade');
});

window.addEventListener('hashchange', () => {
  if (estado.globo) { estado.globo.parar(); estado.globo = null; } // o globo para de girar quando sai da tela
  if (folhaAberta) fecharFolha({ veioDoVoltar: true });
  desenhar();
});
window.addEventListener('popstate', () => {
  if (folhaAberta && !history.state?.folha) fecharFolha({ veioDoVoltar: true });
});

// ---------- Início ----------

async function iniciar() {
  config.aplicar();
  traduzirFixos();
  // Voltando do Google? Termina o login (vem antes do Dropbox: os dois voltam com ?code=).
  try { await google.concluirLogin(); } catch (erro) { setTimeout(() => aviso(erro.message), 500); }
  if (google.loginPendente()) location.hash = 'meu';
  // Voltando do Dropbox com o código de autorização? Termina a conexão.
  let acabouDeConectar = false;
  try { acabouDeConectar = await dropbox.concluirConexao(); } catch (erro) { setTimeout(() => aviso(erro.message), 500); }
  if (acabouDeConectar) location.hash = 'meu';

  try {
    await carregar();
    aplicarIdiomaNosDados();
    carregarPainel();
    desenhar({ animar: false });
  } catch (erro) {
    if (erro instanceof cofre.PrecisaSenha) { mostrarCadeado(); return; }
    conteudo.innerHTML = telas.telaErro(`Sem conexão e sem cópia salva ainda. (${erro.message})`);
    return;
  }

  // Login do Google recém-feito: traz os dados do Dropbox, se houver, e ativa o Drive.
  if (google.loginPendente()) { mostrarConexao(meus.terminarConexao()); return; }

  // Sincroniza com a nuvem em segundo plano (o app já está na tela).
  if (nuvem.conectado()) {
    if (acabouDeConectar) aviso('Dropbox conectado');
    meus.sincronizar();
    nuvem.nomeDaConta().then((nome) => {
      estado.nomeConta = nome;
      if (rotaAtual().tela === 'meu') conteudo.innerHTML = htmlMeu();
    }).catch(() => {});
  }
}

// Ao voltar para o app (trocou de aba ou de app), busca o que mudou no outro aparelho.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && nuvem.conectado()) meus.sincronizar();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sem service worker, o app funciona online */ });
}

iniciar();
