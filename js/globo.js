// =============================================================
// globo.js — Globo vivo (ideia 6, 29/11/2026).
//
// Um planeta que gira sozinho, com os destaques da semana acesos no
// lugar onde aconteceram (coordenadas do holograma, guardadas no
// índice das edições). Arraste para girar; toque num ponto para abrir.
//
// O desenho usa o d3 e o mapa do mundo (world-atlas), baixados só
// quando a tela do globo abre (~120 KB, uma vez; depois o navegador guarda).
// =============================================================

const D3 = 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js';
const TOPO = 'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js';
const MUNDO = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json';

// "Impressão digital" de cada arquivo de fora (SRI): se alguém trocar o arquivo no
// caminho, o navegador recusa. Importa porque o app guarda chaves no aparelho (03/12).
const INTEGRIDADE = {
  [D3]: 'sha384-CjloA8y00+1SDAUkjs099PVfnY2KmDC2BZnws9kh8D/lX1s46w6EPhpXdqMfjK6i',
  [TOPO]: 'sha384-Ukv1p/xTma6P4/2bY5KzWBw+ydSpXmhCMtyciIQVDJ1RmOxtCYNMF1uXT9T63H67',
};

let carregando = null;
function carregarScript(src) {
  return new Promise((ok, falha) => {
    if (document.querySelector(`script[src="${src}"][data-carregou]`)) return ok();
    document.querySelector(`script[src="${src}"]`)?.remove(); // tentativa anterior que falhou
    const s = document.createElement('script');
    s.src = src; s.async = true; s.integrity = INTEGRIDADE[src]; s.crossOrigin = 'anonymous';
    s.onload = () => { s.dataset.carregou = '1'; ok(); };
    s.onerror = () => { s.remove(); falha(new Error('sem conexão')); };
    document.head.append(s);
  });
}
// Se falhar (sem internet), a próxima vez que abrir o globo tenta de novo
const prepararBibliotecas = () => (carregando ||= Promise.all([carregarScript(D3), carregarScript(TOPO)])
  .then(() => fetch(MUNDO).then((r) => { if (!r.ok) throw new Error('sem mapa'); return r.json(); }))
  .catch((erro) => { carregando = null; throw erro; }));

/**
 * Desenha o globo dentro de `svgEl` (um <svg viewBox="0 0 360 360">).
 * pontos: [{ data, lat, lon, hoje }]. aoEscolher(ponto) é chamado no toque.
 * Devolve { escolher(ponto), parar() }.
 */
