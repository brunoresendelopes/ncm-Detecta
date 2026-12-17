/**
 * Motor NCM — trabalha sobre a base fiscal completa (fiscal-data/fiscal-dataset.json).
 *
 * - Nomenclatura NCM vigente completa (capítulo → posição → subposição → item → subitem)
 * - Busca por código (exato ou prefixo) e por texto, considerando a hierarquia inteira
 *   (ex.: "partes lingoteira" encontra 8454.90.90, cuja descrição própria é só "Outras")
 * - Tolerância a erros de digitação, plural/singular e sinônimos industriais
 * - Dados fiscais por código: IPI (TIPI, com Ex), II (TEC), PIS/COFINS diferenciado, CEST
 *
 * Funções puras: rodam igual no navegador, no servidor e nos testes.
 */

// ---------------------------------------------------------------------------
// Tipos da base
// ---------------------------------------------------------------------------

export type RateValue = number | 'NT' | null;

export interface PisCofinsRule {
  p: string; // prefixo NCM (só dígitos)
  ex?: string;
  t: string; // tipo (monofasica_aliquota_diferenciada, aliquota_zero, suspensao...)
  cst: string;
  tab: string; // tabela SPED
  d: string;
  pis: number | null;
  cof: number | null;
  un?: string;
  ini?: string;
}

export interface FiscalDataset {
  schema: number;
  generatedAt: string;
  meta: {
    ncm: { vigencia: string; ato: string; fonte: string };
    tipi: { ato: string; atualizadoEm: string; fonte: string };
    tec: { ato: string; atualizadoEm: string; fonte: string };
    pisCofins: { atualizadoEm: string; fonte: string };
    cest?: { fonte: string };
    espelho?: string;
  };
  nodes: Array<[string, string, string]>; // [código só dígitos, descrição, início vigência]
  tipi: Record<string, { r?: RateValue; ex?: Array<[string, RateValue, string]> }>;
  tec: Record<string, [number | null, number | null, string]>;
  pisCofins: PisCofinsRule[];
  cest: Array<[string, string, string[]]>;
}

// ---------------------------------------------------------------------------
// Tipos de saída
// ---------------------------------------------------------------------------

export interface NcmNode {
  code: string; // só dígitos
  formatted: string; // 8454.90.90
  description: string; // descrição oficial do nível (ex.: "Outras")
  level: NcmLevel;
  startDate: string;
}

export type NcmLevel = 'capitulo' | 'posicao' | 'subposicao1' | 'subposicao2' | 'item' | 'subitem';

export interface NcmTaxInfo {
  ipi: { rate: RateValue; inTipi: boolean; ex: Array<{ ex: string; rate: RateValue; description: string }> };
  ii: { rate: number | null; tecMercosul: number | null; flag: '' | 'BK' | 'BIT'; inTec: boolean };
  pisCofins: Array<{
    type: string;
    typeLabel: string;
    cst: string;
    spedTable: string;
    description: string;
    pis: number | null;
    cofins: number | null;
    unit?: string;
    ncmPrefix: string;
    ex?: string;
  }>;
  cest: Array<{ cest: string; description: string; matchedPrefix: string; segmentHint?: string }>;
}

export interface NcmInfo {
  code: string;
  formatted: string;
  description: string; // descrição própria
  fullDescription: string; // caminho completo legível
  path: NcmNode[]; // capítulo → ... → o próprio código
  section: { roman: string; title: string };
  isLeaf: boolean; // código de 8 dígitos (utilizável em NF-e)
  startDate: string;
  taxes: NcmTaxInfo | null; // só para códigos de 8 dígitos
}

export interface NcmSearchHit {
  info: NcmInfo;
  score: number;
  coverage: number; // fração dos termos da consulta encontrados
  matchedTerms: string[];
}

export interface NcmSearchResult {
  mode: 'codigo' | 'texto' | 'vazio';
  query: string;
  hits: NcmSearchHit[];
  total: number;
  /** Busca por código de 8 dígitos inexistente */
  notFoundCode?: string;
  /** Nó existente mais próximo quando o código não existe (ex.: a subposição) */
  nearestParent?: NcmInfo;
  /** Termos da consulta sem nenhuma correspondência na nomenclatura */
  unmatchedTerms?: string[];
}

export type CodeValidationStatus = 'valido' | 'inexistente' | 'nao_e_folha' | 'formato_invalido';

export interface CodeValidation {
  input: string;
  code: string;
  formatted: string;
  status: CodeValidationStatus;
  message: string;
  info?: NcmInfo;
  suggestions: NcmInfo[];
}

// ---------------------------------------------------------------------------
// Seções do Sistema Harmonizado
// ---------------------------------------------------------------------------

const SECTIONS: Array<[number, number, string, string]> = [
  [1, 5, 'I', 'Animais vivos e produtos do reino animal'],
  [6, 14, 'II', 'Produtos do reino vegetal'],
  [15, 15, 'III', 'Gorduras e óleos animais, vegetais ou microbianos'],
  [16, 24, 'IV', 'Produtos das indústrias alimentares; bebidas; tabaco'],
  [25, 27, 'V', 'Produtos minerais'],
  [28, 38, 'VI', 'Produtos das indústrias químicas ou conexas'],
  [39, 40, 'VII', 'Plástico, borracha e suas obras'],
  [41, 43, 'VIII', 'Peles, couros e suas obras'],
  [44, 46, 'IX', 'Madeira, cortiça, cestaria'],
  [47, 49, 'X', 'Pastas de madeira, papel e cartão'],
  [50, 63, 'XI', 'Matérias têxteis e suas obras'],
  [64, 67, 'XII', 'Calçados, chapéus, guarda-chuvas'],
  [68, 70, 'XIII', 'Obras de pedra, gesso, cimento; cerâmica; vidro'],
  [71, 71, 'XIV', 'Pérolas, pedras e metais preciosos'],
  [72, 83, 'XV', 'Metais comuns e suas obras'],
  [84, 85, 'XVI', 'Máquinas e aparelhos, material elétrico, e suas partes'],
  [86, 89, 'XVII', 'Material de transporte'],
  [90, 92, 'XVIII', 'Instrumentos de óptica, medida, controle e precisão'],
  [93, 93, 'XIX', 'Armas e munições'],
  [94, 96, 'XX', 'Mercadorias e produtos diversos'],
  [97, 97, 'XXI', 'Objetos de arte, de coleção e antiguidades'],
];

export function sectionForChapter(chapter: string): { roman: string; title: string } {
  const n = Number(chapter.slice(0, 2));
  const s = SECTIONS.find(([a, b]) => n >= a && n <= b);
  return s ? { roman: s[2], title: s[3] } : { roman: '-', title: 'Capítulo especial' };
}

// ---------------------------------------------------------------------------
// Utilidades de código
// ---------------------------------------------------------------------------

export const onlyDigits = (raw: string): string => String(raw || '').replace(/\D/g, '');

