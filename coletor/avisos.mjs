// =============================================================
// avisos.mjs — Manda o aviso "o destaque do dia chegou" para o celular.
//
// Roda depois do analista. Lê na nuvem (onda.json) os aparelhos que
// ativaram os avisos e manda um aviso para cada um, uma vez por dia.
//
// Precisa destes Secrets no GitHub:
//   VAPID_PRIVATE_KEY     → a chave privada dos avisos (a pública está abaixo)
//   GOOGLE_CLIENT_SECRET e GOOGLE_REFRESH_TOKEN (ou DROPBOX_REFRESH_TOKEN)
//                         → as mesmas chaves que o robô usa para ler a fila
//
// Usa o pacote "web-push", que o robô instala na hora (npm install).
// =============================================================

import { readFile, writeFile } from 'node:fs/promises';
import webpush from 'web-push';
import { lerOnda, filaConfigurada } from './fila.mjs';

const CHAVE_PUBLICA = 'BEXWbXw6YsgsVT-0iEFkfyTKTzKSmTxFdxb5wplHmEXBC5Laond3yx9irxzesWnwJcBWv5Hx13fKkEXabOgaYxU';
const RAIZ = new URL('../', import.meta.url);
const arquivo = (c) => new URL(c, RAIZ);
const lerJson = async (c, padrao) => { try { return JSON.parse(await readFile(arquivo(c), 'utf8')); } catch { return padrao; } };
const dataBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

async function principal() {
  if (!process.env.VAPID_PRIVATE_KEY) { console.log('Sem VAPID_PRIVATE_KEY nos Secrets: avisos desligados.'); return; }
  if (!filaConfigurada()) { console.log('Sem a chave do Google Drive ou do Dropbox: não dá para achar os aparelhos.'); return; }

  const hoje = dataBrasilia(new Date());
  const forcar = process.env.FORCAR_AVISO === 'sim';
  const analise = await lerJson('data/app/analise.json', null);
  if (analise?.dataReferencia !== hoje || !analise?.destaque) { console.log('Ainda não há destaque de hoje: nenhum aviso enviado.'); return; }

  const controle = await lerJson('data/app/aviso-enviado.json', {});
  if (controle.data === hoje && !forcar) { console.log('O aviso de hoje já foi enviado.'); return; }

  const onda = await lerOnda();
  const apagados = onda.apagados || {};
  const aparelhos = Object.values(onda.avisos || {}).filter((a) => !apagados[a.id] || a.atualizadoEm > apagados[a.id]);
  if (!aparelhos.length) { console.log('Nenhum aparelho ativou os avisos.'); return; }

  // Capítulo novo de uma história que você segue (03/12)? O aviso diz isso, sem o nome
  // da história: o texto do aviso passa por servidores de fora (cadeado).
  const historias = await lerJson('data/app/historias.json', { historias: [] });
  const sigo = new Set(Object.values(onda.seguindo || {}).filter((s) => !apagados[s.id] || s.atualizadoEm > apagados[s.id]).map((s) => s.historia));
  const daHoje = historias.historias.find((h) => h.capitulos.length >= 2 && h.capitulos.some((c) => c.data === hoje));
  const capituloNovo = daHoje && sigo.has(daHoje.id);
  const corpo = capituloNovo
    ? `Capítulo ${daHoje.capitulos.findIndex((c) => c.data === hoje) + 1} de uma história que você segue. Abra o Onda para ver.`
    : 'O destaque do dia chegou. Abra o Onda para ver.';
  const url = capituloNovo ? `./#historia/${daHoje.id}` : './#hoje';
  if (capituloNovo) console.log(`Hoje é capítulo novo de uma história seguida (${daHoje.id}).`);
  webpush.setVapidDetails('https://lucasyung2012-dev.github.io/Onda/', CHAVE_PUBLICA, process.env.VAPID_PRIVATE_KEY.trim());

  let enviados = 0;
  for (const a of aparelhos) {
    try {
      await webpush.sendNotification(
        { endpoint: a.endpoint, keys: a.keys },
        JSON.stringify({ titulo: 'Onda', corpo, url }), // sem títulos de notícia: o texto do aviso passa por servidores de fora (cadeado, 29/11)
        { TTL: 12 * 3600 }, // se o celular estiver desligado, o aviso espera até 12 horas
      );
      enviados++;
    } catch (erro) {
      // 404/410 = o aparelho desligou os avisos ou reinstalou o app
      console.log(`Aparelho ${a.id}: não entregue (${erro.statusCode || erro.message})`);
    }
  }
  await writeFile(arquivo('data/app/aviso-enviado.json'), JSON.stringify({ data: hoje, enviados, aparelhos: aparelhos.length }) + '\n');
  console.log(`Avisos enviados: ${enviados} de ${aparelhos.length} aparelho(s).`);
}

principal().catch((erro) => { console.error('Os avisos falharam:', erro.message); process.exit(1); });
