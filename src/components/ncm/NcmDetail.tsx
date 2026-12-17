import React, { useMemo } from 'react';
import { ArrowLeftRight, Calculator, ChevronRight, Info, Lightbulb, Star, TriangleAlert } from 'lucide-react';
import { formatRate, getNcmInfo, leavesUnder, NcmIndex, NcmInfo } from '../../engines/ncmEngine';
import { hintsFor } from '../../data/classificationHints';
import { CopyButton, EmptyState, Panel } from './ui';

interface NcmDetailProps {
  index: NcmIndex;
  code: string | null;
  isFavorite: boolean;
  onToggleFavorite: (info: NcmInfo) => void;
  onSelect: (code: string) => void;
  onBrowse: (code: string) => void;
  onSendToCfop: (info: NcmInfo) => void;
  onSendToSimulator: (info: NcmInfo) => void;
}

const Row: React.FC<{ label: string; children: React.ReactNode; sub?: React.ReactNode }> = ({ label, children, sub }) => (
  <div className="grid grid-cols-[110px_1fr] gap-3 border-b border-slate-100 py-2.5 last:border-0">
    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className="min-w-0 text-sm text-slate-900">
      {children}
      {sub && <div className="mt-1 text-xs leading-relaxed text-slate-500">{sub}</div>}
    </div>
  </div>
);

