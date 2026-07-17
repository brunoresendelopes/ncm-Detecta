
export const BRAZIL_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO', 'EX'
];

export interface NcmTax {
  name: string;
  rate: string;
  description?: string;
}

export interface NcmData {
  code: string;
  description: string;
  sector?: string;
  cest?: string; // Código Especificador da Substituição Tributária
  taxes: {
    ii: string;
    ipi: string;
    pis: string;
    cofins: string;
    icms_avg: string;
  };
  restrictions?: string[];
  relevance?: number;
  isObsolete?: boolean;
  replacementCode?: string;
  statusNote?: string;
}

export interface SearchHistory {
  query: string;
  timestamp: number;
}

export enum ViewMode {
  SEARCH = 'search',
  FAVORITES = 'favorites',
  HISTORY = 'history',
  DETAILS = 'details',
  TOOLS = 'tools',
  CFOP = 'cfop'
}

export interface CfopData {
  code: string;
  description: string;
  type: 'entrada' | 'saida';
}

export interface CfopConsultation {
  id: string;
  productDescription?: string;
  ncm?: string;
  originalCfop: string;
  originalCst?: string;
  clientCnpj?: string;
  clientName?: string;
  originState: string;
  userState: string;
  destinationState: string;
  suggestedEntryCfop: string;
  suggestedExitCfop: string;
  suggestedInternalExitCfop?: string;
  intendedUse?: 'resale' | 'consumption' | 'fixed_asset' | 'industrialization';
  isContributor?: boolean;
  isEndConsumer?: boolean;
  userRegime?: 'simples' | 'normal';
  suggestedExitCst?: string;
  suggestedExitCstLabel?: string;
  suggestedExitCstExplanation?: string;
  hasSt: boolean;
  alerts: string[];
  timestamp: number;
}

export interface NfeItem {
  description: string;
  originalCfop: string;
  suggestedEntryCfop: string;
  suggestedExitCfop: string;
}

export enum CalculationMode {
  NATIONAL = 'national',
  IMPORT = 'import'
}

export enum TaxRegime {
  SIMPLES = 'simples',
  PRESUMIDO = 'presumido',
  REAL = 'real'
}

export interface TaxCalculationResult {
  // Impostos de Entrada (Compra/Importação)
  ii: number;
  ipi: number;
  pis: number;
  cofins: number;
  icms: number;
  difal: number;
  afrmm?: number;
  despesasAduaneiras?: number;
  
  // Créditos Tributários
  creditoIcms: number;
  creditoPisCofins: number;
  
  // Formação de Preço
  custoProduto: number;
  frete: number;
  despesasAdicionais: number;
  custoTotal: number;
  efeitoCreditario: number;
  custoEfetivo: number;
  
  // Venda
  markup: number;
  precoVenda: number;
  impostosVendaTotal: number;
  lucroBruto: number;
  lucroLiquido: number;
  margemPercentual: number;
}

export interface ProductClassificationInput {
  name: string;
  material: string;
  application: string;
}

export interface SavedClient {
  id: string;
  cnpj: string;
  name: string;
  state: string;
  isContributor: boolean;
  isEndConsumer?: boolean;
  cnae?: string;
  timestamp: number;
}
