export const BRAZIL_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO', 'EX'
] as const;

export type BrazilState = typeof BRAZIL_STATES[number];

export enum AppModule {
  NCM = 'ncm',
  CFOP_CST = 'cfop_cst',
  SIMULADOR = 'simulador',
  HISTORICO_LEGAL = 'historico_legal'
}

export enum TaxRegime {
  SIMPLES = 'simples',
  PRESUMIDO = 'presumido',
  REAL = 'real'
}

export enum CalculationMode {
  NATIONAL = 'national',
  IMPORT = 'import'
}

export type DataProvenance =
  | 'BASE_OFICIAL_ESTRUTURADA'
  | 'XML_ORIGINAL'
  | 'CONSULTA_OFICIAL'
  | 'IA_ASSISTIDA'
  | 'ESTIMADA'
  | 'NAO_IDENTIFICADA'
  | 'PENDENTE_VALIDACAO';

export interface CestCandidate {
  cest: string;
  segment: string;
  anexo: string;
  legalDescription: string;
  convenio: string;
  typicalNcmScope: string;
  industrialExceptionNote: string;
  protocolsByUf: string[];
}

export type StAnalysisStatus =
  | 'ST_CONFIRMADA'
  | 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO'
  | 'SEM_ENQUADRAMENTO_IDENTIFICADO';

export interface StAnalysisInput {
  ncm: string;
  productDescription?: string;
  cestSelected?: string;
  ufOrigin: string;
  ufDestination: string;
  operationNature: CfopOperationNature;
  intendedUse: IntendedUse;
  emitenteRegime: TaxRegime;
  destinatarioContribuinte: 'sim' | 'nao' | 'pendente';
  consumidorFinal: boolean;
  hasPreviousStWithheld?: boolean;
  specialRegimeOrExemption?: string;
}

export interface StAnalysisResult {
  status: StAnalysisStatus;
  statusLabel: string;
  cestCandidates: CestCandidate[];
  applicableCest?: string;
  convenioBase: string;
  protocolAnalysis: string;
  rationale: string[];
  conditionsAndExceptions: string[];
  requiredManualChecks: string[];
}

export type CfopOperationNature =
  | 'compra'
  | 'venda'
  | 'industrializacao'
  | 'remessa_conserto'
  | 'retorno_conserto'
  | 'remessa_industrializacao'
  | 'retorno_industrializacao'
  | 'transferencia'
  | 'devolucao'
  | 'bonificacao'
  | 'consignacao'
  | 'importacao'
  | 'exportacao';

export type IntendedUse =
  | 'resale'
  | 'industrialization'
  | 'consumption'
  | 'fixed_asset';

export type OriginCode = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';

export interface CfopDecisionInput {
  direction: 'entrada' | 'saida';
  operationNature: CfopOperationNature;
  originalCfop?: string;
  originCode: OriginCode;
  ufOrigin: string;
  ufEstablishment: string;
  ufDestination: string;
  intendedUse: IntendedUse;
  emitenteRegime: TaxRegime;
  destinatarioContribuinte: 'sim' | 'nao' | 'pendente';
  consumidorFinal: boolean;
  stStatus: StAnalysisStatus;
  hasPreviousStWithheld: boolean;
  isSubstitutoTributario: boolean;
}

export interface CfopDecisionResult {
  status: 'determined' | 'incomplete';
  originalCfop?: string;
  suggestedCfop?: string;
  officialDescription?: string;
  justification: string[];
  normativeBasis: string[];
  applicationConditions: string[];
  caveats: string[];
  missingFields: string[];
}

export type IcmsTreatmentType =
  | 'tributado_integral'
  | 'reducao_base'
  | 'isento'
  | 'nao_tributado'
  | 'suspensao'
  | 'diferimento'
  | 'st_substituto'
  | 'st_substituido'
  | 'outros';

export interface CstDecisionInput {
  regime: TaxRegime;
  direction: 'entrada' | 'saida';
  operationNature: CfopOperationNature;
  originCode: OriginCode;
  icmsTreatment: IcmsTreatmentType;
  stStatus: StAnalysisStatus;
  hasPreviousStWithheld: boolean;
  isSubstitutoTributario: boolean;
  hasBaseReduction: boolean;
  isExempt: boolean;
  isDeferred: boolean;
  isSuspended: boolean;
  allowsSimplesCredit: boolean;
  ufEstablishment: string;
  ufDestination: string;
  intendedUse: IntendedUse;
  destinatarioContribuinte: 'sim' | 'nao' | 'pendente';
  consumidorFinal: boolean;
  stateBenefitReference?: string;
}

