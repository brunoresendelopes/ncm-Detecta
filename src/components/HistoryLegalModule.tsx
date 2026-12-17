import React, { useEffect, useState } from 'react';
import {
  Star,
  History,
  FileText,
  Users,
  BookOpen,
  Download,
  Upload,
  Trash2,
  ExternalLink,
  RefreshCw,
  Database,
  TriangleAlert,
} from 'lucide-react';
import {
  BRAZIL_STATES,
  CompanyParameters,
  TaxRegime,
  WorkspacePersistenceData,
} from '../../types';
import { OFFICIAL_LEGAL_SOURCES } from '../data/legalSources';
import { FiscalMeta, getFiscalMeta, runFiscalDataUpdate } from '../services/fiscalApiService';
import { formatRate, getNcmInfo, NcmIndex, onlyDigits } from '../engines/ncmEngine';

interface HistoryLegalModuleProps {
  index: NcmIndex;
  onFiscalDataUpdated: () => Promise<void>;
  workspace: WorkspacePersistenceData;
  onUpdateWorkspace: (updated: WorkspacePersistenceData) => void;
  onOpenNcmInModule1: (code: string) => void;
  onImportBackup: (rawJson: string) => Promise<void>;
}

export const HistoryLegalModule: React.FC<HistoryLegalModuleProps> = ({
  index,
  onFiscalDataUpdated,
  workspace,
  onUpdateWorkspace,
  onOpenNcmInModule1,
  onImportBackup,
}) => {
  const [tab, setTab] = useState<'favorites' | 'history' | 'cfop' | 'clients' | 'legal' | 'backup'>('favorites');
  const [fiscalMeta, setFiscalMeta] = useState<FiscalMeta | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [paramsForm, setParamsForm] = useState<CompanyParameters>(workspace.companyParams);

  useEffect(() => {
    getFiscalMeta().then(setFiscalMeta).catch(() => setFiscalMeta(null));
  }, [index]);

  const handleUpdateFiscalData = async () => {
    setUpdating(true);
    setUpdateMessage(null);
    try {
      await runFiscalDataUpdate();
      await onFiscalDataUpdated();
      setFiscalMeta(await getFiscalMeta());
      setUpdateMessage('Base fiscal atualizada com sucesso.');
    } catch (err: any) {
      setUpdateMessage(err?.message || 'Falha ao atualizar a base fiscal.');
    } finally {
      setUpdating(false);
    }
  };

  const updateFavoriteNote = (code: string, note: string) => {
    onUpdateWorkspace({
      ...workspace,
      favorites: workspace.favorites.map((f) => (f.code === code ? { ...f, note } : f)),
    });
  };

  const invalidFavorites = workspace.favorites.filter((f) => !getNcmInfo(index, onlyDigits(f.code))).length;

  const removeFavorite = (code: string) => {
    onUpdateWorkspace({
      ...workspace,
      favorites: workspace.favorites.filter((f) => f.code !== code),
    });
  };

  const clearNcmHistory = () => {
    onUpdateWorkspace({ ...workspace, ncmHistory: [] });
  };

  const removeCfopRecord = (id: string) => {
    onUpdateWorkspace({
      ...workspace,
      cfopConsultations: workspace.cfopConsultations.filter((c) => c.id !== id),
    });
  };

  const removeClient = (id: string) => {
    onUpdateWorkspace({
      ...workspace,
      savedClients: workspace.savedClients.filter((c) => c.id !== id),
    });
  };

  const handleSaveCompanyParams = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateWorkspace({ ...workspace, companyParams: paramsForm });
    setBackupMessage('Parâmetros operacionais da empresa atualizados no servidor.');
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await onImportBackup(String(reader.result || ''));
        setBackupMessage('Backup restaurado com sucesso.');
      } catch (err: any) {
        setBackupMessage(err?.message || 'Falha ao importar backup.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Favoritos, Histórico e Configurações</h1>
            <p className="text-sm text-slate-600 mt-1">
              Favoritos, pesquisas e consultas de CFOP salvas, clientes, versão da base fiscal, fontes oficiais e backup.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'favorites', label: `Favoritos (${workspace.favorites.length})`, icon: Star },
            { id: 'history', label: `Pesquisas (${workspace.ncmHistory.length})`, icon: History },
            { id: 'cfop', label: `Consultas CFOP (${workspace.cfopConsultations.length})`, icon: FileText },
            { id: 'clients', label: `Clientes (${workspace.savedClients.length})`, icon: Users },
            { id: 'legal', label: 'Base fiscal & Fontes', icon: BookOpen },
            { id: 'backup', label: 'Parâmetros & Backup', icon: Download },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* FAVORITOS */}
        {tab === 'favorites' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="text-xs text-slate-600">
                NCMs usados com frequência. São conferidos automaticamente contra a tabela vigente carregada.
              </span>
              {invalidFavorites > 0 && (
                <span className="text-xs font-semibold text-red-700 flex items-center gap-1">
                  <TriangleAlert className="w-3.5 h-3.5" /> {invalidFavorites} favorito(s) não existem mais na NCM vigente
                </span>
              )}
            </div>

            {workspace.favorites.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-lg text-sm text-slate-500">
                Nenhum NCM favoritado ainda.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {workspace.favorites.map((fav) => {
                  const live = getNcmInfo(index, onlyDigits(fav.code));
                  return (
                  <div key={fav.code} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenNcmInModule1(fav.code)}
                          className="font-mono font-bold text-sm text-blue-700 hover:underline cursor-pointer"
                        >
                          {fav.code}
                        </button>
                        <span aria-hidden="true">·</span>
                        {live ? (
                          <span className="text-slate-600">
                            IPI {formatRate(live.taxes?.ipi.rate)} · II {formatRate(live.taxes?.ii.rate)}
                          </span>
                        ) : (
                          <span className="text-red-700 font-semibold">Não existe na NCM vigente — reclassificar</span>
                        )}
                      </div>
                      <p className="text-sm text-slate-800">{live?.fullDescription || fav.description}</p>
                      <input
                        type="text"
                        defaultValue={fav.note || ''}
                        placeholder="Observação (ex.: peças da lança EAF, cliente X)"
                        onBlur={(e) => e.target.value !== (fav.note || '') && updateFavoriteNote(fav.code, e.target.value)}
                        className="w-full max-w-lg px-2 py-1 text-xs border border-slate-200 rounded-md text-slate-700 placeholder:text-slate-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFavorite(fav.code)}
                      className="text-xs text-red-700 hover:underline self-start sm:self-center cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remover
                    </button>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* HISTÓRICO NCM */}
        {tab === 'history' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-xs text-slate-600">Últimas pesquisas realizadas no Módulo 1</span>
              {workspace.ncmHistory.length > 0 && (
                <button type="button" onClick={clearNcmHistory} className="text-xs text-red-700 hover:underline cursor-pointer">
                  Limpar histórico
                </button>
              )}
            </div>
            {workspace.ncmHistory.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-lg text-sm text-slate-500">
                Nenhuma pesquisa registrada.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {workspace.ncmHistory.map((h) => (
                  <div key={h.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50">
                    <button
                      type="button"
                      onClick={() => onOpenNcmInModule1(h.query)}
                      className="text-left font-medium text-slate-900 hover:text-blue-700 cursor-pointer"
                    >
                      {h.query}
                      {h.topNcm && <span className="ml-2 font-mono text-slate-500">({h.topNcm})</span>}
                    </button>
                    <span className="text-slate-500 font-mono tabular-nums">
                      {new Date(h.timestamp).toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CONSULTAS CFOP */}
        {tab === 'cfop' && (
          <div className="space-y-3">
            {workspace.cfopConsultations.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-lg text-sm text-slate-500">
                Nenhuma consulta CFOP/CST registrada.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Data</th>
                      <th className="px-3 py-2 font-semibold">Operação</th>
                      <th className="px-3 py-2 font-semibold">Rota UFs</th>
                      <th className="px-3 py-2 font-semibold">NCM</th>
                      <th className="px-3 py-2 font-semibold">CFOP / CST</th>
                      <th className="px-3 py-2 font-semibold">ST</th>
                      <th className="px-3 py-2 font-semibold"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {workspace.cfopConsultations.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                          {new Date(c.timestamp).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="px-3 py-2.5 text-slate-900 font-medium">
                          {c.direction.toUpperCase()} · {c.operationNature}
                          {c.clientName && <div className="text-[11px] text-slate-500">{c.clientName}</div>}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{c.ufOrigin} → {c.ufDestination}</td>
                        <td className="px-3 py-2.5 font-mono">{c.ncm || '-'}</td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-blue-700">{c.summary}</td>
                        <td className="px-3 py-2.5 text-slate-700">{c.stStatus}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button type="button" onClick={() => removeCfopRecord(c.id)} className="text-red-700 hover:underline cursor-pointer">
                            Excluir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* CLIENTES SALVOS */}
        {tab === 'clients' && (
          <div className="space-y-3">
            {workspace.savedClients.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-lg text-sm text-slate-500">
                Nenhum cliente ou fornecedor salvo. Utilize o Módulo 2 (Consultor CFOP/CST) para consultar e salvar CNPJs.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {workspace.savedClients.map((cli) => (
                  <div key={cli.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-semibold text-sm text-slate-900">{cli.name}</div>
                      <div className="text-slate-600 font-mono">
                        CNPJ: {cli.cnpj} · UF: {cli.state} · IE: {cli.inscricaoEstadual || 'Pendente confirmação manual'}
                      </div>
                      <div className="text-slate-500">
                        Contribuinte: {cli.contributorConfirmedManually ? (cli.isContributor ? 'Sim (confirmado)' : 'Não (confirmado)') : 'Pendente validação CCC/SINTEGRA'}
                      </div>
                    </div>
                    <button type="button" onClick={() => removeClient(cli.id)} className="text-red-700 hover:underline cursor-pointer">
                      Remover
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* BASE LEGAL E ATUALIZAÇÕES NORMATIVAS */}
        {tab === 'legal' && (
          <div className="space-y-6">
            <div className="p-4 border border-slate-200 rounded-lg space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-blue-600" /> Base fiscal carregada
                  </h3>
                  {fiscalMeta && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Gerada em {new Date(fiscalMeta.generatedAt).toLocaleDateString('pt-BR')} (há {fiscalMeta.ageDays} dia
                      {fiscalMeta.ageDays === 1 ? '' : 's'})
                      {fiscalMeta.ageDays > 45 && (
                        <span className="text-amber-700 font-semibold"> · recomenda-se atualizar</span>
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleUpdateFiscalData}
                  disabled={updating}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
                  {updating ? 'Baixando tabelas oficiais...' : 'Atualizar base agora'}
                </button>
              </div>
              {updateMessage && <p className="text-xs text-slate-700">{updateMessage}</p>}
              {fiscalMeta && (
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  {[
                    ['NCM', `${fiscalMeta.counts.ncm8.toLocaleString('pt-BR')} códigos de 8 dígitos`, `${fiscalMeta.meta.ncm.vigencia} · ${fiscalMeta.meta.ncm.ato}`, fiscalMeta.meta.ncm.fonte],
                    ['TIPI (IPI)', `${fiscalMeta.counts.tipi.toLocaleString('pt-BR')} códigos`, fiscalMeta.meta.tipi.ato, fiscalMeta.meta.tipi.fonte],
                    ['TEC (II)', `${fiscalMeta.counts.tec.toLocaleString('pt-BR')} códigos`, fiscalMeta.meta.tec.ato, fiscalMeta.meta.tec.fonte],
                    ['PIS/COFINS e CEST', `${fiscalMeta.counts.pisCofins} regras · ${fiscalMeta.counts.cest} CEST`, fiscalMeta.meta.pisCofins.fonte, fiscalMeta.meta.cest?.fonte || ''],
                  ].map(([title, count, act, src]) => (
                    <div key={title} className="p-3 bg-slate-50 rounded-md space-y-0.5">
                      <div className="font-semibold text-slate-900">{title}</div>
                      <div className="text-slate-700">{count}</div>
                      <div className="text-slate-500">{act}</div>
                      <div className="text-slate-400">{src}</div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                A atualização tenta baixar a NCM direto do Portal Único Siscomex; TIPI, TEC, tabelas SPED e CEST vêm de
                espelhos públicos mantidos a partir dos arquivos oficiais.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {OFFICIAL_LEGAL_SOURCES.map((src) => (
                <div key={src.id} className="p-4 border border-slate-200 rounded-lg space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{src.title}</span>
                    <span className="text-slate-500 whitespace-nowrap">{src.scope}</span>
                  </div>
                  <div className="text-slate-600 font-medium">{src.organ} · {src.actReference}</div>
                  <p className="text-slate-700">{src.description}</p>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium pt-1"
                  >
                    Acessar fonte oficial <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>


          </div>
        )}

        {/* PARÂMETROS E BACKUP */}
        {tab === 'backup' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSaveCompanyParams} className="p-4 border border-slate-200 rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">Parâmetros Padrão do Estabelecimento</h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Razão Social</label>
                  <input
                    type="text"
                    value={paramsForm.companyName}
                    onChange={(e) => setParamsForm({ ...paramsForm, companyName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Município</label>
                    <input
                      type="text"
                      value={paramsForm.city}
                      onChange={(e) => setParamsForm({ ...paramsForm, city: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">UF Sede</label>
                    <select
                      value={paramsForm.state}
                      onChange={(e) => setParamsForm({ ...paramsForm, state: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    >
                      {BRAZIL_STATES.filter((s) => s !== 'EX').map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Regime Padrão</label>
                    <select
                      value={paramsForm.defaultRegime}
                      onChange={(e) => setParamsForm({ ...paramsForm, defaultRegime: e.target.value as TaxRegime })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    >
                      <option value={TaxRegime.REAL}>Lucro Real</option>
                      <option value={TaxRegime.PRESUMIDO}>Lucro Presumido</option>
                      <option value={TaxRegime.SIMPLES}>Simples Nacional</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">ICMS Interno Referência (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={paramsForm.defaultIcmsInternalMg}
                      onChange={(e) => setParamsForm({ ...paramsForm, defaultIcmsInternalMg: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                Salvar Parâmetros
              </button>
            </form>

            <div className="p-4 border border-slate-200 rounded-lg space-y-4 text-xs">
              <h3 className="text-sm font-semibold text-slate-900">Backup e Restauração de Dados</h3>
              <p className="text-slate-600">
                Os favoritos, histórico de pesquisas, consultas CFOP, clientes salvos e parâmetros são persistidos no servidor e espelhados localmente. Exporte um arquivo JSON para backup externo ou transferência entre máquinas.
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href="/api/workspace/export"
                  download
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Backup (.json)
                </a>
                <label className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Importar Backup (.json)
                  <input type="file" accept=".json,application/json" onChange={handleFileImport} className="hidden" />
                </label>
              </div>
              {backupMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded text-emerald-900">
                  {backupMessage}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
