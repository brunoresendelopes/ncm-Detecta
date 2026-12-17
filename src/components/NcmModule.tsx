import React, { useEffect, useState } from 'react';
import { FileCheck2, FolderTree, ListChecks, Search, Sparkles } from 'lucide-react';
import { FavoriteNcm } from '../../types';
import { NcmIndex, NcmInfo } from '../engines/ncmEngine';
import { getAiStatus } from '../services/fiscalApiService';
import { NcmSearch } from './ncm/NcmSearch';
import { NcmDetail } from './ncm/NcmDetail';
import { NcmTree } from './ncm/NcmTree';
import { NcmBatchValidator } from './ncm/NcmBatchValidator';
import { NfeChecker } from './ncm/NfeChecker';
import { AiSuggest } from './ncm/AiSuggest';

type Tool = 'buscar' | 'arvore' | 'lote' | 'nfe' | 'ia';

interface NcmModuleProps {
  index: NcmIndex;
  favorites: FavoriteNcm[];
  recentQueries: string[];
  onToggleFavorite: (info: NcmInfo) => void;
  onSearchRecorded: (query: string, total: number, topCode?: string) => void;
  onSendToCfop: (info: NcmInfo) => void;
  onSendToSimulator: (info: NcmInfo) => void;
  /** Código ou termo vindo de outro módulo (favoritos, histórico) */
  initialQuery?: string;
}

export const NcmModule: React.FC<NcmModuleProps> = ({
  index,
  favorites,
  recentQueries,
  onToggleFavorite,
  onSearchRecorded,
  onSendToCfop,
  onSendToSimulator,
  initialQuery,
}) => {
  const [tool, setTool] = useState<Tool>('buscar');
  const [query, setQuery] = useState(initialQuery || '');
  const [selected, setSelected] = useState<string | null>(null);
  const [treeFocus, setTreeFocus] = useState<string | null>(null);
  const [ai, setAi] = useState<{ enabled: boolean; model: string }>({ enabled: false, model: '' });

  useEffect(() => {
    getAiStatus().then(setAi);
  }, []);

  useEffect(() => {
    if (initialQuery) {
      setTool('buscar');
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  const select = (code: string) => setSelected(code);
  const browse = (code: string) => {
    setTreeFocus(code);
    setTool('arvore');
    if (code.length === 8) setSelected(code);
  };

  const tools: Array<{ id: Tool; label: string; icon: React.FC<{ className?: string }>; hidden?: boolean }> = [
    { id: 'buscar', label: 'Pesquisar', icon: Search },
    { id: 'arvore', label: 'Navegar na tabela', icon: FolderTree },
    { id: 'lote', label: 'Validar lista', icon: ListChecks },
    { id: 'nfe', label: 'Conferir NF-e', icon: FileCheck2 },
    { id: 'ia', label: 'Sugestão Detecta', icon: Sparkles, hidden: !ai.enabled },
  ];

  const isFav = selected ? favorites.some((f) => f.code.replace(/\D/g, '') === selected) : false;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {tools
          .filter((t) => !t.hidden)
          .map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,7fr)_minmax(0,6fr)]">
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
          {tool === 'buscar' && (
            <NcmSearch
              index={index}
              query={query}
              onQueryChange={setQuery}
              selectedCode={selected}
              onSelect={select}
              onCommitSearch={onSearchRecorded}
              recentQueries={recentQueries}
            />
          )}
          {tool === 'arvore' && <NcmTree index={index} focusCode={treeFocus} selectedCode={selected} onSelect={select} />}
          {tool === 'lote' && <NcmBatchValidator index={index} onSelect={select} />}
          {tool === 'nfe' && <NfeChecker onSelect={select} />}
          {tool === 'ia' && ai.enabled && <AiSuggest model={ai.model} onSelect={select} />}
        </div>

        <div className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
          <NcmDetail
            index={index}
            code={selected}
            isFavorite={isFav}
            onToggleFavorite={onToggleFavorite}
            onSelect={select}
            onBrowse={browse}
            onSendToCfop={onSendToCfop}
            onSendToSimulator={onSendToSimulator}
          />
        </div>
      </div>
    </div>
  );
};
