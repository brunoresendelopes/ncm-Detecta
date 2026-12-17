import {
  CSOSN_TABLE,
  CST_ICMS_TABLE,
  IBS_CBS_CST_FRAMEWORK,
  ORIGIN_TABLE,
} from '../data/cstCatalog';
import {
  CstDecisionInput,
  CstDecisionResult,
  IbsCbsReference,
  TaxRegime,
} from '../../types';

function buildIbsCbsReference(input: CstDecisionInput): IbsCbsReference {
  if (input.operationNature === 'exportacao' || input.ufDestination === 'EX') {
    return {
      cstIbsCbsSuggestion: IBS_CBS_CST_FRAMEWORK['410'].code,
      cstIbsCbsDescription: IBS_CBS_CST_FRAMEWORK['410'].description,
      cClassTribGuidance: 'Exportação imune de IBS e CBS (cClassTrib específico de exportação na tabela oficial ENCAT/LC 214/2025).',
      transitionNote: 'Grupo IBSCBS na NF-e é distinto e independente do grupo ICMS (CST/CSOSN).',
      legalBasis: 'EC nº 132/2023 e Lei Complementar nº 214/2025'
    };
  }
  if (input.isSuspended || input.operationNature === 'remessa_conserto' || input.operationNature === 'remessa_industrializacao') {
    return {
      cstIbsCbsSuggestion: IBS_CBS_CST_FRAMEWORK['550'].code,
      cstIbsCbsDescription: IBS_CBS_CST_FRAMEWORK['550'].description,
      cClassTribGuidance: 'Verificar enquadramento específico de suspensão na tabela cClassTrib do Portal da NF-e.',
      transitionNote: 'Não confundir CST de ICMS (50) com CST de IBS/CBS (550).',
      legalBasis: 'Lei Complementar nº 214/2025 / Notas Técnicas NF-e Reforma Tributária'
    };
  }
  if (input.hasBaseReduction || input.isExempt) {
    return {
      cstIbsCbsSuggestion: IBS_CBS_CST_FRAMEWORK['200'].code,
      cstIbsCbsDescription: IBS_CBS_CST_FRAMEWORK['200'].description,
      cClassTribGuidance: 'Benefícios estaduais de ICMS NÃO se transferem automaticamente para IBS/CBS; conferir se o NCM integra lista de redução na LC 214/2025.',
      transitionNote: 'Durante a transição (2026–2032), ICMS e IBS/CBS coexistem com regras e CSTs próprios.',
      legalBasis: 'EC nº 132/2023 e LC nº 214/2025'
    };
  }
  return {
    cstIbsCbsSuggestion: IBS_CBS_CST_FRAMEWORK['000'].code,
    cstIbsCbsDescription: IBS_CBS_CST_FRAMEWORK['000'].description,
    cClassTribGuidance: 'Utilizar cClassTrib padrão para tributação integral de bens industriais/comerciais, observando eventual regime específico na LC 214/2025.',
    transitionNote: 'CST 000 (IBS/CBS) é estruturalmente separado do CST ICMS (2 dígitos + origem) ou CSOSN (3 dígitos).',
    legalBasis: 'EC nº 132/2023 e LC nº 214/2025 (NT Reforma Tributária NF-e)'
  };
}