export const NcmDetail: React.FC<NcmDetailProps> = ({
  index,
  code,
  isFavorite,
  onToggleFavorite,
  onSelect,
  onBrowse,
  onSendToCfop,
  onSendToSimulator,
}) => {
  const info = useMemo(() => (code ? getNcmInfo(index, code) : null), [index, code]);

  // Outros códigos do mesmo desdobramento (ajuda a decidir entre "De..." e "Outras")
  const siblings = useMemo(() => {
    if (!info) return [];
    const parent = info.path[info.path.length - 2];
    if (!parent) return [];
    return leavesUnder(index, parent.code)
      .filter((c) => c !== info.code)
      .slice(0, 12)
      .map((c) => getNcmInfo(index, c)!);
  }, [index, info]);

  if (!info) {
    return (
      <Panel>
        <EmptyState icon={<Info className="h-8 w-8" />} title="Selecione um código para ver a ficha completa">
          Hierarquia oficial, IPI (TIPI), Imposto de Importação (TEC), PIS/COFINS diferenciado e CEST.
        </EmptyState>
      </Panel>
    );
  }

  const t = info.taxes;
  const hints = hintsFor(info.code);
  const digits = info.code;

  return (
    <Panel className="overflow-hidden">
      {/* Cabeçalho */}
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">
              Seção {info.section.roman} · Capítulo {info.code.slice(0, 2)}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight text-slate-900">{info.formatted}</div>
            <div className="mt-1 text-sm font-medium text-slate-800">{info.description}</div>
          </div>
          <button
            type="button"
            onClick={() => onToggleFavorite(info)}
            title={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            className={`shrink-0 rounded-lg border p-2 ${
              isFavorite ? 'border-amber-300 bg-amber-50 text-amber-500' : 'border-slate-200 bg-white text-slate-400 hover:text-amber-500'
            }`}
          >
            <Star className="h-4 w-4" fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton text={info.formatted} label={info.formatted} title="Copiar com pontos" />
          <CopyButton text={digits} label={digits} title="Copiar só números (ERP / XML)" />
          {info.isLeaf && (
            <>
              <button
                type="button"
                onClick={() => onSendToCfop(info)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> CFOP / CST / ST
              </button>
              <button
                type="button"
                onClick={() => onSendToSimulator(info)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <Calculator className="h-3.5 w-3.5" /> Simular preço
              </button>
            </>
          )}
        </div>
      </div>

      <div className="space-y-5 px-5 py-4">
        {/* Hierarquia */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Hierarquia oficial</h3>
          <ol className="space-y-1">
            {info.path.map((node, i) => (
              <li key={node.code} className="flex gap-2 text-sm" style={{ paddingLeft: `${i * 10}px` }}>
                <button
                  type="button"
                  onClick={() => onBrowse(node.code)}
                  title="Abrir na árvore"
                  className="shrink-0 font-mono text-xs font-semibold text-blue-700 hover:underline"
                >
                  {node.formatted}
                </button>
                <span className={i === info.path.length - 1 ? 'font-semibold text-slate-900' : 'text-slate-600'}>
                  {node.description}
                </span>
              </li>
            ))}
          </ol>
          {info.startDate > '2022-04-01' && (
            <p className="mt-2 text-xs text-amber-700">Código criado/alterado com vigência a partir de {info.startDate.split('-').reverse().join('/')}.</p>
          )}
        </section>

        {!info.isLeaf && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Este é um nível agrupador. Para NF-e use um código de 8 dígitos — abra na árvore para ver os desdobramentos.
          </div>
        )}

        {/* Tributos */}
        {t && (
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Tributos federais</h3>
            <Row
              label="IPI (TIPI)"
              sub={
                !t.ipi.inTipi
                  ? 'Código não localizado na TIPI da base — conferir na Receita Federal.'
                  : t.ipi.rate === 'NT'
                    ? 'Fora do campo de incidência do IPI.'
                    : undefined
              }
            >
              <span className="font-mono text-base font-semibold">{formatRate(t.ipi.rate)}</span>
              {t.ipi.ex.length > 0 && (
                <ul className="mt-1.5 space-y-1">
                  {t.ipi.ex.map((e) => (
                    <li key={e.ex} className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">Ex {e.ex}</span> — {formatRate(e.rate)} · {e.description}
                    </li>
                  ))}
                </ul>
              )}
            </Row>
            <Row
              label="II (TEC)"
              sub={
                t.ii.inTec && t.ii.tecMercosul !== t.ii.rate
                  ? `Alíquota aplicada pelo Brasil (TEC Mercosul: ${formatRate(t.ii.tecMercosul)}). Verifique Ex-tarifário.`
                  : 'Verifique a existência de Ex-tarifário antes de importar.'
              }
            >
              <span className="font-mono text-base font-semibold">{formatRate(t.ii.rate)}</span>
              {t.ii.flag && (
                <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  {t.ii.flag === 'BK' ? 'BK — bem de capital' : 'BIT — informática/telecom'}
                </span>
              )}
            </Row>
            <Row label="PIS/COFINS">
              {t.pisCofins.length === 0 ? (
                <div className="text-sm">
                  Sem tratamento diferenciado listado nas tabelas do SPED.
                  <div className="mt-1 text-xs text-slate-500">
                    Regra geral: 1,65% / 7,60% (não cumulativo) ou 0,65% / 3,00% (cumulativo). A ausência na tabela não
                    garante tributação padrão — confira benefícios específicos.
                  </div>
                </div>
              ) : (
                <ul className="space-y-2">
                  {t.pisCofins.map((r, i) => (
                    <li key={i} className="rounded-md border border-violet-200 bg-violet-50 p-2 text-xs text-violet-900">
                      <div className="font-semibold">{r.typeLabel}</div>
                      <div className="mt-0.5">{r.description}</div>
                      <div className="mt-0.5 text-violet-700">
                        Tabela SPED {r.spedTable} · CST {r.cst.replace(';', '/')} · prefixo {r.ncmPrefix}
                        {r.ex ? ` · Ex ${r.ex}` : ''}
                        {r.pis !== null && r.cofins !== null ? ` · PIS ${formatRate(r.pis)} / COFINS ${formatRate(r.cofins)}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Row>
          </section>
        )}

        {/* ICMS / CEST */}
        {t && (
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">ICMS-ST · CEST (Conv. 142/2018)</h3>
            {t.cest.length === 0 ? (
              <p className="text-sm text-slate-700">
                Nenhum CEST abrange este NCM. Em regra, sem substituição tributária pelo Convênio 142/2018.
              </p>
            ) : (
              <ul className="space-y-2">
                {t.cest.map((c) => (
                  <li key={c.cest} className="rounded-md border border-slate-200 p-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">{c.cest}</span>
                      <CopyButton text={c.cest} />
                      <span className="text-xs text-slate-500">via {c.matchedPrefix}</span>
                    </div>
                    <div className="mt-1 text-slate-700">{c.description}</div>
                    {c.segmentHint && (
                      <div className="mt-1 flex items-start gap-1 text-xs text-amber-700">
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {c.segmentHint}
                      </div>
                    )}
                  </li>
                ))}
                <li className="text-xs text-slate-500">
                  O CEST só se aplica se a descrição do produto também corresponder ao item do anexo e a UF tiver internalizado o
                  item (em MG: Anexo VII do RICMS).
                </li>
              </ul>
            )}
          </section>
        )}

        {/* Notas Detecta */}
        {hints.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Pontos de atenção na classificação</h3>
            <ul className="space-y-2">
              {hints.map((h) => (
                <li key={h.prefix} className="flex gap-2 rounded-md bg-blue-50 p-2.5 text-sm text-blue-950">
                  <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>{h.note}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Vizinhos */}
        {siblings.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Outros códigos em {info.path[info.path.length - 2].formatted}
            </h3>
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {siblings.map((s) => (
                <li key={s.code}>
                  <button
                    type="button"
                    onClick={() => onSelect(s.code)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="font-mono text-xs font-semibold text-slate-900">{s.formatted}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-600">{s.description}</span>
                    <span className="font-mono text-xs text-slate-500">IPI {formatRate(s.taxes?.ipi.rate)}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-400">
          Fontes: NCM (Siscomex), TIPI (Receita Federal), TEC (Camex), tabelas SPED de PIS/COFINS e Convênio ICMS 142/2018.
          A classificação final é responsabilidade do contribuinte.
        </p>
      </div>
    </Panel>
  );
};
