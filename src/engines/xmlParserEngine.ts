import { DocumentAnalysisResponse, ExtractedNfeItem, NfeItemNcmCheck } from '../../types';
import { formatNcm, formatRate, NcmIndex, onlyDigits, validateNcmCode } from './ncmEngine';

const IBGE_UF_MAP: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF'
};

export function validateNfeAccessKey(rawKey: string) {
  const digits = (rawKey || '').replace(/\D/g, '');
  const isValidFormat = /^\d{44}$/.test(digits);

  if (!isValidFormat) {
    return {
      isValidFormat: false,
      isValidDv: false
    };
  }

  const ufCode = digits.slice(0, 2);
  const yearMonth = digits.slice(2, 6);
  const cnpjEmitente = digits.slice(6, 20);
  const model = digits.slice(20, 22);
  const serie = digits.slice(22, 25);
  const numeroNf = digits.slice(25, 34);
  const dvInformed = Number(digits.slice(43, 44));

  // Cálculo oficial Módulo 11 (pesos 2 a 9 da direita para a esquerda)
  const body43 = digits.slice(0, 43);
  let weight = 2;
  let sum = 0;
  for (let i = body43.length - 1; i >= 0; i--) {
    sum += Number(body43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const mod = sum % 11;
  const expectedDv = mod === 0 || mod === 1 ? 0 : 11 - mod;

  return {
    isValidFormat: true,
    isValidDv: dvInformed === expectedDv,
    ufCode,
    ufSigla: IBGE_UF_MAP[ufCode] || 'Desconhecida',
    yearMonth: `20${yearMonth.slice(0, 2)}/${yearMonth.slice(2, 4)}`,
    cnpjEmitente,
    model,
    serie,
    numeroNf
  };
}

function extractTag(xmlSegment: string, tagName: string): string | undefined {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tagName}>`, 'i');
  const match = xmlSegment.match(regex);
  return match ? match[1].trim() : undefined;
}

/** Confere NCM, IPI e CEST de um item contra a base vigente. */
export function checkNfeItem(
  index: NcmIndex | null,
  rawNcm: string,
  opts: { pIpi?: number; vIpi?: number; cest?: string; ipiCst?: string }
): NfeItemNcmCheck | undefined {
  if (!index || !rawNcm) return undefined;
  const v = validateNcmCode(index, rawNcm);
  if (v.status !== 'valido' || !v.info) {
    return {
      status: 'erro',
      ncmExists: false,
      formattedNcm: v.formatted,
      ipiNote: undefined,
      cestNote: undefined,
      suggestions: v.suggestions.slice(0, 8).map((s) => ({ code: s.formatted, description: s.fullDescription })),
    };
  }
  const info = v.info;
  const taxes = info.taxes!;
  let status: NfeItemNcmCheck['status'] = 'ok';
  let ipiNote: string | undefined;

  const tipiRate = taxes.ipi.rate;
  if (opts.pIpi !== undefined && !Number.isNaN(opts.pIpi)) {
    const exMatch = taxes.ipi.ex.some((e) => typeof e.rate === 'number' && Math.abs(e.rate - opts.pIpi!) < 0.005);
    if (typeof tipiRate === 'number' && Math.abs(tipiRate - opts.pIpi) >= 0.005) {
      status = 'atencao';
      ipiNote = exMatch
        ? `IPI destacado ${formatRate(opts.pIpi)} difere da alíquota geral da TIPI (${formatRate(tipiRate)}), mas corresponde a um Ex da TIPI — confirmar se o produto se enquadra no Ex.`
        : `IPI destacado ${formatRate(opts.pIpi)} ≠ TIPI ${formatRate(tipiRate)}. Pode indicar NCM errado no cadastro do fornecedor ou benefício específico — conferir.`;
    } else if (tipiRate === 'NT' && opts.pIpi > 0) {
      status = 'atencao';
      ipiNote = `Produto NT na TIPI (fora do campo do IPI), mas a nota destaca ${formatRate(opts.pIpi)}.`;
    } else {
      ipiNote = `IPI destacado ${formatRate(opts.pIpi)} confere com a TIPI.`;
    }
  } else if (typeof tipiRate === 'number' && tipiRate > 0 && opts.ipiCst && ['50', '00'].includes(opts.ipiCst) === false) {
    ipiNote = `TIPI prevê ${formatRate(tipiRate)}; a nota usa CST IPI ${opts.ipiCst} sem destaque (emitente não industrial, suspensão ou isenção — conferir).`;
  }

  let cestNote: string | undefined;
  if (opts.cest) {
    const cestDigits = onlyDigits(opts.cest);
    const match = taxes.cest.find((c) => onlyDigits(c.cest) === cestDigits);
    if (match) cestNote = `CEST ${match.cest} compatível com o NCM (${match.description}).`;
    else {
      status = status === 'ok' ? 'atencao' : status;
      cestNote = `CEST ${opts.cest} não abrange o NCM ${info.formatted} na tabela do Convênio 142/2018.${
        taxes.cest.length ? ` CEST possíveis: ${taxes.cest.map((c) => c.cest).join(', ')}.` : ''
      }`;
    }
  }

  return {
    status,
    ncmExists: true,
    formattedNcm: info.formatted,
    officialDescription: info.fullDescription,
    tipiRate,
    tipiExRates: taxes.ipi.ex,
    ipiNote,
    cestNote,
  };
}

export function parseNfeXml(xmlContent: string, index: NcmIndex | null = null): DocumentAnalysisResponse {
  const cleanXml = (xmlContent || '').trim();
  if (!cleanXml || !cleanXml.includes('<') || (!cleanXml.includes('<det') && !cleanXml.includes('<NCM>'))) {
    return {
      mode: 'xml',
      status: 'erro_validacao',
      items: [],
      provenanceSummary: 'XML inválido ou sem blocos <det> / <NCM> identificáveis de NF-e.',
      warnings: ['O conteúdo informado não corresponde a um XML válido de NF-e (modelo 55/65). Nenhum item foi inventado.']
    };
  }

  const emitBlock = extractTag(cleanXml, 'emit') || '';
  const destBlock = extractTag(cleanXml, 'dest') || '';

  const issuerName = extractTag(emitBlock, 'xNome');
  const issuerCnpj = extractTag(emitBlock, 'CNPJ');
  const issuerUf = extractTag(emitBlock, 'UF');
  const recipientName = extractTag(destBlock, 'xNome');
  const recipientUf = extractTag(destBlock, 'UF');

  const keyMatch = cleanXml.match(/Id="NFe(\d{44})"/i) || cleanXml.match(/<chNFe>(\d{44})<\/chNFe>/i);
  const nfeKey = keyMatch ? keyMatch[1] : undefined;

  const detMatches = cleanXml.match(/<(?:[a-zA-Z0-9_]+:)?det\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?det>/gi) || [];

  if (detMatches.length === 0) {
    return {
      mode: 'xml',
      status: 'erro_validacao',
      nfeKey,
      issuerName,
      issuerCnpj,
      issuerUf,
      recipientName,
      recipientUf,
      items: [],
      provenanceSummary: 'Nenhum item <det> encontrado no XML.',
      warnings: ['XML sem tags <det> de produtos. Verifique se o arquivo foi colado integralmente.']
    };
  }

  const items: ExtractedNfeItem[] = [];
  const warnings: string[] = [];

  detMatches.forEach((detXml, itemIdx) => {
    const prodBlock = extractTag(detXml, 'prod') || detXml;
    const impostoBlock = extractTag(detXml, 'imposto') || '';

    const description = extractTag(prodBlock, 'xProd') || 'Descrição não informada no XML';
    const rawNcm = extractTag(prodBlock, 'NCM') || '';
    const cest = extractTag(prodBlock, 'CEST');
    const cfop = extractTag(prodBlock, 'CFOP');
    const productCode = extractTag(prodBlock, 'cProd');
    const unit = extractTag(prodBlock, 'uCom');
    const qCom = parseFloat(extractTag(prodBlock, 'qCom') || '');
    const vProd = parseFloat(extractTag(prodBlock, 'vProd') || '');
    const orig = extractTag(impostoBlock, 'orig');
    const cst = extractTag(impostoBlock, 'CST') || extractTag(impostoBlock, 'CSOSN');
    const vIpi = parseFloat(extractTag(impostoBlock, 'vIPI') || '');
    const vIcms = parseFloat(extractTag(impostoBlock, 'vICMS') || '');
    const vIcmsSt = parseFloat(extractTag(impostoBlock, 'vICMSST') || '');
    const ipiBlock = extractTag(impostoBlock, 'IPI') || '';
    const pIpi = parseFloat(extractTag(ipiBlock, 'pIPI') || '');
    const ipiCst = extractTag(ipiBlock, 'CST');

    const ncmCheck = checkNfeItem(index, rawNcm, {
      pIpi: Number.isNaN(pIpi) ? undefined : pIpi,
      vIpi: Number.isNaN(vIpi) ? undefined : vIpi,
      cest,
      ipiCst,
    });

    if (ncmCheck && !ncmCheck.ncmExists) {
      warnings.push(`Item ${itemIdx + 1} (${description}): NCM ${formatNcm(rawNcm)} não existe na NCM vigente.`);
    } else if (ncmCheck?.status === 'atencao') {
      warnings.push(`Item ${itemIdx + 1} (${description}): ${[ncmCheck.ipiNote, ncmCheck.cestNote].filter(Boolean).join(' ')}`);
    }
    if (!rawNcm) {
      warnings.push(`Item ${itemIdx + 1} (${description}): Tag <NCM> ausente no XML.`);
    }

    items.push({
      itemNumber: itemIdx + 1,
      productCode,
      description,
      ncm: rawNcm || 'Não identificado',
      cest,
      cfop,
      cstOrCsosn: cst,
      origin: orig,
      quantity: isNaN(qCom) ? undefined : qCom,
      unit,
      vProd: isNaN(vProd) ? undefined : vProd,
      vIpi: isNaN(vIpi) ? undefined : vIpi,
      vIcms: isNaN(vIcms) ? undefined : vIcms,
      vIcmsSt: isNaN(vIcmsSt) ? undefined : vIcmsSt,
      pIpi: isNaN(pIpi) ? undefined : pIpi,
      provenance: 'XML_ORIGINAL',
      ncmCheck
    });
  });

  return {
    mode: 'xml',
    status: 'sucesso',
    nfeKey,
    keyValidation: nfeKey ? validateNfeAccessKey(nfeKey) : undefined,
    issuerName,
    issuerCnpj,
    issuerUf,
    recipientName,
    recipientUf,
    items,
    provenanceSummary: `${items.length} item(ns) extraído(s) diretamente do XML original da NF-e (nenhum item deduzido ou inventado).`,
    warnings
  };
}

export function analyzeNfeAccessKeyWithoutXml(nfKey: string): DocumentAnalysisResponse {
  const keyValidation = validateNfeAccessKey(nfKey);
  const warnings: string[] = [];

  if (!keyValidation.isValidFormat) {
    return {
      mode: 'key',
      status: 'erro_validacao',
      nfeKey: nfKey,
      keyValidation,
      items: [],
      provenanceSummary: 'Chave de acesso inválida (deve conter exatamente 44 dígitos numéricos).',
      warnings: ['Verifique a digitação da chave de acesso de 44 dígitos.']
    };
  }

  if (!keyValidation.isValidDv) {
    warnings.push('Dígito verificador (44º dígito, Módulo 11) não confere com os 43 dígitos anteriores.');
  }

  return {
    mode: 'key',
    status: 'sem_acesso_xml',
    nfeKey: nfKey.replace(/\D/g, ''),
    keyValidation,
    issuerCnpj: keyValidation.cnpjEmitente,
    issuerUf: keyValidation.ufSigla,
    items: [],
    provenanceSummary:
      'Consulta pública sem acesso ao XML completo: foram extraídos apenas os metadados estruturais oficiais contidos na própria chave (UF, competência, CNPJ emitente, modelo, série e número). Os itens e NCMs NÃO podem ser deduzidos ou inventados sem o XML autorizado.',
    warnings: [
      ...warnings,
      'Não foi possível obter os produtos/NCMs pela chave sem integração direta com certificado digital A1/A3 na SEFAZ/Distribuição DF-e. Importe ou cole o arquivo XML completo da NF-e para extração exata dos itens.'
    ]
  };
}
