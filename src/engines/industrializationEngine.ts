import { getFiscalIndex } from '../data/fiscalStore';
import { formatRate, getNcmInfo, onlyDigits } from './ncmEngine';
import {
  IndustrializationAnalysisInput,
  IndustrializationAnalysisResult,
  TaxRegime,
} from '../../types';

export function analyzeIndustrialization(
  input: IndustrializationAnalysisInput
): IndustrializationAnalysisResult {
  const index = getFiscalIndex();
  const lookup = (raw: string) => {
    const d = onlyDigits(raw);
    return index && d.length === 8 ? getNcmInfo(index, d) : null;
  };
  const inputInfo = lookup(input.inputNcm || '');
  const outputInfo = lookup(input.outputNcm || '');
  const inputNcm = inputInfo?.formatted || onlyDigits(input.inputNcm || '');
  const outputNcm = outputInfo?.formatted || onlyDigits(input.outputNcm || '');

  // 'obsoleto' aqui = código informado não existe na NCM vigente
  const statusOf = (raw: string, info: unknown): IndustrializationAnalysisResult['inputNcmStatus'] =>
    !onlyDigits(raw) || !index ? 'pendente_validacao' : info ? 'vigente' : 'obsoleto';
  const inputStatus = statusOf(input.inputNcm || '', inputInfo);
  const outputStatus = statusOf(input.outputNcm || '', outputInfo);

  const ncmChanged = Boolean(inputNcm && outputNcm && inputNcm !== outputNcm);
  const alerts: string[] = [];

  if (!outputNcm || outputNcm === inputNcm) {
    alerts.push(
      'ATENÇÃO: Na transformação industrial (usinagem, caldeiraria, corte/dobra, montagem), NÃO presuma que o NCM do insumo será mantido no produto acabado. Valide se houve mudança de posição/subposição conforme as Regras Gerais de Interpretação (RGI) e a NESH.'
    );
  }

  if (inputStatus === 'obsoleto') {
    alerts.push(`NCM do insumo (${inputNcm}) não existe na NCM vigente.`);
  }
  if (outputStatus === 'obsoleto') {
    alerts.push(`NCM do produto acabado (${outputNcm}) não existe na NCM vigente — a NF-e de saída será rejeitada.`);
  }

  let transformationSummary = '';
  if (input.operationNature === 'reparo_manutencao') {
    transformationSummary = `Serviço/operação de reparo ou manutenção industrial (${input.industrialProcess}). Se houver apenas recuperação de peça de terceiros sem fabricação de bem novo para venda, avaliar incidência de ISS (LC 116/2003) vs circulação de peças aplicadas (ICMS).`;
  } else if (input.operationNature === 'industrializacao_encomenda') {
    transformationSummary = `Industrialização por encomenda (${input.industrialProcess}) partindo do insumo "${input.inputDescription || inputNcm}" para obtenção de "${input.outputDescription || outputNcm}". O retorno dos insumos recebidos utiliza CFOP 5902/6902 e a cobrança da mão de obra/insumos próprios utiliza CFOP 5124/6124.`;
  } else {
    transformationSummary = `Industrialização própria (${input.industrialProcess}) transformando insumo NCM ${inputNcm || '(não informado)'} em produto acabado NCM ${outputNcm || '(não informado)'}${ncmChanged ? ' — houve alteração efetiva de NCM' : ''}.`;
  }

  // IPI
  let ipiImpact = '';
  if (input.regime === TaxRegime.SIMPLES) {
    ipiImpact =
      'Estabelecimento optante pelo Simples Nacional não apura crédito/débito ordinário de IPI em conta gráfica (recolhimento unificado no DAS, salvo condição específica de importação).';
  } else {
    const outIpi = outputInfo?.taxes ? `${formatRate(outputInfo.taxes.ipi.rate)} (TIPI vigente)` : 'informe um NCM válido';
    const inIpi = inputInfo?.taxes ? formatRate(inputInfo.taxes.ipi.rate) : 'informe um NCM válido';
    ipiImpact =
      input.operationNature === 'reparo_manutencao'
        ? 'Execução de conserto/restauração de bem usado para usuário final, sem industrialização para venda, em regra não configura fato gerador de IPI (RIPI Art. 5º, XI/XII — verificar requisitos).'
        : `Caracterizada industrialização (Art. 4º do RIPI - Decreto nº 7.212/2010): o produto acabado (${outputNcm || 'NCM de saída'}) sofre destaque de IPI na saída (${outIpi}), podendo haver aproveitamento de crédito do IPI destacado na entrada do insumo (${inIpi}) quando tributado e atendidos os requisitos legais.`;
  }

  // ICMS e ST
  let icmsAndStImpact =
    'A cadeia de ICMS-ST eventualmente aplicada ao insumo na etapa anterior NÃO se transfere automaticamente para o novo produto industrializado. ';
  if (input.operationNature === 'industrializacao_propria') {
    icmsAndStImpact +=
      'Na aquisição do insumo para industrialização, aplica-se a dispensa de ST prevista na Cláusula 9ª do Convênio ICMS 142/2018 (o imposto da entrada pode gerar crédito se tributado e regime Normal). Na saída do produto acabado, deve-se analisar separadamente se o NCM FINAL possui CEST e protocolo de ST na UF de destino (e se a venda é para revenda ou consumidor final).';
  } else {
    icmsAndStImpact +=
      'Observar suspensão/diferimento estadual aplicável à remessa e retorno de industrialização por encomenda.';
  }

  // PIS / COFINS
  const pisCofinsImpact =
    input.regime === TaxRegime.REAL
      ? 'Lucro Real (Não Cumulativo): insumos efetivamente consumidos no processo produtivo geram direito a crédito de PIS (1,65%) e COFINS (7,60%) se tributados na entrada (Leis nº 10.637/2002 e 10.833/2003); a receita de venda do produto acabado é tributada conforme NCM final.'
      : input.regime === TaxRegime.PRESUMIDO
        ? 'Lucro Presumido (Cumulativo): não há apuração de créditos de PIS/COFINS sobre insumos na entrada; tributação na saída às alíquotas padrão de 0,65% e 3,00% (salvo alíquota zero/monofásico do NCM final).'
        : 'Simples Nacional: recolhimento integrado via DAS segundo o Anexo II (Indústria) da LC nº 123/2006.';

  return {
    ncmChanged,
    inputNcmStatus: inputStatus,
    outputNcmStatus: outputStatus,
    transformationSummary,
    ipiImpact,
    icmsAndStImpact,
    pisCofinsImpact,
    alerts,
    legalBasis: [
      'RIPI — Decreto nº 7.212/2010 (Art. 4º - modalidades de industrialização)',
      'TIPI — Decreto nº 11.158/2022',
      'Convênio ICMS nº 142/2018 (Cláusula 9ª - inaplicabilidade ST na industrialização)',
      'RICMS/MG — Decreto nº 48.589/2023'
    ]
  };
}
