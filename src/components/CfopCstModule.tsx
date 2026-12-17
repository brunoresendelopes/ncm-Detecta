import React, { useState, useEffect } from 'react';
import {
  Building2,
  ArrowLeftRight,
  Factory,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Save,
  Copy,
  Check,
  Scale,
} from 'lucide-react';
import {
  BRAZIL_STATES,
  CfopConsultationRecord,
  CfopDecisionResult,
  CfopOperationNature,
  CnpjLookupResult,
  CstDecisionResult,
  IcmsTreatmentType,
  IndustrializationAnalysisInput,
  IndustrializationAnalysisResult,
  IntendedUse,
  OriginCode,
  SavedClient,
  StAnalysisResult,
  TaxRegime,
} from '../../types';
import { ORIGIN_TABLE } from '../data/cstCatalog';
import { analyzeIcmsSt } from '../engines/stCestEngine';
import { determineCfop } from '../engines/cfopEngine';
import { determineCstCsosn } from '../engines/cstEngine';
import { analyzeIndustrialization } from '../engines/industrializationEngine';
import { lookupCnpjOfficial } from '../services/fiscalApiService';

interface CfopCstModuleProps {
  defaultUserState: string;
  defaultRegime: TaxRegime;
  savedClients: SavedClient[];
  onSaveClient: (client: SavedClient) => void;
  onSaveConsultation: (record: CfopConsultationRecord) => void;
  prefilledNcm?: string;
  prefilledDescription?: string;
}

const OPERATION_NATURES: Array<{ value: CfopOperationNature; label: string }> = [
  { value: 'compra', label: 'Compra de mercadoria / insumo' },
  { value: 'venda', label: 'Venda / Faturamento' },
  { value: 'industrializacao', label: 'Industrialização (produção própria)' },
  { value: 'importacao', label: 'Importação direta (Exterior)' },
  { value: 'exportacao', label: 'Exportação direta (Exterior)' },
  { value: 'remessa_conserto', label: 'Remessa para conserto / manutenção' },
  { value: 'retorno_conserto', label: 'Retorno de conserto / manutenção' },
  { value: 'remessa_industrializacao', label: 'Remessa para industrialização por encomenda' },
  { value: 'retorno_industrializacao', label: 'Retorno de industrialização por encomenda' },
  { value: 'transferencia', label: 'Transferência entre estabelecimentos' },
  { value: 'devolucao', label: 'Devolução de mercadoria' },
  { value: 'bonificacao', label: 'Bonificação / Doação' },
  { value: 'consignacao', label: 'Consignação mercantil ou industrial' },
];

