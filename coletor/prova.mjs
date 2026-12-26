// =============================================================
// prova.mjs — Compara o texto pronto com as matérias, sem IA.
//
// Nasceu da edição de 26/12, que saiu com três erros que os próprios títulos
// das matérias desmentiam:
//  - "a Rússia rompe a trégua", quando os jornais diziam "após o fim da trégua";
//  - o pedido da PGR contado pela metade (faltou "Fachin reassuma o caso");
//  - o revisor, que só lê um pedaço de cada matéria, tirou a Finlândia de uma
//    parte por "falta de fonte" e a deixou em outra.
// =============================================================

import { ordemDosPaises } from './manchetes.mjs';
import { semAcento } from './linhas.mjs';
import { frasesDe } from './cuidar.mjs';

const lida = (m) => `${m.titulo}. ${m.completo || m.resumo || ''}`;
const veiculo = (m) => String(m.fonteNome || m.fonte || '').split(' · ')[0];
const deHoje = (materias) => materias.filter((m) => !m.antes);
const emPortugues = (m) => m.idioma === 'pt' || /^(?:Brasil|Portugal)$/.test(m.pais || '') || /\b(?:não|após|para|dos|das|pelo|pela|diz)\b/i.test(m.titulo);
const COMUNS = new Set('sobre ainda quando depois antes entre contra desde mesmo outro outra outros outras todos todas segundo pelos pelas foram sendo estao estar tambem porque apenas entenda veja saiba proximos passos caso pedido novo nova novos novas disse dizem afirma'.split(' '));
const fortes = (t) => [...new Set(semAcento(t).split(/\W+/).filter((p) => p.length > 4 && !COMUNS.has(p)).map((p) => p.slice(0, 5)))];

// ---------- 1. A trégua que já tinha acabado ----------

const ACABOU = /\b(?:after|as|once|when)\b[^.]*\b(?:truce|ceasefire)\b|\b(?:truce|ceasefire)\s+(?:has\s+)?(?:end|expire)(?:s|ed)?\b|ap[óo]s\s+(?:o\s+)?(?:fim|t[ée]rmino)\s+d[ao]\s+(?:tr[ée]gua|cessar-fogo)/i;
const QUEBROU = /\b(?:break|broke|breach|violat|shatter)\w*|\bromp(?:e|eu|em)\b|\bviol(?:a|ou|am|aram)\b|\bquebr(?:a|ou)\b/i;
const PAUSA = '(?:o\\s+|a\\s+|os\\s+|as\\s+)?(cessar-fogo|tr[ée]guas?|pausas?)';
const ROMPE = new RegExp(`(?<!\\p{L})(romp(?:e|eu)|viol(?:a|ou)|quebr(?:a|ou)|desrespeit(?:a|ou))\\s+${PAUSA}(?!\\p{L})`, 'giu');
const NAO_RESPEITA = new RegExp(`(?<!\\p{L})n[ãa]o\\s+(?:(?:pretende|quer|vai)\\s+)?respeit(?:a|ou|ar|ará)\\s+${PAUSA}(?!\\p{L})`, 'giu');
const DITO = /\b(?:segundo|diz|dizem|disse|afirm\w+|acus\w+|denunc\w+|aleg\w+)\b/i;
const artigo = (n) => (/^cessar/i.test(n) ? 'o' : /s$/i.test(n) ? 'as' : 'a');

