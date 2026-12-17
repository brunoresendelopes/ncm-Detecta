import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, SearchX, X } from 'lucide-react';
import { formatRate, getNcmInfo, NcmIndex, searchNcm } from '../../engines/ncmEngine';
import { EmptyState } from './ui';

interface NcmSearchProps {
  index: NcmIndex;
  query: string;
  onQueryChange: (q: string) => void;
  selectedCode: string | null;
  onSelect: (code: string) => void;
  onCommitSearch: (query: string, total: number, topCode?: string) => void;
  recentQueries: string[];
}

const EXAMPLES = ['8454.90.90', 'partes de lingoteira', 'bucha de bronze', 'redutor de velocidade', 'flange inox', 'cilindro hidráulico', '7318'];

export const NcmSearch: React.FC<NcmSearchProps> = ({
  index,
  query,
  onQueryChange,
  selectedCode,
  onSelect,
  onCommitSearch,
  recentQueries,
}) => {
  const [debounced, setDebounced] = useState(query);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 160);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const result = useMemo(() => searchNcm(index, debounced, 60), [index, debounced]);

  // abre automaticamente o código exato digitado
  useEffect(() => {
    if (result.mode === 'codigo' && result.hits.length === 1 && !result.notFoundCode) {
      onSelect(result.hits[0].info.code);
    }
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  // agrupa por posição (4 dígitos), mantendo a ordem de relevância
  const groups = useMemo(() => {
    const map = new Map<string, typeof result.hits>();
    for (const h of result.hits) {
      const k = h.info.code.slice(0, 4);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(h);
    }
    return Array.from(map.entries()).map(([pos, hits]) => ({ pos, heading: getNcmInfo(index, pos), hits }));
  }, [result, index]);

  return (
    <div className="flex min-h-0 flex-col">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setDebounced(query);
          const r = searchNcm(index, query, 60);
          onCommitSearch(query, r.total, r.hits[0]?.info.formatted);
          if (r.hits[0]) onSelect(r.hits[0].info.code);
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Código (8454.90.90, 8454, 84549090) ou descrição (bucha de bronze, redutor...)"
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-9 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          aria-label="Pesquisar NCM"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
            aria-label="Limpar"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {!query.trim() && (
        <div className="mt-4 space-y-3">
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Exemplos</div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => onQueryChange(ex)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-blue-300 hover:text-blue-700"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
          {recentQueries.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Pesquisas recentes</div>
              <div className="flex flex-wrap gap-1.5">
                {recentQueries.slice(0, 10).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onQueryChange(q)}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-200"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {query.trim() && (
        <div className="mt-3 text-xs text-slate-500">
          {result.notFoundCode ? null : result.total > 0 ? (
            <>
              {result.total} código{result.total > 1 ? 's' : ''}
              {result.total > result.hits.length ? ` (mostrando ${result.hits.length})` : ''}
              {result.mode === 'texto' && result.unmatchedTerms && result.unmatchedTerms.length > 0 && (
                <span className="text-amber-700"> · sem correspondência para: {result.unmatchedTerms.join(', ')}</span>
              )}
            </>
          ) : null}
        </div>
      )}

      {result.notFoundCode && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <div className="font-semibold">O código {result.notFoundCode} não existe na NCM vigente.</div>
          {result.nearestParent && (
            <div className="mt-1 text-red-800">
              Desdobramentos válidos de <span className="font-mono">{result.nearestParent.formatted}</span> —{' '}
              {result.nearestParent.description}:
            </div>
          )}
        </div>
      )}

      {query.trim() && result.hits.length === 0 && !result.notFoundCode && (
        <EmptyState icon={<SearchX className="h-8 w-8" />} title="Nada encontrado">
          Tente outra palavra (o termo usado na nomenclatura costuma ser mais técnico: "mancal" em vez de "bucha", "árvore"
          em vez de "eixo"), busque pelo capítulo/posição ou navegue pela árvore.
        </EmptyState>
      )}

      <div className="mt-2 space-y-3">
        {groups.map((g) => (
          <div key={g.pos} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-3 py-2">
              <span className="font-mono text-xs font-bold text-slate-900">{g.heading?.formatted || g.pos}</span>
              <span className="ml-2 text-xs text-slate-600">{g.heading?.description}</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {g.hits.map((h) => {
                const active = h.info.code === selectedCode;
                const tail = h.info.path.slice(2).map((p) => p.description.replace(/^[-\s]+/, ''));
                return (
                  <li key={h.info.code}>
                    <button
                      type="button"
                      onClick={() => onSelect(h.info.code)}
                      className={`flex w-full items-start gap-3 px-3 py-2 text-left ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                    >
                      <span className={`mt-0.5 shrink-0 font-mono text-sm font-semibold ${active ? 'text-blue-700' : 'text-slate-900'}`}>
                        {h.info.formatted}
                      </span>
                      <span className="min-w-0 flex-1 text-sm text-slate-700">
                        {tail.length ? tail.join(' › ') : h.info.description}
                      </span>
                      <span className="shrink-0 text-right font-mono text-[11px] leading-5 text-slate-500">
                        IPI {formatRate(h.info.taxes?.ipi.rate)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};
