import { CFOP_OFFICIAL_TABLE } from '../data/cfopCatalog';
import {
  CfopDecisionInput,
  CfopDecisionResult,
} from '../../types';

export function determineCfop(input: CfopDecisionInput): CfopDecisionResult {
  const missingFields: string[] = [];

  if (!input.ufEstablishment) {
    missingFields.push('UF do estabelecimento emitente/declarante');
  }
  if (input.direction === 'entrada' && !input.ufOrigin) {
    missingFields.push('UF de origem da mercadoria (ou EX para importação)');
  }
  if (input.direction === 'saida' && !input.ufDestination) {
    missingFields.push('UF de destino da operação (ou EX para exportação)');
  }
  if (input.direction === 'saida' && input.destinatarioContribuinte === 'pendente' && input.ufDestination !== 'EX') {
    missingFields.push('Confirmação da condição de contribuinte de ICMS do destinatário');
  }

  if (missingFields.length > 0) {
    return {
      status: 'incomplete',
      originalCfop: input.originalCfop,
      justification: [
        'Não é possível emitir recomendação definitiva de CFOP com segurança jurídica sem o preenchimento dos parâmetros essenciais da operação.'
      ],
      normativeBasis: ['Ajuste SINIEF nº 07/2005 (Tabela oficial de CFOP)'],
      applicationConditions: [],
      caveats: ['Complete os campos pendentes antes de escriturar ou faturar o documento fiscal.'],
      missingFields
    };
  }

  const isImport = input.operationNature === 'importacao' || input.ufOrigin === 'EX';
  const isExport = input.operationNature === 'exportacao' || input.ufDestination === 'EX';

  let entryPrefix: '1' | '2' | '3' = '1';
  if (isImport) entryPrefix = '3';
  else if (input.ufOrigin !== input.ufEstablishment) entryPrefix = '2';

  let exitPrefix: '5' | '6' | '7' = '5';
  if (isExport) exitPrefix = '7';
  else if (input.ufDestination !== input.ufEstablishment) exitPrefix = '6';

  const hasConfirmedOrRetainedSt =
    input.stStatus === 'ST_CONFIRMADA' || input.hasPreviousStWithheld;

  let code = '';
  const justification: string[] = [];
  const normativeBasis: string[] = ['Ajuste SINIEF nº 07/2005 e Convênio S/Nº de 1970 (Tabela CFOP)'];
  const applicationConditions: string[] = [];
  const caveats: string[] = [];

  if (input.stStatus === 'POSSIBILIDADE_ST_PENDENTE_VALIDACAO') {
    caveats.push(
      'Análise de ICMS-ST pendente de validação estadual/protocolo. O CFOP abaixo considera a operação sem retenção confirmada até validação definitiva da ST.'
    );
  }

  if (input.direction === 'entrada') {
    switch (input.operationNature) {
      case 'remessa_conserto':
        code = `${entryPrefix}915`;
        justification.push('Entrada de bem ou mercadoria recebida de terceiros para execução de conserto, reparo ou manutenção.');
        normativeBasis.push('RICMS/MG - Suspensão do ICMS em remessa para conserto/reparo');
        applicationConditions.push('Controlar prazo de retorno previsto na legislação estadual (em regra, 180 dias prorrogáveis em MG).');
        break;
      case 'retorno_conserto':
        code = `${entryPrefix}916`;
        justification.push('Retorno ao estabelecimento de bem anteriormente remetido para conserto ou manutenção.');
        break;
      case 'remessa_industrializacao':
        code = `${entryPrefix}901`;
        justification.push('Recebimento de insumos de terceiros para industrialização por encomenda.');
        normativeBasis.push('Convênio AE 15/74 e RICMS estadual (suspensão condicionada ao retorno)');
        applicationConditions.push('Vincular nota fiscal de remessa original e respeitar prazo legal de retorno.');
        break;
      case 'retorno_industrializacao':
        code = `${entryPrefix}902`;
        justification.push('Retorno de mercadoria anteriormente remetida a terceiros para industrialização por encomenda.');
        break;
      case 'transferencia':
        code = `${entryPrefix}152`;
        justification.push('Transferência de mercadoria recebida de outro estabelecimento da mesma titularidade.');
        normativeBasis.push('ADC 49/STF e Lei Complementar nº 204/2023 (não incidência / opção de transferência de crédito)');
        break;
      case 'devolucao':
        code = input.intendedUse === 'industrialization' ? `${entryPrefix}201` : `${entryPrefix}202`;
        justification.push('Entrada em devolução de mercadoria cuja venda foi anulada/devolvida pelo cliente.');
        applicationConditions.push('Referenciar a chave de acesso da NF-e de venda original no campo refNFe.');
        break;
      case 'bonificacao':
        code = `${entryPrefix}910`;
        justification.push('Entrada de mercadoria recebida gratuitamente a título de bonificação, doação ou brinde.');
        break;
      case 'consignacao':
        code = `${entryPrefix}917`;
        justification.push('Entrada de mercadoria recebida em consignação mercantil ou industrial.');
        break;
      case 'importacao':
      case 'compra':
      case 'industrializacao':
      default: {
        if (input.intendedUse === 'consumption') {
          code = hasConfirmedOrRetainedSt && entryPrefix !== '3' ? `${entryPrefix}407` : `${entryPrefix}556`;
          justification.push(
            hasConfirmedOrRetainedSt && entryPrefix !== '3'
              ? 'Aquisição de material para uso ou consumo com ICMS-ST na operação.'
              : 'Aquisição de material destinado a uso ou consumo próprio do estabelecimento (sem crédito de ICMS/IPI como insumo).'
          );
          if (entryPrefix === '2') {
            caveats.push('Compra interestadual para uso/consumo: verificar recolhimento do DIFAL de entrada devido ao Estado de destino (RICMS/MG).');
          }
        } else if (input.intendedUse === 'fixed_asset') {
          code = hasConfirmedOrRetainedSt && entryPrefix !== '3' ? `${entryPrefix}406` : `${entryPrefix}551`;
          justification.push(
            hasConfirmedOrRetainedSt && entryPrefix !== '3'
              ? 'Aquisição de bem para o Ativo Imobilizado com ICMS-ST.'
              : 'Aquisição de bem destinado ao Ativo Imobilizado.'
          );
          if (entryPrefix === '2') {
            caveats.push('Compra interestadual para ativo imobilizado: verificar cálculo e recolhimento de DIFAL na entrada e controle CIAP.');
          }
        } else if (input.intendedUse === 'industrialization' || input.operationNature === 'industrializacao') {
          code = hasConfirmedOrRetainedSt && entryPrefix !== '3' ? `${entryPrefix}401` : `${entryPrefix}101`;
          justification.push(
            hasConfirmedOrRetainedSt && entryPrefix !== '3'
              ? 'Aquisição de insumo para industrialização em operação sujeita a ST (verificar exceção da Cláusula 9ª do Convênio 142/2018).'
              : 'Aquisição de matéria-prima/insumo destinado a processo de industrialização no estabelecimento.'
          );
        } else {
          code = hasConfirmedOrRetainedSt && entryPrefix !== '3' ? `${entryPrefix}403` : `${entryPrefix}102`;
          justification.push(
            hasConfirmedOrRetainedSt && entryPrefix !== '3'
              ? 'Aquisição de mercadoria para comercialização/revenda sujeita ao regime de Substituição Tributária.'
              : 'Aquisição de mercadoria de terceiros para revenda em operação tributada normalmente.'
          );
        }
      }
    }
  } else {
    // SAÍDA
    if (input.intendedUse === 'consumption' || input.intendedUse === 'fixed_asset') {
      if (input.operationNature === 'venda') {
        caveats.push('Itens adquiridos para uso/consumo ou ativo imobilizado não geram venda mercantil ordinária; para venda eventual de ativo imobilizado usar CFOP 5551/6551 (desincorporação).');
      }
    }

    switch (input.operationNature) {
      case 'remessa_conserto':
        code = `${exitPrefix}915`;
        justification.push('Saída em remessa de bem ou equipamento para conserto ou reparo.');
        normativeBasis.push('Suspensão do ICMS conforme RICMS estadual (retorno no prazo legal)');
        break;
      case 'retorno_conserto':
        code = `${exitPrefix}916`;
        justification.push('Retorno ao cliente/proprietário de equipamento ou peça recebida para conserto/manutenção.');
        applicationConditions.push('Referenciar a NF-e de remessa recebida para conserto (CFOP 1915/2915).');
        applicationConditions.push(
          `Peças e materiais aplicados no conserto saem em item separado como venda (CFOP ${exitPrefix === '6' ? '6101/6102' : '5101/5102'}); a mão de obra do conserto é serviço sujeito ao ISS (LC 116/2003, item 14.01) e vai em NFS-e.`
        );
        break;
      case 'remessa_industrializacao':
        code = `${exitPrefix}901`;
        justification.push('Remessa de insumos próprios para industrialização por encomenda em estabelecimento terceiro.');
        break;
      case 'retorno_industrializacao':
        code = `${exitPrefix}902`;
        justification.push('Retorno simbólico/físico de insumos recebidos para industrialização por encomenda (complementado por CFOP 5124/6124 para mão de obra/materiais aplicados).');
        applicationConditions.push(
          `Na mesma NF-e, lançar em item separado a cobrança da industrialização (mão de obra e materiais aplicados) com CFOP ${exitPrefix === '6' ? '6124' : '5124'} — Industrialização efetuada para outra empresa.`
        );
        break;
      case 'transferencia':
        code = input.intendedUse === 'industrialization' ? `${exitPrefix}151` : `${exitPrefix}152`;
        justification.push('Transferência de mercadoria ou produção própria para outro estabelecimento da mesma empresa.');
        normativeBasis.push('LC nº 204/2023 (transferência entre estabelecimentos do mesmo titular)');
        break;
      case 'devolucao':
        if (hasConfirmedOrRetainedSt && exitPrefix !== '7') {
          code = `${exitPrefix}411`;
          justification.push('Devolução de compra para comercialização de mercadoria sujeita à Substituição Tributária.');
        } else {
          code = input.intendedUse === 'industrialization' ? `${exitPrefix}201` : `${exitPrefix}202`;
          justification.push('Devolução de compra ao fornecedor original.');
        }
        applicationConditions.push('Emitir destacando a mesma base e tributos da nota original (ou observando protocolo específico de ressarcimento de ST).');
        break;
      case 'bonificacao':
        code = `${exitPrefix}910`;
        justification.push('Remessa em bonificação, doação ou brinde (tributada pelo ICMS salvo isenção expressa).');
        break;
      case 'consignacao':
        code = `${exitPrefix}917`;
        justification.push('Remessa de mercadoria em consignação mercantil ou industrial.');
        break;
      case 'exportacao':
        code = input.intendedUse === 'industrialization' ? '7101' : '7102';
        justification.push('Exportação direta para o exterior (imunidade de ICMS, IPI e PIS/COFINS conforme CF/88).');
        normativeBasis.push('Art. 155, §2º, X, "a" da CF/88');
        break;
      case 'industrializacao':
      case 'venda':
      default: {
        const isOwnProduction =
          input.operationNature === 'industrializacao' || input.intendedUse === 'industrialization';

        if (exitPrefix === '7') {
          code = isOwnProduction ? '7101' : '7102';
          justification.push('Exportação direta para o exterior.');
          break;
        }

        if (isOwnProduction) {
          if (
            input.stStatus === 'ST_CONFIRMADA' &&
            !input.consumidorFinal &&
            input.destinatarioContribuinte === 'sim'
          ) {
            code = `${exitPrefix}401`;
            justification.push('Venda de produção própria de mercadoria sujeita a ST para revendedor contribuinte, atuando como Substituto Tributário.');
          } else if (exitPrefix === '6' && input.destinatarioContribuinte === 'nao') {
            code = '6107';
            justification.push('Venda interestadual de produção do estabelecimento destinada a não contribuinte do ICMS (avaliar DIFAL EC 87/2015).');
            normativeBasis.push('Emenda Constitucional nº 87/2015 / Convênio ICMS 236/2021');
          } else {
            code = `${exitPrefix}101`;
            justification.push(
              input.consumidorFinal
                ? 'Venda de produção própria destinada a consumidor final (sem incidência de ST por cadeia subsequente).'
                : 'Venda de produção própria do estabelecimento em operação tributada sem ST.'
            );
          }
        } else {
          // Revenda de mercadoria adquirida de terceiros
          if (exitPrefix === '6' && input.destinatarioContribuinte === 'nao') {
            code = '6108';
            justification.push('Venda interestadual de mercadoria adquirida de terceiros destinada a não contribuinte do ICMS (avaliar DIFAL EC 87/2015).');
            normativeBasis.push('Emenda Constitucional nº 87/2015 / Convênio ICMS 236/2021');
          } else if (hasConfirmedOrRetainedSt) {
            if (input.isSubstitutoTributario && !input.consumidorFinal && input.destinatarioContribuinte === 'sim') {
              code = `${exitPrefix}403`;
              justification.push('Revenda na condição de Substituto Tributário (responsável pela retenção do ICMS-ST na saída).');
            } else if (exitPrefix === '5') {
              code = '5405';
              justification.push('Venda interna de mercadoria adquirida com ICMS-ST já retido anteriormente, na condição de contribuinte substituído.');
            } else {
              code = '6404';
              justification.push('Venda interestadual de mercadoria com ICMS-ST retido anteriormente.');
              caveats.push('Se houver Protocolo entre os estados e venda para revenda, avaliar se exige nova retenção (CFOP 6403) com pedido de restituição do imposto retido na entrada.');
            }
          } else {
            code = `${exitPrefix}102`;
            justification.push('Venda de mercadoria adquirida de terceiros em operação normal (sem ST confirmada).');
          }
        }
      }
    }
  }

  const catalogEntry = CFOP_OFFICIAL_TABLE[code];
  if (catalogEntry) {
    normativeBasis.push(catalogEntry.normativeBasis);
  }

  return {
    status: 'determined',
    originalCfop: input.originalCfop,
    suggestedCfop: code,
    officialDescription: catalogEntry?.description || `CFOP ${code} (conferir descrição integral no Ajuste SINIEF 07/2005)`,
    justification,
    normativeBasis: Array.from(new Set(normativeBasis)),
    applicationConditions,
    caveats,
    missingFields: []
  };
}