/** Os títulos dizem que o ataque veio depois do fim da trégua? */
export function treguaAcabou(materias) {
  const t = deHoje(materias);
  const fim = new Set(t.filter((m) => ACABOU.test(m.titulo) && !QUEBROU.test(m.titulo)).map(veiculo)).size;
  return fim >= 2 && fim > new Set(t.filter((m) => QUEBROU.test(m.titulo) && /truce|ceasefire|tr[ée]gua|cessar-fogo/i.test(m.titulo)).map(veiculo)).size;
}
/** "Rompe a trégua" vira "vem após o fim da trégua". Acusação feita por alguém ("segundo Kiev") fica. */
export function semRomper(texto) {
  return String(texto).split(/(\n+)/).map((par) => (/^\n*$/.test(par) ? par : frasesDe(par).map((f) => (DITO.test(f) ? f : f
    .replace(ROMPE, (_, verbo, nome, onde) => {
      const passado = /ou$|eu$/i.test(verbo);
      const ataque = /\b(?:ataques?|ofensiva|bombardeio|m[íi]sseis)\b/i.test(f.slice(0, onde));
      return `${ataque ? (passado ? 'veio' : 'vem') : (passado ? 'atacou' : 'ataca')} após o fim d${artigo(nome)} ${nome}`;
    })
    .replace(NAO_RESPEITA, (_, nome) => `voltou a atacar depois d${artigo(nome)} ${nome}`))).join(' '))).join('');
}

// ---------- 2. O que os títulos contam e o texto esqueceu ----------

/** Palavras que dois ou mais veículos (um deles hoje) põem no título deste fato e que não estão em parte nenhuma do texto. */
export function faltaDosTitulos(tituloNosso, textoInteiro, materias) {
  const nosso = fortes(tituloNosso);
  const temos = new Set(semAcento(textoInteiro).split(/\W+/).map((p) => p.slice(0, 5)));
  const doFato = materias.filter((m) => emPortugues(m) && fortes(m.titulo).filter((p) => nosso.includes(p)).length >= 2);
  const onde = {};
  for (const m of doFato) for (const p of fortes(m.titulo)) if (!temos.has(p)) (onde[p] ||= []).push(m);
  return Object.entries(onde).filter(([, ms]) => new Set(ms.map(veiculo)).size >= 2 && ms.some((m) => !m.antes)).map(([raiz, ms]) => ({ raiz, titulo: ms[0].titulo, materia: ms[0] }));
}
/** O revisor pode completar uma frase com o que faltou, e só com isso. */
export function omissaoCerta(p, faltas) {
  const antes = String(p.trecho || '').trim().replace(/[.!?]+$/, ''); const depois = String(p.correcao || '').trim();
  if (p.onde !== 'oQueAconteceu' || !antes || !depois.startsWith(antes)) return false;
  const novo = depois.slice(antes.length);
  const f = faltas.find((x) => fortes(novo).includes(x.raiz));
  if (!f || novo.split(/\s+/).length > 32) return false;
  const la = new Set(semAcento(faltas.map((x) => lida(x.materia)).join(' ')).split(/\W+/).map((x) => x.slice(0, 5)));
  const palavras = fortes(novo);
  return palavras.filter((x) => !la.has(x)).length <= palavras.length * 0.25;
}

// ---------- 3. "Sem fonte" vale para a edição inteira ----------

