import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  ArrowLeftRight,
  Calculator,
  BookOpen,
  Menu,
  X,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import {
  AppModule,
  CfopConsultationRecord,
  SavedClient,
  TaxRegime,
  WorkspacePersistenceData,
} from './types';
import {
  importWorkspaceBackup,
  loadWorkspaceData,
  saveWorkspaceData,
} from './src/services/fiscalApiService';
import { loadFiscalIndex } from './src/data/fiscalStore';
import { NcmIndex, NcmInfo } from './src/engines/ncmEngine';
import { NcmModule } from './src/components/NcmModule';
import { CfopCstModule } from './src/components/CfopCstModule';
import { TaxSimulatorModule } from './src/components/TaxSimulatorModule';
import { HistoryLegalModule } from './src/components/HistoryLegalModule';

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

const NAV_ITEMS: Array<{
  id: AppModule;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: AppModule.NCM,
    label: 'Consulta e Conferência de NCM',
    shortLabel: 'NCM',
    icon: Search,
  },
  {
    id: AppModule.CFOP_CST,
    label: 'Consultor de CFOP e CST',
    shortLabel: 'CFOP, CST & ST',
    icon: ArrowLeftRight,
  },
  {
    id: AppModule.SIMULADOR,
    label: 'Simulador Tributário',
    shortLabel: 'Simulador Tributário',
    icon: Calculator,
  },
  {
    id: AppModule.HISTORICO_LEGAL,
    label: 'Favoritos, Histórico e Configurações',
    shortLabel: 'Favoritos & Config.',
    icon: BookOpen,
  },
];

const REGIME_LABELS: Record<TaxRegime, string> = {
  [TaxRegime.SIMPLES]: 'Simples Nacional',
  [TaxRegime.PRESUMIDO]: 'Lucro Presumido',
  [TaxRegime.REAL]: 'Lucro Real',
};

