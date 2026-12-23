// =============================================================
// boletim.mjs — O boletim do robô: o que saiu bem e o que precisa de você.
//
// Roda no fim de cada rodada do robô de análise (e da coleta). Junta,
// num arquivo pequeno (data/app/boletim.json, ramo "dados"), o que hoje
// fica espalhado: revisões, checagem, fontes que falharam, cadernos com
// poucas notícias, fotos e vídeos, áudio e tradução. Sem IA, sem chave.
//
// Três cores:
//   voce     vermelho: alguém precisa olhar (número trocado pelo revisor,
//            dado divergente, conteúdo de hoje que não saiu, selo fraco)
//   atencao  amarelo: funcionou, mas pior que o normal (fonte fora,
//            caderno fraco, sem foto ou vídeo, áudio com erro)
//   ok       verde: está em dia
//
// O app mostra em #robo (link em Configurações › Saúde do Onda).
// =============================================================

import { readFile, writeFile, readdir } from 'node:fs/promises';

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao = null) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const FUSO = 'America/Sao_Paulo';
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const horaBrasilia = (d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, hour: '2-digit', hour12: false }).format(d));
const corta = (s, n = 110) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const numeros = (s) => (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []);

const AREAS = ['brasil', 'economia', 'esporte', 'ciencia', 'tecnologia', 'saude', 'educacao', 'musica', 'cultura', 'games', 'cinema'];
const NOMES = { brasil: 'Brasil', economia: 'Economia', esporte: 'Esporte', ciencia: 'Ciência', tecnologia: 'Tecnologia', saude: 'Saúde', educacao: 'Educação', musica: 'Música', cultura: 'Cultura', games: 'Games', cinema: 'Cinema' };

/** A última versão do arquivo do dia mais recente de uma pasta (data/analises etc.). */
async function ultimaDoDia(pasta) {
  const nomes = (await readdir(arquivo(`${pasta}/`)).catch(() => [])).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  if (!nomes.length) return null;
  const dia = await lerJson(`${pasta}/${nomes.at(-1)}`);
  return dia?.versoes?.at(-1) || dia;
}

/** Procura, em qualquer canto do objeto, os dados que a conferência externa marcou "divergente". */
function divergentes(obj, saida = [], rotulo = '') {
  if (Array.isArray(obj)) obj.forEach((x) => divergentes(x, saida, rotulo));
  else if (obj && typeof obj === 'object') {
    const nome = obj.rotulo || obj.valor || obj.mito || obj.texto || rotulo;
    if (obj.checagem?.status === 'divergente') saida.push(corta(`${obj.rotulo ? `${obj.rotulo}: ` : ''}${obj.valor || obj.mito || obj.texto || ''}`, 90) + (obj.checagem.diz ? ` (outra fonte diz: ${corta(obj.checagem.diz, 60)})` : ''));
    for (const [k, v] of Object.entries(obj)) if (k !== 'checagem') divergentes(v, saida, nome);
  }
  return saida;
}

/** As correções do revisor que precisam de olho humano: número trocado ou contradição. */
function correcoesArriscadas(revisao) {
  return (revisao?.itens || []).filter((i) => {
    if (['contradicao', 'implausivel'].includes(i.tipo)) return true;
    if (i.tipo !== 'numero_errado') return false;
    // Trocou um número por OUTRO (o revisor já errou assim: 37,4% virou 33,6% em 29/11).
    // Só tirar um número ("2 de dezembro" → "dezembro", 02/12) não é arriscado.
    const antes = new Set(numeros(i.antes));
    return i.depois !== '(removido)' && numeros(i.depois).some((n) => !antes.has(n));
  });
}

