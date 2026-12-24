// =============================================================
// audio.mjs — "Ouvir em voz": o destaque e o tema do dia em áudio.
//
// Por quê: a voz do próprio aparelho soa robótica e lê os títulos da
// tela como um ditado (28/11). Aqui o robô faz como um podcast:
//   1. ROTEIRO: a IA reescreve o destaque e a aula como um texto de
//      rádio, corrido e conversado, sem títulos, usando SÓ o que já
//      está no destaque e na aula (nada novo).
//   2. VOZ: o Kokoro (coletor/voz.py), mais natural. Se ele falhar,
//      entra o Piper (programa livre de voz neural, roda no próprio
//      GitHub, sem chave e sem custo) transforma o roteiro em áudio.
//   3. ARQUIVO: o ffmpeg comprime em MP3 mono (cerca de 0,4 MB por
//      minuto). Fica só o áudio de HOJE, em data/app/audio/ (ramo
//      "dados", substituído a cada dia): o espaço não cresce.
//
// Grava data/app/audio/destaque.mp3, tema.mp3 e info.json (data, título,
// duração e o roteiro). O app toca o áudio se ele for do mesmo dia; se
// não houver, usa a voz do aparelho.
//
// Precisa do Piper e da voz baixados antes (ver .github/workflows/analisar.yml):
//   KOKORO=pasta do modelo   PYTHON=python com o kokoro-onnx
//   PIPER=caminho do programa piper   VOZ_PIPER=caminho do arquivo .onnx
// =============================================================