// O mesmo órgão, em português e em inglês
const ORGAOS = [
  ['ministério da defesa', /minist[ée]rio da defesa|defen[cs]e ministry|ministry of defen[cs]e/i],
  ['relações exteriores', /minist[ée]rio d(?:as|os) (?:rela[çc][õo]es|neg[óo]cios) (?:exteriores|estrangeiros)|chancelaria|foreign ministry|ministry of foreign affairs/i],
  ['ONU', /\bONU\b|na[çc][õo]es unidas|\bUN\b|united nations/],
  ['União Europeia', /\bUE\b|uni[ãa]o europeia|\bEU\b|european union/i],
  ['Otan', /\bOtan\b|\bNATO\b/i],
  ['Casa Branca', /casa branca|white house/i],
  // Países que a conferência das manchetes ainda não conhece
  ['Finlândia', /(?<!\p{L})(?:finl[âa]ndia|finland[eê]s\w*|finland|finnish)(?!\p{L})/iu],
  ['Suécia', /(?<!\p{L})(?:su[ée]cia|suec[oa]s?|sweden|swedish)(?!\p{L})/iu],
  ['Noruega', /(?<!\p{L})(?:noruega|noruegu[eê]s\w*|norway|norwegian)(?!\p{L})/iu],
  ['Estônia', /(?<!\p{L})(?:est[ôo]nia\w*|estonia\w*)(?!\p{L})/iu],
  ['Letônia', /(?<!\p{L})(?:let[ôo]nia|let[ãa]o|latvia\w*)(?!\p{L})/iu],
  ['Lituânia', /(?<!\p{L})(?:litu[âa]nia|lithuania\w*)(?!\p{L})/iu],
  ['Romênia', /(?<!\p{L})(?:rom[êe]nia|romen[oa]s?|romania\w*)(?!\p{L})/iu],
  ['Hungria', /(?<!\p{L})(?:hungria|h[úu]ngar[oa]s?|hungary|hungarian)(?!\p{L})/iu],
  ['Holanda', /(?<!\p{L})(?:holanda|holand[eê]s\w*|pa[íi]ses baixos|netherlands|dutch)(?!\p{L})/iu],
];
const nomesDe = (t) => [...ordemDosPaises(t).split('>').filter(Boolean), ...ORGAOS.filter(([, r]) => r.test(t)).map(([n]) => n)];
const numerosDe = (t) => String(t || '').match(/\d+(?:[.,]\d+)?/g) || [];

/** Uma matéria fala, no mesmo trecho, de todos os nomes da frase? Devolve o número dela (ou -1). */
export function ondeEsta(frase, materias) {
  const nomes = nomesDe(frase);
  // Com um nome só, ou só com os nomes que toda matéria cita, não dá para dizer que é o mesmo assunto
  const citam = (n) => materias.filter((m) => nomesDe(lida(m)).includes(n)).length;
  if (nomes.length < 2 || !nomes.some((n) => citam(n) && citam(n) <= Math.max(1, materias.length / 2))) return -1;
  return materias.findIndex((m) => {
    const fs = frasesDe(lida(m));
    return fs.some((_, i) => { const janela = fs.slice(i, i + 2).join(' '); const la = nomesDe(janela); return nomes.every((n) => la.includes(n)) && numerosDe(frase).every((n) => lida(m).includes(n)); });
  });
}

const repete = (t) => { const p = semAcento(t).split(/\W+/).filter(Boolean); const vistos = new Set(); return p.some((_, i) => { if (i + 7 > p.length) return false; const k = p.slice(i, i + 7).join(' '); if (vistos.has(k)) return true; vistos.add(k); return false; }); };
const GRANDE = /\b(?:grande|maior|boa) parte\b/i;
const GRANDE_LA = /\b(?:much|most|large parts?) of\b|\b(?:grande|maior|boa) parte\b/i;
const NEGA_FONTE = /\b(?:nenhuma|n[ãa]o\s+(?:mencion|cit|traz|apresent|fala|h[áa]))/i;
const lugar = (obj, onde) => String(onde).split('.').reduce((o, parte) => { const m = parte.match(/^(\w+)\[(\d+)\]$/); return o == null ? o : m ? o[m[1]]?.[Number(m[2])] : o[parte]; }, obj);

/** Recusa a correção do revisor que as matérias desmentem ou que estraga a frase. */
export function correcoesBoas(problemas, d, materias) {
  return problemas.map((p) => {
    const trecho = String(p.trecho || ''); const correcao = String(p.correcao || '');
    const nao = (motivo) => { console.log(`  Correção recusada (${motivo}): ${p.onde}`); return null; };
    if (p.tipo === 'sem_fonte' && !correcao.trim() && NEGA_FONTE.test(p.explicacao || '')) {
      const i = ondeEsta(trecho, materias);
      if (i >= 0) {
        const item = lugar(d, String(p.onde).replace(/\.\w+$/, ''));
        if (item && Array.isArray(item.fontes) && !item.fontes.includes(i) && typeof item.fontes[0] !== 'object') item.fontes.push(i);
        return nao(`está na matéria ${i}, ${veiculo(materias[i])}`);
      }
    }
    if (GRANDE.test(trecho) && correcao && !GRANDE.test(correcao) && materias.some((m) => GRANDE_LA.test(m.titulo))) return nao('um título diz "grande parte"');
    if (p.onde === 'comoCadaLadoVe.ondeConcordam' && /\b(?:aleg\w+|neg(?:a|am|ou)|enquanto|j[áa] a)\b/i.test(correcao)) return { ...p, trecho: d.comoCadaLadoVe?.ondeConcordam || trecho, correcao: '' };
    const atual = lugar(d, p.onde);
    if (typeof atual === 'string' && correcao && atual.includes(trecho) && !repete(atual) && repete(atual.replace(trecho, () => correcao))) return nao('a frase ficaria repetida');
    return p;
  }).filter(Boolean);
}

