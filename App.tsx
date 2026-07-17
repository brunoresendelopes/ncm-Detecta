
import React, { useState, useEffect } from 'react';
import { NcmData, SearchHistory, ViewMode, BRAZIL_STATES } from './types';
import { searchNcm, checkLegislativeUpdates } from './services/geminiService';
import NcmCard from './components/NcmCard';
import TaxCalculator from './components/TaxCalculator';
import FiscalTools from './components/FiscalTools';
import CfopConsultant from './components/CfopConsultant';

const App: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NcmData[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<ViewMode>(ViewMode.SEARCH);
  const [selectedNcm, setSelectedNcm] = useState<NcmData | null>(null);
  const [favorites, setFavorites] = useState<NcmData[]>([]);
  const [history, setHistory] = useState<SearchHistory[]>([]);
  const [updates, setUpdates] = useState<Record<string, string>>({});
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Persistence
  useEffect(() => {
    try {
      const savedFavorites = localStorage.getItem('ncm_favorites');
      const savedHistory = localStorage.getItem('ncm_history');
      if (savedFavorites) setFavorites(JSON.parse(savedFavorites));
      if (savedHistory) setHistory(JSON.parse(savedHistory));
    } catch (err) {
      console.warn('Não foi possível carregar dados salvos:', err);
    } finally {
      setInitialized(true);
    }
  }, []);

  useEffect(() => {
    if (!initialized) return;
    try {
      localStorage.setItem('ncm_favorites', JSON.stringify(favorites));
    } catch (err) {
      console.warn('Não foi possível salvar favoritos:', err);
    }
  }, [favorites, initialized]);

  useEffect(() => {
    if (!initialized) return;
    try {
      localStorage.setItem('ncm_history', JSON.stringify(history));
    } catch (err) {
      console.warn('Não foi possível salvar histórico:', err);
    }
  }, [history, initialized]);

  // Executa a busca — usada internamente por ambos os handlers
  const executeSearch = async (searchTerm: string) => {
    const cleanTerm = searchTerm.trim();
    if (!cleanTerm) return;

    setResults([]); // Clear previous results immediately
    setLoading(true);
    setError(null);
    setView(ViewMode.SEARCH);
    setIsSidebarOpen(false);

    try {
      const newHistory = [
        { query: cleanTerm, timestamp: Date.now() },
        ...history.filter(h => h.query !== cleanTerm)
      ].slice(0, 10);
      setHistory(newHistory);

      const data = await searchNcm(cleanTerm);
      
      // Sort by relevance if available
      const sortedData = [...data].sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
      
      setResults(sortedData);
      if (sortedData.length === 0) {
        setError("Não encontramos resultados para este termo. Tente descrever o produto de forma diferente.");
      }
    } catch (err: any) {
      console.error("Erro na busca:", err);
      setError("Ocorreu uma falha na conexão. Por favor, tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // Handler do formulário (chamado pelo onSubmit do <form>)
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(query);
  };

  const handleFiscalResults = (data: NcmData[]) => {
    // This is now handled locally in FiscalTools
  };

  const checkUpdates = async () => {
    if (favorites.length === 0) return;
    setIsCheckingUpdates(true);
    const codes = favorites.map(f => f.code);
    const newUpdates = await checkLegislativeUpdates(codes);
    setUpdates(newUpdates);
    setIsCheckingUpdates(false);
  };

  const toggleFavorite = (e: React.MouseEvent, ncm: NcmData) => {
    e.stopPropagation();
    const isFav = favorites.some(f => f.code === ncm.code);
    if (isFav) {
      setFavorites(favorites.filter(f => f.code !== ncm.code));
    } else {
      setFavorites([...favorites, ncm]);
    }
  };

  const handleSelectNcm = (ncm: NcmData) => {
    setSelectedNcm(ncm);
    setView(ViewMode.DETAILS);
  };

  const clearHistory = () => {
    setHistory([]);
    // localStorage é atualizado automaticamente pelo useEffect
  };

  const deleteHistoryItem = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();
    const newHistory = [...history];
    newHistory.splice(index, 1);
    setHistory(newHistory);
    // localStorage é atualizado automaticamente pelo useEffect
  };

  const resetApp = () => {
    setQuery('');
    setResults([]);
    setView(ViewMode.SEARCH);
  };

  return (
    <div className="h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900 overflow-hidden relative">
      {/* Mobile Header */}
      <header className="md:hidden bg-slate-900 text-white p-4 flex items-center justify-between z-30 shadow-lg shrink-0">
        <div onClick={resetApp} className="flex items-center gap-3 cursor-pointer">
          <div className="w-8 h-8 bg-white rounded-lg p-1">
            <img src="https://www.dropbox.com/scl/fi/dhouz5gxyaebkmjws4mmy/Logo.jpg?rlkey=n4bj15wc5znf939k1l5j3p7z3&st=w8pnp6sz&raw=1" alt="Logo" className="w-full h-full object-contain" />
          </div>
          <span className="font-black text-xs uppercase tracking-widest">Gravelux NCM</span>
        </div>
        <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800">
          <i className={`fas ${isSidebarOpen ? 'fa-times' : 'fa-bars'}`}></i>
        </button>
      </header>

      {/* Sidebar Overlay (Mobile) */}
      {isSidebarOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/60 z-40 backdrop-blur-sm animate-fade-in"
          onClick={() => setIsSidebarOpen(false)}
        ></div>
      )}

      {/* Sidebar */}
      <nav className={`
        fixed md:relative inset-y-0 left-0 w-72 md:w-64 bg-slate-900 text-slate-300 p-6 flex flex-col shrink-0 border-r border-slate-800 z-50 
        transition-transform duration-300 ease-in-out
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div onClick={resetApp} className="mb-8 group cursor-pointer hidden md:block">
          <div className="relative overflow-hidden rounded-xl bg-white p-1 border border-white/10 group-hover:border-blue-500/50 transition-all duration-300 shadow-lg">
            <img src="https://www.dropbox.com/scl/fi/dhouz5gxyaebkmjws4mmy/Logo.jpg?rlkey=n4bj15wc5znf939k1l5j3p7z3&st=w8pnp6sz&raw=1" alt="Gravelux Logo" className="w-full h-auto rounded-lg" />
          </div>
          <div className="mt-3 flex items-center justify-between px-1">
            <span className="text-[10px] font-black text-slate-500 tracking-widest uppercase">Inteligência Fiscal</span>
          </div>
        </div>

        <ul className="space-y-2 flex-grow">
          <li>
            <button onClick={() => { setView(ViewMode.SEARCH); setIsSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-bold text-sm ${view === ViewMode.SEARCH ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'hover:bg-slate-800'}`}>
              <i className="fas fa-search"></i> Consulta Rápida
            </button>
          </li>
          <li>
            <button onClick={() => { setView(ViewMode.TOOLS); setIsSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-bold text-sm ${view === ViewMode.TOOLS ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20' : 'hover:bg-slate-800'}`}>
              <i className="fas fa-wand-magic-sparkles"></i> Classificador & NF
            </button>
          </li>
          <li>
            <button onClick={() => { setView(ViewMode.CFOP); setIsSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-bold text-sm ${view === ViewMode.CFOP ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'hover:bg-slate-800'}`}>
              <i className="fas fa-exchange-alt"></i> Consultor de CFOP 2.0
            </button>
          </li>
          <li>
            <button onClick={() => { setView(ViewMode.FAVORITES); setIsSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-bold text-sm ${view === ViewMode.FAVORITES ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'}`}>
              <i className="fas fa-star"></i> Meus Produtos
            </button>
          </li>
          <li>
            <button onClick={() => { setView(ViewMode.HISTORY); setIsSidebarOpen(false); }} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors font-bold text-sm ${view === ViewMode.HISTORY ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'}`}>
              <i className="fas fa-history"></i> Histórico
            </button>
          </li>
        </ul>

        {/* Disclaimer na Sidebar */}
        <div className="mt-auto space-y-4">
          <div className="p-4 bg-blue-600/10 rounded-xl border border-blue-600/20">
            <p className="text-[9px] text-blue-400 uppercase font-bold tracking-wider mb-2">Dica de App</p>
            <p className="text-[10px] text-blue-200 leading-tight">
              Para usar em tela cheia no celular, toque em "Compartilhar" e selecione "Adicionar à Tela de Início".
            </p>
          </div>
          <div className="p-4 bg-slate-800/50 rounded-xl border border-white/5">
            <p className="text-[9px] text-slate-500 uppercase font-bold tracking-wider mb-2">Aviso Legal</p>
            <p className="text-[10px] text-slate-400 leading-tight">
              As informações apresentadas têm caráter informativo. Recomendamos validar a classificação definitiva com seu contador ou nos canais oficiais.
            </p>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-grow p-4 md:p-10 overflow-y-auto md:max-h-screen">
        {view !== ViewMode.TOOLS && view !== ViewMode.CFOP && view !== ViewMode.DETAILS && (
          <header className="mb-8 max-w-4xl mx-auto">
            <form onSubmit={handleSearch} className="relative group z-20">
              <input 
                type="text" 
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Digite o código ou descrição do produto..."
                className="w-full pl-12 pr-32 py-5 bg-white border border-slate-200 rounded-2xl shadow-sm focus:ring-2 focus:ring-blue-600 outline-none text-lg text-slate-900"
              />
              <i className="fas fa-search absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-xl"></i>
              <button type="submit" disabled={loading} className="absolute right-3 top-1/2 -translate-y-1/2 bg-blue-600 hover:bg-blue-700 text-white px-8 py-2.5 rounded-xl transition-colors font-bold disabled:opacity-50">
                {loading ? <i className="fas fa-sync fa-spin"></i> : 'Consultar'}
              </button>
            </form>
          </header>
        )}

        <div className="max-w-7xl mx-auto pb-20">
          {view === ViewMode.TOOLS && (
            <FiscalTools 
              onResults={handleFiscalResults} 
              onSelectNcm={handleSelectNcm}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
            />
          )}

          {view === ViewMode.CFOP && (
            <CfopConsultant />
          )}

          {view === ViewMode.SEARCH && (
            loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <div className="w-16 h-16 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mb-4"></div>
                <p className="font-bold text-slate-600">Consultando base de dados fiscal...</p>
                <p className="text-xs mt-1">Verificando TEC, TIPI, CEST e Resoluções GECEX</p>
              </div>
            ) : error ? (
              <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-slate-100 shadow-sm animate-in fade-in zoom-in-95 duration-300">
                <div className="w-20 h-20 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-6">
                  <i className="fas fa-search text-3xl"></i>
                </div>
                <h3 className="text-xl font-black text-slate-800 mb-2">Sem resultados</h3>
                <p className="text-slate-500 mb-6 max-w-sm mx-auto">{error}</p>
                <button onClick={() => setView(ViewMode.TOOLS)} className="text-blue-600 font-black uppercase tracking-widest text-xs hover:underline">
                  Tente usar o Classificador Guiado
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 animate-in fade-in duration-500">
                {results.map((ncm, index) => (
                  <NcmCard 
                    key={ncm.code} 
                    ncm={ncm} 
                    onSelect={handleSelectNcm} 
                    isFavorite={favorites.some(f => f.code === ncm.code)} 
                    onToggleFavorite={toggleFavorite}
                    isBestMatch={index === 0 && results.length > 1 && (ncm.relevance || 0) > 0.7}
                  />
                ))}
                {results.length === 0 && query && (
                  <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-slate-100 shadow-sm">
                    <i className="fas fa-box-open text-slate-100 text-7xl mb-4"></i>
                    <p className="text-slate-400 font-medium">Nenhum resultado encontrado para "{query}".</p>
                    <button onClick={() => setView(ViewMode.TOOLS)} className="mt-4 text-blue-600 font-black uppercase text-[10px] tracking-widest hover:underline">Tente usar o Classificador Guiado</button>
                  </div>
                )}
              </div>
            )
          )}

          {view === ViewMode.DETAILS && selectedNcm && (
            <div className="max-w-5xl mx-auto bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-300">
              {/* Header de Detalhes */}
              <div className={`${selectedNcm.isObsolete ? 'bg-red-900' : 'bg-slate-900'} p-8 text-white relative`}>
                <button onClick={() => setView(ViewMode.SEARCH)} className="absolute top-6 left-6 text-slate-400 hover:text-white transition-colors">
                  <i className="fas fa-arrow-left text-xl"></i>
                </button>
                <div className="mt-8">
                  <div className="flex justify-between items-start">
                    <div>
                      <h1 className={`text-4xl font-mono font-black tracking-tight ${selectedNcm.isObsolete ? 'text-red-400 line-through opacity-80' : 'text-blue-400'}`}>
                        {selectedNcm.code}
                      </h1>
                      <div className="flex gap-2 mt-2">
                        {selectedNcm.isObsolete && (
                          <div className="bg-red-600 text-white px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest w-fit">
                            NCM Inativo / Substituído
                          </div>
                        )}
                        {selectedNcm.cest && (
                          <div className="flex flex-wrap gap-2">
                            {selectedNcm.cest.split(',').map((c, i) => (
                              <div key={i} className="bg-emerald-600 text-white px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest w-fit">
                                CEST: {c.trim()}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <button onClick={(e) => toggleFavorite(e, selectedNcm)} className={`text-3xl ${favorites.some(f => f.code === selectedNcm.code) ? 'text-amber-400' : 'text-slate-700'}`}>
                      <i className="fas fa-star"></i>
                    </button>
                  </div>
                  <p className="mt-6 text-slate-300 text-lg leading-relaxed font-medium">{selectedNcm.description}</p>
                </div>
              </div>

              {/* Seção Principal de Detalhes */}
              <div className="p-8 space-y-10">
                {/* Alerta Fiscal de Obsoleto */}
                {selectedNcm.isObsolete && (
                  <div className="bg-amber-50 rounded-2xl p-6 border border-amber-200 flex gap-5">
                    <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center shrink-0 shadow-inner">
                      <i className="fas fa-triangle-exclamation text-amber-600 text-xl"></i>
                    </div>
                    <div>
                      <h4 className="font-black text-amber-900 text-lg uppercase tracking-tight">Mudança na Nomenclatura</h4>
                      <p className="text-amber-800 mt-1 leading-relaxed">{selectedNcm.statusNote}</p>
                      {selectedNcm.replacementCode && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <p className="text-xs font-bold text-amber-600 uppercase w-full mb-1">Substituição Recomendada:</p>
                          {selectedNcm.replacementCode.split(',').map(code => (
                            <button 
                              key={code}
                              onClick={() => { setQuery(code.trim()); executeSearch(code.trim()); }}
                              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold text-xs shadow-md transition-all"
                            >
                              {code.trim()}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Nota Técnica / Lógica de Classificação (Se vindo do Classificador) */}
                {selectedNcm.statusNote && !selectedNcm.isObsolete && (
                  <div className="bg-blue-50 rounded-2xl p-6 border border-blue-100 flex gap-5">
                    <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center shrink-0">
                      <i className="fas fa-clipboard-check text-blue-600 text-xl"></i>
                    </div>
                    <div>
                      <h4 className="font-black text-blue-900 text-sm uppercase tracking-widest">Fundamento Técnico da Sugestão</h4>
                      <p className="text-blue-800 mt-1 text-sm leading-relaxed">{selectedNcm.statusNote}</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                  {/* Tabela de Impostos */}
                  <div>
                    <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-6">Alíquotas Federais e Estaduais</h3>
                    <div className="space-y-3">
                      {[
                        { label: 'Importação (II)', val: selectedNcm.taxes.ii, icon: 'fa-ship' },
                        { label: 'IPI', val: selectedNcm.taxes.ipi, icon: 'fa-industry' },
                        { label: 'PIS', val: selectedNcm.taxes.pis, icon: 'fa-receipt' },
                        { label: 'COFINS', val: selectedNcm.taxes.cofins, icon: 'fa-building-columns' },
                        { label: 'ICMS (Médio)', val: selectedNcm.taxes.icms_avg, icon: 'fa-map' },
                      ].map((tax, i) => (
                        <div key={i} className="flex justify-between items-center p-4 bg-white border border-slate-100 rounded-2xl hover:shadow-md transition-all">
                          <div className="flex items-center gap-3">
                            <i className={`fas ${tax.icon} text-slate-300`}></i>
                            <span className="text-slate-600 font-semibold">{tax.label}</span>
                          </div>
                          <span className="text-blue-700 font-black text-lg">{tax.val}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Restrições e Notas */}
                  <div className="space-y-6">
                    <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest">Restrições e Notas Técnicas</h3>
                    {selectedNcm.restrictions && selectedNcm.restrictions.length > 0 ? (
                      selectedNcm.restrictions.map((r, i) => (
                        <div key={i} className="flex gap-4 p-5 bg-amber-50/50 rounded-2xl border border-amber-100/50 text-amber-900 text-sm">
                          <i className="fas fa-circle-exclamation text-amber-500 text-lg shrink-0"></i>
                          <p>{r}</p>
                        </div>
                      ))
                    ) : (
                      <div className="p-5 bg-emerald-50 rounded-2xl border border-emerald-100 text-emerald-900 text-sm flex gap-4">
                        <i className="fas fa-shield-check text-emerald-500 text-lg"></i>
                        <p>Nenhuma licença especial ou restrição automática detectada para este código.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Calculadora de Impostos */}
                <TaxCalculator ncm={selectedNcm} />
              </div>

              {/* Footer */}
              <div className="bg-slate-50 p-6 border-t border-slate-100 text-center">
                <p className="text-[10px] text-slate-400 font-medium">
                  <i className="fas fa-info-circle mr-1"></i> Cálculos e alíquotas baseados na TEC/TIPI 2024. Sujeito a variações por benefício fiscal ou Ex-Tarifário.
                </p>
              </div>
            </div>
          )}

          {view === ViewMode.FAVORITES && (
            <div className="space-y-8 animate-in fade-in duration-500">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <h2 className="text-2xl font-black text-slate-800 flex items-center gap-3">
                  <i className="fas fa-star text-amber-400"></i> Meus Produtos Favoritos
                </h2>
                <button 
                  onClick={checkUpdates}
                  disabled={isCheckingUpdates || favorites.length === 0}
                  className="bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-lg flex items-center gap-2 disabled:opacity-50 hover:bg-slate-800"
                >
                  {isCheckingUpdates ? <i className="fas fa-sync fa-spin"></i> : <i className="fas fa-bell"></i>}
                  {isCheckingUpdates ? 'Verificando Atualizações...' : 'Verificar Mudanças Legislativas'}
                </button>
              </div>

              {favorites.length === 0 ? (
                <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                  <i className="fas fa-star text-slate-100 text-7xl mb-4"></i>
                  <p className="text-slate-400 font-medium">Você ainda não favoritou nenhum produto ou NCM.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {favorites.map(ncm => (
                    <NcmCard 
                      key={ncm.code} 
                      ncm={ncm} 
                      onSelect={handleSelectNcm} 
                      isFavorite={true} 
                      onToggleFavorite={toggleFavorite}
                      updateNote={updates[ncm.code] || undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {view === ViewMode.HISTORY && (
            <div className="max-w-2xl mx-auto animate-in slide-in-from-bottom-4 duration-500">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-slate-800">Consultas Recentes</h2>
                <button onClick={clearHistory} className="text-xs font-bold text-red-500 uppercase tracking-widest hover:underline">Limpar Tudo</button>
              </div>
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden divide-y divide-slate-100">
                {history.length === 0 ? (
                  <div className="p-10 text-center text-slate-400">Nenhum histórico disponível.</div>
                ) : (
                  history.map((h, i) => (
                    <div key={i} className="p-5 flex items-center justify-between hover:bg-slate-50 cursor-pointer transition-colors group" onClick={() => { setQuery(h.query); executeSearch(h.query); }}>
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-blue-100 group-hover:text-blue-600 transition-colors">
                          <i className="fas fa-search text-xs"></i>
                        </div>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-700">{h.query}</span>
                          <span className="text-[10px] font-bold text-slate-300">{new Date(h.timestamp).toLocaleDateString()} às {new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>
                      <button 
                        onClick={(e) => deleteHistoryItem(e, i)}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-red-500 bg-red-50 md:bg-transparent md:text-slate-300 hover:bg-red-100 hover:text-red-600 transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 z-20"
                        title="Remover do histórico"
                      >
                        <i className="fas fa-trash-can text-sm"></i>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default App;
