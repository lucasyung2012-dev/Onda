// =============================================================
// desenhos.js — Escolhe os desenhos que combinam com um texto, sem IA.
//
// Cada desenho (assets/desenhos/NOME.svg) tem uma lista de começos de
// palavra. "células-tronco" → microbe; "transplante" → syringe.
// Desenhos: Fluent Emoji, da Microsoft (licença MIT). Bandeiras: flag-icons (MIT).
// =============================================================

const PALAVRAS = {
  'dna': 'dna gene genes genetic genom crispr cromoss hereditar',
  'microbe': 'bacteria virus micro patogen infec dst',
  'microscope': 'pesquis laborator cientif cientist estudo ensaio experiment biolog tecido',
  'petri-dish': 'celula celulas celular cultivo cultura cultivad embriao embriona',
  'test-tube': 'teste quimic amostra compost reagent',
  'syringe': 'vacina injec dose terapia aplicac transplant',
  'pill': 'remedio medicament farmac droga tratament comprimid',
  'stethoscope': 'medico medicina clinic saude consulta sus diagnost',
  'hospital': 'hospital internac leito atendiment',
  'drop-of-blood': 'sangue medula hematopo sanguine',
  'anatomical-heart': 'coracao cardiac cardio',
  'brain': 'cerebr neuro mente inteligencia pensament memoria',
  'bone': 'osso ossea esquelet',
  'lungs': 'pulmao respirat',
  'baby': 'bebe feto nascim gravid aborto crianc',
  'rat': 'rato ratos camundong roedor',
  'money-bag': 'dinheiro fundos financiament investiment riqueza capital recurso verba orcament',
  'coin': 'moeda moedas centavo inflac preco precos custo',
  'bank': 'banco bancos bancari selic central financeir fmi',
  'chart-increasing': 'cresc aument alta sobe subiu crescimento pib expans',
  'chart-decreasing': 'queda caiu reduc recess diminu crise desaceler',
  'receipt': 'imposto tribut nota fiscal arrecad icms iva taxa taxas',
  'credit-card': 'cartao credito divida emprest juro juros',
  'mobile-phone': 'celular-aparelho aplicativo app pix smartphone telefone',
  'currency-exchange': 'cambio dolar troca converter exchange',
  'shopping-cart': 'compra consumo consumid mercado varejo supermercad',
  'classical-building': 'governo congresso senado camara parlament institu supremo tribunal stf minister estado',
  'ballot-box-with-ballot': 'eleic voto votos votac candidat democra urna plebisc',
  'scroll': 'constitu lei leis tratado decreto emenda acordo protocolo document carta',
  'balance-scale': 'justic etica etico moral direito direitos equilibr igualdade julgam juiz',
  'judge': 'judiciar magistrad ministro-do-supremo',
  'handshake': 'parceria aliança alianca cooper negoci paz diploma uniao pacto',
  'globe-showing-americas': 'mundo mundial global planeta internacion paises terra',
  'world-map': 'territor fronteira mapa regiao geograf',
  'military-helmet': 'guerra militar exercito soldado tropa conflito combate otan',
  'crossed-swords': 'batalha disputa rivalid confront briga',
  'bomb': 'bomba explos atomic arma armas armament',
  'rocket': 'foguete espacial missil lancament satelite nasa corrida',
  'satellite': 'satelite-orbita orbita starlink',
  'shield': 'defesa protec seguranca prevenc',
  'dove': 'paz-pomba pacif',
  'crown': 'rei rainha monarqu nobreza imperio coroa luis realeza',
  'castle': 'castelo bastilha medieval feudal',
  'fire': 'fogo incendio queimad calor revolta revoluc',
  'factory': 'industria industrial fabrica produc emiss carbono poluic co2',
  'gear': 'funciona mecanismo sistema processo maquina engrenag',
  'locomotive': 'trem ferrovi vapor locomotiv',
  'light-bulb': 'ideia descob invenc inovac conceito',
  'high-voltage': 'energia eletric energetic luz',
  'radioactive': 'nuclear radioat uranio reator urani',
  'oil-drum': 'petroleo combustivel gasolina oleo barril',
  'wind-face': 'vento eolic',
  'sun': 'sol solar verao aqueciment temperatur',
  'thermometer': 'febre grau graus clima climatic',
  'deciduous-tree': 'floresta arvore amazon desmat vegetac bioma',
  'herb': 'planta natureza ambient ecolog verde sustentav',
  'leopard': 'onca animal animais especie fauna biodivers',
  'tropical-fish': 'peixe oceano marinh rio rios',
  'droplet': 'agua chuva hidric umidade',
  'water-wave': 'onda mar mares nivel-do-mar',
  'iceberg': 'gelo geleira artico',
  'cow': 'gado pecuar boi carne agropec',
  'sheaf-of-rice': 'agricultura colheita soja alimento comida plantac fome graos',
  'hot-beverage': 'cafe',
  'robot': 'robo artificial ia automac algoritm',
  'laptop': 'computador internet digital software dados online tecnolog',
  'mobile-phone-with-arrow': 'transferenc instantan enviar envio',
  'satellite-antenna': 'sinal comunicac antena rede redes conect iot',
  'electric-plug': 'chip semicondut processad sensor dispositiv',
  'locked': 'privacidade criptograf senha sigil protegid',
  'key': 'chave acesso',
  'newspaper': 'noticia jornal imprensa midia reportag',
  'television': 'televis tv transmiss',
  'soccer-ball': 'futebol copa gol fifa jogador selecao',
  'sports-medal': 'olimp medalha atleta esport competi',
  'trophy': 'campeao titulo vitoria campeonat vencer',
  'racing-car': 'formula corrida-de-carro piloto f1 carro automob velocidade',
  'guitar': 'musica bossa violao cancao samba-cancao cantor artista',
  'musical-notes': 'melod ritmo som sonoro',
  'drum': 'samba bateria tambor batuque',
  'party-popper': 'festa carnaval comemor celebr',
  'performing-arts': 'teatro fantasia cultura-popular mascar',
  'clapper-board': 'filme cinema serie',
  'video-game': 'jogo jogos game',
  'books': 'historia livro livros escola educac estud ensino aprend',
  'graduation-cap': 'universid professor formatur harvard stanford',
  'magnifying-glass-tilted-left': 'busca investig analis critic crític cetic revis metodolog meta-anal',
  'warning': 'risco perigo alerta ameac cuidado discrepan falha',
  'prohibited': 'proib restri limit bloque impediment veto',
  'police-officer': 'policia crime crimin faccao faccoes pcc comando trafic',
  'chains': 'escravid prisao preso sanc',
  'people-hugging': 'populac sociedade comunidade familia povo pessoas',
  'busts-in-silhouette': 'grupo grupos participant cidadao cidadaos trabalhad pacient publico',
  'woman-health-worker': 'enfermeir medica-pessoa agencias-de-saude',
  'man-scientist': 'pesquisadores cientistas academ especialist',
  'woman-technologist': 'programad engenheir',
  'office-building': 'empresa empresas companhia corporac industrias biotecnolog privad',
  'church': 'igreja religi religios fe catolic pro-vida',
  'hourglass-not-done': 'tempo espera prazo transic periodo futuro',
  'calendar': 'ano anos data dia seculo decada',
  'seedling': 'cresce-nova regener renov autorrenov surg origem inicio nasce brota',
  'puzzle-piece': 'diferenci tipo tipos parte partes combin pluripot multipot indiferenci',
  'recycling-symbol': 'reprogram ciclo recicl transform convert',
  'house': 'casa casas moradia lar bairro',
  'bust-in-silhouette': 'voce individuo pessoa',
  'airplane': 'viagem aviao voo aereo turismo',
  'ship': 'navio porto comercio export import',
  'package': 'produto mercadoria entrega produtos',
  'bitcoin': 'bitcoin cripto blockchain',
  'egg': 'ovario ovarios ovulo fertil',
  'woman': 'mulher mulheres menstru feminin',
  'old-man': 'idoso envelhec velhice aposent',
  'united-nations': 'onu nacoes',
  'flag-brazil': 'brasil brasileir',
  'flag-united-states': 'eua estadunid americano americana washington fda',
  'flag-china': 'china chines chinesa pequim',
  'flag-russia': 'russia russo russa sovietic urss moscou',
  'flag-european-union': 'europa europeu europeia ue',
  'flag-france': 'franca frances francesa paris',
  'flag-germany': 'alemanha alema alemao berlim',
  'flag-united-kingdom': 'britan inglaterra londres ingles reino',
  'flag-japan': 'japao japones japonesa kyoto quioto toquio',
  'flag-india': 'india indian',
  'flag-ukraine': 'ucrania ucranian kiev',
};

