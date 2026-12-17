import React, { useState, useMemo, useEffect } from 'react';
import { Calculator, GitCompare, ChevronDown, ChevronUp, Info } from 'lucide-react';
import {
  BRAZIL_STATES,
  CalculationMode,
  IntendedUse,
  TaxRegime,
  TaxSimulationInput,
} from '../../types';
import {
  calculateTaxSimulation,
  createDefaultSimulationInput,
  runComparativeSimulation,
} from '../engines/taxCalculatorEngine';
import type { NcmInfo } from '../engines/ncmEngine';

interface TaxSimulatorModuleProps {
  defaultRegime: TaxRegime;
  defaultState: string;
  defaultIcmsMg: number;
  defaultSimplesDas: number;
  prefilledNcm?: NcmInfo | null;
}

const fmtCurrency = (val: number) =>
  `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const TaxSimulatorModule: React.FC<TaxSimulatorModuleProps> = ({
  defaultRegime,
  defaultState,
  defaultIcmsMg,
  defaultSimplesDas,
  prefilledNcm,
}) => {
  const [viewTab, setViewTab] = useState<'single' | 'compare'>('single');
  const [showMemory, setShowMemory] = useState(true);

  const [input, setInput] = useState<TaxSimulationInput>(() =>
    createDefaultSimulationInput({
      regime: defaultRegime,
      destinationUf: defaultState || 'MG',
      icmsSaleRatePercent: defaultIcmsMg || 18,
      icmsImportRatePercent: defaultIcmsMg || 18,
      simplesDasRatePercent: defaultSimplesDas || 9.5,
    })
  );

  useEffect(() => {
    if (!prefilledNcm) return;
    const ii = prefilledNcm.taxes?.ii.rate;
    const ipiRaw = prefilledNcm.taxes?.ipi.rate;
    const ipi = ipiRaw === 'NT' ? 0 : ipiRaw;
    setInput((prev) => ({
      ...prev,
      iiRatePercent: typeof ii === 'number' ? ii : prev.iiRatePercent,
      ipiEntryRatePercent: typeof ipi === 'number' ? ipi : prev.ipiEntryRatePercent,
      ipiSaleRatePercent: typeof ipi === 'number' ? ipi : prev.ipiSaleRatePercent,
    }));
  }, [prefilledNcm]);

  const result = useMemo(() => calculateTaxSimulation(input), [input]);
  const comparative = useMemo(() => runComparativeSimulation(input), [input]);

  const updateNum = (field: keyof TaxSimulationInput, val: string) => {
    const parsed = parseFloat(val);
    setInput((prev) => ({ ...prev, [field]: isNaN(parsed) ? 0 : parsed }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Simulador Tributário e Formação de Preços</h1>
            <p className="text-sm text-slate-600 mt-1">
              Motor único auditável para compras nacionais, importação direta, direito a créditos, markup/margem e comparativo entre regimes.
              {prefilledNcm && (
                <span className="ml-1 font-mono font-semibold text-blue-700">
                  (NCM {prefilledNcm.formatted}: II e IPI preenchidos pela TEC/TIPI)
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setInput((p) => ({ ...p, mode: CalculationMode.NATIONAL }))}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  input.mode === CalculationMode.NATIONAL ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Compra Nacional
              </button>
              <button
                type="button"
                onClick={() => setInput((p) => ({ ...p, mode: CalculationMode.IMPORT }))}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  input.mode === CalculationMode.IMPORT ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Importação Direta
              </button>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewTab('single')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                  viewTab === 'single' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" /> Simulação Detalhada
              </button>
              <button
                type="button"
                onClick={() => setViewTab('compare')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                  viewTab === 'compare' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" /> Comparar Regimes
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* PARÂMETROS */}
          <div className="xl:col-span-5 space-y-5">
            <div className="p-4 border border-slate-200 rounded-lg space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">1. Enquadramento e Operação</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regime Tributário</label>
                  <select
                    value={input.regime}
                    onChange={(e) => {
                      const r = e.target.value as TaxRegime;
                      setInput((p) => ({
                        ...p,
                        regime: r,
                        pisSaleRatePercent: r === TaxRegime.REAL ? 1.65 : r === TaxRegime.PRESUMIDO ? 0.65 : 0,
                        cofinsSaleRatePercent: r === TaxRegime.REAL ? 7.6 : r === TaxRegime.PRESUMIDO ? 3.0 : 0,
                        creditPisCofinsLegallyAllowed: r === TaxRegime.REAL,
                        creditIcmsLegallyAllowed: r !== TaxRegime.SIMPLES,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value={TaxRegime.REAL}>Lucro Real</option>
                    <option value={TaxRegime.PRESUMIDO}>Lucro Presumido</option>
                    <option value={TaxRegime.SIMPLES}>Simples Nacional</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Finalidade</label>
                  <select
                    value={input.intendedUse}
                    onChange={(e) => setInput((p) => ({ ...p, intendedUse: e.target.value as IntendedUse }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="resale">Revenda</option>
                    <option value="industrialization">Industrialização</option>
                    <option value="consumption">Uso / Consumo</option>
                    <option value="fixed_asset">Ativo Imobilizado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">UF Origem</label>
                  <select
                    value={input.originUf}
                    onChange={(e) => setInput((p) => ({ ...p, originUf: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  >
                    {BRAZIL_STATES.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">UF Destino</label>
                  <select
                    value={input.destinationUf}
                    onChange={(e) => setInput((p) => ({ ...p, destinationUf: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  >
                    {BRAZIL_STATES.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.isTaxpayer}
                    onChange={(e) => setInput((p) => ({ ...p, isTaxpayer: e.target.checked }))}
                  />
                  Destinatário Contribuinte
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.isEndConsumer}
                    onChange={(e) => setInput((p) => ({ ...p, isEndConsumer: e.target.checked }))}
                  />
                  Consumidor Final
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={input.hasStOnOperation}
                    onChange={(e) => setInput((p) => ({ ...p, hasStOnOperation: e.target.checked }))}
                  />
                  ICMS-ST na Saída
                </label>
              </div>
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                2. Valores e Despesas ({input.mode === CalculationMode.IMPORT ? 'Importação' : 'Aquisição Nacional'})
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Valor Mercadoria (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={input.productValue}
                    onChange={(e) => updateNum('productValue', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {input.mode === CalculationMode.IMPORT ? 'Frete Internacional (R$)' : 'Frete (R$)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={input.freight}
                    onChange={(e) => updateNum('freight', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Seguro (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={input.insurance}
                    onChange={(e) => updateNum('insurance', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Outras Despesas (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={input.additionalExpenses}
                    onChange={(e) => updateNum('additionalExpenses', e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {input.mode === CalculationMode.IMPORT ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">II (%)</label>
                    <input type="number" step="0.01" value={input.iiRatePercent} onChange={(e) => updateNum('iiRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">IPI Imp. (%)</label>
                    <input type="number" step="0.01" value={input.ipiEntryRatePercent} onChange={(e) => updateNum('ipiEntryRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">PIS-Imp. (%)</label>
                    <input type="number" step="0.01" value={input.pisImportRatePercent} onChange={(e) => updateNum('pisImportRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">COFINS-Imp. (%)</label>
                    <input type="number" step="0.01" value={input.cofinsImportRatePercent} onChange={(e) => updateNum('cofinsImportRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">AFRMM (% frete)</label>
                    <input type="number" step="0.01" value={input.afrmmRatePercent} onChange={(e) => updateNum('afrmmRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ICMS Imp. (%)</label>
                    <input type="number" step="0.01" value={input.icmsImportRatePercent} onChange={(e) => updateNum('icmsImportRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Taxa Siscomex (R$)</label>
                    <input type="number" step="0.01" value={input.siscomexFee} onChange={(e) => updateNum('siscomexFee', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Desp. Aduaneiras / Desembaraço (R$)</label>
                    <input type="number" step="0.01" value={input.customsClearanceExpenses} onChange={(e) => updateNum('customsClearanceExpenses', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ICMS destacado na Entrada (%)</label>
                    <input type="number" step="0.01" value={input.icmsEntryRatePercent} onChange={(e) => updateNum('icmsEntryRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">IPI na Entrada (%)</label>
                    <input type="number" step="0.01" value={input.ipiEntryRatePercent} onChange={(e) => updateNum('ipiEntryRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={input.ipiIncludedInEntryCost}
                      onChange={(e) => setInput((p) => ({ ...p, ipiIncludedInEntryCost: e.target.checked }))}
                    />
                    Fornecedor destaca IPI na nota (soma ao desembolso; só é recuperado se houver crédito)
                  </label>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                <div className="font-semibold text-slate-900">Direito Legal a Créditos Tributários</div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={input.creditIcmsLegallyAllowed} onChange={(e) => setInput((p) => ({ ...p, creditIcmsLegallyAllowed: e.target.checked }))} />
                  Direito a crédito de ICMS (não ST/uso e consumo)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={input.creditPisCofinsLegallyAllowed} onChange={(e) => setInput((p) => ({ ...p, creditPisCofinsLegallyAllowed: e.target.checked }))} />
                  Direito a crédito de PIS/COFINS (Lucro Real não cumulativo)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={input.creditIpiLegallyAllowed} onChange={(e) => setInput((p) => ({ ...p, creditIpiLegallyAllowed: e.target.checked }))} />
                  Direito a crédito de IPI (estabelecimento industrial)
                </label>
              </div>
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">3. Formação de Preço e Tributação na Saída</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, pricingMethod: 'markup' }))}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${input.pricingMethod === 'markup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  Definir por Markup
                </button>
                <button
                  type="button"
                  onClick={() => setInput((p) => ({ ...p, pricingMethod: 'margin' }))}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${input.pricingMethod === 'margin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  Definir por Margem Líquida
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {input.pricingMethod === 'markup' ? (
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Fator Markup sobre Custo Efetivo</label>
                    <input type="number" step="0.05" min="1" value={input.markupFactor} onChange={(e) => updateNum('markupFactor', e.target.value)} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
                  </div>
                ) : (
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Margem Líquida Desejada (%)</label>
                    <input type="number" step="0.5" min="0" max="80" value={input.targetNetMarginPercent} onChange={(e) => updateNum('targetNetMarginPercent', e.target.value)} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
                  </div>
                )}

                {input.regime === TaxRegime.SIMPLES ? (
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Alíquota Efetiva DAS Simples Nacional (%)</label>
                    <input type="number" step="0.01" value={input.simplesDasRatePercent} onChange={(e) => updateNum('simplesDasRatePercent', e.target.value)} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ICMS Saída (%)</label>
                      <input type="number" step="0.01" value={input.icmsSaleRatePercent} onChange={(e) => updateNum('icmsSaleRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">IPI Saída por fora (%)</label>
                      <input type="number" step="0.01" value={input.ipiSaleRatePercent} onChange={(e) => updateNum('ipiSaleRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">PIS Saída (%)</label>
                      <input type="number" step="0.01" value={input.pisSaleRatePercent} onChange={(e) => updateNum('pisSaleRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">COFINS Saída (%)</label>
                      <input type="number" step="0.01" value={input.cofinsSaleRatePercent} onChange={(e) => updateNum('cofinsSaleRatePercent', e.target.value)} className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded" />
                    </div>
                  </>
                )}

                {input.hasStOnOperation && (
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">ICMS-ST Retido na Venda (R$)</label>
                    <input type="number" step="0.01" value={input.icmsStRetentionAmount} onChange={(e) => updateNum('icmsStRetentionAmount', e.target.value)} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RESULTADOS */}
          <div className="xl:col-span-7 space-y-5">
            {viewTab === 'single' ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                    <span className="text-xs text-slate-500 block">Custo Total (Desembolso)</span>
                    <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 block">
                      {fmtCurrency(result.desembolsoTotalEntrada)}
                    </span>
                  </div>
                  <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                    <span className="text-xs text-slate-500 block">Créditos Legais</span>
                    <span className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1 block">
                      - {fmtCurrency(result.totalCreditos)}
                    </span>
                  </div>
                  <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                    <span className="text-xs text-slate-500 block">Custo Efetivo</span>
                    <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 block">
                      {fmtCurrency(result.custoEfetivo)}
                    </span>
                  </div>
                  <div className="p-4 border border-slate-900 rounded-xl bg-slate-900 text-white">
                    <span className="text-xs text-slate-300 block">Preço Venda (s/ IPI e ST)</span>
                    <span className="text-lg font-bold font-mono tabular-nums mt-1 block">
                      {fmtCurrency(result.precoVendaSemIpi)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 border border-slate-200 rounded-xl space-y-2 text-xs">
                    <h3 className="font-semibold text-slate-900 text-sm pb-2 border-b border-slate-100">
                      Tributos Incidentes na Venda
                    </h3>
                    {result.regime === TaxRegime.SIMPLES ? (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Simples Nacional (DAS)</span>
                        <span className="font-mono tabular-nums font-medium">{fmtCurrency(result.simplesDasVenda)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-600">ICMS Próprio</span>
                          <span className="font-mono tabular-nums font-medium">{fmtCurrency(result.icmsVenda)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">PIS</span>
                          <span className="font-mono tabular-nums font-medium">{fmtCurrency(result.pisVenda)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">COFINS</span>
                          <span className="font-mono tabular-nums font-medium">{fmtCurrency(result.cofinsVenda)}</span>
                        </div>
                        {result.difalVenda > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-600">DIFAL (EC 87/2015)</span>
                            <span className="font-mono tabular-nums font-medium">{fmtCurrency(result.difalVenda)}</span>
                          </div>
                        )}
                      </>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-100 font-semibold text-slate-900">
                      <span>Total Tributos sobre Receita</span>
                      <span className="font-mono tabular-nums text-red-700">{fmtCurrency(result.totalTributosVenda)}</span>
                    </div>
                    {(result.ipiDestacadoVenda > 0 || result.icmsStVenda > 0) && (
                      <div className="pt-2 border-t border-slate-100 space-y-1 text-slate-600">
                        <div className="flex justify-between">
                          <span>IPI destacado (por fora)</span>
                          <span className="font-mono tabular-nums">{fmtCurrency(result.ipiDestacadoVenda)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>ICMS-ST retido (por fora)</span>
                          <span className="font-mono tabular-nums">{fmtCurrency(result.icmsStVenda)}</span>
                        </div>
                        <div className="flex justify-between font-semibold text-slate-900">
                          <span>Total da NF-e ao Cliente</span>
                          <span className="font-mono tabular-nums">{fmtCurrency(result.precoTotalComIpiSt)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 border border-slate-200 rounded-xl space-y-2 text-xs">
                    <h3 className="font-semibold text-slate-900 text-sm pb-2 border-b border-slate-100">
                      Rentabilidade e Indicadores
                    </h3>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Lucro Líquido Operacional</span>
                      <span className={`font-mono tabular-nums font-bold ${result.lucroLiquido >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {fmtCurrency(result.lucroLiquido)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Margem Líquida Efetiva</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {result.margemLiquidaPercent.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Markup Efetivo</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {result.markupEfetivo.toFixed(2)}x
                      </span>
                    </div>
                    {result.legalNotes.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1">
                        {result.legalNotes.map((n, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px] text-slate-600">
                            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-700" />
                            <span>{n}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Memória de Cálculo Detalhada */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowMemory(!showMemory)}
                    className="w-full px-4 py-3 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-900 cursor-pointer"
                  >
                    <span>Memória de Cálculo Auditável ({result.calculationMemory.length} etapas)</span>
                    {showMemory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {showMemory && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-y border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Rubrica</th>
                            <th className="px-3 py-2 font-semibold">Fórmula / Base</th>
                            <th className="px-3 py-2 font-semibold text-right">Valor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {result.calculationMemory.map((s) => (
                            <tr key={s.step}>
                              <td className="px-3 py-2 font-mono tabular-nums text-slate-500">{s.step}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">{s.label}</td>
                              <td className="px-3 py-2 text-slate-600">{s.formula}</td>
                              <td className="px-3 py-2 font-mono tabular-nums text-right font-semibold text-slate-900">
                                {fmtCurrency(s.value)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* SIMULAÇÃO COMPARATIVA */
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 bg-slate-50 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">Comparativo Lado a Lado entre Regimes Tributários</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Mesma base operacional simulada no Simples Nacional (DAS {input.simplesDasRatePercent || 9.5}%), Lucro Presumido (PIS/COFINS 0,65%/3,00%) e Lucro Real (PIS/COFINS 1,65%/7,60% não cumulativo).
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Indicador</th>
                        <th className="px-4 py-3 font-semibold text-right">Simples Nacional</th>
                        <th className="px-4 py-3 font-semibold text-right">Lucro Presumido</th>
                        <th className="px-4 py-3 font-semibold text-right">Lucro Real</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {[
                        { label: 'Desembolso Entrada', s: comparative.simples.desembolsoTotalEntrada, p: comparative.presumido.desembolsoTotalEntrada, r: comparative.real.desembolsoTotalEntrada },
                        { label: 'Créditos Recuperáveis', s: comparative.simples.totalCreditos, p: comparative.presumido.totalCreditos, r: comparative.real.totalCreditos },
                        { label: 'Custo Efetivo Líquido', s: comparative.simples.custoEfetivo, p: comparative.presumido.custoEfetivo, r: comparative.real.custoEfetivo },
                        { label: 'Preço de Venda (s/ IPI/ST)', s: comparative.simples.precoVendaSemIpi, p: comparative.presumido.precoVendaSemIpi, r: comparative.real.precoVendaSemIpi },
                        { label: 'Tributos s/ Venda', s: comparative.simples.totalTributosVenda, p: comparative.presumido.totalTributosVenda, r: comparative.real.totalTributosVenda },
                        { label: 'Lucro Líquido', s: comparative.simples.lucroLiquido, p: comparative.presumido.lucroLiquido, r: comparative.real.lucroLiquido },
                      ].map((row) => (
                        <tr key={row.label} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{row.label}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-right">{fmtCurrency(row.s)}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-right">{fmtCurrency(row.p)}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-right font-semibold text-slate-900">{fmtCurrency(row.r)}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-semibold">
                        <td className="px-4 py-2.5 text-slate-900">Margem Líquida (%)</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right">{comparative.simples.margemLiquidaPercent.toFixed(2)}%</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right">{comparative.presumido.margemLiquidaPercent.toFixed(2)}%</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-blue-700">{comparative.real.margemLiquidaPercent.toFixed(2)}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