import { readFile, writeFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { perguntarIA, temIA } from './ia.mjs';

const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const caminho = (c) => fileURLToPath(arquivo(c));
const lerJson = async (c, padrao = null) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const PAUSA = 65000; // limite por minuto do plano grátis da IA

const PIPER = process.env.PIPER || 'piper/piper';
const VOZ = process.env.VOZ_PIPER || 'vozes/pt_BR-faber-medium.onnx';

// A voz principal: Kokoro (mais natural). O Piper fica de reserva.
const VOZES = { destaque: 'pm_alex', caderno: 'pf_dora', tema: 'pf_dora' };

const REGRAS = `Você é o apresentador do Onda, um podcast curto de notícias para um estudante brasileiro de São Paulo, curioso e jovem.
Escreva um ROTEIRO PARA SER FALADO, não para ser lido: frases curtas e naturais, como numa conversa ("Olha só", "E por que isso importa?", "Ou seja"), sem títulos, sem listas, sem tópicos, sem parênteses, sem emojis.
Use SOMENTE as informações do texto fornecido. Não acrescente fatos, números, nomes ou opiniões.
A pontuação guia a voz: use vírgulas e pontos onde uma pessoa respira, varie o tamanho das frases e faça uma ou duas perguntas a quem ouve. Um assunto por parágrafo.
Escreva para a voz: números por extenso quando houver símbolo (US$ 852 bilhões vira "852 bilhões de dólares"; 3,8% vira "3,8 por cento"), siglas pouco conhecidas explicadas na primeira vez, nada de "veja abaixo" ou "toque aqui".
Responda apenas com JSON válido.`;

/** Arquivo do dia mais recente de uma pasta, última versão. */
async function maisRecente(pasta) {
  const nomes = (await readdir(arquivo(`${pasta}/`)).catch(() => [])).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  if (!nomes.length) return null;
  const dia = await lerJson(`${pasta}/${nomes.at(-1)}`);
  return dia?.versoes ? dia.versoes.at(-1) : dia;
}

/** O que a IA recebe do destaque (só o conteúdo, sem fontes nem números de notas). */
function materialDestaque(a) {
  const d = a.destaque;
  const r = d.emTrintaSegundos || {};
  const lados = (d.comoCadaLadoVe?.lados || []).map((l) => `- ${l.lado}: ${l.comoConta}`).join('\n');
  return [
    `Título: ${d.titulo}`, `Em uma frase: ${d.emUmaFrase}`,
    r.oQue && `O quê: ${r.oQue}`, r.porQue && `Por quê: ${r.porQue}`, r.voce && `Para você: ${r.voce}`,
    `O que aconteceu: ${d.oQueAconteceu}`, d.seta && `Desde os últimos dias, a tensão ${d.seta.direcao === 'igual' ? 'está igual' : d.seta.direcao}: ${d.seta.porque}`, `Por que importa: ${d.porQueImporta}`,
    lados && `Como cada lado conta:\n${lados}`,
    d.oQueNaoSabemos && `O que ainda não sabemos: ${d.oQueNaoSabemos}`,
    d.oQueAcompanhar?.length && `O que acompanhar: ${d.oQueAcompanhar.join('; ')}`,
  ].filter(Boolean).join('\n');
}

function materialTema(t) {
  return [
    `Tema: ${t.titulo}`, `Grande pergunta: ${t.pergunta}`, `Resposta em uma frase: ${t.emUmaFrase}`,
    t.paraComecar && `Para começar: ${t.paraComecar}`,
    t.historia && `História: ${t.historia.slice(0, 2500)}`,
    t.comoFunciona && `Como funciona: ${t.comoFunciona.slice(0, 2000)}`,
    t.numeros?.length && `Números: ${t.numeros.map((n) => `${n.valor} (${n.significado})`).join('; ')}`,
    t.vertentes?.length && `Formas de ver: ${t.vertentes.map((v) => `${v.nome}: ${v.pensa}`).join(' | ')}`,
    t.voceSabia?.length && `Curiosidades: ${t.voceSabia.join(' | ')}`,
    t.chegaEmVoce?.texto && `Como chega em você: ${t.chegaEmVoce.texto}`,
    t.pontos?.length && `Para lembrar: ${t.pontos.join(' | ')}`,
    t.paraPensar && `Para pensar: ${t.paraPensar}`,
  ].filter(Boolean).join('\n');
}

/** O destaque do caderno do dia (rodízio; coletor/destaque-caderno.mjs). */
function materialCaderno(c) {
  return [
    `Caderno: ${c.nomeCaderno}`, `Título: ${c.titulo}`, `Em uma frase: ${c.emUmaFrase}`,
    `O que aconteceu: ${c.oQueAconteceu}`, c.porQueImporta && `Por que importa: ${c.porQueImporta}`,
    c.pontos?.length && `Pontos: ${c.pontos.join(' | ')}`, c.chegaEmVoce?.texto && `Para você: ${c.chegaEmVoce.texto}`,
    c.contexto && `Contexto: ${c.contexto}`,
    c.perguntas?.length && c.perguntas.map((p) => `${p.pergunta} ${p.resposta}`).join(' | '),
    c.comoCadaLadoVe?.lados?.length && `Como cada lado conta: ${c.comoCadaLadoVe.lados.map((l) => `${l.lado}: ${l.comoConta}`).join(' | ')}`,
    c.oQueAcompanhar?.length && `O que acompanhar: ${c.oQueAcompanhar.join('; ')}`,
  ].filter(Boolean).join('\n');
}

async function escreverRoteiro(tipo, material) {
  const tamanho = tipo === 'tema' ? '550 a 700 palavras (uns 5 minutos)' : '350 a 450 palavras (uns 3 minutos)';
  const abertura = {
    destaque: 'Comece com "Oi! Aqui é o Onda. Na geopolítica de hoje…" e termine com uma frase curta de despedida.',
    caderno: 'Comece com "Oi! Aqui é o Onda, e o destaque de hoje vem do caderno de…" (diga qual) e termine com uma frase curta de despedida.',
    tema: 'Comece com "Oi! Aqui é o Onda, e o tema de hoje é…", conte como uma história (começo, meio e fim) e termine com a pergunta para pensar.',
  }[tipo];
  const { resposta } = await perguntarIA({
    sistema: REGRAS,
    usuario: `${material}\n\nEscreva o roteiro falado deste ${tipo === 'tema' ? 'tema do dia (uma mini-aula)' : 'destaque do dia'}, com ${tamanho}. ${abertura}\nJSON: {"roteiro": "<o texto corrido, com parágrafos separados por \\n\\n>"}`,
    maxTokens: 4500,
    validar: (r) => {
      if (typeof r.roteiro !== 'string' || r.roteiro.split(/\s+/).length < 120) throw new Error('roteiro curto demais');
      r.roteiro = r.roteiro.replace(/[*#_•]/g, '').replace(/\[[^\]]*\]/g, '').trim();
    },
  });
  return resposta.roteiro;
}

/** Roteiro → WAV (Piper) → MP3 mono (ffmpeg). Devolve a duração em segundos. */
async function gravar(roteiro, nome) {
  await mkdir(arquivo('data/app/audio/'), { recursive: true });
  const wav = caminho(`data/app/audio/${nome}.wav`);
  const mp3 = caminho(`data/app/audio/${nome}.mp3`);
  const texto = caminho(`data/app/audio/${nome}.txt`);
  let voz = '';
  if (process.env.KOKORO) {
    await writeFile(texto, roteiro, 'utf8');
    const k = spawnSync(process.env.PYTHON || 'python3', [caminho('coletor/voz.py'), texto, wav, VOZES[nome]], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 5 * 60 * 1000 });
    await rm(texto, { force: true });
    if (k.status === 0) voz = VOZES[nome];
    else console.log(`  Kokoro falhou, vai o Piper: ${(k.stderr || k.error?.message || '').slice(-300)}`);
  }
  const piper = voz ? { status: 0 } : spawnSync(PIPER, ['--model', VOZ, '--output_file', wav, '--sentence_silence', '0.35', '--length_scale', '1.02'], { input: roteiro, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (piper.status !== 0) throw new Error(`Piper falhou: ${(piper.stderr || piper.error?.message || '').slice(-300)}`);
  const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5', '-ac', '1', '-ar', '24000', '-b:a', '56k', mp3], { encoding: 'utf8' });
  await rm(wav, { force: true }); // o WAV é grande (5 a 11 MB): nunca fica guardado
  if (ff.status !== 0) throw new Error(`ffmpeg falhou: ${(ff.stderr || ff.error?.message || '').slice(-300)}`);
  const { size } = await stat(mp3);
  return { duracao: Math.round((size * 8) / 56000), tamanho: size, voz: voz || 'piper' };
}

async function principal() {
  if (!temIA()) { console.log('Sem chave de IA: áudio não gravado.'); return; }
  await mkdir(arquivo('data/app/audio/'), { recursive: true });
  // Sobras de uma rodada que falhou (28/11: dois WAV de 5 e 11 MB ficaram no ramo dados)
  for (const n of await readdir(arquivo('data/app/audio/'))) if (n.endsWith('.wav')) await rm(arquivo(`data/app/audio/${n}`), { force: true });
  const info = await lerJson('data/app/audio/info.json', {});
  const pedidos = [
    ['destaque', await maisRecente('data/analises'), (a) => a?.status === 'ok' && a.destaque, materialDestaque, (a) => a.destaque.titulo],
    ['tema', await maisRecente('data/temas'), (t) => t?.status === 'ok' && t.titulo, materialTema, (t) => t.titulo],
    ['caderno', await maisRecente('data/cadernos'), (c) => c?.status === 'ok' && c.titulo, materialCaderno, (c) => c.titulo],
  ];
  let primeiro = true;
  for (const [nome, obj, valido, material, titulo] of pedidos) {
    if (!valido(obj)) { console.log(`  ${nome}: não há conteúdo de hoje.`); continue; }
    // Já gravado para este MESMO texto? Não grava de novo. Compara o conteúdo, e não o
    // horário: uma correção à mão no texto também refaz o áudio (29/11: o Mundial 2029 seguia no MP3).
    const versao = createHash('sha1').update(material(obj) + VOZES[nome]).digest('hex').slice(0, 12);
    if (info[nome]?.data === obj.dataReferencia && info[nome]?.versao === versao) { console.log(`  ${nome}: áudio já está em dia.`); continue; }
    try {
      if (!primeiro) await esperar(PAUSA);
      primeiro = false;
      console.log(`Escrevendo o roteiro do ${nome}…`);
      const roteiro = await escreverRoteiro(nome, material(obj));
      console.log(`  ${roteiro.split(/\s+/).length} palavras. Gravando a voz…`);
      const { duracao, tamanho, voz } = await gravar(roteiro, nome);
      info[nome] = { data: obj.dataReferencia, geradoEm: obj.geradoEm, versao, titulo: titulo(obj), duracao, voz, arquivo: `data/app/audio/${nome}.mp3`, roteiro };
      if (info.erros) delete info.erros[nome];
      console.log(`  ${nome}.mp3:${Math.round(duracao / 6) / 10} min, ${Math.round(tamanho / 1024)} KB`);
    } catch (erro) {
      console.log(`  Áudio do ${nome} ficou de fora: ${erro.message}`);
      // Fica anotado no info.json (público), para descobrir o motivo sem abrir o registro do robô
      info.erros = { ...(info.erros || {}), [nome]: { em: new Date().toISOString(), motivo: erro.message.slice(0, 400) } };
    }
  }
  await writeFile(arquivo('data/app/audio/info.json'), JSON.stringify(info) + '\n', 'utf8');
}

principal().catch((erro) => {
  console.error('O áudio falhou:', erro.message);
  process.exit(1);
});
