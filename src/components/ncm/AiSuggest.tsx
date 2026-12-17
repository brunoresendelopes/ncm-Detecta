import React, { useState } from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { AiSuggestion, requestAiSuggestions } from '../../services/fiscalApiService';
import { formatRate } from '../../engines/ncmEngine';

interface Props {
  model?: string;
  onSelect: (code: string) => void;
}

export const AiSuggest: React.FC<Props> = ({ onSelect }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ suggestions: AiSuggestion[]; discarded: string[] } | null>(null);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await requestAiSuggestions(text));
    } catch (err: any) {
      setError(err?.message || 'Falha na consulta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={run} className="space-y-2">
        <label className="text-sm font-medium text-slate-800" htmlFor="ai-desc">
          Descreva a peça como no pedido do cliente
        </label>
        <p className="text-xs text-slate-500">
          Informe material, função e equipamento de destino. A Sugestão Detecta apenas orienta — todo código é conferido na
          tabela vigente e códigos inexistentes são descartados.
        </p>
        <textarea
          id="ai-desc"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder="Ex.: Rolo guia em aço SAE 1045 usinado, com eixo e mancais, para cortina giratória de forno elétrico (reposição)"
          className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <button
          type="submit"
          disabled={busy || text.trim().length < 4}
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
        >
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Sugerir NCM
        </button>
      </form>

      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      {result && (
        <div className="space-y-2">
          {result.suggestions.length === 0 && (
            <div className="text-sm text-slate-600">
              A Sugestão Detecta não retornou nenhum código válido. Detalhe mais a descrição.
            </div>
          )}
          {result.suggestions.map((s, i) => (
            <button
              key={s.code}
              type="button"
              onClick={() => onSelect(s.info.code)}
              className="block w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-blue-300"
            >
              <div className="flex items-baseline gap-2">
                <span className="text-xs text-slate-400">{i + 1}.</span>
                <span className="font-mono text-sm font-bold">{s.code}</span>
                <span className="ml-auto font-mono text-xs text-slate-500">IPI {formatRate(s.info.taxes?.ipi.rate)}</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-600">{s.info.fullDescription}</div>
              <div className="mt-1.5 text-sm text-slate-800">{s.reasoning}</div>
              {s.doubts.length > 0 && (
                <ul className="mt-1 list-disc pl-4 text-xs text-amber-800">
                  {s.doubts.map((d, j) => (
                    <li key={j}>{d}</li>
                  ))}
                </ul>
              )}
            </button>
          ))}
          {result.discarded.length > 0 && (
            <p className="text-xs text-slate-500">
              Descartados por não existirem na NCM vigente: {result.discarded.join(', ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