export interface IbsCbsReference {
  cstIbsCbsSuggestion: string;
  cstIbsCbsDescription: string;
  cClassTribGuidance: string;
  transitionNote: string;
  legalBasis: string;
}

export interface CstDecisionResult {
  systemType: 'CST' | 'CSOSN';
  code: string;
  originDigit: OriginCode;
  taxSituationDigits: string;
  officialDescription: string;
  justification: string;
  normativeBasis: string[];
  stateLegislationNote: string;
  caveats: string[];
  ibsCbsReference: IbsCbsReference;
}

export interface IndustrializationAnalysisInput {
  inputNcm: string;
  inputDescription: string;
  outputNcm: string;
  outputDescription: string;
  predominantMaterial: string;
  industrialProcess: 'usinagem' | 'caldeiraria' | 'montagem' | 'tratamento_termico' | 'soldagem' | 'corte_dobra' | 'beneficiamento' | 'outro';
  application: string;
  operationNature: 'industrializacao_propria' | 'industrializacao_encomenda' | 'reparo_manutencao';
  ufOrigin: string;
  ufDestination: string;
  regime: TaxRegime;
}

export interface IndustrializationAnalysisResult {
  ncmChanged: boolean;
  inputNcmStatus: 'vigente' | 'obsoleto' | 'pendente_validacao';
  outputNcmStatus: 'vigente' | 'obsoleto' | 'pendente_validacao';
  transformationSummary: string;
  ipiImpact: string;
  icmsAndStImpact: string;
  pisCofinsImpact: string;
  alerts: string[];
  legalBasis: string[];
}

export interface CnpjLookupResult {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  uf: string;
  municipio?: string;
  situacaoCadastral?: string;
  cnaeCodigo?: string;
  cnaeDescricao?: string;
  inscricaoEstadual?: string;
  ieStatus: 'confirmada_api' | 'nao_confirmada_requer_validacao_manual' | 'isento_informado';
  contributorIndicator: 'contribuinte_confirmado' | 'nao_contribuinte_confirmado' | 'pendente_confirmacao_manual';
  source: string;
  consultedAt: string;
  manualConfirmationMessage: string;
}

export interface ExtractedNfeItem {
  itemNumber: number;
  productCode?: string;
  description: string;
  ncm: string;
  cest?: string;
  cfop?: string;
  cstOrCsosn?: string;
  origin?: string;
  quantity?: number;
  unit?: string;
  vProd?: number;
  vIpi?: number;
  vIcms?: number;
  vIcmsSt?: number;
  pIpi?: number;
  provenance: DataProvenance;
  ncmCheck?: NfeItemNcmCheck;
}

/** Conferência de um item de NF-e contra a NCM/TIPI/CEST vigentes */
export interface NfeItemNcmCheck {
  status: 'ok' | 'atencao' | 'erro';
  ncmExists: boolean;
  formattedNcm: string;
  officialDescription?: string;
  tipiRate?: number | 'NT' | null;
  tipiExRates?: Array<{ ex: string; rate: number | 'NT' | null; description: string }>;
  ipiNote?: string;
  cestNote?: string;
  suggestions?: Array<{ code: string; description: string }>;
}

export interface FavoriteNcm {
  code: string; // 8454.90.90
  description: string; // descrição completa
  note?: string; // observação do usuário (ex.: "peças da lança EAF")
  addedAt: number;
}

export interface DocumentAnalysisResponse {
  mode: 'xml' | 'key';
  status: 'sucesso' | 'erro_validacao' | 'sem_acesso_xml';
  nfeKey?: string;
  keyValidation?: {
    isValidFormat: boolean;
    isValidDv: boolean;
    ufCode?: string;
    ufSigla?: string;
    yearMonth?: string;
    cnpjEmitente?: string;
    model?: string;
    serie?: string;
    numeroNf?: string;
  };
  issuerName?: string;
  issuerCnpj?: string;
  issuerUf?: string;
  recipientName?: string;
  recipientUf?: string;
  items: ExtractedNfeItem[];
  provenanceSummary: string;
  warnings: string[];
}