/** Saiu de um lugar porque matéria nenhuma cita aquele nome? Sai dos outros também. */
export function tirarDeTodos(d, feitos, materias) {
  const tudo = materias.map(lida).join('\n');
  const la = nomesDe(tudo);
  const fora = [...new Set(feitos.filter((f) => f.tipo === 'sem_fonte' && f.depois === '(removido)').flatMap((f) => nomesDe(f.antes)))].filter((n) => !la.includes(n));
  if (!fora.length) return [];
  const ruim = (t) => nomesDe(t).some((n) => fora.includes(n));
  const mais = [];
  const anota = (onde, antes) => mais.push({ onde, tipo: 'sem_fonte', explicacao: `nenhuma matéria cita ${fora.join(', ')}`, antes, depois: '(removido)' });
  for (const campo of ['oQueAconteceu', 'contexto', 'porQueImporta']) {
    if (typeof d[campo] !== 'string') continue;
    const novo = d[campo].split(/\n+/).map((par) => frasesDe(par).filter((f) => !ruim(f)).join(' ')).filter(Boolean).join('\n\n');
    if (novo && novo !== d[campo] && ruim(d[campo])) { anota(campo, frasesDe(d[campo]).filter(ruim).join(' ')); d[campo] = novo; }
  }
  for (const [campo, chave] of [['cadeia', 'passo'], ['afirmacoes', 'texto'], ['quemDisse', 'disse'], ['linhaDoTempo', 'oQue'], ['pontos', null]]) {
    if (!Array.isArray(d[campo])) continue;
    d[campo] = d[campo].filter((x, i) => { const t = chave ? `${x.quem || ''} ${x[chave]}` : x; if (!ruim(t)) return true; anota(`${campo}[${i}]`, t); return false; });
  }
  return mais;
}

// ---------- 4. "Só um veículo conta": quem conta é o código ----------

/** Fato marcado como não confirmado que dois veículos em português trazem vira "mais de um veículo conta". */
export function contarVeiculos(d, materias) {
  const mudou = [];
  const pt = materias.map((m, i) => ({ m, i })).filter(({ m }) => !m.antes && emPortugues(m)).map((x) => ({ ...x, raizes: new Set(semAcento(lida(x.m)).split(/\W+/).map((p) => p.slice(0, 5))) }));
  for (const a of d.afirmacoes || []) {
    if (a.tipo !== 'nao_confirmado' || /\b(?:teria|teriam|supost\w+|poss[íi]vel|pode|podem|n[ãa]o)\b/i.test(a.texto)) continue;
    const ps = fortes(a.texto);
    if (ps.length < 4) continue;
    const contam = pt.filter((x) => ps.filter((p) => x.raizes.has(p)).length >= ps.length * 0.75 && numerosDe(a.texto).every((n) => lida(x.m).includes(n)));
    if (new Set(contam.map((x) => veiculo(x.m))).size < 2) continue;
    a.tipo = 'fato'; a.fontes = [...new Set([...(a.fontes || []), ...contam.map((x) => x.i)])];
    mudou.push(`"${a.texto.slice(0, 60)}": ${contam.length} matérias contam → fato`);
  }
  return mudou;
}
