// =============================================================
// abrir.mjs — Abre as matérias para o robô ler mais que o resumo.
//
// Os feeds trazem só uma ou duas frases. Para explicar bem, a IA precisa
// do começo da matéria. O texto serve só para ela entender o fato: não é
// publicado. Página fechada ou fora do ar? Fica o resumo do feed.
// =============================================================

const limparHtml = (t) => t.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&quot;|&#34;|&ldquo;|&rdquo;/g, '"')
  .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/g, "'").replace(/&amp;/g, '&').replace(/&[a-z]+;|&#\d+;/gi, ' ').replace(/\s+/g, ' ').trim();

// Com uma ou duas matérias, a IA lê mais de cada uma (24/12: o texto do abono não dizia quem tem direito nem o valor)
const MAIOR = 4000;

/** Devolve a foto principal (a do link compartilhado) e o começo do texto. */
export async function abrirMateria(link) {
  try {
    const r = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OndaRadar/1.0)' }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { foto: '', texto: '', descricao: '' };
    const html = (await r.text()).slice(0, 600000);
    const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i);
    const url = tag && (tag[0].match(/content=["']([^"']+)/i) || [])[1];
    const d = html.match(/<meta[^>]+(?:property|name)=["'](?:og:description|twitter:description|description)["'][^>]*>/i);
    const descricao = d ? limparHtml((d[0].match(/content="([^"]*)"/i) || d[0].match(/content='([^']*)'/i) || [])[1] || '') : '';
    const limpo = html.replace(/<(script|style|noscript|aside|nav|footer|header|form|figure)\b[\s\S]*?<\/\1>/gi, ' ');
    const corpo = (limpo.match(/<article\b[\s\S]*?<\/article>/i) || [limpo])[0];
    const paragrafos = [...corpo.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ lista: m[1].toLowerCase() === 'li', t: limparHtml(m[2]) }))
      // Item de lista só se for frase ("ter trabalhado 30 dias em 2024;"): menu e "leia mais" ficam fora
      .filter(({ lista, t }) => !lista || (t.length <= 400 && /[.;:]$/.test(t))).map(({ lista, t }) => (lista && t.length < 80 ? t.padEnd(80) : t))
      .filter((p) => p.length >= 80 && !/cookies|newsletter|assine|inscreva-se|todos os direitos|publicidade/i.test(p));
    return { foto: url && /^https?:\/\//.test(url) ? url.replace(/&amp;/g, '&') : '', texto: [...new Set(paragrafos)].map((p) => p.trim()).join(' ').slice(0, MAIOR), descricao };
  } catch { return { foto: '', texto: '', descricao: '' }; }
}

/** O resumo do feed e depois o texto (o resumo às vezes diz quem apurou, e o texto não). */
const juntar = (resumo, texto) => {
  const r = String(resumo || '').trim(); const t = String(texto || '').trim();
  if (!t || !r) return t || r;
  return t.slice(0, 600).includes(r.replace(/[.…\s]+$/, '').slice(0, 80)) ? t : `${r} ${t}`;
};

/**
 * Abre as primeiras matérias e devolve cópias em que "resumo" é o texto mais
 * completo que se conseguiu, cortado para caber no limite por minuto da IA.
 */
export async function lerMaterias(materias, { abrir = 6, total = 8500 } = {}) {
  const abertas = await Promise.all(materias.slice(0, abrir).map((m) => abrirMateria(m.link)));
  const cota = Math.max(350, Math.min(materias.length <= 3 ? MAIOR : 1400, Math.floor(total / Math.max(1, materias.length))));
  // `completo` vai só para quem aprofunda e quem revisa; o primeiro pedido lê a versão curta
  const lidas = materias.map((m, i) => { const completo = juntar(m.resumo, abertas[i]?.texto).slice(0, MAIOR); return { ...m, resumo: completo.slice(0, cota), completo }; });
  return { lidas, abertas };
}