export interface TaxSimulationInput {
  mode: CalculationMode;
  regime: TaxRegime;
  intendedUse: IntendedUse;
  originUf: string;
  destinationUf: string;
  isEndConsumer: boolean;
  isTaxpayer: boolean;
  hasStOnOperation: boolean;
  // Costs
  productValue: number;
  freight: number;
  insurance: number;
  additionalExpenses: number;
  // Import specific
  iiRatePercent: number;
  ipiEntryRatePercent: number;
  pisImportRatePercent: number;
  cofinsImportRatePercent: number;
  afrmmRatePercent: number;
  siscomexFee: number;
  customsClearanceExpenses: number;
  icmsImportRatePercent: number;
  // National Entry Credits (explicitly configured, never blindly assumed)
  icmsEntryRatePercent: number;
  ipiIncludedInEntryCost: boolean;
  creditIcmsLegallyAllowed: boolean;
  creditPisCofinsLegallyAllowed: boolean;
  creditIpiLegallyAllowed: boolean;
  // Exit / Sales Parameters
  pricingMethod: 'markup' | 'margin';
  markupFactor: number;
  targetNetMarginPercent: number;
  icmsSaleRatePercent: number;
  ipiSaleRatePercent: number;
  pisSaleRatePercent: number;
  cofinsSaleRatePercent: number;
  simplesDasRatePercent: number;
  difalOriginRatePercent: number;
  difalDestRatePercent: number;
  icmsStRetentionAmount: number;
}

export interface CalculationStep {
  step: number;
  label: string;
  formula: string;
  value: number;
  note?: string;
}

export interface TaxSimulationResult {
  regime: TaxRegime;
  mode: CalculationMode;
  valorAduaneiro: number;
  ii: number;
  ipiEntrada: number;
  pisEntrada: number;
  cofinsEntrada: number;
  afrmm: number;
  siscomex: number;
  despesasAduaneiras: number;
  icmsImportacao: number;
  desembolsoTotalEntrada: number;
  creditoIcms: number;
  creditoIpi: number;
  creditoPisCofins: number;
  totalCreditos: number;
  custoEfetivo: number;
  precoVendaSemIpi: number;
  ipiDestacadoVenda: number;
  icmsVenda: number;
  difalVenda: number;
  icmsStVenda: number;
  pisVenda: number;
  cofinsVenda: number;
  simplesDasVenda: number;
  totalTributosVenda: number;
  precoTotalComIpiSt: number;
  lucroLiquido: number;
  margemLiquidaPercent: number;
  markupEfetivo: number;
  calculationMemory: CalculationStep[];
  legalNotes: string[];
}

export interface SavedClient {
  id: string;
  cnpj: string;
  name: string;
  state: string;
  inscricaoEstadual?: string;
  ieStatus?: CnpjLookupResult['ieStatus'];
  isContributor: boolean;
  contributorConfirmedManually?: boolean;
  isEndConsumer?: boolean;
  cnae?: string;
  timestamp: number;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  resultCount: number;
  topNcm?: string;
  timestamp: number;
}

export interface CfopConsultationRecord {
  id: string;
  timestamp: number;
  ncm?: string;
  outputNcm?: string;
  productDescription?: string;
  operationNature: CfopOperationNature;
  direction: 'entrada' | 'saida';
  originalCfop?: string;
  suggestedCfop?: string;
  suggestedCstOrCsosn?: string;
  stStatus: StAnalysisStatus;
  clientName?: string;
  ufOrigin: string;
  ufEstablishment: string;
  ufDestination: string;
  summary: string;
}

export interface SavedReport {
  id: string;
  title: string;
  module: AppModule;
  createdAt: number;
  payload: Record<string, unknown>;
}

export interface CompanyParameters {
  companyName: string;
  cnpj: string;
  city: string;
  state: string;
  defaultRegime: TaxRegime;
  defaultIcmsInternalMg: number;
  defaultSimplesDasRate: number;
}

export interface WorkspacePersistenceData {
  favorites: FavoriteNcm[];
  ncmHistory: SearchHistoryItem[];
  cfopConsultations: CfopConsultationRecord[];
  savedClients: SavedClient[];
  companyParams: CompanyParameters;
  savedReports: SavedReport[];
  updatedAt: number;
}