const App: React.FC = () => {
  const [activeModule, setActiveModule] = useState<AppModule>(AppModule.NCM);
  const [workspace, setWorkspace] = useState<WorkspacePersistenceData>(DEFAULT_WORKSPACE);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Integração direta entre os 4 módulos
  const [ncmInitialQuery, setNcmInitialQuery] = useState<string | undefined>(undefined);
  const [prefilledCfopNcm, setPrefilledCfopNcm] = useState<string | undefined>(undefined);
  const [prefilledCfopDescription, setPrefilledCfopDescription] = useState<string | undefined>(undefined);
  const [prefilledSimNcm, setPrefilledSimNcm] = useState<NcmInfo | null>(null);
  const [fiscalIndex, setFiscalIndex] = useState<NcmIndex | null>(null);
  const [fiscalError, setFiscalError] = useState<string | null>(null);

  useEffect(() => {
    loadFiscalIndex()
      .then(setFiscalIndex)
      .catch((err) => setFiscalError(err?.message || 'Falha ao carregar a base fiscal.'));
  }, []);

  const reloadFiscalIndex = useCallback(async () => {
    setFiscalIndex(await loadFiscalIndex(true));
  }, []);

  useEffect(() => {
    let active = true;
    loadWorkspaceData()
      .then((data) => {
        if (active) {
          setWorkspace(data);
          setWorkspaceLoaded(true);
        }
      })
      .catch(() => {
        if (active) setWorkspaceLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistWorkspace = useCallback((next: WorkspacePersistenceData) => {
    const stamped = { ...next, updatedAt: Date.now() };
    setWorkspace(stamped);
    saveWorkspaceData(stamped).catch(() => {});
  }, []);

  const handleToggleFavorite = (info: NcmInfo) => {
    const exists = workspace.favorites.some((f) => f.code === info.formatted);
    const nextFavorites = exists
      ? workspace.favorites.filter((f) => f.code !== info.formatted)
      : [{ code: info.formatted, description: info.fullDescription, addedAt: Date.now() }, ...workspace.favorites];
    persistWorkspace({ ...workspace, favorites: nextFavorites });
  };

  const handleSearchRecorded = (query: string, total: number, topCode?: string) => {
    const clean = query.trim();
    if (!clean) return;
    const entry = {
      id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      query: clean,
      resultCount: total,
      topNcm: topCode,
      timestamp: Date.now(),
    };
    const filtered = workspace.ncmHistory.filter(
      (h) => h.query.toLowerCase() !== clean.toLowerCase()
    );
    persistWorkspace({
      ...workspace,
      ncmHistory: [entry, ...filtered].slice(0, 40),
    });
  };

  const handleSaveClient = (client: SavedClient) => {
    const filtered = workspace.savedClients.filter((c) => c.cnpj !== client.cnpj);
    persistWorkspace({
      ...workspace,
      savedClients: [client, ...filtered].slice(0, 50),
    });
  };

  const handleSaveCfopConsultation = (record: CfopConsultationRecord) => {
    persistWorkspace({
      ...workspace,
      cfopConsultations: [record, ...workspace.cfopConsultations].slice(0, 50),
    });
  };

  const handleImportBackup = async (rawJson: string) => {
    const restored = await importWorkspaceBackup(rawJson);
    setWorkspace(restored);
  };

  const handleSendToCfop = (ncmCode: string, description: string) => {
    setPrefilledCfopNcm(ncmCode);
    setPrefilledCfopDescription(description);
    setActiveModule(AppModule.CFOP_CST);
  };

  const handleSendToSimulator = (ncm: NcmInfo) => {
    setPrefilledSimNcm(ncm);
    setActiveModule(AppModule.SIMULADOR);
  };

  const handleOpenNcmInModule1 = (queryOrCode: string) => {
    setNcmInitialQuery(undefined);
    requestAnimationFrame(() => {
      setNcmInitialQuery(queryOrCode);
      setActiveModule(AppModule.NCM);
    });
  };

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      {/* Mobile Header */}
      <header className="md:hidden h-14 bg-slate-950 text-white px-4 flex items-center justify-between border-b border-slate-800 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="font-semibold text-sm tracking-tight truncate">Detecta NCM Inteligente</span>
        </div>
        <button
          type="button"
          onClick={() => setIsSidebarOpen((prev) => !prev)}
          aria-label="Abrir menu de navegação"
          className="w-9 h-9 flex items-center justify-center rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
        >
          {isSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </header>

      {/* Mobile Overlay */}
      {isSidebarOpen && (
        <div
          className="md:hidden fixed inset-0 bg-slate-950/60 z-40"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 h-screen w-64 bg-slate-950 text-slate-300 flex flex-col shrink-0 border-r border-slate-800 z-50 transition-transform duration-200 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-800 shrink-0">
          <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm text-white tracking-tight truncate">
              NCM Inteligente
            </div>
            <div className="text-[11px] text-slate-400 truncate">Inteligência Fiscal Industrial</div>
          </div>
        </div>

        <div className="px-4 pt-5 pb-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-2 mb-2">
            Módulos do Sistema
          </div>
          <nav aria-label="Navegação principal" className="space-y-1">
            {NAV_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveModule(item.id);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {idx + 1}. {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Contexto Operacional da Empresa */}
        <div className="mt-auto p-4 space-y-3 border-t border-slate-800">
          <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
              <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="truncate">{workspace.companyParams.companyName}</span>
            </div>
            <div className="text-[11px] text-slate-400">
              {workspace.companyParams.city}/{workspace.companyParams.state} ·{' '}
              {REGIME_LABELS[workspace.companyParams.defaultRegime]}
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed px-1">
            Ferramenta de apoio técnico-fiscal. Conferência definitiva conforme TIPI, Convênio ICMS 142/2018 e RICMS/MG vigente.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Header */}
        <header className="hidden md:flex h-14 bg-white border-b border-slate-200 px-8 items-center justify-between sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-slate-900">{currentNavItem.label}</span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-500 truncate">{workspace.companyParams.companyName}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
            <span>Favoritos: {workspace.favorites.length}</span>
            <span>Clientes: {workspace.savedClients.length}</span>
            <span>Histórico: {workspace.ncmHistory.length}</span>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          {fiscalError ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-900">
              <div className="font-semibold">Base fiscal indisponível</div>
              <p className="mt-1">{fiscalError} No terminal do servidor, rode <code>npm run update-data</code> e reinicie o app.</p>
            </div>
          ) : !workspaceLoaded || !fiscalIndex ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              Carregando tabela NCM vigente...
            </div>
          ) : (
            <>
              {activeModule === AppModule.NCM && (
                <NcmModule
                  index={fiscalIndex}
                  favorites={workspace.favorites}
                  recentQueries={workspace.ncmHistory.map((h) => h.query)}
                  onToggleFavorite={handleToggleFavorite}
                  onSearchRecorded={handleSearchRecorded}
                  onSendToCfop={(info) => handleSendToCfop(info.formatted, info.fullDescription)}
                  onSendToSimulator={handleSendToSimulator}
                  initialQuery={ncmInitialQuery}
                />
              )}

              {activeModule === AppModule.CFOP_CST && (
                <CfopCstModule
                  defaultUserState={workspace.companyParams.state}
                  defaultRegime={workspace.companyParams.defaultRegime}
                  savedClients={workspace.savedClients}
                  onSaveClient={handleSaveClient}
                  onSaveConsultation={handleSaveCfopConsultation}
                  prefilledNcm={prefilledCfopNcm}
                  prefilledDescription={prefilledCfopDescription}
                />
              )}

              {activeModule === AppModule.SIMULADOR && (
                <TaxSimulatorModule
                  defaultRegime={workspace.companyParams.defaultRegime}
                  defaultState={workspace.companyParams.state}
                  defaultIcmsMg={workspace.companyParams.defaultIcmsInternalMg}
                  defaultSimplesDas={workspace.companyParams.defaultSimplesDasRate}
                  prefilledNcm={prefilledSimNcm}
                />
              )}

              {activeModule === AppModule.HISTORICO_LEGAL && (
                <HistoryLegalModule
                  index={fiscalIndex}
                  onFiscalDataUpdated={reloadFiscalIndex}
                  workspace={workspace}
                  onUpdateWorkspace={persistWorkspace}
                  onOpenNcmInModule1={handleOpenNcmInModule1}
                  onImportBackup={handleImportBackup}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
