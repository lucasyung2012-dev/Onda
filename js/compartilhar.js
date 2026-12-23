// =============================================================
// compartilhar.js — Cartão para compartilhar (ideia 3, 29/11/2026).
//
// Desenha, no próprio aparelho (canvas, sem servidor), uma imagem do
// destaque pronta para os Stories (1080×1920) ou para o WhatsApp
// (1080×1080): foto, título, "em 30 segundos", selo de checagem e o
// endereço do Onda. O botão abre o "compartilhar" do celular; onde não
// houver, salva a imagem.
//
// Foto: o navegador só deixa pôr na imagem uma foto de site que
// permite (CORS). A do jornal quase nunca permite; as do Wikimedia
// Commons, sim. Então: tenta a foto principal, depois as do Commons;
// se nenhuma servir, fundo com a onda na cor do caderno.
// =============================================================

import { emIngles } from './textos.js';

const ENDERECO = 'lucasyung2012-dev.github.io/Onda';
const SELO = {
  varios: ['Vários veículos contam', 'Widely reported', '#1E5A34', '#C9F7D1'],
  relato: ['Relato de um veículo', 'Single-outlet report', '#5A4A1E', '#F7EBC9'],
  lado: ['Versão de um lado', 'One side’s claim', '#5A4A1E', '#F7EBC9'],
  opostas: ['Versões opostas', 'Conflicting accounts', '#5A4A1E', '#F7EBC9'],
  contestado: ['Contestado', 'Disputed', '#5A1E1E', '#F7C9C9'],
};

/** Carrega uma foto que pode ir para o canvas (o site precisa permitir). */
function carregarFoto(url) {
  return new Promise((ok) => {
    if (!url) return ok(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const tempo = setTimeout(() => ok(null), 6000);
    img.onload = () => {
      clearTimeout(tempo);
      // Confere se o canvas continua "limpo" com essa foto
      try { const c = document.createElement('canvas'); c.width = c.height = 2; c.getContext('2d').drawImage(img, 0, 0, 2, 2); c.toDataURL(); ok(img); } catch { ok(null); }
    };
    img.onerror = () => { clearTimeout(tempo); ok(null); };
    img.src = url;
  });
}

async function primeiraFotoQueServe(urls) {
  const lista = urls.filter(Boolean);
  for (let i = 0; i < lista.length; i++) { const img = await carregarFoto(lista[i]); if (img) return { img, indice: i }; }
  return { img: null, indice: -1 };
}

/** Quebra o texto em linhas que cabem na largura; corta com "…" no limite de linhas. */
function linhas(ctx, texto, largura, max) {
  const palavras = String(texto || '').split(/\s+/).filter(Boolean);
  const saida = []; let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width <= largura) atual = teste;
    else { if (atual) saida.push(atual); atual = p; }
  }
  if (atual) saida.push(atual);
  if (saida.length > max) {
    const cortadas = saida.slice(0, max);
    let ult = cortadas[max - 1];
    while (ctx.measureText(`${ult}…`).width > largura && ult.includes(' ')) ult = ult.slice(0, ult.lastIndexOf(' '));
    cortadas[max - 1] = `${ult}…`;
    return cortadas;
  }
  return saida;
}

function retanguloRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** As duas ondinhas do logo. */
function ondas(ctx, x, y, tam, cor) {
  ctx.save(); ctx.strokeStyle = cor; ctx.lineWidth = tam * 0.1; ctx.lineCap = 'round';
  for (const [dy, alfa] of [[0, 1], [tam * 0.24, 0.5]]) {
    ctx.globalAlpha = alfa; ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const px = x + (tam * i) / 40; const py = y + dy + Math.sin((i / 40) * Math.PI * 4) * tam * 0.07; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
}

/** Desenha o cartão. formato: 'story' (1080×1920) ou 'quadrado' (1080×1080). */
export async function desenharCartao(c, formato = 'story') {
  const en = emIngles();
  const L = 1080; const A = formato === 'story' ? 1920 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = L; canvas.height = A;
  const ctx = canvas.getContext('2d');
  await document.fonts?.ready;
  const M = 72; // margem
  const titFonte = (px) => `650 ${px}px Fraunces, Georgia, serif`;
  const txtFonte = (px, peso = 500) => `${peso} ${px}px Inter, system-ui, sans-serif`;

  // 1. Primeiro mede o texto (de baixo para cima), para a foto ocupar só o espaço acima dele
  const largura = L - 2 * M;
  const rodapeY = A - M - 64;
  const rotuloW = 190;
  const tam30 = formato === 'story' ? 38 : 34;
  const alt = formato === 'story' ? 50 : 44;
  ctx.font = txtFonte(tam30);
  const blocos = (formato === 'story' ? c.linhas : c.linhas.slice(0, 2)).filter((l) => l.texto)
    .map((l) => ({ ...l, ls: linhas(ctx, l.texto, largura - rotuloW, formato === 'story' ? 3 : 2) }));
  const inicio30 = rodapeY - 70 - blocos.reduce((s, b) => s + b.ls.length * alt + 26, 0);
  const tamTit = formato === 'story' ? 84 : 64;
  const altTit = tamTit * 1.08;
  ctx.font = titFonte(tamTit);
  const tit = linhas(ctx, c.titulo, largura, formato === 'story' ? 4 : 3);
  const ty = inicio30 - 40 - tit.length * altTit; // topo do título
  const seloY = ty - 64;                          // topo do selo
  const alturaFoto = Math.max(formato === 'story' ? 620 : 360, seloY + 40);

  // 2. Fundo: foto (a primeira que o site deixa usar) ou a onda na cor do caderno
  ctx.fillStyle = '#04202E'; ctx.fillRect(0, 0, L, A);
  const { img: foto, indice } = await primeiraFotoQueServe(c.fotos || []);
  if (foto) {
    const esc = Math.max(L / foto.width, alturaFoto / foto.height);
    const w = foto.width * esc; const h = foto.height * esc;
    // Foto em pé (rosto): mostra mais a parte de cima; recortada no espaço acima do texto
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, L, alturaFoto); ctx.clip();
    ctx.drawImage(foto, (L - w) / 2, h > alturaFoto ? -(h - alturaFoto) * 0.25 : (alturaFoto - h) / 2, w, h);
    ctx.restore();
  } else {
    const g = ctx.createLinearGradient(0, 0, L, alturaFoto);
    g.addColorStop(0, c.cor || '#0E7C80'); g.addColorStop(1, '#04202E');
    ctx.fillStyle = g; ctx.fillRect(0, 0, L, alturaFoto);
    for (let k = 0; k < 7; k++) ondas(ctx, -40, 160 + k * (alturaFoto / 8), L + 80, `rgba(255,255,255,${0.05 + k * 0.012})`);
  }
  const sombra = ctx.createLinearGradient(0, 0, 0, alturaFoto + 2);
  sombra.addColorStop(0, 'rgba(4,32,46,0.4)'); sombra.addColorStop(0.25, 'rgba(4,32,46,0.1)'); sombra.addColorStop(0.7, 'rgba(4,32,46,0.55)'); sombra.addColorStop(1, '#04202E');
  ctx.fillStyle = sombra; ctx.fillRect(0, 0, L, alturaFoto + 2);
  if (foto) {
    // Crédito da foto que foi usada de verdade: a do jornal (1ª) ou uma do Wikimedia Commons
    const credito = indice === 0 && c.credito ? c.credito : 'Wikimedia Commons';
    ctx.font = txtFonte(22); ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${en ? 'Photo' : 'Foto'}: ${credito}`, L - M, M + 100); ctx.textAlign = 'left';
  }

  // 3. Topo: logo e data
  ondas(ctx, M, M + 14, 54, '#45D0C4');
  ctx.fillStyle = '#fff'; ctx.font = titFonte(52); ctx.textBaseline = 'middle'; ctx.fillText('Onda', M + 70, M + 22);
  ctx.font = txtFonte(30, 700);
  const dataW = ctx.measureText(c.data).width + 40;
  retanguloRedondo(ctx, L - M - dataW, M - 6, dataW, 56, 28); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(c.data, L - M - dataW + 20, M + 22);
  ctx.textBaseline = 'alphabetic';

  // 4. Selo, título, "em 30 segundos" e rodapé
  if (c.selo) {
    const [pt, ingl, fundo, cor] = SELO[c.selo.nivel] || ['', '', '#174B5F', '#D6F2F7'];
    const texto = `${SELO[c.selo.nivel] ? `${en ? ingl : pt} · ` : ''}${c.selo.fontes} ${c.selo.fontes === 1 ? (en ? 'outlet' : 'veículo') : (en ? 'outlets' : 'veículos')}`.toUpperCase();
    ctx.font = txtFonte(28, 800);
    const w = ctx.measureText(texto).width + 44;
    retanguloRedondo(ctx, M, seloY, w, 54, 27); ctx.fillStyle = fundo; ctx.fill();
    ctx.fillStyle = cor; ctx.fillText(texto, M + 22, seloY + 37);
  }
  ctx.font = titFonte(tamTit); ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18;
  tit.forEach((ln, i) => ctx.fillText(ln, M, ty + tamTit + i * altTit));
  ctx.shadowBlur = 0;
  let y = inicio30;
  for (const b of blocos) {
    ctx.font = txtFonte(26, 800); ctx.fillStyle = b.cor || '#45D0C4';
    ctx.fillText(b.rotulo.toUpperCase(), M, y + 34);
    ctx.font = txtFonte(tam30); ctx.fillStyle = '#fff';
    b.ls.forEach((ln, i) => ctx.fillText(ln, M + rotuloW, y + 38 + i * alt));
    y += b.ls.length * alt + 26;
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, rodapeY - 28); ctx.lineTo(L - M, rodapeY - 28); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = txtFonte(30); ctx.fillText(c.chamada || (en ? 'See every side in the app' : 'Entenda os dois lados no app'), M, rodapeY + 14);
  ctx.fillStyle = '#fff'; ctx.font = txtFonte(32, 700); ctx.fillText(ENDERECO, M, rodapeY + 58);
  return canvas;
}

/** Abre a janela de compartilhar: prévia, formato e o botão. */
export async function abrirCompartilhar(c) {
  const en = emIngles();
  document.querySelector('.compartilhar-veu')?.remove();
  const veu = document.createElement('div');
  veu.className = 'compartilhar-veu';
  veu.innerHTML = `
    <div class="compartilhar-caixa" role="dialog" aria-modal="true" aria-label="${en ? 'Share' : 'Compartilhar'}">
      <div class="compartilhar-topo"><strong>${en ? 'Share' : 'Compartilhar'}</strong><button type="button" class="compartilhar-fechar" aria-label="${en ? 'Close' : 'Fechar'}">✕</button></div>
      <div class="compartilhar-previa"><p class="carregando">${en ? 'Drawing…' : 'Desenhando…'}</p></div>
      <div class="opcoes compartilhar-formatos" role="group">
        <button type="button" data-formato="story" aria-pressed="true">${en ? 'Stories' : 'Stories (em pé)'}</button>
        <button type="button" data-formato="quadrado" aria-pressed="false">${en ? 'Square' : 'WhatsApp (quadrado)'}</button>
      </div>
      <button type="button" class="botao primario compartilhar-enviar">${en ? 'Share' : 'Compartilhar'}</button>
    </div>`;
  document.body.append(veu);
  const fechar = () => veu.remove();
  veu.addEventListener('click', (e) => { if (e.target === veu || e.target.closest('.compartilhar-fechar')) fechar(); });
  let formato = 'story'; let canvas = null;
  const previa = veu.querySelector('.compartilhar-previa');
  const desenhar = async () => {
    previa.innerHTML = `<p class="carregando">${en ? 'Drawing…' : 'Desenhando…'}</p>`;
    canvas = await desenharCartao(c, formato);
    const img = new Image(); img.alt = c.titulo; img.src = canvas.toDataURL('image/jpeg', 0.9);
    img.className = formato;
    previa.replaceChildren(img);
  };
  veu.querySelectorAll('[data-formato]').forEach((b) => b.addEventListener('click', () => {
    formato = b.dataset.formato;
    veu.querySelectorAll('[data-formato]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    desenhar();
  }));
  veu.querySelector('.compartilhar-enviar').addEventListener('click', async () => {
    if (!canvas) return;
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
    const arquivo = new File([blob], `onda-${c.dataIso}-${formato}.jpg`, { type: 'image/jpeg' });
    const texto = `${c.titulo} · ${en ? 'via Onda' : 'pelo Onda'}`;
    if (navigator.canShare?.({ files: [arquivo] })) {
      try { await navigator.share({ files: [arquivo], title: c.titulo, text: `${texto} ${c.link}` }); fechar(); } catch { /* cancelou */ }
    } else {
      // Sem "compartilhar" (computador): salva a imagem
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = arquivo.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  });
  desenhar();
}
