import { getFiscalIndex } from '../data/fiscalStore';
import { getNcmInfo, getTaxInfo, onlyDigits } from './ncmEngine';
import {
  CestCandidate,
  StAnalysisInput,
  StAnalysisResult,
} from '../../types';

const STATES_WITH_BROAD_ST_PROTOCOLS_MG = new Set(['SP', 'RJ', 'PR', 'RS', 'SC', 'ES', 'BA', 'GO']);

export function analyzeIcmsSt(input: StAnalysisInput): StAnalysisResult {
  const index = getFiscalIndex();
  const ncmDigits = onlyDigits(input.ncm || '');
  const ncmInfo = index && ncmDigits.length === 8 ? getNcmInfo(index, ncmDigits) : null;
  const normalizedNcm = ncmInfo?.formatted || input.ncm || '';
  const officialEntry = ncmInfo ? { description: ncmInfo.fullDescription } : null;

  const cestCandidates: CestCandidate[] = ncmInfo
    ? getTaxInfo(index!, ncmInfo.code).cest.map((c) => ({
        cest: c.cest,
        segment: c.segmentHint || 'Convênio ICMS 142/2018',
        anexo: 'Conferir o anexo correspondente do Convênio ICMS 142/2018',
        legalDescription: c.description,
        convenio: 'Convênio ICMS 142/2018',
        typicalNcmScope: c.matchedPrefix,
        industrialExceptionNote:
          c.cest.startsWith('01.')
            ? 'Segmento de autopeças: aplica-se somente a peças destinadas a veículos automotores. Peça para máquina industrial/estacionária não entra nesse CEST.'
            : 'O NCM consta do CEST, mas a ST só se aplica se a descrição do item também corresponder e a UF de destino tiver internalizado o item.',
        protocolsByUf: [],
      }))
    : [];
  const rationale: string[] = [];
  const conditionsAndExceptions: string[] = [];
  const requiredManualChecks: string[] = [];

  // 1. Exportação ou operações sem fato gerador de ST subsequente
  if (input.operationNature === 'exportacao' || input.ufDestination === 'EX') {
    rationale.push('Operação de exportação para o exterior possui imunidade constitucional de ICMS (Art. 155, §2º, X, "a" da CF/88), afastando a cobrança de ICMS-ST.');
    return {
      status: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      statusLabel: 'Sem enquadramento de ICMS-ST (Exportação)',
      cestCandidates,
      convenioBase: 'Convênio ICMS 142/2018, Cláusula nona / CF art. 155',
      protocolAnalysis: 'Inaplicável em operações destinadas ao exterior.',
      rationale,
      conditionsAndExceptions,
      requiredManualChecks
    };
  }

  // 2. Remessas/Retornos para conserto, devoluções e remessa para industrialização
  if (
    input.operationNature === 'remessa_conserto' ||
    input.operationNature === 'retorno_conserto' ||
    input.operationNature === 'remessa_industrializacao' ||
    input.operationNature === 'retorno_industrializacao'
  ) {
    rationale.push(
      `Operação de natureza "${input.operationNature.replace('_', ' ')}" não configura circulação mercantil para revenda subsequente, não ensejando retenção ordinária de ICMS-ST.`
    );
    conditionsAndExceptions.push('Observar eventual cobrança de ICMS apenas sobre valor agregado ou materiais aplicados fora da suspensão, conforme RICMS da UF.');
    return {
      status: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      statusLabel: 'Sem enquadramento de ICMS-ST para esta natureza de operação',
      cestCandidates,
      convenioBase: 'Convênio ICMS 142/2018 / RICMS-MG Anexo VII',
      protocolAnalysis: 'Remessas e retornos com suspensão/não incidência não geram fato gerador de ST.',
      rationale,
      conditionsAndExceptions,
      requiredManualChecks
    };
  }

  // 3. Sem CEST candidato na base estruturada e sem ST retida informada
  if (cestCandidates.length === 0 && !input.cestSelected && !input.hasPreviousStWithheld) {
    rationale.push(
      `O NCM ${normalizedNcm || '(não informado)'} não possui CEST vinculado na base estruturada do Convênio ICMS 142/2018 consultada.`
    );
    if (!officialEntry) {
      requiredManualChecks.push('NCM não localizado na nomenclatura vigente: corrija o código antes de analisar ST (Convênio ICMS 142/2018 e Anexo VII do RICMS/MG).');
      return {
        status: 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO',
        statusLabel: 'NCM inexistente ou não informado — análise de ST pendente',
        cestCandidates: [],
        convenioBase: 'Convênio ICMS 142/2018',
        protocolAnalysis: 'Necessária verificação manual do NCM na lista oficial do CONFAZ e na UF de destino.',
        rationale,
        conditionsAndExceptions,
        requiredManualChecks
      };
    }

    return {
      status: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      statusLabel: 'Sem enquadramento identificado nas regras consultadas',
      cestCandidates: [],
      convenioBase: 'Convênio ICMS 142/2018',
      protocolAnalysis: 'Não há CEST ou protocolo de ST identificado para este NCM nas regras consultadas.',
      rationale,
      conditionsAndExceptions: [
        'Verificar pontualmente caso a descrição do item se enquadre em algum anexo residual da UF de destino.'
      ],
      requiredManualChecks
    };
  }

  // 4. Exceções do Convênio ICMS 142/2018 (Cláusula 9ª - Industrialização)
  if (input.intendedUse === 'industrialization' && input.operationNature !== 'venda') {
    rationale.push(
      'Mesmo existindo CEST relacionado ao NCM, a Cláusula nona, inciso I, do Convênio ICMS 142/2018 estabelece que NÃO se aplica a substituição tributária às operações que destinem bens e mercadorias submetidos ao regime de ST a estabelecimento industrial como insumo/matéria-prima em processo de industrialização (salvo exceções expressas, como autopeças/combustíveis em casos específicos).'
    );
    conditionsAndExceptions.push(
      'Condição: o estabelecimento destinatário deve efetivamente industrializar o insumo, não destinando-o a simples revenda no mesmo estado.'
    );
    return {
      status: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      statusLabel: 'Sem enquadramento de ICMS-ST na aquisição para industrialização (Cláusula 9ª, Convênio 142/2018)',
      cestCandidates,
      applicableCest: input.cestSelected || cestCandidates[0]?.cest,
      convenioBase: 'Convênio ICMS 142/2018, Cláusula nona, inciso I',
      protocolAnalysis: 'Inaplicabilidade da ST em remessas para industrialização, ainda que o NCM possua CEST.',
      rationale,
      conditionsAndExceptions,
      requiredManualChecks: ['Confirmar que o insumo será integrado ao processo produtivo e não revendido sem transformação.']
    };
  }

  // 5. Venda a Não Contribuinte ou Consumidor Final
  if (input.destinatarioContribuinte === 'nao' || input.consumidorFinal) {
    if (input.destinatarioContribuinte === 'nao') {
      rationale.push(
        'Destinatário não contribuinte do ICMS: não há operação subsequente de revenda, afastando a retenção tradicional do ICMS-ST por MVA (aplica-se DIFAL da EC 87/2015 nas operações interestaduais).'
      );
      return {
        status: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
        statusLabel: 'Sem incidência de ICMS-ST (Destinatário Não Contribuinte)',
        cestCandidates,
        applicableCest: input.cestSelected || cestCandidates[0]?.cest,
        convenioBase: 'Convênio ICMS 142/2018 / EC nº 87/2015',
        protocolAnalysis: 'Em operações interestaduais com não contribuinte, avaliar recolhimento de DIFAL (e não ICMS-ST).',
        rationale,
        conditionsAndExceptions,
        requiredManualChecks: ['Confirmar formalmente a condição de não contribuinte (ausência de Inscrição Estadual ativa).']
      };
    }

    // Contribuinte consumidor final (uso/consumo ou ativo)
    if (input.ufOrigin === input.ufDestination) {
      rationale.push(
        'Operação interna destinada a consumidor final: não há operação subsequente. Caso a mercadoria tenha sido adquirida anteriormente com ST retida, a saída interna ocorre como substituído (sem novo débito de ST).'
      );
      return {
        status: input.hasPreviousStWithheld ? 'ST_CONFIRMADA' : 'SEM_ENQUADRAMENTO_IDENTIFICADO',
        statusLabel: input.hasPreviousStWithheld
          ? 'ST confirmada para a operação analisada (regime de substituído na cadeia anterior)'
          : 'Sem retenção de nova ST (consumidor final interno)',
        cestCandidates,
        applicableCest: input.cestSelected || cestCandidates[0]?.cest,
        convenioBase: 'Convênio ICMS 142/2018 / RICMS estadual',
        protocolAnalysis: 'Operação interna para consumidor final não gera nova retenção de ST.',
        rationale,
        conditionsAndExceptions,
        requiredManualChecks
      };
    } else {
      rationale.push(
        'Operação interestadual para contribuinte consumidor final (uso/consumo ou ativo imobilizado): não incide ST por MVA de revenda, porém pode haver obrigação de recolhimento do DIFAL-ST pelo remetente caso exista Convênio/Protocolo entre as UFs.'
      );
      requiredManualChecks.push(
        `Verificar existência de Protocolo/Convênio vigente entre ${input.ufOrigin} e ${input.ufDestination} atribuindo responsabilidade pelo DIFAL-ST ao remetente.`
      );
      return {
        status: 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO',
        statusLabel: 'Possibilidade de DIFAL-ST, pendente de validação de protocolo entre UFs',
        cestCandidates,
        applicableCest: input.cestSelected || cestCandidates[0]?.cest,
        convenioBase: 'Convênio ICMS 142/2018, Cláusula quarta e protocolos interestaduais',
        protocolAnalysis: `Operação ${input.ufOrigin} → ${input.ufDestination} para contribuinte consumidor final.`,
        rationale,
        conditionsAndExceptions,
        requiredManualChecks
      };
    }
  }

  // 6. Verificar correspondência de segmento industrial vs CEST (ex: autopeças / construção civil vs uso industrial)
  const descLower = (input.productDescription || officialEntry?.description || '').toLowerCase();
  const hasMultipleCests = cestCandidates.length > 1;
  const hasIndustrialContext =
    descLower.includes('industrial') ||
    descLower.includes('caldeiraria') ||
    descLower.includes('usinag') ||
    descLower.includes('alta tensao') ||
    descLower.includes('maquina');

  if (hasMultipleCests) {
    rationale.push(
      `O NCM ${normalizedNcm} possui ${cestCandidates.length} CESTs potencialmente relacionados (${cestCandidates.map((c) => `${c.cest} - ${c.segment}`).join('; ')}).`
    );
    conditionsAndExceptions.push(
      'Segundo o Convênio ICMS 142/2018 (Cláusula sétima), a sujeição à ST exige CUMULATIVAMENTE: (1) NCM listado no anexo, (2) descrição compatível com o produto, e (3) enquadramento no segmento econômico previsto ou previsão estadual aplicável.'
    );
  }

  if (input.destinatarioContribuinte === 'pendente') {
    requiredManualChecks.push('Condição de contribuinte do ICMS do destinatário está pendente de confirmação.');
    return {
      status: 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO',
      statusLabel: 'Possibilidade de ST, pendente de validação (confirmar contribuinte e segmento)',
      cestCandidates,
      applicableCest: input.cestSelected || cestCandidates[0]?.cest,
      convenioBase: 'Convênio ICMS 142/2018',
      protocolAnalysis: 'Não é possível confirmar incidência definitiva de ST sem confirmar a Inscrição Estadual / condição de contribuinte do destinatário.',
      rationale,
      conditionsAndExceptions,
      requiredManualChecks
    };
  }

  // 7. Operação entre contribuintes para revenda
  const isInternal = input.ufOrigin === input.ufDestination;
  const involvesMgWithSignatoryPartner =
    (input.ufOrigin === 'MG' && STATES_WITH_BROAD_ST_PROTOCOLS_MG.has(input.ufDestination)) ||
    (input.ufDestination === 'MG' && STATES_WITH_BROAD_ST_PROTOCOLS_MG.has(input.ufOrigin));
  const hasMappedProtocols = cestCandidates.some((c) => c.protocolsByUf.length > 0);
  const hasProtocolHint =
    isInternal || (involvesMgWithSignatoryPartner && hasMappedProtocols);

  if (hasIndustrialContext || hasMultipleCests || !hasProtocolHint) {
    rationale.push(
      hasIndustrialContext
        ? 'Produto com aplicação industrial identificada. Muitos CESTs (como Anexo II Autopeças ou Anexo XI Materiais de Construção) NÃO alcançam peças de uso exclusivo em máquinas/processos industriais, dependendo da interpretação da SEFAZ de destino.'
        : `Operação interestadual (${input.ufOrigin} → ${input.ufDestination}) exige verificação expressa de vigência de Convênio/Protocolo bilateral para o CEST.`
    );
    if (cestCandidates[0]?.industrialExceptionNote) {
      conditionsAndExceptions.push(cestCandidates[0].industrialExceptionNote);
    }
    requiredManualChecks.push(
      `Validar no RICMS/${input.ufDestination} se o item compõe a lista estadual de ST para a aplicação informada (${input.intendedUse}).`
    );

    return {
      status: 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO',
      statusLabel: 'Possibilidade de ST, pendente de validação',
      cestCandidates,
      applicableCest: input.cestSelected || cestCandidates[0]?.cest,
      convenioBase: 'Convênio ICMS 142/2018 e RICMS da UF de destino',
      protocolAnalysis: isInternal
        ? `Operação interna em ${input.ufDestination}: confirmar se a UF internalizou o CEST para o segmento industrial.`
        : `Operação ${input.ufOrigin} → ${input.ufDestination}: confirmar protocolo vigente e MVA aplicável.`,
      rationale,
      conditionsAndExceptions,
      requiredManualChecks
    };
  }

  // 8. Caso confirmado (ex: CEST único compatível com operação de revenda, interna ou com protocolo e sem conflito industrial)
  const chosenCest = input.cestSelected || cestCandidates[0]?.cest;
  rationale.push(
    `Correspondência identificada entre o NCM ${normalizedNcm}, CEST ${chosenCest || 'informado'}, operação para revenda e abrangência do Convênio ICMS 142/2018.`
  );
  if (input.emitenteRegime === 'simples') {
    conditionsAndExceptions.push('Emitente no Simples Nacional: calcular ST deduzindo o ICMS próprio pela alíquota interna/interestadual aplicável à operação, sem aproveitar crédito de ICMS próprio na saída (Resolução CGSN 140/2018).');
  }

  return {
    status: 'ST_CONFIRMADA',
    statusLabel: 'ST confirmada para a operação analisada',
    cestCandidates,
    applicableCest: chosenCest,
    convenioBase: 'Convênio ICMS 142/2018 e protocolos vinculados',
    protocolAnalysis: isInternal
      ? `Operação interna (${input.ufDestination}) com incidência de ST conforme regulamento estadual.`
      : `Operação interestadual (${input.ufOrigin} → ${input.ufDestination}) com indicativo de protocolo aplicável; conferir MVA ajustada vigente na UF de destino.`,
    rationale,
    conditionsAndExceptions,
    requiredManualChecks: ['Conferir eventual regime especial de substituição tributária ou exceção específica do destinatário na UF de destino.']
  };
}
