import {
  CalculationMode,
  CalculationStep,
  TaxRegime,
  TaxSimulationInput,
  TaxSimulationResult,
} from '../../types';

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function createDefaultSimulationInput(overrides?: Partial<TaxSimulationInput>): TaxSimulationInput {
  return {
    mode: CalculationMode.NATIONAL,
    regime: TaxRegime.REAL,
    intendedUse: 'resale',
    originUf: 'SP',
    destinationUf: 'MG',
    isEndConsumer: false,
    isTaxpayer: true,
    hasStOnOperation: false,
    productValue: 10000,
    freight: 0,
    insurance: 0,
    additionalExpenses: 0,
    iiRatePercent: 14,
    ipiEntryRatePercent: 3.25,
    pisImportRatePercent: 2.1,
    cofinsImportRatePercent: 9.65,
    afrmmRatePercent: 0,
    siscomexFee: 0,
    customsClearanceExpenses: 0,
    icmsImportRatePercent: 18,
    icmsEntryRatePercent: 12,
    ipiIncludedInEntryCost: true,
    creditIcmsLegallyAllowed: true,
    creditPisCofinsLegallyAllowed: true,
    creditIpiLegallyAllowed: false,
    pricingMethod: 'markup',
    markupFactor: 1.45,
    targetNetMarginPercent: 15,
    icmsSaleRatePercent: 18,
    ipiSaleRatePercent: 0,
    pisSaleRatePercent: 1.65,
    cofinsSaleRatePercent: 7.6,
    simplesDasRatePercent: 0,
    difalOriginRatePercent: 12,
    difalDestRatePercent: 18,
    icmsStRetentionAmount: 0,
    ...overrides
  };
}

