import {
  CnpjLookupResult,
  DocumentAnalysisResponse,
  TaxRegime,
  WorkspacePersistenceData,
} from '../../types';
import type { NcmInfo } from '../engines/ncmEngine';

const LOCAL_MIRROR_KEY = 'detecta_ncm_workspace_v3';

async function postJson<T>(url: string, body: unknown, errorLabel: string): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status} ${errorLabel}`);
  return data as T;
}

// ---------------- Base fiscal ----------------

export interface FiscalMeta {
  generatedAt: string;
  ageDays: number;
  meta: {
    ncm: { vigencia: string; ato: string; fonte: string };
    tipi: { ato: string; atualizadoEm: string; fonte: string };
    tec: { ato: string; atualizadoEm: string; fonte: string };
    pisCofins: { atualizadoEm: string; fonte: string };
    cest?: { fonte: string };
    espelho?: string;
  };
  counts: { ncm8: number; tipi: number; tec: number; pisCofins: number; cest: number };
  updateRunning: boolean;
}

export async function getFiscalMeta(): Promise<FiscalMeta> {
  const res = await fetch('/api/fiscal-meta');
  if (!res.ok) throw new Error('Base fiscal indisponível.');
  return res.json();
}

export async function runFiscalDataUpdate(): Promise<{ ok: boolean; log?: string }> {
  return postJson('/api/fiscal-data/update', {}, 'ao atualizar a base fiscal');
}

// ---------------- IA (opcional) ----------------

export interface AiSuggestion {
  code: string;
  reasoning: string;
  doubts: string[];
  info: NcmInfo;
}

export async function getAiStatus(): Promise<{ enabled: boolean; model: string }> {
  try {
    const res = await fetch('/api/ai-status');
    return res.ok ? res.json() : { enabled: false, model: '' };
  } catch {
    return { enabled: false, model: '' };
  }
}

export async function requestAiSuggestions(
  description: string
): Promise<{ suggestions: AiSuggestion[]; discarded: string[]; model: string }> {
  return postJson('/api/ai-suggest', { description }, 'ao consultar a Sugestão Detecta');
}

// ---------------- Documentos e cadastro ----------------

export async function analyzeFiscalDocument(xmlContent?: string, nfKey?: string): Promise<DocumentAnalysisResponse> {
  return postJson('/api/analyze-document', { xmlContent, nfKey }, 'ao analisar documento');
}

export async function lookupCnpjOfficial(cnpj: string): Promise<CnpjLookupResult> {
  return postJson('/api/lookup-cnpj', { cnpj }, 'ao consultar CNPJ');
}

// ---------------- Workspace ----------------

const DEFAULT_WORKSPACE: WorkspacePersistenceData = {
  favorites: [],
  ncmHistory: [],
  cfopConsultations: [],
  savedClients: [],
  companyParams: {
    companyName: 'Detecta Manutenção Industrial Ltda.',
    cnpj: '',
    city: 'Santos Dumont',
    state: 'MG',
    defaultRegime: TaxRegime.REAL,
    defaultIcmsInternalMg: 18,
    defaultSimplesDasRate: 9.5,
  },
  savedReports: [],
  updatedAt: Date.now(),
};

export async function loadWorkspaceData(): Promise<WorkspacePersistenceData> {
  try {
    const res = await fetch('/api/workspace');
    if (res.ok) {
      const data: WorkspacePersistenceData = await res.json();
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(data));
      return data;
    }
  } catch {
    // servidor fora do ar: usa espelho local
  }
  try {
    const localRaw = localStorage.getItem(LOCAL_MIRROR_KEY);
    if (localRaw) return { ...DEFAULT_WORKSPACE, ...JSON.parse(localRaw) };
  } catch {
    // ignora
  }
  return DEFAULT_WORKSPACE;
}

export async function saveWorkspaceData(data: WorkspacePersistenceData): Promise<WorkspacePersistenceData> {
  try {
    localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(data));
  } catch {
    // ignora erro de cota
  }
  const res = await fetch('/api/workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.ok ? res.json() : data;
}

export async function importWorkspaceBackup(rawJson: string): Promise<WorkspacePersistenceData> {
  const updated = await postJson<WorkspacePersistenceData>('/api/workspace/import', JSON.parse(rawJson), 'ao importar backup');
  localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(updated));
  return updated;
}
