
import React, { useState, useEffect, useMemo } from 'react';
import { NcmData, TaxCalculationResult, BRAZIL_STATES, CalculationMode, TaxRegime } from '../types';

interface TaxCalculatorProps {
  ncm: NcmData;
}

const TaxCalculator: React.FC<TaxCalculatorProps> = ({ ncm }) => {
  // Configurações Globais
  const [mode, setMode] = useState<CalculationMode>(CalculationMode.NATIONAL);
  const [regime, setRegime] = useState<TaxRegime>(TaxRegime.SIMPLES);
  
  // Entradas de Custo
  const [inputValue, setInputValue] = useState<number>(1000);
  const [freight, setFreight] = useState<number>(0);
  const [additionalExpenses, setAdditionalExpenses] = useState<number>(0);
  
  // Localização e Operação
  const [origin, setOrigin] = useState('SP');
  const [destination, setDestination] = useState('SP');
  const [isFinalConsumer, setIsFinalConsumer] = useState(false);
  const [isTaxpayer, setIsTaxpayer] = useState(true);
  
  // Formação de Preço
  const [markup, setMarkup] = useState<number>(2.5);
  
  // Resultado
  const [result, setResult] = useState<TaxCalculationResult | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  const calculate = () => {
    setIsCalculating(true);
    
    // Simulate minor delay
    setTimeout(() => {
      const parseRate = (rateStr: string) => {
        const num = parseFloat(rateStr.replace('%', '').replace(',', '.'));
        return isNaN(num) ? 0 : num / 100;
      };

      const iiRate = parseRate(ncm.taxes.ii);
      const ipiRate = parseRate(ncm.taxes.ipi);
      const pisRate = parseRate(ncm.taxes.pis);
      const cofinsRate = parseRate(ncm.taxes.cofins);
      const icmsAvgRate = parseRate(ncm.taxes.icms_avg) || 0.18; // Default 18% if not specified

      let res: Partial<TaxCalculationResult> = {
        ii: 0,
        ipi: 0,
        pis: 0,
        cofins: 0,
        icms: 0,
        difal: 0,
        afrmm: 0,
        despesasAduaneiras: 0,
        creditoIcms: 0,
        creditoPisCofins: 0,
        custoProduto: inputValue,
        frete: freight,
        despesasAdicionais: additionalExpenses,
        markup: markup,
      };

      if (mode === CalculationMode.IMPORT) {
        // Lógica de Importação Direta
        const valorAduaneiro = inputValue + freight + (inputValue * 0.01); // 1% seguro aprox
        res.ii = valorAduaneiro * iiRate;
        res.ipi = (valorAduaneiro + res.ii) * ipiRate;
        res.pis = valorAduaneiro * pisRate;
        res.cofins = valorAduaneiro * cofinsRate;
        res.afrmm = freight * 0.08; // 8% do frete internacional (estimado)
        res.despesasAduaneiras = additionalExpenses + 500; // Mínimo estimado de despesas

        // ICMS na Importação (Cálculo por dentro)
        // Base ICMS = (Valor Aduaneiro + II + IPI + PIS + COFINS + Taxa SISCOMEX + Despesas) / (1 - Aliq)
        const baseIcms = (valorAduaneiro + res.ii + res.ipi + res.pis + res.cofins + 185) / (1 - icmsAvgRate);
        res.icms = baseIcms * icmsAvgRate;
        
        res.custoTotal = valorAduaneiro + res.ii + res.ipi + res.pis + res.cofins + res.icms + res.afrmm + res.despesasAduaneiras;
        
        // Créditos (Se não for Simples Nacional)
        if (regime !== TaxRegime.SIMPLES) {
          res.creditoIcms = res.icms;
          if (regime === TaxRegime.REAL) {
            res.creditoPisCofins = res.pis + res.cofins;
          }
        }
      } else {
        // Lógica Nacional (Compra para Revenda)
        res.custoTotal = inputValue + freight + additionalExpenses;
        
        // Créditos na Compra Nacional
        if (regime !== TaxRegime.SIMPLES) {
          // Estimando crédito de ICMS na entrada (e.g. 12% ou 7% interestadual, ou 18% interno)
          const icmsEntradaRate = origin === destination ? icmsAvgRate : (['SP', 'RJ', 'MG', 'PR', 'RS', 'SC'].includes(origin) ? 0.07 : 0.12);
          res.creditoIcms = inputValue * icmsEntradaRate;
          
          if (regime === TaxRegime.REAL) {
            res.creditoPisCofins = inputValue * 0.0925; // 9.25% média PIS/COFINS no Lucro Real
          } else if (regime === TaxRegime.PRESUMIDO) {
            // No Presumido o PIS/COFINS é cumulativo, normalmente não gera crédito na entrada da mesma forma
            res.creditoPisCofins = 0;
          }
        }
      }

      // DIFAL (Apenas se interestadual e consumidor final)
      if (origin !== destination && isFinalConsumer) {
        // Cálculo simplificado do DIFAL
        const aliqDestino = 0.18; // Média
        const aliqOrigem = 0.12; 
        res.difal = inputValue * (aliqDestino - aliqOrigem);
      }

      res.efeitoCreditario = (res.creditoIcms || 0) + (res.creditoPisCofins || 0);
      res.custoEfetivo = (res.custoTotal || 0) - res.efeitoCreditario + (res.difal || 0);
      
      // Venda
      res.precoVenda = res.custoEfetivo * markup;
      
      // Impostos sobre a Venda (Estimativa rápida por regime)
      let taxOnSaleRate = 0;
      if (regime === TaxRegime.SIMPLES) taxOnSaleRate = 0.08; // Estimando 8% DAS
      else if (regime === TaxRegime.PRESUMIDO) taxOnSaleRate = 0.16; // 0.65 + 3 + 12 (ICMS) aprox
      else taxOnSaleRate = 0.27; // 1.65 + 7.6 + 18 (ICMS) aprox
      
      res.impostosVendaTotal = res.precoVenda * taxOnSaleRate;
      res.lucroBruto = res.precoVenda - res.custoEfetivo;
      res.lucroLiquido = res.precoVenda - res.custoEfetivo - res.impostosVendaTotal;
      res.margemPercentual = (res.lucroLiquido / res.precoVenda) * 100;

      setResult(res as TaxCalculationResult);
      setIsCalculating(false);
    }, 400);
  };

  useEffect(() => {
    calculate();
  }, [inputValue, freight, additionalExpenses, origin, destination, isFinalConsumer, isTaxpayer, mode, regime, markup, ncm]);

  return (
    <div className="bg-slate-50 rounded-3xl p-6 md:p-8 border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4 border-b border-slate-200 pb-6">
        <div>
          <h3 className="text-2xl font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-calculator text-blue-600"></i> Formação de Preço Inteligente
          </h3>
          <p className="text-slate-500 text-sm font-medium">Configure os parâmetros para calcular o preço de revenda ideal.</p>
        </div>
        
        <div className="flex bg-slate-200 p-1 rounded-xl shadow-inner">
          <button 
            onClick={() => setMode(CalculationMode.NATIONAL)}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${mode === CalculationMode.NATIONAL ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            Compra Nacional
          </button>
          <button 
            onClick={() => setMode(CalculationMode.IMPORT)}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest transition-all ${mode === CalculationMode.IMPORT ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            Importação
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Coluna de Configurações */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2 flex items-center gap-2">
              <i className="fas fa-sliders"></i> Parâmetros de Entrada
            </h4>
            
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Regime Tributário</label>
              <select 
                value={regime} 
                onChange={(e) => setRegime(e.target.value as TaxRegime)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none font-bold text-slate-700 focus:ring-2 focus:ring-blue-500"
              >
                <option value={TaxRegime.SIMPLES}>Simples Nacional</option>
                <option value={TaxRegime.PRESUMIDO}>Lucro Presumido</option>
                <option value={TaxRegime.REAL}>Lucro Real</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Origem</label>
                <select value={origin} onChange={(e) => setOrigin(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold">
                  {BRAZIL_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Destino</label>
                <select value={destination} onChange={(e) => setDestination(e.target.value)} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-bold">
                  {BRAZIL_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-2">
              <label className="flex items-center gap-2 cursor-pointer group">
                <input type="checkbox" checked={isFinalConsumer} onChange={(e) => setIsFinalConsumer(e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600" />
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-wider group-hover:text-blue-600">Consumidor Final</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer group">
                <input type="checkbox" checked={isTaxpayer} onChange={(e) => setIsTaxpayer(e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600" />
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-wider group-hover:text-blue-600">Contribuinte de ICMS</span>
              </label>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Valores e Logística</h4>
            
            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Custo do Produto (R$)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">R$</span>
                  <input type="number" value={inputValue} onChange={(e) => setInputValue(Number(e.target.value))} className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-black" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Frete</label>
                  <input type="number" value={freight} onChange={(e) => setFreight(Number(e.target.value))} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-sm" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase mb-1">Outras Despesas</label>
                  <input type="number" value={additionalExpenses} onChange={(e) => setAdditionalExpenses(Number(e.target.value))} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-sm" />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-blue-600 p-6 rounded-2xl shadow-lg shadow-blue-600/20 text-white">
            <label className="block text-[10px] font-black uppercase tracking-widest mb-3 opacity-80">Markup de Venda Desejado</label>
            <div className="flex items-center gap-4">
              <input 
                type="range" 
                min="1" 
                max="5" 
                step="0.1" 
                value={markup} 
                onChange={(e) => setMarkup(Number(e.target.value))}
                className="flex-grow h-2 bg-blue-400 rounded-lg appearance-none cursor-pointer accent-white"
              />
              <span className="text-3xl font-black w-16 text-center">{markup.toFixed(1)}</span>
            </div>
            <p className="text-[10px] mt-3 opacity-70 font-medium">Multiplicador sobre o custo efetivo para definir preço final.</p>
          </div>
        </div>

        {/* Coluna de Resultados */}
        <div className="lg:col-span-2 space-y-6">
          {!result ? (
            <div className="h-full flex items-center justify-center text-slate-300">
              <i className="fas fa-calculator text-5xl opacity-20"></i>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Card Composição de Custo */}
                <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                  <h4 className="text-[11px] font-black text-blue-600 uppercase tracking-widest mb-6 flex items-center justify-between">
                    <span>1. Custo de Aquisição</span>
                    {mode === CalculationMode.IMPORT && <span className="bg-blue-100 text-blue-600 px-2 py-0.5 rounded text-[9px]">Incluindo Taxas Import</span>}
                  </h4>
                  
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Valor Produto</span>
                      <span className="font-bold text-slate-700">R$ {result.custoProduto.toLocaleString('pt-BR')}</span>
                    </div>
                    {mode === CalculationMode.IMPORT && (
                      <>
                        <div className="flex justify-between text-sm text-slate-500">
                          <span>II (Federal)</span>
                          <span className="font-medium text-red-500">R$ {result.ii.toLocaleString('pt-BR')}</span>
                        </div>
                        <div className="flex justify-between text-sm text-slate-500">
                          <span>IPI / Siscomex</span>
                          <span className="font-medium text-red-500">R$ {(result.ipi + 185).toLocaleString('pt-BR')}</span>
                        </div>
                        <div className="flex justify-between text-sm text-slate-500">
                          <span>ICMS Importação</span>
                          <span className="font-medium text-red-500">R$ {result.icms.toLocaleString('pt-BR')}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Frete & Logística</span>
                      <span className="font-bold text-slate-700">R$ {(result.frete + (result.afrmm || 0)).toLocaleString('pt-BR')}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Despesas Adic.</span>
                      <span className="font-bold text-slate-700">R$ {(result.despesasAdicionais + (result.despesasAduaneiras || 0)).toLocaleString('pt-BR')}</span>
                    </div>
                    {result.difal > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-amber-600 font-medium">DIFAL</span>
                        <span className="font-bold text-amber-600">R$ {result.difal.toLocaleString('pt-BR')}</span>
                      </div>
                    )}
                    
                    <div className="pt-4 border-t border-slate-50 flex justify-between items-center">
                      <span className="font-black text-slate-400 text-[10px] uppercase">Custo Total (Desembolso)</span>
                      <span className="font-black text-slate-800 text-lg">R$ {result.custoTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                {/* Card Eficiência Fiscal */}
                <div className="bg-emerald-50/50 p-6 rounded-2xl border border-emerald-100 shadow-sm">
                  <h4 className="text-[11px] font-black text-emerald-600 uppercase tracking-widest mb-6 flex items-center justify-between">
                    <span>2. Créditos e Eficiência</span>
                    <i className="fas fa-leaf"></i>
                  </h4>
                  
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-emerald-700/70">Crédito ICMS</span>
                      <span className="font-bold text-emerald-600">+ R$ {result.creditoIcms.toLocaleString('pt-BR')}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-emerald-700/70">Crédito PIS/COFINS</span>
                      <span className="font-bold text-emerald-600">+ R$ {result.creditoPisCofins.toLocaleString('pt-BR')}</span>
                    </div>
                    
                    <div className="pt-4 mt-4 border-t border-emerald-200/50">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-slate-500 text-xs font-bold uppercase">Custo Efetivo Real</span>
                        <span className="text-emerald-700 font-black text-xl">R$ {result.custoEfetivo.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <p className="text-[9px] text-emerald-600 font-medium leading-tight">Valor após recuperação de impostos. Base real para cálculo de margem.</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Resultado Final e Venda */}
              <div className="bg-slate-900 text-white rounded-3xl p-8 relative overflow-hidden shadow-2xl">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-600/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl"></div>
                <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="md:col-span-1">
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Preço Sugerido</p>
                    <h2 className="text-5xl font-black text-white tracking-tighter">
                      <span className="text-xl text-blue-400 mr-2">R$</span>
                      {result.precoVenda.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
                      <span className="text-lg opacity-50">,{(result.precoVenda % 1 * 100).toFixed(0).padStart(2, '0')}</span>
                    </h2>
                    <div className="mt-4 flex items-center gap-2">
                      <span className="bg-blue-600 text-[10px] font-black px-2 py-0.5 rounded tracking-widest">MARKUP {markup.toFixed(1)}</span>
                    </div>
                  </div>

                  <div className="md:col-span-2 grid grid-cols-2 gap-6 border-l border-white/10 pl-8">
                    <div>
                      <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Lucro Líquido Est.</p>
                      <p className="text-2xl font-black text-emerald-400">R$ {result.lucroLiquido.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wide">Margem Líquida:</span>
                        <span className="text-xs font-black text-white">{result.margemPercentual.toFixed(1)}%</span>
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Gasto Tributário Venda</p>
                      <p className="text-2xl font-black text-red-400">R$ {result.impostosVendaTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wide font-mono">Regime: {regime.toUpperCase()}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dicas e Alertas */}
              <div className="flex gap-4 p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                <i className="fas fa-circle-info text-blue-600 mt-0.5"></i>
                <div className="text-[11px] text-blue-800 leading-relaxed font-medium">
                  <strong>Entendimento do Custo:</strong> Em compras nacionais, o ICMS destacado na nota de compra gera crédito para empresas do Lucro Real e Presumido. O Markup é aplicado sobre o <span className="underline">Custo Efetivo</span> (Custo Total - Créditos).
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default TaxCalculator;