const limpo = (s) => ` ${String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
const LISTA = Object.entries(PALAVRAS).flatMap(([nome, p]) => p.split(' ').map((raiz) => [limpo(raiz).trim(), nome]));

// Reserva por caderno, quando o texto não cita nada desenhável
const DO_CADERNO = {
  geopolitica: ['globe-showing-americas', 'world-map', 'handshake'], brasil: ['flag-brazil', 'classical-building', 'scroll'], historia: ['hourglass-not-done', 'scroll', 'castle'],
  economia: ['coin', 'chart-increasing', 'bank'], ciencia: ['microscope', 'test-tube', 'light-bulb'], tecnologia: ['laptop', 'gear', 'robot'], saude: ['stethoscope', 'pill', 'hospital'],
  cultura: ['performing-arts', 'books', 'party-popper'], esporte: ['sports-medal', 'trophy', 'soccer-ball'], 'meio-ambiente': ['deciduous-tree', 'droplet', 'seedling'],
  educacao: ['graduation-cap', 'books', 'light-bulb'], musica: ['musical-notes', 'guitar', 'drum'], games: ['video-game', 'trophy', 'robot'], cinema: ['clapper-board', 'television', 'performing-arts'],
};

/** Até `quantos` desenhos para o texto, na ordem em que as coisas aparecem nele. */
export function desenhosDe(texto, quantos = 1, { caderno = '', evitar = [] } = {}) {
  const t = limpo(texto);
  const achados = new Map();
  for (const [raiz, nome] of LISTA) {
    // Raiz curta (até 3 letras) precisa ser a palavra inteira: "gol" não é "golpe"
    const i = t.indexOf(raiz.length <= 3 ? ` ${raiz} ` : ` ${raiz}`);
    if (i >= 0 && !evitar.includes(nome) && (!achados.has(nome) || achados.get(nome) > i)) achados.set(nome, i);
  }
  const lista = [...achados].sort((a, b) => a[1] - b[1]).map(([n]) => n);
  for (const n of DO_CADERNO[caderno] || ['light-bulb', 'globe-showing-americas', 'books']) if (lista.length < quantos && !lista.includes(n) && !evitar.includes(n)) lista.push(n);
  for (const n of DO_CADERNO[caderno] || ['light-bulb']) if (lista.length < quantos && !lista.includes(n)) lista.push(n);
  return lista.slice(0, quantos);
}

/** O desenho como recorte de papel (com a borda branca da tesoura). */
export const recorte = (nome, classe = '', estilo = '') => `<img class="recorte ${classe}" src="assets/desenhos/${nome}.svg" alt="" style="${estilo}" decoding="async">`;

/** Borda de papel rasgado (sempre igual para a mesma semente). */
export function rasgado(semente = 1, altura = 7) {
  let n = semente * 9301 + 49297;
  const sorte = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  const cima = []; const baixo = [];
  for (let x = 0; x <= 100; x += 4) {
    cima.push(`${x}% ${(sorte() * altura).toFixed(1)}px`);
    baixo.unshift(`${x}% calc(100% - ${(sorte() * altura).toFixed(1)}px)`);
  }
  return `clip-path:polygon(${[...cima, ...baixo].join(',')})`;
}