export function calculateTaxSimulation(input: TaxSimulationInput): TaxSimulationResult {
  const memory: CalculationStep[] = [];
  const legalNotes: string[] = [];
  let stepCounter = 1;

  const pushStep = (label: string, formula: string, value: number, note?: string) => {
    memory.push({ step: stepCounter++, label, formula, value: round2(value), note });
  };

  let valorAduaneiro = 0;
  let ii = 0;
  let ipiEntrada = 0;
  let pisEntrada = 0;
  let cofinsEntrada = 0;
  let afrmm = 0;
  let siscomex = 0;
  let despesasAduaneiras = 0;
  let icmsImportacao = 0;
  let desembolsoTotalEntrada = 0;

  if (input.mode === CalculationMode.IMPORT) {
    valorAduaneiro = round2(input.productValue + input.freight + input.insurance);
    pushStep(
      'Valor Aduaneiro (VA)',
      'Valor Mercadoria + Frete Internacional + Seguro Internacional informados',
      valorAduaneiro
    );

    ii = round2(valorAduaneiro * (input.iiRatePercent / 100));
    pushStep('Imposto de Importação (II)', `VA × ${input.iiRatePercent}%`, ii);

    ipiEntrada = round2((valorAduaneiro + ii) * (input.ipiEntryRatePercent / 100));
    pushStep('IPI na Importação', `(VA + II) × ${input.ipiEntryRatePercent}%`, ipiEntrada);

    pisEntrada = round2(valorAduaneiro * (input.pisImportRatePercent / 100));
    pushStep('PIS-Importação', `VA × ${input.pisImportRatePercent}%`, pisEntrada);

    cofinsEntrada = round2(valorAduaneiro * (input.cofinsImportRatePercent / 100));
    pushStep('COFINS-Importação', `VA × ${input.cofinsImportRatePercent}%`, cofinsEntrada);

    afrmm = round2(input.freight * (input.afrmmRatePercent / 100));
    if (afrmm > 0) {
      pushStep('AFRMM', `Frete Internacional × ${input.afrmmRatePercent}%`, afrmm);
    }

    siscomex = round2(input.siscomexFee);
    despesasAduaneiras = round2(input.customsClearanceExpenses + input.additionalExpenses);

    const aliqIcmsImp = input.icmsImportRatePercent / 100;
    if (aliqIcmsImp > 0 && aliqIcmsImp < 1) {
      const somaBaseSemIcms =
        valorAduaneiro + ii + ipiEntrada + pisEntrada + cofinsEntrada + afrmm + siscomex + despesasAduaneiras;
      const baseIcmsPorDentro = somaBaseSemIcms / (1 - aliqIcmsImp);
      icmsImportacao = round2(baseIcmsPorDentro * aliqIcmsImp);
      pushStep(
        'ICMS-Importação (cálculo por dentro)',
        `[(VA + II + IPI + PIS + COFINS + AFRMM + Taxas/Despesas) / (1 - ${input.icmsImportRatePercent}%)] × ${input.icmsImportRatePercent}%`,
        icmsImportacao,
        'LC 87/96, art. 13, V. Honorários de despachante e armazenagem pós-desembaraço em regra não integram a base — conferir o RICMS da UF.'
      );
    }

    desembolsoTotalEntrada = round2(
      valorAduaneiro +
        ii +
        ipiEntrada +
        pisEntrada +
        cofinsEntrada +
        afrmm +
        siscomex +
        despesasAduaneiras +
        icmsImportacao
    );
    pushStep(
      'Desembolso Total na Entrada (Importação)',
      'VA + II + IPI + PIS + COFINS + AFRMM + Siscomex + Despesas Aduaneiras + ICMS Imp.',
      desembolsoTotalEntrada
    );
  } else {
    ipiEntrada = input.ipiIncludedInEntryCost
      ? round2(input.productValue * (input.ipiEntryRatePercent / 100))
      : 0;
    desembolsoTotalEntrada = round2(
      input.productValue + input.freight + input.insurance + input.additionalExpenses + ipiEntrada
    );
    pushStep(
      'Custo Total de Aquisição Nacional',
      'Valor Produto + Frete + Seguro + Despesas Adicionais' + (ipiEntrada > 0 ? ' + IPI' : ''),
      desembolsoTotalEntrada
    );
  }

  // Créditos Tributários — NUNCA aplicar automaticamente sem verificar direito legal
  let creditoIcms = 0;
  let creditoIpi = 0;
  let creditoPisCofins = 0;

  const isConsumptionOrAssetWithoutDirectCredit = input.intendedUse === 'consumption';

  if (input.regime === TaxRegime.SIMPLES) {
    legalNotes.push('Simples Nacional: não há aproveitamento ordinário de créditos de ICMS, IPI ou PIS/COFINS na apuração do DAS.');
  } else if (isConsumptionOrAssetWithoutDirectCredit) {
    legalNotes.push('Material de uso e consumo: pela LC 87/96 (Lei Kandir), crédito de ICMS permanece postergado (não creditável), nem gera crédito de IPI ou PIS/COFINS.');
  } else {
    // ICMS credit
    if (input.creditIcmsLegallyAllowed) {
      if (input.mode === CalculationMode.IMPORT) {
        creditoIcms = icmsImportacao;
      } else {
        creditoIcms = round2(input.productValue * (input.icmsEntryRatePercent / 100));
      }
      if (input.intendedUse === 'fixed_asset') {
        legalNotes.push('Ativo Imobilizado: crédito de ICMS apropriável em 48 parcelas mensais via CIAP (1/48 por mês, proporcional às saídas tributadas).');
      }
      if (creditoIcms > 0) {
        pushStep('Crédito Legal de ICMS', input.mode === CalculationMode.IMPORT ? 'ICMS pago no desembaraço' : `Valor Produto × ${input.icmsEntryRatePercent}%`, creditoIcms);
      }
    } else {
      legalNotes.push('Crédito de ICMS não aplicado (operação com ST retida, isenção ou vedação legal marcada).');
    }

    // IPI credit
    if (input.creditIpiLegallyAllowed && input.intendedUse === 'industrialization') {
      creditoIpi = ipiEntrada;
      if (creditoIpi > 0) {
        pushStep('Crédito Legal de IPI (Industrialização)', 'IPI destacado na entrada de insumo', creditoIpi);
      }
    } else if (ipiEntrada > 0) {
      legalNotes.push('IPI na entrada mantido no custo efetivo (somente estabelecimento industrial ou equiparado em operação tributada credita IPI).');
    }

    // PIS / COFINS credit
    if (input.regime === TaxRegime.REAL && input.creditPisCofinsLegallyAllowed) {
      if (input.mode === CalculationMode.IMPORT) {
        creditoPisCofins = round2(pisEntrada + cofinsEntrada);
        pushStep('Crédito PIS/COFINS-Importação (Lucro Real)', 'PIS-Imp. + COFINS-Imp. pagos', creditoPisCofins);
      } else if (input.intendedUse === 'resale' || input.intendedUse === 'industrialization') {
        // Lei 14.592/2023: o ICMS destacado na nota de compra não integra a base do crédito
        const icmsDestacadoEntrada = round2(input.productValue * (input.icmsEntryRatePercent / 100));
        const baseCredito = Math.max(0, input.productValue - icmsDestacadoEntrada);
        creditoPisCofins = round2(baseCredito * 0.0925);
        pushStep(
          'Crédito PIS/COFINS Não Cumulativo (Lucro Real)',
          '(Valor produto − ICMS destacado) × (1,65% + 7,60%)',
          creditoPisCofins,
          'Lei nº 14.592/2023: ICMS destacado na entrada excluído da base de crédito.'
        );
      }
    } else if (input.regime === TaxRegime.PRESUMIDO) {
      legalNotes.push('Lucro Presumido (Regime Cumulativo): não gera créditos de PIS e COFINS na aquisição de mercadorias/insumos.');
    }
  }

  const totalCreditos = round2(creditoIcms + creditoIpi + creditoPisCofins);
  const custoEfetivo = round2(Math.max(0, desembolsoTotalEntrada - totalCreditos));
  pushStep('Custo Efetivo Líquido', 'Desembolso Total - Créditos Tributários Legalmente Admitidos', custoEfetivo);

  // Tributos de Venda explícitos (SEM alíquotas genéricas fixas de regime)
  const getSaleTaxRateSumFraction = (): number => {
    if (input.regime === TaxRegime.SIMPLES) {
      return input.simplesDasRatePercent / 100;
    }
    const icmsF = input.icmsSaleRatePercent / 100;
    const pisF = input.pisSaleRatePercent / 100;
    const cofinsF = input.cofinsSaleRatePercent / 100;
    const difalF =
      input.originUf !== input.destinationUf && input.isEndConsumer && !input.isTaxpayer
        ? Math.max(0, (input.difalDestRatePercent - input.difalOriginRatePercent) / 100)
        : 0;
    // PIS/COFINS incidem sobre a receita sem o ICMS destacado (STF, Tema 69)
    return icmsF + (pisF + cofinsF) * (1 - icmsF) + difalF;
  };

  const saleTaxFraction = getSaleTaxRateSumFraction();
  let precoVendaSemIpi = 0;

  if (input.pricingMethod === 'margin') {
    const targetMarginF = input.targetNetMarginPercent / 100;
    const denominator = 1 - saleTaxFraction - targetMarginF;
    if (denominator <= 0.01) {
      precoVendaSemIpi = round2(custoEfetivo * 10);
      legalNotes.push('A soma da carga tributária de saída e margem desejada excede ou aproxima-se de 100%; revise os parâmetros.');
    } else {
      precoVendaSemIpi = round2(custoEfetivo / denominator);
    }
    pushStep(
      'Preço de Venda (por Margem Líquida Alvo)',
      `Custo Efetivo / (1 - Carga Venda ${(saleTaxFraction * 100).toFixed(2)}% - Margem ${input.targetNetMarginPercent}%)`,
      precoVendaSemIpi
    );
  } else {
    precoVendaSemIpi = round2(custoEfetivo * input.markupFactor);
    pushStep(
      'Preço de Venda (por Markup Multiplicador)',
      `Custo Efetivo × ${input.markupFactor.toFixed(2)}`,
      precoVendaSemIpi
    );
  }

  let icmsVenda = 0;
  let pisVenda = 0;
  let cofinsVenda = 0;
  let simplesDasVenda = 0;
  let difalVenda = 0;

  if (input.regime === TaxRegime.SIMPLES) {
    simplesDasVenda = round2(precoVendaSemIpi * (input.simplesDasRatePercent / 100));
    pushStep('Simples Nacional (DAS na Venda)', `Preço Venda × ${input.simplesDasRatePercent}%`, simplesDasVenda);
  } else {
    icmsVenda = round2(precoVendaSemIpi * (input.icmsSaleRatePercent / 100));
    const basePisCofinsVenda = precoVendaSemIpi - icmsVenda;
    pisVenda = round2(basePisCofinsVenda * (input.pisSaleRatePercent / 100));
    cofinsVenda = round2(basePisCofinsVenda * (input.cofinsSaleRatePercent / 100));
    pushStep('ICMS Próprio na Venda', `Preço Venda × ${input.icmsSaleRatePercent}%`, icmsVenda);
    pushStep('PIS na Venda', `(Preço Venda − ICMS) × ${input.pisSaleRatePercent}%`, pisVenda, 'Exclusão do ICMS da base (STF, Tema 69).');
    pushStep('COFINS na Venda', `(Preço Venda − ICMS) × ${input.cofinsSaleRatePercent}%`, cofinsVenda);

    if (input.originUf !== input.destinationUf && input.isEndConsumer && !input.isTaxpayer) {
      const difalSpread = Math.max(0, input.difalDestRatePercent - input.difalOriginRatePercent);
      difalVenda = round2(precoVendaSemIpi * (difalSpread / 100));
      pushStep('DIFAL (EC 87/2015)', `Preço Venda × (${input.difalDestRatePercent}% - ${input.difalOriginRatePercent}%)`, difalVenda);
    }
  }

  const ipiDestacadoVenda = round2(precoVendaSemIpi * (input.ipiSaleRatePercent / 100));
  if (ipiDestacadoVenda > 0) {
    pushStep('IPI Destacado na Saída (por fora)', `Preço Venda × ${input.ipiSaleRatePercent}%`, ipiDestacadoVenda);
  }

  const icmsStVenda = round2(input.hasStOnOperation ? input.icmsStRetentionAmount : 0);
  if (icmsStVenda > 0) {
    pushStep('ICMS-ST Retido (por fora na NF-e)', 'Valor informado da retenção ST', icmsStVenda);
  }

  const totalTributosVenda = round2(icmsVenda + pisVenda + cofinsVenda + simplesDasVenda + difalVenda);
  const precoTotalComIpiSt = round2(precoVendaSemIpi + ipiDestacadoVenda + icmsStVenda);
  const lucroLiquido = round2(precoVendaSemIpi - custoEfetivo - totalTributosVenda);
  const margemLiquidaPercent = precoVendaSemIpi > 0 ? round2((lucroLiquido / precoVendaSemIpi) * 100) : 0;
  const markupEfetivo = custoEfetivo > 0 ? round2(precoVendaSemIpi / custoEfetivo) : 0;

  pushStep('Lucro Líquido Operacional', 'Preço Venda (s/ IPI e ST) - Custo Efetivo - Tributos s/ Receita', lucroLiquido);

  return {
    regime: input.regime,
    mode: input.mode,
    valorAduaneiro,
    ii,
    ipiEntrada,
    pisEntrada,
    cofinsEntrada,
    afrmm,
    siscomex,
    despesasAduaneiras,
    icmsImportacao,
    desembolsoTotalEntrada,
    creditoIcms,
    creditoIpi,
    creditoPisCofins,
    totalCreditos,
    custoEfetivo,
    precoVendaSemIpi,
    ipiDestacadoVenda,
    icmsVenda,
    difalVenda,
    icmsStVenda,
    pisVenda,
    cofinsVenda,
    simplesDasVenda,
    totalTributosVenda,
    precoTotalComIpiSt,
    lucroLiquido,
    margemLiquidaPercent,
    markupEfetivo,
    calculationMemory: memory,
    legalNotes
  };
}

export function runComparativeSimulation(baseInput: TaxSimulationInput): {
  simples: TaxSimulationResult;
  presumido: TaxSimulationResult;
  real: TaxSimulationResult;
} {
  const simples = calculateTaxSimulation({
    ...baseInput,
    regime: TaxRegime.SIMPLES,
    creditIcmsLegallyAllowed: false,
    creditPisCofinsLegallyAllowed: false,
    creditIpiLegallyAllowed: false,
    simplesDasRatePercent: baseInput.simplesDasRatePercent > 0 ? baseInput.simplesDasRatePercent : 9.5
  });

  const presumido = calculateTaxSimulation({
    ...baseInput,
    regime: TaxRegime.PRESUMIDO,
    creditPisCofinsLegallyAllowed: false,
    pisSaleRatePercent: 0.65,
    cofinsSaleRatePercent: 3.0
  });

  const real = calculateTaxSimulation({
    ...baseInput,
    regime: TaxRegime.REAL,
    pisSaleRatePercent: 1.65,
    cofinsSaleRatePercent: 7.6
  });

  return { simples, presumido, real };
}