export const CfopCstModule: React.FC<CfopCstModuleProps> = ({
  defaultUserState,
  defaultRegime,
  savedClients,
  onSaveClient,
  onSaveConsultation,
  prefilledNcm,
  prefilledDescription,
}) => {
  // Parâmetros fiscais do estabelecimento e da operação
  const [direction, setDirection] = useState<'entrada' | 'saida'>('saida');
  const [operationNature, setOperationNature] = useState<CfopOperationNature>('venda');
  const [regime, setRegime] = useState<TaxRegime>(defaultRegime);
  const [ufEstablishment, setUfEstablishment] = useState(defaultUserState || 'MG');
  const [ufOrigin, setUfOrigin] = useState('SP');
  const [ufDestination, setUfDestination] = useState('MG');
  const [originalCfop, setOriginalCfop] = useState('');
  const [originCode, setOriginCode] = useState<OriginCode>('0');
  const [intendedUse, setIntendedUse] = useState<IntendedUse>('resale');
  const [icmsTreatment, setIcmsTreatment] = useState<IcmsTreatmentType>('tributado_integral');
  const [hasPreviousStWithheld, setHasPreviousStWithheld] = useState(false);
  const [isSubstitutoTributario, setIsSubstitutoTributario] = useState(false);
  const [allowsSimplesCredit, setAllowsSimplesCredit] = useState(true);
  const [stateBenefitReference, setStateBenefitReference] = useState('');

  // NCM & Produto
  const [ncm, setNcm] = useState(prefilledNcm || '');
  const [productDescription, setProductDescription] = useState(prefilledDescription || '');
  const [cestSelected, setCestSelected] = useState('');

  // CNPJ e Destinatário
  const [cnpjInput, setCnpjInput] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientIe, setClientIe] = useState('');
  const [clientCnae, setClientCnae] = useState('');
  const [cnpjResult, setCnpjResult] = useState<CnpjLookupResult | null>(null);
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [cnpjError, setCnpjError] = useState<string | null>(null);
  const [destinatarioContribuinte, setDestinatarioContribuinte] = useState<'sim' | 'nao' | 'pendente'>('pendente');
  const [consumidorFinal, setConsumidorFinal] = useState(false);

  // Industrialização (Insumo -> Produto Acabado)
  const [showIndustrializationPanel, setShowIndustrializationPanel] = useState(false);
  const [indInput, setIndInput] = useState<IndustrializationAnalysisInput>({
    inputNcm: '',
    inputDescription: '',
    outputNcm: '',
    outputDescription: '',
    predominantMaterial: '',
    industrialProcess: 'usinagem',
    application: '',
    operationNature: 'industrializacao_propria',
    ufOrigin: 'MG',
    ufDestination: 'MG',
    regime: defaultRegime,
  });

  // Resultados
  const [stResult, setStResult] = useState<StAnalysisResult | null>(null);
  const [cfopResult, setCfopResult] = useState<CfopDecisionResult | null>(null);
  const [cstResult, setCstResult] = useState<CstDecisionResult | null>(null);
  const [indResult, setIndResult] = useState<IndustrializationAnalysisResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledNcm) setNcm(prefilledNcm);
    if (prefilledDescription) setProductDescription(prefilledDescription);
  }, [prefilledNcm, prefilledDescription]);

  useEffect(() => {
    if (intendedUse === 'industrialization' || operationNature === 'industrializacao') {
      setShowIndustrializationPanel(true);
    }
  }, [intendedUse, operationNature]);

  const formatCnpj = (val: string) => {
    const d = val.replace(/\D/g, '').slice(0, 14);
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
    if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
    if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  };

  const handleLookupCnpj = async () => {
    const clean = cnpjInput.replace(/\D/g, '');
    if (clean.length !== 14) {
      setCnpjError('Informe os 14 dígitos do CNPJ.');
      return;
    }
    setCnpjLoading(true);
    setCnpjError(null);
    setCnpjResult(null);

    try {
      const data = await lookupCnpjOfficial(clean);
      setCnpjResult(data);
      setClientName(data.razaoSocial);
      if (data.uf && BRAZIL_STATES.includes(data.uf as any)) {
        if (direction === 'saida') setUfDestination(data.uf);
        else setUfOrigin(data.uf);
      }
      setClientCnae(data.cnaeCodigo ? `${data.cnaeCodigo} - ${data.cnaeDescricao || ''}` : data.cnaeDescricao || '');
      setClientIe(data.inscricaoEstadual || '');
      // Nunca deduz contribuinte automaticamente apenas pelo CNAE:
      if (data.ieStatus === 'confirmada_api') {
        setDestinatarioContribuinte('sim');
      } else {
        setDestinatarioContribuinte('pendente');
      }
    } catch (err: any) {
      setCnpjError(err?.message || 'Erro ao consultar CNPJ.');
    } finally {
      setCnpjLoading(false);
    }
  };

  const handleSelectSavedClient = (client: SavedClient) => {
    setCnpjInput(formatCnpj(client.cnpj));
    setClientName(client.name);
    setClientIe(client.inscricaoEstadual || '');
    setClientCnae(client.cnae || '');
    if (direction === 'saida') setUfDestination(client.state);
    else setUfOrigin(client.state);
    setDestinatarioContribuinte(
      client.contributorConfirmedManually ? (client.isContributor ? 'sim' : 'nao') : 'pendente'
    );
    setConsumidorFinal(Boolean(client.isEndConsumer));
    setCnpjError(null);
  };

  const handleSaveCurrentClient = () => {
    const clean = cnpjInput.replace(/\D/g, '');
    if (clean.length !== 14 || !clientName.trim()) return;
    onSaveClient({
      id: `cli_${clean}`,
      cnpj: formatCnpj(clean),
      name: clientName.trim(),
      state: direction === 'saida' ? ufDestination : ufOrigin,
      inscricaoEstadual: clientIe.trim() || undefined,
      ieStatus: clientIe.trim() ? 'confirmada_api' : 'nao_confirmada_requer_validacao_manual',
      isContributor: destinatarioContribuinte === 'sim',
      contributorConfirmedManually: destinatarioContribuinte !== 'pendente',
      isEndConsumer: consumidorFinal,
      cnae: clientCnae || undefined,
      timestamp: Date.now(),
    });
  };

  const handleAnalyzeOperation = () => {
    // 1. Análise de ICMS-ST e CEST (10 fatores)
    const st = analyzeIcmsSt({
      ncm: showIndustrializationPanel && indInput.outputNcm ? indInput.outputNcm : ncm,
      productDescription: showIndustrializationPanel && indInput.outputDescription ? indInput.outputDescription : productDescription,
      cestSelected: cestSelected || undefined,
      ufOrigin: direction === 'entrada' ? ufOrigin : ufEstablishment,
      ufDestination: direction === 'entrada' ? ufEstablishment : ufDestination,
      operationNature,
      intendedUse,
      emitenteRegime: regime,
      destinatarioContribuinte,
      consumidorFinal,
      hasPreviousStWithheld,
      specialRegimeOrExemption: stateBenefitReference || undefined,
    });
    setStResult(st);

    // 2. Matriz de Decisão CFOP
    const cfop = determineCfop({
      direction,
      operationNature,
      originalCfop: originalCfop || undefined,
      originCode,
      ufOrigin,
      ufEstablishment,
      ufDestination,
      intendedUse,
      emitenteRegime: regime,
      destinatarioContribuinte,
      consumidorFinal,
      stStatus: st.status,
      hasPreviousStWithheld,
      isSubstitutoTributario,
    });
    setCfopResult(cfop);

    // 3. Motor CST / CSOSN + IBS/CBS
    const cst = determineCstCsosn({
      regime,
      direction,
      operationNature,
      originCode,
      icmsTreatment,
      stStatus: st.status,
      hasPreviousStWithheld,
      isSubstitutoTributario,
      hasBaseReduction: icmsTreatment === 'reducao_base',
      isExempt: icmsTreatment === 'isento',
      isDeferred: icmsTreatment === 'diferimento',
      isSuspended: icmsTreatment === 'suspensao',
      allowsSimplesCredit,
      ufEstablishment,
      ufDestination,
      intendedUse,
      destinatarioContribuinte,
      consumidorFinal,
      stateBenefitReference: stateBenefitReference || undefined,
    });
    setCstResult(cst);

    // 4. Industrialização (se ativa)
    if (showIndustrializationPanel) {
      const ind = analyzeIndustrialization({
        ...indInput,
        inputNcm: indInput.inputNcm || ncm,
        inputDescription: indInput.inputDescription || productDescription,
        ufOrigin: ufEstablishment,
        ufDestination,
        regime,
      });
      setIndResult(ind);
    } else {
      setIndResult(null);
    }

    onSaveConsultation({
      id: `cfop_${Date.now()}`,
      timestamp: Date.now(),
      ncm: ncm || indInput.inputNcm || undefined,
      outputNcm: indInput.outputNcm || undefined,
      productDescription: productDescription || indInput.outputDescription || undefined,
      operationNature,
      direction,
      originalCfop: originalCfop || undefined,
      suggestedCfop: cfop.suggestedCfop,
      suggestedCstOrCsosn: cst.code,
      stStatus: st.status,
      clientName: clientName || undefined,
      ufOrigin,
      ufEstablishment,
      ufDestination,
      summary: cfop.status === 'determined'
        ? `CFOP ${cfop.suggestedCfop} · ${cst.systemType} ${cst.code}`
        : 'Consulta incompleta (pendência de parâmetros)',
    });
  };

  const copyCode = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Consultor de CFOP, CST/CSOSN e ICMS-ST</h1>
            <p className="text-sm text-slate-600 mt-1">
              Matriz normativa CFOP (Ajuste SINIEF 07/05), análise multi-fator de ICMS-ST/CEST, consulta cadastral CNPJ e módulo de industrialização.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDirection('entrada')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  direction === 'entrada' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Operação de Entrada
              </button>
              <button
                type="button"
                onClick={() => setDirection('saida')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  direction === 'saida' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Operação de Saída
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* COLUNA ESQUERDA: PARÂMETROS E CNPJ */}
          <div className="xl:col-span-5 space-y-5">
            {/* Bloco 1: Identificação da Operação */}
            <div className="p-4 border border-slate-200 rounded-lg space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-blue-700" />
                Parâmetros da Operação
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Natureza da Operação</label>
                  <select
                    value={operationNature}
                    onChange={(e) => {
                      const val = e.target.value as CfopOperationNature;
                      setOperationNature(val);
                      if (val === 'importacao') { setDirection('entrada'); setUfOrigin('EX'); }
                      if (val === 'exportacao') { setDirection('saida'); setUfDestination('EX'); }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {OPERATION_NATURES.map((op) => (
                      <option key={op.value} value={op.value}>{op.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regime do Emitente</label>
                  <select
                    value={regime}
                    onChange={(e) => setRegime(e.target.value as TaxRegime)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value={TaxRegime.REAL}>Lucro Real</option>
                    <option value={TaxRegime.PRESUMIDO}>Lucro Presumido</option>
                    <option value={TaxRegime.SIMPLES}>Simples Nacional</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Finalidade da Mercadoria</label>
                  <select
                    value={intendedUse}
                    onChange={(e) => setIntendedUse(e.target.value as IntendedUse)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="resale">Revenda / Comercialização</option>
                    <option value="industrialization">Industrialização / Fabricação</option>
                    <option value="consumption">Uso e Consumo</option>
                    <option value="fixed_asset">Ativo Imobilizado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">UF Estabelecimento (Detecta)</label>
                  <select
                    value={ufEstablishment}
                    onChange={(e) => setUfEstablishment(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                  >
                    {BRAZIL_STATES.filter((s) => s !== 'EX').map((uf) => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>

                {direction === 'entrada' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">UF Fornecedor / Origem</label>
                    <select
                      value={ufOrigin}
                      onChange={(e) => setUfOrigin(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                    >
                      {BRAZIL_STATES.map((uf) => (
                        <option key={uf} value={uf}>{uf}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">UF Destinatário</label>
                    <select
                      value={ufDestination}
                      onChange={(e) => setUfDestination(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                    >
                      {BRAZIL_STATES.map((uf) => (
                        <option key={uf} value={uf}>{uf}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">CFOP Original da Nota</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={originalCfop}
                    onChange={(e) => setOriginalCfop(e.target.value.replace(/\D/g, ''))}
                    placeholder="Ex: 6102, 5403"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Origem da Mercadoria (0-8)</label>
                  <select
                    value={originCode}
                    onChange={(e) => setOriginCode(e.target.value as OriginCode)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {Object.entries(ORIGIN_TABLE).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tratamento de ICMS / Benefício Estadual</label>
                  <select
                    value={icmsTreatment}
                    onChange={(e) => setIcmsTreatment(e.target.value as IcmsTreatmentType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="tributado_integral">Tributado integralmente</option>
                    <option value="reducao_base">Com redução de base de cálculo (ex: Convênio 52/91)</option>
                    <option value="isento">Isento</option>
                    <option value="nao_tributado">Não tributado / Imune</option>
                    <option value="suspensao">Suspensão do ICMS</option>
                    <option value="diferimento">Diferimento do ICMS</option>
                    <option value="st_substituto">ST - Operação como Substituto</option>
                    <option value="st_substituido">ST - Imposto retido anteriormente (Substituído)</option>
                    <option value="outros">Outros</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">NCM e Descrição do Produto</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={ncm}
                      onChange={(e) => setNcm(e.target.value)}
                      placeholder="NCM (ex: 8481.80.95)"
                      className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={productDescription}
                      onChange={(e) => setProductDescription(e.target.value)}
                      placeholder="Descrição técnica ou aplicação..."
                      className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">CEST / Dispositivo Estadual (opcional)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cestSelected}
                      onChange={(e) => setCestSelected(e.target.value)}
                      placeholder="CEST (ex: 10.075.00)"
                      className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={stateBenefitReference}
                      onChange={(e) => setStateBenefitReference(e.target.value)}
                      placeholder="Ex: RICMS/MG Anexo I / Conv. 52/91"
                      className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasPreviousStWithheld}
                    onChange={(e) => setHasPreviousStWithheld(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>ICMS-ST já retido anteriormente na cadeia (CST 60 / CSOSN 500)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSubstitutoTributario}
                    onChange={(e) => setIsSubstitutoTributario(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Estabelecimento atua como Substituto Tributário nesta saída</span>
                </label>
                {regime === TaxRegime.SIMPLES && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowsSimplesCredit}
                      onChange={(e) => setAllowsSimplesCredit(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Operação permite transferência de crédito de ICMS (CSOSN 101 / 201)</span>
                  </label>
                )}
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-900 pt-1">
                  <input
                    type="checkbox"
                    checked={showIndustrializationPanel}
                    onChange={(e) => setShowIndustrializationPanel(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Analisar Transformação Industrial (Insumo vs Produto Acabado)</span>
                </label>
              </div>
            </div>

            {/* Bloco 2: Consulta CNPJ & Condição do Destinatário */}
            <div className="p-4 border border-slate-200 rounded-lg space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-700" />
                  Destinatário / Fornecedor (CNPJ e IE)
                </h2>
                {savedClients.length > 0 && (
                  <select
                    onChange={(e) => {
                      const found = savedClients.find((c) => c.id === e.target.value);
                      if (found) handleSelectSavedClient(found);
                    }}
                    defaultValue=""
                    className="text-xs px-2 py-1 border border-slate-300 rounded bg-white max-w-[180px]"
                  >
                    <option value="" disabled>Clientes salvos ({savedClients.length})</option>
                    {savedClients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.state})</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={cnpjInput}
                  onChange={(e) => setCnpjInput(formatCnpj(e.target.value))}
                  placeholder="00.000.000/0001-00"
                  maxLength={18}
                  className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleLookupCnpj}
                  disabled={cnpjLoading || cnpjInput.replace(/\D/g, '').length !== 14}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {cnpjLoading ? 'Consultando...' : 'Consultar CNPJ'}
                </button>
              </div>

              {cnpjError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2.5">{cnpjError}</p>
              )}

              {cnpjResult && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                  <div className="font-semibold text-slate-900">{cnpjResult.razaoSocial}</div>
                  <div className="text-slate-600">
                    UF: <strong className="font-mono">{cnpjResult.uf}</strong> · Situação: <strong>{cnpjResult.situacaoCadastral}</strong> · Fonte: {cnpjResult.source}
                  </div>
                  <div className="text-slate-600">
                    CNAE: <span className="font-mono">{cnpjResult.cnaeCodigo}</span> — {cnpjResult.cnaeDescricao}
                  </div>
                  <div className="text-slate-500">
                    Consulta em: {new Date(cnpjResult.consultedAt).toLocaleString('pt-BR')}
                  </div>
                  <div className="p-2 bg-amber-50 border border-amber-200 rounded text-amber-900">
                    {cnpjResult.manualConfirmationMessage}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Razão Social</label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Nome da empresa"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Inscrição Estadual (IE)</label>
                  <input
                    type="text"
                    value={clientIe}
                    onChange={(e) => setClientIe(e.target.value)}
                    placeholder="Confirmar no CCC/SINTEGRA"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contribuinte de ICMS?</label>
                  <select
                    value={destinatarioContribuinte}
                    onChange={(e) => setDestinatarioContribuinte(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="pendente">Pendente de confirmação manual</option>
                    <option value="sim">Sim (IE ativa confirmada)</option>
                    <option value="nao">Não contribuinte / Isento de IE</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consumidorFinal}
                      onChange={(e) => setConsumidorFinal(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Consumidor Final
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSaveCurrentClient}
                disabled={cnpjInput.replace(/\D/g, '').length !== 14 || !clientName.trim()}
                className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Salvar Destinatário/Fornecedor
              </button>
            </div>

            {/* Bloco Condicional: Industrialização (Insumo vs Produto Acabado) */}
            {showIndustrializationPanel && (
              <div className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50/50">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Factory className="w-4 h-4 text-blue-700" />
                  Análise de Industrialização (Insumo → Produto Acabado)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">NCM do Insumo</label>
                    <input
                      type="text"
                      value={indInput.inputNcm}
                      onChange={(e) => setIndInput({ ...indInput, inputNcm: e.target.value })}
                      placeholder="Ex: 7208.51.00 (Chapa aço)"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Descrição do Insumo</label>
                    <input
                      type="text"
                      value={indInput.inputDescription}
                      onChange={(e) => setIndInput({ ...indInput, inputDescription: e.target.value })}
                      placeholder="Ex: Chapa de aço carbono A36"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">NCM do Produto Acabado</label>
                    <input
                      type="text"
                      value={indInput.outputNcm}
                      onChange={(e) => setIndInput({ ...indInput, outputNcm: e.target.value })}
                      placeholder="Ex: 7308.90.90 (Estrutura)"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Descrição do Produto Acabado</label>
                    <input
                      type="text"
                      value={indInput.outputDescription}
                      onChange={(e) => setIndInput({ ...indInput, outputDescription: e.target.value })}
                      placeholder="Ex: Passarela metálica soldada"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Processo Industrial</label>
                    <select
                      value={indInput.industrialProcess}
                      onChange={(e) => setIndInput({ ...indInput, industrialProcess: e.target.value as any })}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="usinagem">Usinagem CNC / Torneamento</option>
                      <option value="caldeiraria">Caldeiraria Pesada</option>
                      <option value="corte_dobra">Corte e Dobra</option>
                      <option value="soldagem">Soldagem Estrutural</option>
                      <option value="montagem">Montagem de Conjunto</option>
                      <option value="tratamento_termico">Tratamento Térmico / Superficial</option>
                      <option value="beneficiamento">Beneficiamento / Recuperação</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Modalidade</label>
                    <select
                      value={indInput.operationNature}
                      onChange={(e) => setIndInput({ ...indInput, operationNature: e.target.value as any })}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="industrializacao_propria">Fabricação Própria (venda)</option>
                      <option value="industrializacao_encomenda">Industrialização por Encomenda</option>
                      <option value="reparo_manutencao">Reparo / Manutenção Industrial</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleAnalyzeOperation}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
            >
              Analisar CFOP, CST/CSOSN e ICMS-ST
            </button>
          </div>

          {/* COLUNA DIREITA: RESULTADOS AUDITÁVEIS */}
          <div className="xl:col-span-7 space-y-5">
            {!cfopResult || !cstResult || !stResult ? (
              <div className="h-full min-h-[420px] border border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <Scale className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm font-medium text-slate-700">Configure os parâmetros ao lado para gerar o enquadramento fiscal</p>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  O motor avalia separadamente o CFOP (Ajuste SINIEF 07/05), a incidência de ICMS-ST (Convênio 142/2018), o CST/CSOSN e a estrutura preparatória IBS/CBS.
                </p>
              </div>
            ) : (
              <>
                {/* 1. Diagnóstico de ICMS-ST e CEST (3 Estados Possíveis) */}
                <div className={`p-5 rounded-xl border space-y-3 ${
                  stResult.status === 'ST_CONFIRMADA'
                    ? 'bg-amber-50 border-amber-200'
                    : stResult.status === 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO'
                      ? 'bg-slate-50 border-slate-300'
                      : 'bg-emerald-50 border-emerald-200'
                }`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      1. Análise de ICMS-ST e CEST
                    </span>
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      {stResult.status === 'ST_CONFIRMADA' && <AlertTriangle className="w-4 h-4 text-amber-700" />}
                      {stResult.status === 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO' && <HelpCircle className="w-4 h-4 text-slate-700" />}
                      {stResult.status === 'SEM_ENQUADRAMENTO_IDENTIFICADO' && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
                      {stResult.statusLabel}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 space-y-1.5">
                    <div><strong>Base Normativa:</strong> {stResult.convenioBase} · <strong>Protocolos/UF:</strong> {stResult.protocolAnalysis}</div>
                    {stResult.rationale.map((r, i) => <p key={i}>{r}</p>)}
                    {stResult.conditionsAndExceptions.length > 0 && (
                      <div className="pt-1">
                        <strong>Condições e Exceções:</strong>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                          {stResult.conditionsAndExceptions.map((c, i) => <li key={i}>{c}</li>)}
                        </ul>
                      </div>
                    )}
                    {stResult.requiredManualChecks.length > 0 && (
                      <div className="pt-1 text-amber-900">
                        <strong>Verificações Obrigatórias:</strong>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                          {stResult.requiredManualChecks.map((m, i) => <li key={i}>{m}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Decisão de CFOP */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      2. Matriz de Decisão CFOP ({direction === 'entrada' ? 'Entrada' : 'Saída'})
                    </span>
                    {cfopResult.suggestedCfop && (
                      <button
                        type="button"
                        onClick={() => copyCode(cfopResult.suggestedCfop!, 'cfop')}
                        className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'cfop' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                        Copiar
                      </button>
                    )}
                  </div>

                  {cfopResult.status === 'incomplete' ? (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                      <div className="font-semibold">Recomendação não emitida por insuficiência de parâmetros:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {cfopResult.missingFields.map((m, i) => <li key={i}>{m}</li>)}
                      </ul>
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs text-slate-700">
                      <div className="flex flex-wrap items-baseline gap-4">
                        <div>
                          <span className="text-slate-500 block">CFOP Sugerido</span>
                          <span className="text-3xl font-mono font-bold text-slate-900 tabular-nums">
                            {cfopResult.suggestedCfop}
                          </span>
                        </div>
                        {cfopResult.originalCfop && (
                          <div>
                            <span className="text-slate-500 block">CFOP Original</span>
                            <span className="text-lg font-mono font-medium text-slate-600 tabular-nums">
                              {cfopResult.originalCfop}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="font-medium text-slate-900 text-sm">{cfopResult.officialDescription}</div>
                      <div>
                        <strong>Justificativa:</strong> {cfopResult.justification.join(' ')}
                      </div>
                      <div>
                        <strong>Fundamento Normativo:</strong> {cfopResult.normativeBasis.join(' · ')}
                      </div>
                      {cfopResult.applicationConditions.length > 0 && (
                        <div>
                          <strong>Condições de Aplicação:</strong> {cfopResult.applicationConditions.join(' ')}
                        </div>
                      )}
                      {cfopResult.caveats.length > 0 && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
                          <strong>Ressalvas:</strong> {cfopResult.caveats.join(' ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. Decisão de CST / CSOSN + Bloco Separado Reforma Tributária (IBS/CBS) */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      3. Enquadramento {cstResult.systemType} (ICMS)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCode(cstResult.code, 'cst')}
                      className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'cst' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                      Copiar
                    </button>
                  </div>

                  <div className="space-y-2 text-xs text-slate-700">
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-mono font-bold text-blue-700 tabular-nums">{cstResult.code}</span>
                      <span className="font-medium text-slate-900">{cstResult.officialDescription}</span>
                    </div>
                    <p><strong>Justificativa:</strong> {cstResult.justification}</p>
                    <p><strong>Legislação Estadual:</strong> {cstResult.stateLegislationNote}</p>
                    <p className="text-slate-500">Normas: {cstResult.normativeBasis.join(' · ')}</p>
                    {cstResult.caveats.length > 0 && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
                        {cstResult.caveats.join(' ')}
                      </div>
                    )}
                  </div>

                  {/* Grupo Separado IBS / CBS (Reforma Tributária) */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                    <div className="font-semibold text-slate-900">
                      Referência Reforma Tributária — Grupo IBS / CBS (Distinto do CST/CSOSN de ICMS)
                    </div>
                    <div className="text-slate-700">
                      CST IBS/CBS indicativo: <strong className="font-mono text-slate-900">{cstResult.ibsCbsReference.cstIbsCbsSuggestion}</strong> — {cstResult.ibsCbsReference.cstIbsCbsDescription}
                    </div>
                    <div className="text-slate-600">
                      <strong>cClassTrib:</strong> {cstResult.ibsCbsReference.cClassTribGuidance}
                    </div>
                    <div className="text-slate-500">
                      {cstResult.ibsCbsReference.transitionNote} ({cstResult.ibsCbsReference.legalBasis})
                    </div>
                  </div>
                </div>

                {/* 4. Resultado Industrialização (quando ativo) */}
                {indResult && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs text-slate-700">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        4. Análise Tributária da Industrialização
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {indResult.ncmChanged ? 'NCM Transformado' : 'Verificar NCM Final'}
                      </span>
                    </div>
                    <p><strong>Resumo da Transformação:</strong> {indResult.transformationSummary}</p>
                    <p><strong>Impacto no IPI:</strong> {indResult.ipiImpact}</p>
                    <p><strong>Impacto no ICMS e ST:</strong> {indResult.icmsAndStImpact}</p>
                    <p><strong>Impacto no PIS/COFINS:</strong> {indResult.pisCofinsImpact}</p>
                    {indResult.alerts.map((a, i) => (
                      <div key={i} className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">{a}</div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