export function determineCstCsosn(input: CstDecisionInput): CstDecisionResult {
  const originDigit = input.originCode || '0';
  const originLabel = ORIGIN_TABLE[originDigit];
  const caveats: string[] = [];
  const normativeBasis: string[] = ['Convênio S/Nº de 1970 (Tabelas A e B do CST)', 'Ajuste SINIEF nº 07/2005'];

  const stateLegislationNote =
    input.ufEstablishment === 'MG'
      ? `Operação com origem em MG: observar RICMS/MG (Decreto nº 48.589/2023)${input.stateBenefitReference ? ` — Benefício informado: ${input.stateBenefitReference}` : ''}.`
      : `Operação no estado ${input.ufEstablishment} → ${input.ufDestination}: confirmar regras do RICMS estadual aplicável.`;

  if (input.stStatus === 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO') {
    caveats.push('A existência de possibilidade de ST pendente de validação pode alterar o CST/CSOSN final caso a retenção seja confirmada pela legislação de destino.');
  }

  // SIMPLES NACIONAL -> CSOSN
  if (input.regime === TaxRegime.SIMPLES) {
    normativeBasis.push('Resolução CGSN nº 140/2018 (Tabela B - CSOSN)');
    let csosn3 = '102';
    let justification = '';

    if (
      input.operationNature === 'exportacao' ||
      input.ufDestination === 'EX'
    ) {
      csosn3 = '300';
      justification = 'Exportação de mercadoria possui imunidade constitucional de ICMS, enquadrando-se no CSOSN 300 (Imune) no Simples Nacional.';
    } else if (
      input.isSuspended ||
      input.operationNature === 'remessa_conserto' ||
      input.operationNature === 'retorno_conserto' ||
      input.operationNature === 'remessa_industrializacao' ||
      input.operationNature === 'retorno_industrializacao'
    ) {
      csosn3 = '400';
      justification = 'Remessa/retorno ou operação amparada por suspensão/não incidência no Simples Nacional utiliza CSOSN 400 (Não tributada pelo Simples Nacional).';
    } else if (input.isExempt) {
      csosn3 = input.isSubstitutoTributario ? '203' : '103';
      justification = input.isSubstitutoTributario
        ? 'Operação com isenção de faixa no Simples Nacional e cobrança de ICMS por ST (CSOSN 203).'
        : 'Operação com isenção específica prevista para faixa de receita bruta no Simples Nacional (CSOSN 103).';
    } else if (input.hasPreviousStWithheld && !input.isSubstitutoTributario) {
      csosn3 = '500';
      justification = 'Mercadoria com ICMS-ST cobrado anteriormente por substituição tributária; saída na condição de substituído utiliza CSOSN 500.';
    } else if (
      input.stStatus === 'ST_CONFIRMADA' &&
      input.isSubstitutoTributario &&
      !input.consumidorFinal &&
      input.destinatarioContribuinte === 'sim'
    ) {
      csosn3 = input.allowsSimplesCredit ? '201' : '202';
      justification = input.allowsSimplesCredit
        ? 'Emitente Simples Nacional como substituto tributário com permissão de crédito ao destinatário (CSOSN 201).'
        : 'Emitente Simples Nacional como substituto tributário sem permissão de crédito (CSOSN 202).';
    } else if (input.allowsSimplesCredit && input.destinatarioContribuinte === 'sim' && !input.consumidorFinal) {
      csosn3 = '101';
      justification = 'Venda tributada pelo Simples Nacional para contribuinte (comercialização/industrialização) com permissão de transferência de crédito do ICMS (CSOSN 101).';
    } else if (input.icmsTreatment === 'outros') {
      csosn3 = '900';
      justification = 'Operação com tratamento específico não abrangido pelos códigos ordinários do Simples Nacional (CSOSN 900).';
    } else {
      csosn3 = '102';
      justification = 'Operação tributada pelo Simples Nacional sem permissão de crédito (CSOSN 102).';
    }

    const fullCode = `${originDigit}${csosn3}`;
    return {
      systemType: 'CSOSN',
      code: fullCode,
      originDigit,
      taxSituationDigits: csosn3,
      officialDescription: `${originLabel} | CSOSN ${csosn3} - ${CSOSN_TABLE[csosn3]}`,
      justification,
      normativeBasis,
      stateLegislationNote,
      caveats,
      ibsCbsReference: buildIbsCbsReference(input)
    };
  }

  // REGIME NORMAL (Lucro Presumido / Lucro Real) -> CST ICMS
  let cst2 = '00';
  let justification = '';

  if (input.operationNature === 'exportacao' || input.ufDestination === 'EX') {
    cst2 = '41';
    justification = 'Exportação de mercadoria para o exterior: operação não tributada por imunidade constitucional (CST 41).';
  } else if (
    input.isSuspended ||
    input.icmsTreatment === 'suspensao' ||
    input.operationNature === 'remessa_conserto' ||
    input.operationNature === 'retorno_conserto' ||
    input.operationNature === 'remessa_industrializacao' ||
    input.operationNature === 'retorno_industrializacao'
  ) {
    cst2 = '50';
    justification = 'Operação sob regime de suspensão do ICMS (ex: remessa/retorno para conserto ou industrialização conforme RICMS estadual).';
  } else if (input.isDeferred || input.icmsTreatment === 'diferimento') {
    cst2 = '51';
    justification = 'Operação alcançada por diferimento do ICMS previsto na legislação estadual (CST 51).';
    caveats.push('Verificar se o diferimento é total ou parcial e informar o percentual/dispositivo legal no documento fiscal.');
  } else if (input.isExempt || input.icmsTreatment === 'isento') {
    if (input.stStatus === 'ST_CONFIRMADA' && input.isSubstitutoTributario && !input.consumidorFinal) {
      cst2 = '30';
      justification = 'Operação própria isenta/não tributada, porém sujeita à retenção de ICMS-ST para as etapas seguintes (CST 30).';
    } else {
      cst2 = '40';
      justification = 'Operação isenta do ICMS conforme convênio CONFAZ / RICMS estadual (CST 40).';
    }
  } else if (input.icmsTreatment === 'nao_tributado') {
    cst2 = '41';
    justification = 'Operação não tributada pelo ICMS (CST 41).';
  } else if (
    input.hasPreviousStWithheld &&
    (!input.isSubstitutoTributario || input.ufEstablishment === input.ufDestination || input.consumidorFinal)
  ) {
    cst2 = '60';
    justification = 'Mercadoria com ICMS-ST cobrado anteriormente por substituição tributária; saída na condição de substituído sem destaque próprio (CST 60).';
  } else if (
    (input.stStatus === 'ST_CONFIRMADA' || input.icmsTreatment === 'st_substituto') &&
    input.isSubstitutoTributario &&
    !input.consumidorFinal &&
    input.destinatarioContribuinte === 'sim'
  ) {
    if (input.hasBaseReduction || input.icmsTreatment === 'reducao_base') {
      cst2 = '70';
      justification = 'Operação tributada com redução de base de cálculo do ICMS próprio e cobrança de ICMS por Substituição Tributária (CST 70).';
    } else {
      cst2 = '10';
      justification = 'Operação tributada integralmente no ICMS próprio e com retenção de ICMS por Substituição Tributária na condição de substituto (CST 10).';
    }
  } else if (input.hasBaseReduction || input.icmsTreatment === 'reducao_base') {
    cst2 = '20';
    justification = 'Operação com redução de base de cálculo do ICMS prevista em convênio ou RICMS estadual (ex: Convênio ICMS 52/91 quando atendidos os requisitos) (CST 20).';
  } else if (input.icmsTreatment === 'outros') {
    cst2 = '90';
    justification = 'Tratamento tributário específico classificado em Outros (CST 90) conforme previsão estadual.';
  } else {
    cst2 = '00';
    justification = 'Operação tributada integralmente pelo ICMS no Regime Normal sem benefícios de redução, isenção ou retenção de ST (CST 00).';
  }

  const fullCode = `${originDigit}${cst2}`;
  return {
    systemType: 'CST',
    code: fullCode,
    originDigit,
    taxSituationDigits: cst2,
    officialDescription: `${originLabel} | CST ${cst2} - ${CST_ICMS_TABLE[cst2]}`,
    justification,
    normativeBasis,
    stateLegislationNote,
    caveats,
    ibsCbsReference: buildIbsCbsReference(input)
  };
}
