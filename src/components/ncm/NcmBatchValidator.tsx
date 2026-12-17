import React, { useMemo, useState } from 'react';
import { CircleCheck, CircleX, Download, ListChecks } from 'lucide-react';
import { CodeValidation, formatRate, NcmIndex, shortDescription, validateNcmCode } from '../../engines/ncmEngine';
import { downloadCsv, EmptyState } from './ui';

interface Props {
  index: NcmIndex;
  onSelect: (code: string) => void;
}

interface Row {
  line: number;
  label: string;
  v: CodeValidation;
}

const NCM_IN_LINE = /(\d{4}\.?\d{2}\.?\d{2})(?!\d)/;

function parseLines(text: string, index: NcmIndex): { rows: Row[]; skipped: number } {
  const rows: Row[] = [];
  let skipped = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = NCM_IN_LINE.exec(line);
    if (!m) {
      skipped++;
      return;
    }
    const label = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[1].length))
      .replace(/[;\t,|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    rows.push({ line: i + 1, label, v: validateNcmCode(index, m[1]) });
  });
  return { rows, skipped };
}

export const NcmBatchValidator: React.FC<Props> = ({ index, onSelect }) => {
  const [text, setText] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const { rows, skipped } = useMemo(() => parseLines(text, index), [text, index]);
  const invalid = rows.filter((r) => r.v.status !== 'valido').length;
  const shown = onlyProblems ? rows.filter((r) => r.v.status !== 'valido') : rows;

  const exportCsv = () => {
    downloadCsv(`conferencia-ncm-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Linha', 'Item', 'NCM informado', 'Situação', 'Descrição oficial', 'IPI', 'II', 'PIS/COFINS', 'CEST possíveis', 'Sugestões'],
      ...rows.map((r) => {
        const t = r.v.info?.taxes;
        return [
          r.line,
          r.label,
          r.v.formatted,
          r.v.status === 'valido' ? 'Válido' : 'Inexistente',
          r.v.info?.fullDescription || '',
          t ? formatRate(t.ipi.rate) : '',
          t ? formatRate(t.ii.rate) : '',
          t ? (t.pisCofins.length ? t.pisCofins.map((p) => p.typeLabel).join(' | ') : 'Regra geral') : '',
          t ? t.cest.map((c) => c.cest).join(', ') : '',
          r.v.suggestions.map((s) => s.formatted).join(', '),
        ];
      }),
    ]);
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="text-sm font-medium text-slate-800" htmlFor="batch-input">
          Cole uma lista de itens com NCM
        </label>
        <p className="mt-0.5 text-xs text-slate-500">
          Uma linha por item, em qualquer formato (ex.: copiado do cadastro de produtos do ERP ou de uma planilha). O app
          acha o NCM em cada linha e confere com a tabela vigente.
        </p>
        <textarea
          id="batch-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder={'BUCHA BRONZE TM-23   8483.30.29\nLINGOTEIRA REFORMADA; 84549090\nPARAFUSO SEXT M16    73181500\nCHAPA A36 1/2"       7208.51.00'}
          className="mt-2 w-full rounded-lg border border-slate-300 p-3 font-mono text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<ListChecks className="h-8 w-8" />} title="Nenhum NCM identificado ainda">
          Códigos são reconhecidos com ou sem pontos (8454.90.90 ou 84549090).
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm">
              <span className="font-semibold">{rows.length}</span> itens ·{' '}
              <span className="font-semibold text-emerald-700">{rows.length - invalid} válidos</span> ·{' '}
              <span className={`font-semibold ${invalid ? 'text-red-700' : 'text-slate-500'}`}>{invalid} inexistentes</span>
              {skipped > 0 && <span className="text-slate-500"> · {skipped} linhas sem NCM</span>}
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                Só problemas
              </label>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Exportar CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2">#</th>
                  <th className="px-2 py-2">Item</th>
                  <th className="px-2 py-2">NCM</th>
                  <th className="px-2 py-2">Descrição oficial / sugestões</th>
                  <th className="px-2 py-2 text-right">IPI</th>
                  <th className="px-2 py-2 text-right">II</th>
                  <th className="px-2 py-2">Obs.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => {
                  const ok = r.v.status === 'valido';
                  const t = r.v.info?.taxes;
                  return (
                    <tr key={r.line} className={ok ? '' : 'bg-red-50/50'}>
                      <td className="px-2 py-2 align-top text-slate-400">{r.line}</td>
                      <td className="max-w-[180px] px-2 py-2 align-top text-slate-700">{r.label || '—'}</td>
                      <td className="whitespace-nowrap px-2 py-2 align-top">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold">
                          {ok ? <CircleCheck className="h-3.5 w-3.5 text-emerald-600" /> : <CircleX className="h-3.5 w-3.5 text-red-600" />}
                          {ok ? (
                            <button type="button" className="hover:underline" onClick={() => onSelect(r.v.code)}>
                              {r.v.formatted}
                            </button>
                          ) : (
                            r.v.formatted
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2 align-top text-slate-700">
                        {ok ? (
                          <span title={r.v.info!.fullDescription}>
                            <span className="text-slate-400">{r.v.info!.path[1]?.formatted} › </span>
                            {shortDescription(r.v.info!)}
                          </span>
                        ) : (
                          <div>
                            <div className="text-red-800">{r.v.message}</div>
                            {r.v.suggestions.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {r.v.suggestions.slice(0, 12).map((s) => (
                                  <button
                                    key={s.code}
                                    type="button"
                                    title={s.fullDescription}
                                    onClick={() => onSelect(s.code)}
                                    className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-blue-700 ring-1 ring-slate-200 hover:ring-blue-300"
                                  >
                                    {s.formatted}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono">{t ? formatRate(t.ipi.rate) : ''}</td>
                      <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono">{t ? formatRate(t.ii.rate) : ''}</td>
                      <td className="px-2 py-2 align-top text-[11px] text-slate-600">
                        {t?.pisCofins.length ? <div className="text-violet-700">PIS/COFINS diferenciado</div> : null}
                        {t?.cest.length ? <div>CEST: {t.cest.map((c) => c.cest).join(', ')}</div> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