/** Formata no padrão do Siscomex: 84, 84.54, 8454.9, 8454.90, 8454.90.1, 8454.90.90 */
export function formatNcm(raw: string): string {
  const d = onlyDigits(raw);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 6) return `${d.slice(0, 4)}.${d.slice(4)}`;
  return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}`;
}

function levelOf(code: string): NcmLevel {
  switch (code.length) {
    case 2:
      return 'capitulo';
    case 4:
      return 'posicao';
    case 5:
      return 'subposicao1';
    case 6:
      return 'subposicao2';
    case 7:
      return 'item';
    default:
      return 'subitem';
  }
}

export const LEVEL_LABEL: Record<NcmLevel, string> = {
  capitulo: 'Capítulo',
  posicao: 'Posição',
  subposicao1: 'Subposição (1º nível)',
  subposicao2: 'Subposição',
  item: 'Item',
  subitem: 'Subitem',
};

const cleanDesc = (d: string): string => d.replace(/^[\s\-–]+/, '').replace(/[:.]$/, '').trim();

// ---------------------------------------------------------------------------
// Texto: normalização, radical, sinônimos
// ---------------------------------------------------------------------------

export const normalizeText = (text: string): string =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const STOPWORDS = new Set(
  'a o as os e de da do das dos em na no nas nos para por com sem ou um uma uns umas que seu sua seus suas mesmo mesma mesmos mesmas outro outra outros outras etc tipo tipos tal como exceto inclusive incluidos incluidas'.split(
    ' '
  )
);

/** Radical simples para português: aproxima plural/singular e variações comuns. */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 3) return w;
  if (w.endsWith('oes') || w.endsWith('aes')) w = w.slice(0, -3) + 'ao';
  else if (w.endsWith('ais')) w = w.slice(0, -3) + 'al';
  else if (w.endsWith('eis')) w = w.slice(0, -3) + 'el';
  else if (w.endsWith('ois')) w = w.slice(0, -3) + 'ol';
  else if (w.endsWith('ns')) w = w.slice(0, -2) + 'm';
  else if (w === 'arvores') w = 'arvore';
  else if (/(ores|eses|azes|ezes|izes|ozes|uzes|ares|ires)$/.test(w) && w.length > 5) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  // gênero: -a/-o finais tratados como equivalentes (lingoteira/lingoteiro, eletrico/eletrica),
  // preservando -ia/-io (polia não vira "poli", correia não vira "correi")
  if (w.length > 4 && ((w.endsWith('a') && !w.endsWith('ia')) || (w.endsWith('o') && !w.endsWith('io')))) {
    w = w.slice(0, -1);
  }
  return w;
}

export function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

/**
 * Sinônimos e termos de chão de fábrica → termos usados na nomenclatura oficial.
 * Cada termo do usuário passa a aceitar qualquer uma das alternativas.
 */
const SYNONYMS: Record<string, string[]> = {
  bucha: ['bronze', 'mancal', 'casquilho', 'manga'],
  bronzina: ['bronze', 'mancal'],
  mancal: ['mancal', 'chumaceira'],
  eixo: ['arvore', 'eixo'],
  acoplamento: ['acoplamento', 'embraiagem'],
  embreagem: ['embraiagem'],
  redutor: ['redutor', 'engrenagem'],
  motoredutor: ['redutor', 'engrenagem'],
  engrenagem: ['engrenagem', 'roda dentada'],
  gaxeta: ['junta', 'gaxeta'],
  retentor: ['junta', 'retentor'],
  oring: ['junta', 'anel'],
  vedacao: ['junta', 'vedacao'],
  rosca: ['roscado', 'roscados'],
  parafuso: ['parafuso'],
  allen: ['parafuso'],
  sextavado: ['parafuso'],
  sextavada: ['porca', 'parafuso'],
  torx: ['parafuso'],
  phillips: ['parafuso'],
  philips: ['parafuso'],
  fenda: ['parafuso'],
  prisioneiro: ['parafuso', 'pino'],
  estojo: ['parafuso', 'pino'],
  estojos: ['parafuso', 'pino'],
  porca: ['porca'],
  arruela: ['arruela', 'anilha'],
  chumbador: ['parafuso', 'pino', 'perno'],
  chapa: ['laminado plano', 'chapa'],
  bobina: ['laminado plano', 'rolo'],
  viga: ['perfil'],
  cantoneira: ['perfil'],
  perfil: ['perfil'],
  tarugo: ['barra', 'tarugo'],
  barra: ['barra'],
  flange: ['flange'],
  curva: ['cotovelo', 'curva'],
  joelho: ['cotovelo'],
  luva: ['luva', 'manga'],
  niple: ['acessorio tubo'],
  estrutura: ['construcao', 'estrutura'],
  galpao: ['construcao pre fabricada'],
  cilindro: ['cilindro', 'movimento retilineo'],
  pistao: ['cilindro', 'movimento retilineo'],
  eletrodo: ['eletrodo'],
  solda: ['soldar', 'soldadura', 'eletrodo'],
  panela: ['colher fundicao', 'cadinho'],
  lingoteira: ['lingoteira'],
  rolo: ['rolo', 'cilindro', 'rolete'],
  rolos: ['rolo', 'cilindro', 'rolete'],
  roldana: ['polia', 'roldana'],
  correia: ['correia'],
  corrente: ['corrente'],
  esteira: ['transportador', 'correia transportadora'],
  transportador: ['transportador'],
  talha: ['talha', 'cadernal'],
  guincho: ['guincho', 'cabrestante'],
  ponte: ['ponte rolante', 'ponte'],
  valvula: ['valvula'],
  registro: ['valvula', 'torneira'],
  bomba: ['bomba'],
  compressor: ['compressor'],
  ventilador: ['ventilador'],
  exaustor: ['ventilador', 'exaustor'],
  trocador: ['trocador calor', 'permutador'],
  queimador: ['queimador'],
  forno: ['forno'],
  caldeira: ['caldeira'],
  mola: ['mola'],
  inox: ['inoxidavel', 'aco'],
  metalica: ['ferro', 'aco', 'metal'],
  metalico: ['ferro', 'aco', 'metal'],
  inoxidavel: ['inoxidavel', 'aco'],
  carbono: ['nao ligado', 'carbono'],
  zincado: ['ferro', 'aco'],
  zincada: ['ferro', 'aco'],
  galvanizado: ['ferro', 'aco'],
  galvanizada: ['ferro', 'aco'],
  bicromatizado: ['ferro', 'aco'],
  bicromatizada: ['ferro', 'aco'],
  fosfatizado: ['ferro', 'aco'],
  fosfatizada: ['ferro', 'aco'],
  temperado: ['aco'],
  temperada: ['aco'],
  aco: ['aco', 'ferro'],
  ferro: ['ferro'],
  fofo: ['ferro fundido'],
  bronze: ['bronze', 'cobre'],
  latao: ['latao', 'cobre'],
  aluminio: ['aluminio'],
  borracha: ['borracha'],
  viton: ['borracha'],
  fkm: ['borracha'],
  nbr: ['borracha'],
  nitrilica: ['borracha'],
  nitrilico: ['borracha'],
  epdm: ['borracha'],
  neoprene: ['borracha'],
  silicone: ['borracha', 'silicone'],
  carbeto: ['carboneto'],
  teflon: ['politetrafluoretileno', 'polimero fluor'],
  ptfe: ['politetrafluoretileno', 'polimero fluor'],
  nylon: ['poliamida'],
  nailon: ['poliamida'],
  poliuretano: ['poliuretano'],
  motor: ['motor'],
  inversor: ['conversor estatico', 'inversor'],
  contatora: ['rele'],
  contator: ['rele'],
  botoeira: ['interruptor', 'comutador'],
  sensor: ['sensor', 'detector'],
  painel: ['quadro', 'painel', 'comando'],
  disjuntor: ['disjuntor'],
  cabo: ['cabo', 'fio'],
  rolamento: ['rolamento'],
  peca: ['parte'],
  pecas: ['parte'],
  reposicao: ['parte'],
  ferramenta: ['ferramenta'],
  broca: ['broca'],
  fresa: ['fresa'],
  pastilha: ['plaqueta', 'pastilha'],
  torno: ['torno'],
  usinagem: ['trabalhar metal', 'maquina ferramenta'],
  celular: ['telefone', 'smartphone'],
  notebook: ['maquina automatica processamento dados', 'portatil'],
  computador: ['maquina automatica processamento dados'],
};

/**
 * Termos técnicos de chão de fábrica fundamentados nas NESH / Soluções de Consulta da RFB
 * que não aparecem literalmente no texto resumido da NCM/TIPI.
 * Só são indexados se o código de 8 dígitos existir no dataset oficial carregado.
 */
const NESH_DIRECT_INDEX: Array<[string[], Array<[string, number]>]> = [
  // NESH 84.87: lubrificadores não automáticos (graxeiras, bicos/pinos graxeiros)
  [['graxeira', 'graxeiro', 'lubrificador'], [['84879000', 1], ['84818099', 0.65], ['84813000', 0.58]]],
  // Selos mecânicos (8484.20.00) e anéis de carboneto
  [['carbeto', 'silicio'], [['84842000', 0.72], ['69091230', 0.65]]],
  // Retentores e anéis O-ring de elastômero (4016.93.00 / NESH 84.87 para retentor com carcaça)
  [['retentor'], [['40169300', 1], ['84879000', 0.78], ['84849000', 0.65]]],
  [['oring'], [['40169300', 1], ['40169990', 0.58]]],
  [['viton', 'epdm', 'neoprene', 'nitrilica', 'nitrilico', 'fkm', 'nbr'], [['40169300', 0.85], ['40169990', 0.62]]],
  // Anéis elásticos de retenção (DIN 471 / 472 / Seeger)
  [['seeger'], [['73182900', 1], ['73209000', 0.82], ['73182400', 0.72]]],
  // Abraçadeiras industriais (7326.90.90 aço/inox, 3926.90.90 plásticas)
  [['abracadeira', 'abracadeiras'], [['73269090', 1], ['39269090', 0.72]]],
  // Niples e conexões tubulares roscadas de aço
  [['niple', 'niples'], [['73079200', 0.95], ['73079900', 0.95], ['73072200', 0.78], ['73072900', 0.78], ['73071920', 0.72]]],
  // Pinhões e rodas dentadas (8483.40.90 / 8483.90.00)
  [['pinhao', 'pinhoes'], [['84834090', 0.92], ['84839000', 0.88]]],
  // Contatores e botoeiras industriais (85.36)
  [['contatora', 'contatoras', 'contator', 'contatores'], [['85364900', 1], ['85364100', 0.95]]],
  [['botoeira', 'botoeiras'], [['85365090', 1]]],
  // Sensores de proximidade indutivos / capacitivos (NESH 85.36)
  [['indutivo', 'indutiva', 'capacitivo', 'capacitiva', 'proximidade'], [['85365090', 0.98], ['90318099', 0.75], ['85437099', 0.65]]],
  // Termopares e PT100 industriais (9025.19.90 / 9025.90.10 além de 8548.00.10 para gás)
  [['termopar', 'termopares', 'pt100', 'termoelemento'], [['90251990', 0.98], ['90259010', 0.92], ['85480010', 0.65]]],
  // Rolamentos autocompensadores (roletes em forma de tonel = 8482.30.00)
  [['autocompensador', 'autocompensadores'], [['84823000', 1], ['84821090', 0.72]]],
];

// ---------------------------------------------------------------------------
// Índice
// ---------------------------------------------------------------------------

interface Posting {
  leaf: number;
  weight: number;
}

export interface NcmIndex {
  dataset: FiscalDataset;
  byCode: Map<string, [string, string, string]>;
  leaves: string[]; // códigos de 8 dígitos, ordenados
  childrenOf: Map<string, string[]>;
  vocabulary: string[];
  postings: Map<string, Posting[]>;
  /** Peso por raridade (0,35 a 1): palavras raras ("lingoteira") pesam mais que comuns ("aço") */
  rarity: Map<string, number>;
}

function parentCodes(code: string, byCode: Map<string, unknown>): string[] {
  const parents: string[] = [];
  for (const len of [2, 4, 5, 6, 7]) {
    if (len >= code.length) break;
    const p = code.slice(0, len);
    if (byCode.has(p)) parents.push(p);
  }
  return parents;
}

// Peso pelo nível da nomenclatura onde a palavra aparece: quanto mais específico, mais pesa.
// (um subitem "Outras" herda o peso do nível que realmente o descreve)
const LEVEL_WEIGHTS: Record<number, number> = { 2: 0.3, 4: 0.6, 5: 0.75, 6: 0.85, 7: 0.92, 8: 1 };

/**
 * Extrai tokens com peso ajustado ao papel gramatical na descrição oficial da NCM:
 * - remove referências cruzadas de códigos ("subposição 8901.20") para não poluir busca por números;
 * - atenua cláusulas de exceção ("exceto..."), itens acessórios ("mesmo com...") e complementos ("para...").
 */
function extractWeightedNcmTokens(rawDescription: string, levelWeight: number): Array<[string, number]> {
  const withoutCodeRefs = String(rawDescription || '').replace(/\b\d{2,4}\.\d{2}(?:\.\d{2})?\b/g, ' ');
  const tokens = tokenize(withoutCodeRefs);
  const out: Array<[string, number]> = [];
  let factor = 1;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    if (tok === 'exceto' || tok === 'excluindo' || (tok === 'com' && next === 'excecao')) {
      factor = Math.min(factor, 0.12);
      continue;
    }
    if (tok === 'mesmo' && next === 'com') {
      factor = Math.min(factor, 0.25);
      continue;
    }
    if (tok === 'por' && next === 'meio') {
      factor = Math.min(factor, 0.35);
      continue;
    }
    // Em frases "X para Y" no nível de subitem/item, Y é finalidade/aplicação e pesa menos que o núcleo X
    if (factor === 1 && tok === 'para' && levelWeight >= 0.75) {
      factor = 0.65;
    }
    out.push([stem(tok), levelWeight * factor]);
  }
  return out;
}

export function buildNcmIndex(dataset: FiscalDataset): NcmIndex {
  const byCode = new Map<string, [string, string, string]>();
  for (const n of dataset.nodes) byCode.set(n[0], n);

  const childrenOf = new Map<string, string[]>();
  for (const n of dataset.nodes) {
    const parents = parentCodes(n[0], byCode);
    const parent = parents[parents.length - 1];
    if (parent) {
      const arr = childrenOf.get(parent) || [];
      arr.push(n[0]);
      childrenOf.set(parent, arr);
    }
  }

  const leaves = dataset.nodes
    .map((n) => n[0])
    .filter((c) => c.length === 8)
    .sort();
  const postings = new Map<string, Posting[]>();

  const leafIndexByCode = new Map<string, number>();
  leaves.forEach((code, leafIdx) => {
    leafIndexByCode.set(code, leafIdx);
    const chain = [code, ...parentCodes(code, byCode).reverse()]; // próprio, pai, avô...
    const best = new Map<string, number>();
    chain.forEach((c) => {
      const w = LEVEL_WEIGHTS[c.length] ?? 0.5;
      for (const [s, weighted] of extractWeightedNcmTokens(byCode.get(c)![1], w)) {
        if ((best.get(s) || 0) < weighted) best.set(s, weighted);
      }
    });
    best.forEach((weight, word) => {
      const list = postings.get(word) || [];
      list.push({ leaf: leafIdx, weight });
      postings.set(word, list);
    });
  });

  // Injeta vocabulário técnico NESH/RFB validado contra o dataset vigente
  for (const [rawKeys, targets] of NESH_DIRECT_INDEX) {
    for (const rawKey of rawKeys) {
      const key = stem(normalizeText(rawKey));
      if (!key) continue;
      const list = postings.get(key) || [];
      for (const [code, weight] of targets) {
        const leafIdx = leafIndexByCode.get(code);
        if (leafIdx === undefined) continue;
        const existing = list.find((p) => p.leaf === leafIdx);
        if (existing) existing.weight = Math.max(existing.weight, weight);
        else list.push({ leaf: leafIdx, weight });
      }
      if (list.length) postings.set(key, list);
    }
  }

  const rarity = new Map<string, number>();
  const maxIdf = Math.log(1 + leaves.length);
  postings.forEach((list, word) => {
    const idf = Math.log(1 + leaves.length / list.length) / maxIdf;
    rarity.set(word, 0.35 + 0.65 * idf);
  });

  return {
    dataset,
    byCode,
    leaves,
    childrenOf,
    vocabulary: Array.from(postings.keys()),
    postings,
    rarity,
  };
}

// ---------------------------------------------------------------------------
// Ficha de um código
// ---------------------------------------------------------------------------

const PIS_COFINS_LABELS: Record<string, string> = {
  monofasica_aliquota_diferenciada: 'Monofásico — alíquota diferenciada (CST 02/04)',
  monofasica_aliquota_por_unidade: 'Monofásico — alíquota por unidade (CST 03/04)',
  substituicao_tributaria: 'Substituição tributária de PIS/COFINS (CST 05)',
  aliquota_zero: 'Alíquota zero (CST 06)',
  isencao: 'Isenção (CST 07)',
  nao_incidencia: 'Não incidência (CST 08)',
  suspensao: 'Suspensão (CST 09)',
  aliquota_diferenciada: 'Alíquota diferenciada (CST 02)',
};

function toNode(n: [string, string, string]): NcmNode {
  return {
    code: n[0],
    formatted: formatNcm(n[0]),
    description: n[1],
    level: levelOf(n[0]),
    startDate: n[2],
  };
}

export function getTaxInfo(index: NcmIndex, code: string): NcmTaxInfo {
  const { tipi, tec, pisCofins, cest } = index.dataset;
  const t = tipi[code];
  const tc = tec[code];
  return {
    ipi: {
      rate: t?.r ?? null,
      inTipi: Boolean(t && t.r !== undefined),
      ex: (t?.ex || []).map(([ex, rate, description]) => ({ ex, rate, description })),
    },
    ii: {
      rate: tc ? tc[0] : null,
      tecMercosul: tc ? tc[1] : null,
      flag: (tc?.[2] || '') as '' | 'BK' | 'BIT',
      inTec: Boolean(tc),
    },
    pisCofins: pisCofins
      .filter((r) => code.startsWith(r.p))
      .map((r) => ({
        type: r.t,
        typeLabel: PIS_COFINS_LABELS[r.t] || r.t,
        cst: r.cst,
        spedTable: r.tab,
        description: r.d,
        pis: r.pis,
        cofins: r.cof,
        unit: r.un,
        ncmPrefix: formatNcm(r.p),
        ex: r.ex,
      })),
    cest: (cest || [])
      .map(([c, description, prefixes]) => {
        // ignora vínculos por capítulo inteiro (venda porta a porta, anexo genérico)
        const matched = prefixes.filter((p) => p.length >= 4 && code.startsWith(p)).sort((a, b) => b.length - a.length)[0];
        if (!matched) return null;
        const seg = c.slice(0, 2);
        return {
          cest: c,
          description,
          matchedPrefix: formatNcm(matched),
          segmentHint:
            seg === '01'
              ? 'Autopeças — só se a peça for destinada a veículo automotor'
              : seg === '10'
                ? 'Materiais de construção e congêneres'
                : undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
  };
}

export function getNcmInfo(index: NcmIndex, rawCode: string): NcmInfo | null {
  const code = onlyDigits(rawCode);
  const node = index.byCode.get(code);
  if (!node) return null;
  const path = [...parentCodes(code, index.byCode), code].map((c) => toNode(index.byCode.get(c)!));
  const meaningful = path.filter((p) => p.level !== 'capitulo').map((p) => cleanDesc(p.description));
  return {
    code,
    formatted: formatNcm(code),
    description: cleanDesc(node[1]),
    fullDescription: meaningful.join(' › '),
    path,
    section: sectionForChapter(code),
    isLeaf: code.length === 8,
    startDate: node[2],
    taxes: code.length === 8 ? getTaxInfo(index, code) : null,
  };
}

export function getChildren(index: NcmIndex, rawCode: string): NcmNode[] {
  const code = onlyDigits(rawCode);
  if (!code) {
    return index.dataset.nodes.filter((n) => n[0].length === 2).map(toNode);
  }
  return (index.childrenOf.get(code) || []).map((c) => toNode(index.byCode.get(c)!));
}

export function leavesUnder(index: NcmIndex, prefix: string): string[] {
  const p = onlyDigits(prefix);
  // busca binária no array ordenado
  let lo = 0;
  let hi = index.leaves.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (index.leaves[mid] < p) lo = mid + 1;
    else hi = mid;
  }
  const out: string[] = [];
  for (let i = lo; i < index.leaves.length && index.leaves[i].startsWith(p); i++) out.push(index.leaves[i]);
  return out;
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------

export function levenshtein(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
      if (prev[j] < rowMin) rowMin = prev[j];
    }
    if (rowMin > max) return max + 1;
  }
  return prev[b.length];
}

/** Palavras do vocabulário que correspondem a um termo, com fator de qualidade. */
function expandTerm(index: NcmIndex, term: string, approximate = true): Map<string, number> {
  const out = new Map<string, number>();
  const s = stem(term);
  const add = (w: string, q: number) => {
    if ((out.get(w) || 0) < q) out.set(w, q);
  };
  if (index.postings.has(s)) {
    add(s, 1);
    return out; // correspondência exata no vocabulário não deve sofrer ruído de Levenshtein (ex.: correia -> correr)
  }
  if (!approximate || /^\d+$/.test(s)) return out;
  const maxDist = s.length >= 8 ? 2 : s.length >= 5 ? 1 : 0;
  for (const w of index.vocabulary) {
    if (w === s) continue;
    // Prefixo exige ao menos 5 caracteres para evitar que palavras curtas ("din", "aco") virem "dinamo", "acoplamento"
    if (s.length >= 5 && w.startsWith(s)) add(w, 0.65);
    else if (maxDist > 0 && Math.abs(w.length - s.length) <= maxDist && w[0] === s[0]) {
      if (levenshtein(s, w, maxDist) <= maxDist) add(w, 0.55);
    }
  }
  return out;
}

function termAlternatives(term: string, otherTerms: string[]): string[][] {
  // cada alternativa pode ter várias palavras (todas devem existir).
  // Sinônimos que repetem outro termo da própria consulta são ignorados (evita contar duas vezes).
  const others = new Set(otherTerms.filter((t) => t !== term).map(stem));
  const syn = SYNONYMS[term] || SYNONYMS[stem(term)] || [];
  const alts = [[term], ...syn.map((s) => tokenize(s)).filter((a) => !a.every((w) => others.has(stem(w))))];
  const seen = new Set<string>();
  return alts.filter((a) => {
    const k = a.join(' ');
    if (!a.length || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const SPEC_NOISE_WORDS = new Set([
  'din', 'iso', 'abnt', 'nbr', 'astm', 'ansi', 'asme', 'api', 'sae', 'aisi', 'nema', 'jis', 'iec', 'nfpa', 'asa', 'ul', 'ce',
  'dn', 'pn', 'sch', 'schedule', 'bsp', 'bspt', 'npt', 'unc', 'unf', 'wog', 'bw', 'sw', 'rf', 'ff', 'te', 'tm',
  'mm', 'cm', 'km', 'kg', 'mg', 'ml', 'kv', 'kva', 'kw', 'cv', 'hp', 'rpm', 'hz', 'bar', 'psi', 'mpa', 'kpa', 'lbs', 'lb', 'pol', 'vac', 'vdc', 'ca', 'cc',
  'classe', 'mod', 'modelo', 'cod', 'ref', 'serie', 'grau', 'linha',
  'preto', 'preta', 'branco', 'branca', 'azul', 'cinza', 'vermelho', 'vermelha', 'verde', 'amarelo', 'amarela', 'laranja', 'prata',
  'reta', 'reto', 'angulada', 'angulado', 'graus', 'duplo', 'dupla', 'simples', 'tripartida', 'bipartida', 'monobloco',
  'paralela', 'paralelo', 'canal', 'canais', 'passo',
  'pnp', 'npn', 'na', 'nf', 'tripolar', 'bipolar', 'monopolar', 'tetrapolar', 'cogumelo', 'glicerina', 'trama', 'tramas',
  'allen', 'rapido', 'rapida', 'sobrecarga',
]);

const MATERIAL_WORDS = new Set([
  'aco', 'ferro', 'inox', 'inoxidavel', 'carbono', 'bronze', 'cobre', 'latao', 'aluminio',
  'borracha', 'viton', 'epdm', 'neoprene', 'nitrilica', 'nitrilico', 'plastico', 'poliamida', 'nylon', 'nailon', 'ptfe', 'teflon', 'poliuretano',
  'madeira', 'vidro', 'papel', 'textil', 'metalica', 'metalico',
  'zincado', 'zincada', 'galvanizado', 'galvanizada', 'bicromatizado', 'bicromatizada', 'fosfatizado', 'fosfatizada',
]);

const MACHINE_SCREW_SIGNALS = new Set([
  'allen', 'sextavado', 'sextavada', 'cilindrica', 'chata', 'abaulada', 'fenda',
  'phillips', 'philips', 'torx', 'metrico', 'prisioneiro', 'estojo', 'estojos',
]);

function isSpecNoiseToken(tok: string): boolean {
  if (/^\d+$/.test(tok)) return true; // números soltos (20, 7991, 150, 316, 1020)
  if (/^(?=.*[a-z])(?=.*\d)[a-z0-9]+$/.test(tok)) return true; // medidas/códigos (m6, m10, 30kv, 09m, 2rs, e7018, 100r2)
  if (/^z\d+$/.test(tok)) return true; // dentes (z20)
  return SPEC_NOISE_WORDS.has(tok);
}

export function searchNcm(index: NcmIndex, rawQuery: string, limit = 40): NcmSearchResult {
  const query = String(rawQuery || '').trim();
  if (!query) return { mode: 'vazio', query, hits: [], total: 0 };

  // ---------- busca por código ----------
  const compact = query.replace(/[\s.\-/]/g, '');
  if (/^\d{2,8}$/.test(compact)) {
    const node = index.byCode.get(compact);
    const leafCodes = leavesUnder(index, compact);
    if (node || leafCodes.length) {
      const codes = node && compact.length === 8 ? [compact] : leafCodes;
      const hits = codes.slice(0, limit * 5).map((c) => ({
        info: getNcmInfo(index, c)!,
        score: 1,
        coverage: 1,
        matchedTerms: [compact],
      }));
      return { mode: 'codigo', query, hits, total: codes.length };
    }
    // não existe: procura o ancestral mais próximo para sugerir
    let nearest: NcmInfo | undefined;
    for (let len = compact.length - 1; len >= 2; len--) {
      const info = getNcmInfo(index, compact.slice(0, len));
      if (info) {
        nearest = info;
        break;
      }
    }
    const siblings = nearest ? leavesUnder(index, nearest.code) : [];
    return {
      mode: 'codigo',
      query,
      hits: siblings.slice(0, limit).map((c) => ({ info: getNcmInfo(index, c)!, score: 0, coverage: 0, matchedTerms: [] })),
      total: siblings.length,
      notFoundCode: formatNcm(compact),
      nearestParent: nearest,
    };
  }

  // ---------- busca por texto ----------
  const normQuery = normalizeText(query);
  const allTerms = Array.from(new Set(tokenize(query)));
  if (allTerms.length === 0) return { mode: 'texto', query, hits: [], total: 0 };

  const termSet = new Set(allTerms);
  const hasThreadPitch = /\b\d+\s+fios\b/.test(normQuery);
  const hasPipeOrGreaseCue =
    termSet.has('graxeira') || termSet.has('graxeiras') || termSet.has('graxeiro') || termSet.has('graxeiros') ||
    termSet.has('bsp') || termSet.has('npt') || termSet.has('bspt') || termSet.has('pol') ||
    termSet.has('niple') || termSet.has('niples') || termSet.has('galvanizada') || termSet.has('galvanizado') ||
    termSet.has('abracadeira') || termSet.has('abracadeiras') ||
    allTerms.some((t) => /^m\d{1,2}$/.test(t));

  const isContextualNoise = (tok: string): boolean => {
    if (isSpecNoiseToken(tok)) return true;
    if (hasThreadPitch && tok === 'fios') return true;
    if (hasPipeOrGreaseCue && tok === 'rosca') return true;
    if ((termSet.has('correia') || termSet.has('correias')) && tok === 'perfil') return true;
    if ((termSet.has('botoeira') || termSet.has('botoeiras') || (termSet.has('chave') && termSet.has('emergencia'))) && (tok === 'emergencia' || tok === 'fim')) return true;
    if ((termSet.has('abracadeira') || termSet.has('abracadeiras')) && tok === 'fim') return true;
    if ((termSet.has('contatora') || termSet.has('contatoras') || termSet.has('contator') || termSet.has('contatores')) && tok === 'bobina') return true;
    return false;
  };

  const lexicalTerms = allTerms.filter((t) => !isContextualNoise(t));
  const specTerms = allTerms.filter((t) => isContextualNoise(t));
  const terms = lexicalTerms.length > 0 ? lexicalTerms : allTerms;

  // Sinais NESH / contexto industrial
  const isGreaseNipple = termSet.has('graxeira') || termSet.has('graxeiras') || termSet.has('graxeiro') || termSet.has('graxeiros');
  const isMechanicalSeal =
    (termSet.has('selo') || termSet.has('selos')) &&
    (termSet.has('mecanico') || termSet.has('mecanica') || termSet.has('eixo') || termSet.has('bomba') || termSet.has('carbeto') || termSet.has('silicio') || termSet.has('ceramica') || termSet.has('viton'));
  const isOring =
    termSet.has('oring') ||
    ((termSet.has('anel') || termSet.has('aneis')) &&
      (termSet.has('borracha') || termSet.has('viton') || termSet.has('nbr') || termSet.has('epdm') || termSet.has('nitrilica') || termSet.has('nitrilico') || termSet.has('silicone') || termSet.has('vedacao')));
  const isCirclip =
    termSet.has('seeger') ||
    ((termSet.has('anel') || termSet.has('aneis')) &&
      (termSet.has('elastico') || termSet.has('elastica') || termSet.has('retencao') || (termSet.has('din') && (termSet.has('471') || termSet.has('472')))));
  const isClamp = termSet.has('abracadeira') || termSet.has('abracadeiras');
  const isQuickCoupler =
    termSet.has('engate') &&
    (termSet.has('rapido') || termSet.has('hidraulico') || termSet.has('hidraulica') || termSet.has('pneumatico') || termSet.has('pneumatica') || termSet.has('bsp') || termSet.has('npt') || termSet.has('aco') || termSet.has('latao') || termSet.has('inox'));
  const isHydraulicHose =
    (termSet.has('mangueira') || termSet.has('mangueiras')) &&
    (termSet.has('hidraulica') || termSet.has('hidraulico') || termSet.has('sae') || termSet.has('trama') || termSet.has('tramas') || termSet.has('aco') || termSet.has('borracha') || allTerms.some((t) => /^100r/.test(t)));
  const isPipeFitting =
    (termSet.has('luva') || termSet.has('luvas') || termSet.has('niple') || termSet.has('niples') || termSet.has('uniao') || termSet.has('cotovelo') || termSet.has('joelho') || termSet.has('flange') || termSet.has('flanges') || termSet.has('reducao') || termSet.has('tampao') || termSet.has('bujao')) &&
    (termSet.has('bsp') || termSet.has('npt') || termSet.has('bspt') || termSet.has('pol') || termSet.has('rosca') || termSet.has('galvanizada') || termSet.has('galvanizado') || termSet.has('aco') || termSet.has('carbono') || termSet.has('inox') || termSet.has('inoxidavel') || termSet.has('ferro') || termSet.has('sch') || termSet.has('schedule') || termSet.has('bw') || termSet.has('sw') || termSet.has('tubo') || termSet.has('tubulacao') || termSet.has('niple') || termSet.has('niples'));
  const isMechanicalPinion =
    (termSet.has('pinhao') || termSet.has('pinhoes')) &&
    (termSet.has('engrenagem') || termSet.has('engrenagens') || termSet.has('asa') || termSet.has('aco') || termSet.has('corrente') || termSet.has('redutor') || termSet.has('transmissao') || termSet.has('dentes') || allTerms.some((t) => /^z\d+$/.test(t)));
  const isContactor = termSet.has('contatora') || termSet.has('contatoras') || termSet.has('contator') || termSet.has('contatores');
  const isIndustrialSwitch =
    termSet.has('botoeira') || termSet.has('botoeiras') ||
    (termSet.has('fim') && termSet.has('curso')) ||
    (termSet.has('chave') && (termSet.has('seletora') || termSet.has('emergencia') || termSet.has('partida')));
  const isProximitySensor =
    termSet.has('sensor') &&
    (termSet.has('indutivo') || termSet.has('indutiva') || termSet.has('capacitivo') || termSet.has('capacitiva') || termSet.has('proximidade') || termSet.has('fotoeletrico') || termSet.has('pnp') || termSet.has('npn') || termSet.has('ultrassonico') || termSet.has('magnetico'));
  const isThermocouple = termSet.has('termopar') || termSet.has('termopares') || termSet.has('pt100') || termSet.has('termoelemento');
  const isGasApplianceThermocouple = termSet.has('gas') || termSet.has('fogao') || termSet.has('aquecedor') || termSet.has('queimador');
  const isSphericalRollerBearing =
    (termSet.has('rolamento') || termSet.has('rolamentos')) &&
    termSet.has('autocompensador') &&
    (termSet.has('rolo') || termSet.has('rolos') || termSet.has('rolete') || termSet.has('roletes') || allTerms.some((t) => /^2[23]\d{3}$/.test(t)));
  const isTransmissionBelt = (termSet.has('correia') || termSet.has('correias')) && !termSet.has('transportadora') && !termSet.has('esteira');

  // Âncora: primeiro termo substantivo (não material) define o gênero da mercadoria (RGI 1),
  // priorizando o termo específico em compostos técnicos (ex.: "Bico graxeiro" -> "graxeiro", "Anel oring" -> "oring")
  let anchorTerm = terms.find((t) => !MATERIAL_WORDS.has(t) && !MATERIAL_WORDS.has(stem(t))) || terms[0];
  if (isGreaseNipple) {
    anchorTerm = terms.find((t) => t.startsWith('graxeir')) || anchorTerm;
  } else if (isOring) {
    anchorTerm = terms.find((t) => t === 'oring') || terms.find((t) => t === 'viton' || t === 'borracha' || t === 'vedacao') || anchorTerm;
  } else if (isCirclip) {
    anchorTerm = terms.find((t) => t === 'seeger' || t.startsWith('elastic') || t === 'retencao') || anchorTerm;
  }
  const anchorIsAnchored = new Set<number>();

  const leafScores = new Map<number, { score: number; matched: Set<string>; weight: number }>();
  const unmatched: string[] = [];

  const termWeight = new Map<string, number>();
  terms.forEach((term, idx) => {
    let w = index.rarity.get(stem(term)) ?? 0;
    if (!w) {
      expandTerm(index, term).forEach((q, word) => {
        w = Math.max(w, (index.rarity.get(word) ?? 1) * q);
      });
    }
    const baseRarity = w || 0.75;
    const posMultiplier = idx === 0 ? 1.55 : idx === 1 ? 1.2 : idx === 2 ? 1.0 : 0.85;
    const matMultiplier = idx > 0 && (MATERIAL_WORDS.has(term) || MATERIAL_WORDS.has(stem(term))) ? 0.75 : 1.0;
    const anchorBoost = term === anchorTerm ? 1.25 : 1.0;
    termWeight.set(term, baseRarity * posMultiplier * matMultiplier * anchorBoost);
  });
  const totalWeight = terms.reduce((sum, t) => sum + (termWeight.get(t) || 1), 0);

  for (const term of terms) {
    const perLeaf = new Map<number, number>();
    const alts = termAlternatives(term, terms);
    alts.forEach((alt, altIdx) => {
      const isOriginal = alt.length === 1 && alt[0] === term;
      const altFactor = isOriginal ? 1 : altIdx === 1 ? 0.85 : 0.62;
      let altLeaf: Map<number, number> | null = null;
      for (const word of alt) {
        const wordLeaf = new Map<number, number>();
        expandTerm(index, word, isOriginal).forEach((quality, vocabWord) => {
          const rarity = index.rarity.get(vocabWord) ?? 1;
          for (const p of index.postings.get(vocabWord) || []) {
            const v = p.weight * quality * rarity;
            if ((wordLeaf.get(p.leaf) || 0) < v) wordLeaf.set(p.leaf, v);
          }
        });
        if (altLeaf === null) altLeaf = wordLeaf;
        else {
          const merged = new Map<number, number>();
          altLeaf.forEach((v, leaf) => {
            const w = wordLeaf.get(leaf);
            if (w !== undefined) merged.set(leaf, (v + w) / 2);
          });
          altLeaf = merged;
        }
      }
      altLeaf?.forEach((v, leaf) => {
        const val = v * altFactor;
        if ((perLeaf.get(leaf) || 0) < val) perLeaf.set(leaf, val);
      });
    });

    if (perLeaf.size === 0) unmatched.push(term);
    perLeaf.forEach((v, leaf) => {
      if (term === anchorTerm) anchorIsAnchored.add(leaf);
      const entry = leafScores.get(leaf) || { score: 0, matched: new Set<string>(), weight: 0 };
      entry.score += v;
      entry.matched.add(term);
      entry.weight += termWeight.get(term) || 1;
      leafScores.set(leaf, entry);
    });
  }

  // Bônus secundário leve por tokens de especificação (nunca cria resultado sozinho)
  if (specTerms.length > 0 && lexicalTerms.length > 0) {
    for (const sp of specTerms) {
      if (!/^\d+$/.test(sp) && sp.length < 3) continue;
      const s = stem(sp);
      for (const p of index.postings.get(s) || []) {
        const entry = leafScores.get(p.leaf);
        if (entry) entry.score += 0.04 * p.weight;
      }
    }
  }

  // Sinais contextuais industriais (fixadores metálicos, aço carbono vs inox/não ferrosos, compostos NESH)
  const asksForWoodOrSelfDrill = termSet.has('madeira') || termSet.has('autoperfurante') || termSet.has('autoperfurantes') || termSet.has('brocante') || termSet.has('autobrocante');
  const asksForNonFerrous = termSet.has('cobre') || termSet.has('latao') || termSet.has('bronze') || termSet.has('aluminio') || termSet.has('niquel') || termSet.has('zinco') || termSet.has('plastico') || termSet.has('nylon');
  const asksForInox = termSet.has('inox') || termSet.has('inoxidavel');
  const asksForNutOrWasher = anchorTerm === 'porca' || anchorTerm === 'porcas' || anchorTerm === 'arruela' || anchorTerm === 'arruelas';
  const hasScrewIntent =
    !asksForNutOrWasher &&
    (termSet.has('parafuso') || termSet.has('parafusos') ||
      Array.from(termSet).some((t) => MACHINE_SCREW_SIGNALS.has(t) && t !== 'sextavada'));
  const hasMachineScrewSignal =
    !asksForNutOrWasher &&
    (Array.from(termSet).some((t) => MACHINE_SCREW_SIGNALS.has(t) && t !== 'sextavada') ||
      allTerms.some((t) => /^m\d{1,2}$/.test(t)));
  const asksForCarbonSteelOnly =
    (termSet.has('carbono') || termSet.has('galvanizado') || termSet.has('galvanizada') || termSet.has('zincado') || termSet.has('zincada')) &&
    !asksForInox;
  const asksForSteelAndCarbon = termSet.has('aco') && termSet.has('carbono') && !asksForNonFerrous;

  const hasTapeteElectricContext =
    (termSet.has('tapete') || termSet.has('tapetes')) &&
    (termSet.has('tensao') || termSet.has('isolante') || termSet.has('eletrico') || termSet.has('eletrica') || allTerms.some((t) => /kv$/.test(t)));

  const asksLowVoltageRelay = allTerms.some((t) => /^(12|24|36|48)v(dc|ac|cc|ca)?$/.test(t));
  const asksHighVoltageRelay = allTerms.some((t) => /^(110|127|220|230|240|380|440|480|600)v(dc|ac|cc|ca)?$/.test(t));

  // Garante presença das folhas-âncora NESH mesmo se os termos da consulta apontaram outros capítulos
  const leafIndexByCode = new Map<string, number>();
  const ensureCandidate = (code: string, baseCovBoost = 0.25, baseScoreBoost = 0.4) => {
    let idx = leafIndexByCode.get(code);
    if (idx === undefined) {
      const found = index.leaves.indexOf(code);
      if (found < 0) return;
      idx = found;
      leafIndexByCode.set(code, idx);
    }
    const entry = leafScores.get(idx) || { score: 0, matched: new Set<string>([anchorTerm]), weight: totalWeight * baseCovBoost };
    entry.score += baseScoreBoost;
    entry.weight = Math.max(entry.weight, totalWeight * baseCovBoost);
    leafScores.set(idx, entry);
    anchorIsAnchored.add(idx);
  };

  if (isGreaseNipple) {
    ensureCandidate('84879000', 0.92, 1.2);
    ensureCandidate('84818099', 0.65, 0.45);
    ensureCandidate('84813000', 0.58, 0.35);
  }
  if (isMechanicalSeal) {
    ensureCandidate('84842000', 0.95, 1.25);
  }
  if (isOring) {
    ensureCandidate('40169300', 0.95, 1.2);
    ensureCandidate('40169990', 0.6, 0.35);
  }
  if (isCirclip) {
    ensureCandidate('73182900', 0.95, 1.15);
    ensureCandidate('73209000', 0.82, 0.75);
    ensureCandidate('73182400', 0.74, 0.55);
  }
  if (isClamp) {
    if (termSet.has('plastico') || termSet.has('nylon') || termSet.has('nailon') || termSet.has('poliamida')) {
      ensureCandidate('39269090', 0.95, 1.2);
      ensureCandidate('73269090', 0.55, 0.3);
    } else {
      ensureCandidate('73269090', 0.95, 1.25);
    }
  }
  if (isQuickCoupler) {
    ensureCandidate('84818099', 0.9, 1.05);
    ensureCandidate('84812090', 0.86, 0.9);
    ensureCandidate('73079900', 0.78, 0.7);
  }
  if (isHydraulicHose) {
    ensureCandidate('40092110', 0.92, 1.1);
    ensureCandidate('40092210', 0.9, 1.02);
    ensureCandidate('40092190', 0.82, 0.75);
    ensureCandidate('40092290', 0.8, 0.7);
  }
  if (isMechanicalPinion) {
    ensureCandidate('84834090', 0.94, 1.15);
    ensureCandidate('84839000', 0.88, 0.95);
  }
  if (isContactor) {
    ensureCandidate(asksLowVoltageRelay && !asksHighVoltageRelay ? '85364100' : '85364900', 0.95, 1.2);
    ensureCandidate(asksLowVoltageRelay && !asksHighVoltageRelay ? '85364900' : '85364100', 0.85, 0.85);
  }
  if (isIndustrialSwitch) {
    ensureCandidate('85365090', 0.95, 1.25);
  }
  if (isProximitySensor) {
    ensureCandidate('85365090', 0.95, 1.2);
    ensureCandidate('90318099', 0.78, 0.7);
    ensureCandidate('85437099', 0.68, 0.45);
  }
  if (isThermocouple && !isGasApplianceThermocouple) {
    ensureCandidate('90251990', 0.95, 1.15);
    ensureCandidate('90259010', 0.88, 0.9);
  }
  if (isSphericalRollerBearing) {
    ensureCandidate('84823000', 0.96, 1.25);
  }
  const isRetentor = termSet.has('retentor') || termSet.has('retentores');
  if (isRetentor) {
    ensureCandidate('40169300', 0.98, 1.35);
    ensureCandidate('84879000', 0.96, 1.05);
    ensureCandidate('84849000', 0.85, 0.65);
  }

  const hasAnchorMatches = anchorIsAnchored.size > 0;

  const ranked = Array.from(leafScores.entries())
    .map(([leaf, { score, matched, weight }]) => {
      const code = index.leaves[leaf];
      const ch = code.slice(0, 2);
      let adjScore = score;
      let adjCov = Math.min(1, weight / totalWeight);

      // Penalidade forte se a âncora principal existe no catálogo e este código não a contém
      if (hasAnchorMatches && !anchorIsAnchored.has(leaf)) {
        adjScore *= 0.4;
        adjCov *= 0.45;
      }

      // Aço carbono explícito: penaliza metais não ferrosos (cobre 74, níquel 75, alumínio 76, chumbo 78, zinco 79, estanho 80)
      if (asksForSteelAndCarbon && (ch === '74' || ch === '75' || ch === '76' || ch === '78' || ch === '79' || ch === '80')) {
        adjScore *= 0.25;
        adjCov *= 0.35;
      }

      // Fixadores: sem indicação de cobre/latão/alumínio, Capítulo 73 (ferro/aço) tem prioridade sobre 7415 (cobre) e 7616 (alumínio)
      if ((hasScrewIntent || asksForNutOrWasher) && !asksForNonFerrous) {
        if (code.startsWith('7415') || code.startsWith('7616')) {
          adjScore *= 0.65;
          adjCov *= 0.72;
        }
        if (code.startsWith('7318')) {
          adjScore += 0.3;
          if (hasScrewIntent && !asksForWoodOrSelfDrill && code === '73181500') {
            adjScore += hasMachineScrewSignal ? 0.6 : 0.25;
            adjCov = Math.min(1, adjCov + (hasMachineScrewSignal ? 0.22 : 0.08));
          } else if (hasScrewIntent && code.startsWith('73181') && code !== '73181600') {
            adjCov = Math.min(1, adjCov + 0.06);
            if (!asksForWoodOrSelfDrill && (code === '73181100' || code === '73181200' || code === '73181300' || code === '73181400')) {
              adjScore -= 0.15;
            }
          }
          if ((anchorTerm === 'porca' || anchorTerm === 'porcas') && code === '73181600') {
            adjScore += 0.45;
            adjCov = Math.min(1, adjCov + 0.15);
          }
          if ((anchorTerm === 'arruela' || anchorTerm === 'arruelas') && (code === '73182100' || code === '73182200')) {
            adjScore += 0.35;
          }
        }
      }

      // Conexões tubulares (luva, niple, união, flange) com sinais de tubulação vs luvas de EPI (3926/4015/6116/6216)
      if (isPipeFitting) {
        if (code.startsWith('392620') || code.startsWith('4015') || code.startsWith('6116') || code.startsWith('6216')) {
          adjScore *= 0.2;
          adjCov *= 0.25;
        }
        if (code.startsWith('7307')) {
          adjScore += 0.45;
          adjCov = Math.min(1, adjCov + 0.18);
          if (!asksForInox && (termSet.has('luva') || termSet.has('luvas') || termSet.has('cotovelo') || termSet.has('curva')) && code === '73079200') {
            adjScore += 0.35;
            adjCov = Math.min(1, adjCov + 0.1);
          }
          if (!asksForInox && (termSet.has('niple') || termSet.has('niples')) && !termSet.has('fundido') && !termSet.has('moldado') && (code === '73079900' || code === '73079200')) {
            adjScore += 0.25;
          }
          if (asksForInox && (termSet.has('luva') || termSet.has('luvas') || termSet.has('cotovelo') || termSet.has('curva')) && code === '73072200') {
            adjScore += 0.35;
            adjCov = Math.min(1, adjCov + 0.1);
          }
        }
      }

      // Aço carbono / galvanizado sem menção a inox: não priorizar subposições exclusivas de aço inoxidável sobre "Outros"
      if (asksForCarbonSteelOnly) {
        const descNorm = normalizeText(index.byCode.get(code)?.[1] || '');
        const parentNorm = normalizeText(parentCodes(code, index.byCode).map((p) => index.byCode.get(p)?.[1] || '').join(' '));
        if (descNorm.includes('inoxidavel') || parentNorm.includes('inoxidavel')) {
          adjScore *= 0.65;
          adjCov *= 0.8;
        }
      }

      // Desambiguações NESH contra homônimos de outros capítulos
      if (isRetentor && code.startsWith('4009')) {
        adjScore *= 0.25;
        adjCov *= 0.35;
      }
      if (isMechanicalSeal && (code.startsWith('8472') || code.startsWith('8476') || (code.startsWith('8482') && !termSet.has('rolamento')))) {
        adjScore *= 0.25;
        adjCov *= 0.35;
      }
      if (isClamp && code.startsWith('7314')) {
        adjScore *= 0.2;
        adjCov *= 0.25;
      }
      if (isQuickCoupler && code.startsWith('8607') && !termSet.has('ferroviario') && !termSet.has('vagao')) {
        adjScore *= 0.2;
        adjCov *= 0.25;
      }
      if (isHydraulicHose && code.startsWith('5909') && !termSet.has('textil') && !termSet.has('incendio')) {
        adjScore *= 0.3;
        adjCov *= 0.35;
      }
      if (isMechanicalPinion && (ch === '08' || code === '84812011')) {
        adjScore *= 0.15;
        adjCov *= 0.2;
      }
      if (isContactor && (code.startsWith('8487') || code.startsWith('8544'))) {
        adjScore *= 0.2;
        adjCov *= 0.25;
      }
      if (isIndustrialSwitch && (ch === '06' || ch === '07' || code.startsWith('6307') || code.startsWith('8504'))) {
        adjScore *= 0.2;
        adjCov *= 0.25;
      }
      if (isProximitySensor && code.startsWith('8525')) {
        adjScore *= 0.2;
        adjCov *= 0.25;
      }
      if (isTransmissionBelt && code.startsWith('7308')) {
        adjScore *= 0.25;
        adjCov *= 0.3;
      }
      if (isTransmissionBelt && code.startsWith('40103')) {
        adjScore += 0.35;
        adjCov = Math.min(1, adjCov + 0.15);
      }

      // Refino para tapetes isolantes elétricos / borracha vs tapetes têxteis
      if (hasTapeteElectricContext) {
        if (code === '40169100') {
          adjScore += 0.45;
          adjCov = Math.min(1, adjCov + 0.15);
        } else if (code === '85469000') {
          adjScore += 0.3;
        }
      }

      return { leaf, score: adjScore, coverage: adjCov, matched };
    })
    .sort((a, b) => b.coverage - a.coverage || b.score - a.score || (index.leaves[a.leaf] < index.leaves[b.leaf] ? -1 : 1));

  // Se houver cobertura completa, mantém foco nela; em descrições comerciais parciais, mantém candidatos relevantes
  const bestCoverage = ranked[0]?.coverage ?? 0;
  const minCoverage =
    bestCoverage >= 0.99
      ? 0.95
      : Math.max(bestCoverage * 0.55, 0.2);
  const filtered = ranked.filter((r) => r.coverage >= minCoverage || r.coverage >= 0.67);

  return {
    mode: 'texto',
    query,
    total: filtered.length,
    unmatchedTerms: unmatched,
    hits: filtered.slice(0, limit).map((r) => ({
      info: getNcmInfo(index, index.leaves[r.leaf])!,
      score: Math.round(r.score * 100) / 100,
      coverage: Math.round(r.coverage * 100) / 100,
      matchedTerms: Array.from(r.matched),
    })),
  };
}

// ---------------------------------------------------------------------------
// Validação de código (cadastro, NF-e, lote)
// ---------------------------------------------------------------------------

export function validateNcmCode(index: NcmIndex, input: string): CodeValidation {
  const code = onlyDigits(input);
  const formatted = formatNcm(code);
  if (code.length !== 8) {
    return {
      input,
      code,
      formatted,
      status: 'formato_invalido',
      message: `NCM precisa ter 8 dígitos (informado: ${code.length || 0}).`,
      suggestions: code.length >= 2 ? leavesUnder(index, code).slice(0, 15).map((c) => getNcmInfo(index, c)!) : [],
    };
  }
  const info = getNcmInfo(index, code);
  if (info) {
    return { input, code, formatted, status: 'valido', message: 'Código vigente na NCM.', info, suggestions: [] };
  }
  let parent: NcmInfo | null = null;
  for (let len = 7; len >= 2 && !parent; len--) parent = getNcmInfo(index, code.slice(0, len));
  return {
    input,
    code,
    formatted,
    status: 'inexistente',
    message: parent
      ? `Código não existe na NCM vigente. Desdobramentos válidos de ${parent.formatted} (${parent.description}) listados como sugestão.`
      : 'Código não existe na NCM vigente.',
    suggestions: parent ? leavesUnder(index, parent.code).slice(0, 15).map((c) => getNcmInfo(index, c)!) : [],
  };
}

/** Extrai códigos NCM de um texto livre (lista colada, planilha, etc.). */
export function extractNcmCodes(text: string): string[] {
  const found: string[] = [];
  const re = /\b(\d{4}\.?\d{2}\.?\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) found.push(onlyDigits(m[1]));
  return Array.from(new Set(found));
}

// ---------------------------------------------------------------------------
// Formatação de alíquotas
// ---------------------------------------------------------------------------

export function formatRate(rate: RateValue | undefined): string {
  if (rate === 'NT') return 'NT (não tributado)';
  if (rate === null || rate === undefined) return '—';
  return `${rate.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
}

/** Descrição curta: da subposição em diante (o texto da posição fica no agrupamento/tooltip). */
export function shortDescription(info: NcmInfo): string {
  const tail = info.path.filter((p) => p.code.length > 4).map((p) => cleanDesc(p.description));
  return tail.length ? tail.join(' › ') : info.description;
}
