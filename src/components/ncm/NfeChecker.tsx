import React, { useState } from 'react';
import { CircleCheck, CircleX, Download, FileCheck2, LoaderCircle, TriangleAlert, Upload } from 'lucide-react';
import { DocumentAnalysisResponse } from '../../../types';
import { analyzeFiscalDocument } from '../../services/fiscalApiService';
import { formatRate, onlyDigits } from '../../engines/ncmEngine';
import { downloadCsv, EmptyState } from './ui';

interface Props {
  onSelect: (code: string) => void;
}

interface Analyzed {
  fileName: string;
  result?: DocumentAnalysisResponse;
  error?: string;
}

const money = (v?: number) => (v === undefined ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

export const NfeChecker: React.FC<Props> = ({ onSelect }) => {
  const [docs, setDocs] = useState<Analyzed[]>([]);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);

  const analyze = async (items: Array<{ name: string; xml: string }>) => {
    setBusy(true);
    const out: Analyzed[] = [];
    for (const it of items) {
      try {
        out.push({ fileName: it.name, result: await analyzeFiscalDocument(it.xml) });
      } catch (err: any) {
        out.push({ fileName: it.name, error: err?.message || 'Falha ao ler o XML.' });
      }
    }
    setDocs(out);
    setBusy(false);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const items = await Promise.all(
      Array.from(files)
        .slice(0, 30)
        .map(async (f) => ({ name: f.name, xml: await f.text() }))
    );
    await analyze(items);
  };

  const exportCsv = () => {
    const rows: Array<Array<string | number | undefined>> = [
      ['Arquivo', 'Emitente', 'Item', 'Cód. produto', 'Descrição', 'NCM', 'Situação NCM', 'IPI nota', 'IPI TIPI', 'CEST', 'Observações'],
    ];
    for (const d of docs) {
      for (const it of d.result?.items || []) {
        const c = it.ncmCheck;
        rows.push([
          d.fileName,
          d.result?.issuerName,
          it.itemNumber,
          it.productCode,
          it.description,
          it.ncm,
          !c ? '' : !c.ncmExists ? 'INEXISTENTE' : c.status === 'ok' ? 'OK' : 'Atenção',
          it.pIpi !== undefined ? formatRate(it.pIpi) : '',
          c?.ncmExists ? formatRate(c.tipiRate ?? null) : '',
          it.cest,
          [c?.ipiNote, c?.cestNote].filter(Boolean).join(' '),
        ]);
      }
    }
    downloadCsv(`conferencia-nfe-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const totalItems = docs.reduce((s, d) => s + (d.result?.items.length || 0), 0);
  const problems = docs.reduce((s, d) => s + (d.result?.items.filter((i) => i.ncmCheck && i.ncmCheck.status !== 'ok').length || 0), 0);

  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-medium text-slate-800">Conferir NF-e pelo XML</div>
        <p className="mt-0.5 text-xs text-slate-500">
          Para notas de compra ou de venda: confere se cada NCM existe na tabela vigente, se o IPI destacado bate com a TIPI
          (ou com um Ex) e se o CEST informado abrange o NCM. Nada é enviado para fora do seu servidor.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:border-blue-400">
          <Upload className="h-6 w-6 text-slate-400" />
          <span className="mt-2 text-sm font-medium text-slate-700">Selecionar XMLs</span>
          <span className="text-xs text-slate-500">até 30 arquivos por vez</span>
          <input type="file" accept=".xml,text/xml" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
        </label>
        <div className="flex flex-col">
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder="...ou cole o conteúdo do XML aqui"
            className="min-h-[96px] flex-1 rounded-lg border border-slate-300 p-2 font-mono text-[11px] outline-none focus:border-blue-500"
          />
          <button
            type="button"
            disabled={!pasted.trim() || busy}
            onClick={() => analyze([{ name: 'XML colado', xml: pasted }])}
            className="mt-2 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            Conferir XML colado
          </button>
        </div>
      </div>

      {busy && (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Conferindo...
        </div>
      )}

      {!busy && docs.length === 0 && (
        <EmptyState icon={<FileCheck2 className="h-8 w-8" />} title="Nenhuma nota conferida ainda" />
      )}

      {docs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm">
            {docs.length} nota(s) · {totalItems} itens ·{' '}
            <span className={problems ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>
              {problems ? `${problems} item(ns) com ponto de atenção` : 'nenhum problema encontrado'}
            </span>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </button>
        </div>
      )}

      {docs.map((d, di) => (
        <div key={di} className="overflow-hidden rounded-lg border border-slate-200">
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="font-semibold text-slate-900">{d.result?.issuerName || d.fileName}</div>
            {d.result && (
              <div className="mt-0.5 text-slate-500">
                {d.result.issuerCnpj && <>CNPJ {d.result.issuerCnpj} · </>}
                {d.result.issuerUf && <>{d.result.issuerUf} → {d.result.recipientUf} · </>}
                {d.result.nfeKey ? <span className="font-mono">{d.result.nfeKey}</span> : d.fileName}
              </div>
            )}
          </div>
          {d.error || d.result?.status === 'erro_validacao' ? (
            <div className="p-3 text-sm text-red-800">{d.error || d.result?.warnings[0] || d.result?.provenanceSummary}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5">Item</th>
                    <th className="px-2 py-1.5">Produto</th>
                    <th className="px-2 py-1.5">NCM</th>
                    <th className="px-2 py-1.5 text-right">Valor</th>
                    <th className="px-2 py-1.5 text-right">IPI nota / TIPI</th>
                    <th className="px-2 py-1.5">Conferência</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.result?.items.map((it) => {
                    const c = it.ncmCheck;
                    const icon = !c ? null : !c.ncmExists ? (
                      <CircleX className="h-3.5 w-3.5 text-red-600" />
                    ) : c.status === 'ok' ? (
                      <CircleCheck className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
                    );
                    return (
                      <tr key={it.itemNumber} className={c && c.status !== 'ok' ? 'bg-amber-50/40' : ''}>
                        <td className="px-2 py-2 align-top text-slate-400">{it.itemNumber}</td>
                        <td className="max-w-[220px] px-2 py-2 align-top">
                          <div className="text-slate-800">{it.description}</div>
                          {it.cfop && <div className="text-[11px] text-slate-500">CFOP {it.cfop}{it.cest ? ` · CEST ${it.cest}` : ''}</div>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 align-top">
                          <span className="inline-flex items-center gap-1 font-mono font-semibold">
                            {icon}
                            {c?.ncmExists ? (
                              <button type="button" className="hover:underline" onClick={() => onSelect(onlyDigits(it.ncm))}>
                                {c.formattedNcm}
                              </button>
                            ) : (
                              c?.formattedNcm || it.ncm
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono">{money(it.vProd)}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right align-top font-mono">
                          {it.pIpi !== undefined ? formatRate(it.pIpi) : '—'} / {c?.ncmExists ? formatRate(c.tipiRate ?? null) : '—'}
                        </td>
                        <td className="px-2 py-2 align-top text-[11px] text-slate-700">
                          {c && !c.ncmExists && (
                            <div className="text-red-800">
                              NCM inexistente na tabela vigente.
                              {c.suggestions && c.suggestions.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {c.suggestions.map((s) => (
                                    <button
                                      key={s.code}
                                      type="button"
                                      title={s.description}
                                      onClick={() => onSelect(onlyDigits(s.code))}
                                      className="rounded bg-white px-1.5 py-0.5 font-mono text-blue-700 ring-1 ring-slate-200"
                                    >
                                      {s.code}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                          {c?.ipiNote && <div>{c.ipiNote}</div>}
                          {c?.cestNote && <div className="mt-0.5">{c.cestNote}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