async function principal() {
  const agora = new Date();
  const hoje = dataBrasilia(agora);
  const cedo = horaBrasilia(agora) < 8; // antes das 8h o do dia ainda pode estar saindo
  const itens = [];
  const add = (nivel, titulo, detalhe = '', onde = '', link = '') => itens.push({ nivel, titulo, detalhe: corta(detalhe, 220), onde, link });

  // ---- 1. Os três textos do dia: saiu? revisão? checagem? ----
  const destaque = await ultimaDoDia('data/analises');
  const tema = await ultimaDoDia('data/temas');
  const caderno = await ultimaDoDia('data/cadernos');
  const textos = [
    { nome: 'Destaque', obj: destaque, corpo: destaque?.destaque, link: '#analise' },
    { nome: 'Tema', obj: tema, corpo: tema, link: tema ? `#tema/${tema.dataReferencia}` : '' },
    { nome: 'Destaque do caderno', obj: caderno, corpo: caderno, link: '#destaque' },
  ];
  for (const { nome, obj, corpo, link } of textos) {
    const deHoje = obj?.dataReferencia === hoje && obj?.status === 'ok';
    if (!deHoje) {
      add(cedo ? 'atencao' : 'voce', `${nome}: o de hoje ainda não saiu`, obj?.dataReferencia ? `O último é de ${obj.dataReferencia.split('-').reverse().join('/')}.` : 'Nenhum arquivo encontrado.', nome.toLowerCase());
      continue;
    }
    const rev = corpo.revisao;
    if (rev?.pendentes?.length) add('voce', `${nome}: número corrigido num lugar e não em outro`, `Ainda aparece: ${rev.pendentes.join(', ')}. Vale conferir.`, 'destaque', link);
    for (const c of correcoesArriscadas(rev)) {
      add('voce', `${nome}: o revisor mexeu num número`, `"${corta(c.antes, 80)}" virou "${corta(c.depois, 80)}". O revisor também erra: confira na fonte.`, nome.toLowerCase(), link);
    }
    if (nome !== 'Tema') {
      const nivel = corpo.checagem?.nivel;
      if (nivel === 'contestado') add('voce', `${nome}: uma agência de checagem contesta o assunto`, corpo.titulo, 'destaque', link);
      else if (nivel === 'pouca') add('atencao', `${nome}: pouca cobertura`, 'Poucos veículos contaram o fato.', 'destaque', link);
      else if (nivel === 'sem') add('atencao', `${nome}: a checagem falhou`, corpo.checagem.erro || '', 'destaque', link);
    }
    if (nome === 'Tema') {
      const div = divergentes(corpo);
      if (div.length) add('voce', `Tema: ${div.length} dado(s) divergente(s) em outras fontes`, div.slice(0, 2).join(' · '), 'tema', link);
    }
    const revTxt = rev ? `${rev.conferidas} frases conferidas, ${rev.corrigidas} corrigidas` : 'sem revisão';
    const selo = corpo.checagem?.nivel ? ` · selo: ${String(corpo.checagem.nivel).replace('_', ' ')}` : '';
    add(rev ? 'ok' : 'atencao', rev ? `${nome} revisado` : `${nome} saiu sem revisão`,`${corta(corpo.titulo, 70)} · ${revTxt}${selo}.`, nome.toLowerCase(), link);

    // Fotos e vídeos
    const m = corpo.midia || {};
    const fotos = (m.fotos || []).length + (corpo.imagem ? 1 : 0);
    const videos = (m.videos || []).length;
    if (fotos < 2 || !videos) add('atencao', `${nome}: ${fotos < 2 ? 'pouca foto' : ''}${fotos < 2 && !videos ? ' e ' : ''}${!videos ? 'sem vídeo' : ''}`, `${fotos} foto(s), ${videos} vídeo(s).`, 'midia', link);
  }

  // ---- 2. Coleta: fontes que falharam ou entraram pela reserva ----
  const rel = await lerJson('data/relatorio-coleta.json');
  if (rel) {
    const porFonte = rel.porFonte || [];
    const falhas = porFonte.filter((f) => f.status === 'erro');
    const reserva = porFonte.filter((f) => f.viaReserva);
    const total = porFonte.length;
    if (falhas.length) add('atencao', `${falhas.length} fonte(s) fora do ar`, falhas.slice(0, 5).map((f) => `${f.nome} (${f.erro})`).join(', '), 'fontes');
    if (reserva.length) add('ok', `${reserva.length} fonte(s) pela reserva do Google Notícias`, reserva.map((f) => f.nome).join(', '), 'fontes');
    if (!falhas.length) add('ok', 'Todas as fontes responderam', `${total} fontes.`, 'fontes');
    else add('ok', 'Coleta', `${total - falhas.length} de ${total} fontes ok.`, 'fontes');
  }

  // ---- 3. Cadernos com poucas notícias ----
  const fracos = [];
  for (const a of AREAS) {
    const area = await lerJson(`data/app/area-${a}.json`);
    if (area && (area.totalNoticias || 0) < 5) fracos.push(`${NOMES[a]} (${area.totalNoticias || 0})`);
  }
  if (fracos.length) add('atencao', `${fracos.length} caderno(s) com poucas notícias`, fracos.join(', '), 'cadernos');

  // ---- 4. Áudio e tradução ----
  const audio = await lerJson('data/app/audio/info.json', {});
  const faltaAudio = ['destaque', 'tema', 'caderno'].filter((k) => audio[k]?.data !== hoje);
  const errosAudio = Object.entries(audio.erros || {}).map(([k, e]) => `${k}: ${corta(e.motivo, 80)}`);
  if (errosAudio.length) add('atencao', 'Áudio com erro', errosAudio.join(' · '), 'audio');
  else if (faltaAudio.length && !cedo) add('atencao', `Áudio de hoje faltando: ${faltaAudio.join(', ')}`, '', 'audio');
  else if (!faltaAudio.length) add('ok', 'Áudios gravados', '3 de 3 (destaque, tema, caderno).', 'audio');

  const enDestaque = await ultimaDoDia('data/analises-en');
  const enTema = await ultimaDoDia('data/temas-en');
  const faltaEn = [enDestaque?.dataReferencia === hoje ? '' : 'destaque', enTema?.dataReferencia === hoje ? '' : 'tema'].filter(Boolean);
  if (faltaEn.length && !cedo) add('atencao', `Tradução para o inglês faltando: ${faltaEn.join(' e ')}`, '', 'traducao');
  else if (!faltaEn.length) add('ok', 'Tradução para o inglês', 'Destaque e tema.', 'traducao');

  // ---- Ordem: vermelho, amarelo, verde ----
  const peso = { voce: 0, atencao: 1, ok: 2 };
  itens.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
  const contagem = { voce: 0, atencao: 0, ok: 0 };
  for (const i of itens) contagem[i.nivel]++;
  const boletim = { geradoEm: agora.toISOString(), dataReferencia: hoje, contagem, itens };
  await writeFile(arquivo('data/app/boletim.json'), JSON.stringify(boletim) + '\n', 'utf8');
  console.log(`Boletim: ${contagem.voce} precisa(m) de você, ${contagem.atencao} de olho, ${contagem.ok} ok`);
  for (const i of itens.filter((x) => x.nivel !== 'ok')) console.log(`  [${i.nivel}] ${i.titulo}: ${i.detalhe}`);
}

principal().catch((erro) => {
  console.error('O boletim falhou:', erro.message);
  process.exit(1);
});