export async function montarGlobo(svgEl, pontos, aoEscolher) {
  const mundo = await prepararBibliotecas();
  const { d3, topojson } = window;
  const svg = d3.select(svgEl);
  svg.selectAll('*').remove();
  const raio = 165; const centro = [180, 180];
  const proj = d3.geoOrthographic().scale(raio).translate(centro).clipAngle(90).rotate([-(pontos[0]?.lon || 0), -(pontos[0]?.lat || 20) * 0.6]);
  const caminho = d3.geoPath(proj);
  svg.append('defs').html('<radialGradient id="globo-oceano" cx="40%" cy="35%"><stop offset="0%" stop-color="#14466b"/><stop offset="100%" stop-color="#071a2e"/></radialGradient>');
  svg.append('circle').attr('class', 'globo-halo').attr('cx', centro[0]).attr('cy', centro[1]).attr('r', raio + 2);
  svg.append('circle').attr('fill', 'url(#globo-oceano)').attr('cx', centro[0]).attr('cy', centro[1]).attr('r', raio);
  const grade = svg.append('path').datum(d3.geoGraticule10()).attr('class', 'globo-grade');
  const paises = svg.append('g').selectAll('path').data(topojson.feature(mundo, mundo.objects.countries).features).join('path').attr('class', 'globo-pais');
  // A rota da semana: um traço de luz do destaque mais antigo ao mais novo
  const naOrdem = [...pontos].sort((a, b) => a.data.localeCompare(b.data));
  const rota = svg.append('path').datum({ type: 'LineString', coordinates: naOrdem.map((p) => [p.lon, p.lat]) }).attr('class', 'globo-rota');
  const grupos = svg.append('g').selectAll('g').data(pontos).join('g').attr('class', (p) => `globo-ponto${p.hoje ? ' hoje' : ''}`).attr('role', 'button').attr('tabindex', 0)
    .on('click', (e, p) => escolher(p)).on('keydown', (e, p) => { if (e.key === 'Enter') escolher(p); });
  grupos.append('circle').attr('class', 'globo-onda').attr('r', 7);
  grupos.append('circle').attr('class', 'globo-marca').attr('r', 6.5);

  grupos.append('text').attr('class', 'globo-nome').attr('y', -14).attr('text-anchor', 'middle').text((p) => String(p.lugar || '').split(',')[0]);

  function desenhar() {
    grade.attr('d', caminho);
    paises.attr('d', caminho);
    rota.attr('d', caminho);
    const meio = proj.invert(centro);
    grupos.attr('transform', (p) => { const xy = proj([p.lon, p.lat]); return `translate(${xy[0]},${xy[1]})`; })
      .style('display', (p) => (d3.geoDistance([p.lon, p.lat], meio) < Math.PI / 2 ? null : 'none'));
  }
  // Gira sozinho (mais devagar se o aparelho pede menos movimento)
  const devagar = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let viagem = null;
  const controle = { visivel: true };
  let girando = !devagar; let ultimo = performance.now(); let pausa = null;
  const relogio = d3.timer((agora) => {
    if (girando && controle.visivel) { const r = proj.rotate(); proj.rotate([r[0] + (agora - ultimo) * 0.006, r[1]]); desenhar(); }
    ultimo = agora;
  });
  const voltarAGirar = (ms) => { clearTimeout(pausa); if (!devagar) pausa = setTimeout(() => { girando = true; }, ms); };
  // Arrastar gira. No Início (touch-action: pan-y), o dedo para cima e para baixo continua rolando a página.
  let dedo = null;
  svgEl.onpointerdown = (e) => { dedo = { x: e.clientX, y: e.clientY, id: e.pointerId, moveu: false }; };
  svgEl.onpointermove = (e) => {
    if (!dedo || e.pointerId !== dedo.id) return;
    const dx = e.clientX - dedo.x; const dy = e.clientY - dedo.y;
    if (!dedo.moveu) {
      if (Math.hypot(dx, dy) < 5) return;
      dedo.moveu = true; girando = false; clearTimeout(passo); clearTimeout(pausa); viagem?.stop();
      svgEl.setPointerCapture(e.pointerId);
    }
    dedo.x = e.clientX; dedo.y = e.clientY;
    const r = proj.rotate();
    proj.rotate([r[0] + dx * 0.4, Math.max(-75, Math.min(75, r[1] - dy * 0.4))]); desenhar();
  };
  svgEl.onpointerup = svgEl.onpointercancel = () => { if (dedo?.moveu) voltarAGirar(3000); dedo = null; };

  /** Vai de ponto em ponto, do dia mais antigo até hoje. Mexer no globo ou escolher um dia para o passeio. */
  let passo = null;
  function passear() {
    let i = 0;
    const ir = () => { escolher(naOrdem[i], true); i++; passo = i < naOrdem.length ? setTimeout(ir, 3200) : null; };
    clearTimeout(passo); ir();
  }

  function escolher(p, noPasseio = false) {
    if (!noPasseio) clearTimeout(passo);
    girando = false; clearTimeout(pausa);
    const interp = d3.interpolate(proj.rotate(), [-p.lon, -p.lat * 0.8]);
    viagem?.stop();
    const tempo = devagar ? 1 : 900;
    viagem = d3.timer((ms) => { const t = Math.min(1, ms / tempo); proj.rotate(interp(d3.easeCubicInOut(t))); desenhar(); if (t === 1) viagem.stop(); });
    grupos.classed('escolhido', (x) => x === p);
    aoEscolher?.(p);
    voltarAGirar(7000);
  }
  desenhar();
  return Object.assign(controle, { escolher, passear, parar: () => { relogio.stop(); clearTimeout(passo); viagem?.stop(); clearTimeout(pausa); } });
}
