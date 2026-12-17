import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildNcmIndex,
  extractNcmCodes,
  formatNcm,
  getNcmInfo,
  NcmIndex,
  searchNcm,
  stem,
  validateNcmCode,
} from '../src/engines/ncmEngine';
import { setFiscalIndex } from '../src/data/fiscalStore';
import { analyzeIcmsSt } from '../src/engines/stCestEngine';
import { determineCfop } from '../src/engines/cfopEngine';
import { determineCstCsosn } from '../src/engines/cstEngine';
import { analyzeIndustrialization } from '../src/engines/industrializationEngine';
import {
  calculateTaxSimulation,
  createDefaultSimulationInput,
  runComparativeSimulation,
} from '../src/engines/taxCalculatorEngine';
import {
  analyzeNfeAccessKeyWithoutXml,
  checkNfeItem,
  parseNfeXml,
} from '../src/engines/xmlParserEngine';
import { CalculationMode, TaxRegime } from '../types';

let index: NcmIndex;

beforeAll(() => {
  const file = path.resolve(__dirname, '..', 'fiscal-data', 'fiscal-dataset.json');
  index = buildNcmIndex(JSON.parse(fs.readFileSync(file, 'utf-8')));
  setFiscalIndex(index);
});

function makeValidAccessKey(): string {
  // 43 digits: UF=31 (MG), AAMM=2604, CNPJ=12345678000195, Mod=55, Serie=001, Num=000001234, TpEmis=1, cNF=12345678
  const body43 = '3126041234567800019555001000001234112345678';
  let weight = 2;
  let sum = 0;
  for (let i = body43.length - 1; i >= 0; i--) {
    sum += Number(body43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const mod = sum % 11;
  const dv = mod === 0 || mod === 1 ? 0 : 11 - mod;
  return `${body43}${dv}`;
}

const topCodes = (q: string, n = 5) => searchNcm(index, q, n).hits.map((h) => h.info.formatted);

describe('Base NCM completa', () => {
  it('contém a nomenclatura inteira (mais de 10 mil códigos de 8 dígitos)', () => {
    expect(index.leaves.length).toBeGreaterThan(10000);
  });

  it('localiza 8454.90.90 em qualquer formato (caso relatado pelo usuário)', () => {
    for (const q of ['84549090', '8454.90.90', '8454 90 90', '8454.9090']) {
      const r = searchNcm(index, q);
      expect(r.mode).toBe('codigo');
      expect(r.hits[0].info.formatted).toBe('8454.90.90');
    }
    const info = getNcmInfo(index, '84549090')!;
    expect(info.fullDescription).toContain('Partes');
    expect(info.path.map((p) => p.formatted)).toEqual(['84', '84.54', '8454.90', '8454.90.90']);
    expect(info.taxes?.ipi.inTipi).toBe(true);
    expect(info.taxes?.ii.inTec).toBe(true);
  });

  it('prefixo lista todos os desdobramentos (8454 → 8 códigos)', () => {
    const r = searchNcm(index, '8454');
    expect(r.total).toBe(8);
    expect(r.hits.every((h) => h.info.code.startsWith('8454'))).toBe(true);
  });

  it('código inexistente é apontado e sugere os desdobramentos válidos', () => {
    const r = searchNcm(index, '8454.90.99');
    expect(r.notFoundCode).toBe('8454.90.99');
    expect(r.hits.map((h) => h.info.formatted)).toContain('8454.90.90');
    const v = validateNcmCode(index, '8517.12.31');
    expect(v.status).toBe('inexistente');
    const old = validateNcmCode(index, '7306.30.00');
    expect(old.status).toBe('inexistente');
    expect(old.suggestions.map((s) => s.formatted)).toEqual(expect.arrayContaining(['7306.30.10', '7306.30.90']));
  });

  it('busca por descrição considera a hierarquia ("Outras" herda o texto dos níveis acima)', () => {
    expect(topCodes('partes lingoteira', 4)).toContain('8454.90.90');
    expect(topCodes('redutor de velocidade', 1)).toEqual(['8483.40.10']);
    expect(topCodes('cilindro hidraulico', 1)).toEqual(['8412.21.10']);
    expect(topCodes('flange aço inoxidável', 1)).toEqual(['7307.21.00']);
    expect(topCodes('flange aço carbono', 2)).toContain('7307.91.00');
  });

  it('entende sinônimos de chão de fábrica e erros de digitação', () => {
    expect(topCodes('bucha de bronze', 3).every((c) => c.startsWith('8483.30'))).toBe(true);
    expect(topCodes('rolamneto esfera', 3)).toContain('8482.10.10');
    expect(topCodes('valvula oleo hidraulica', 3).every((c) => c.startsWith('8481.20'))).toBe(true);
  });

  it('classifica descrições comerciais com normas, medidas e códigos industriais (BOM)', () => {
    expect(topCodes('Parafuso Allen Cabeça Chata DIN 7991 M- 6 x 20', 1)).toEqual(['7318.15.00']);
    expect(topCodes('Parafuso sextavado aço inox M10 x 40', 1)).toEqual(['7318.15.00']);
    expect(topCodes('Tapete Alta Tensão TE 30KV TM 26,5KV Classe 3 Orion 1X,09m Preto', 1)).toEqual(['4016.91.00']);
    expect(topCodes('Flange aço carbono ANSI B16.5 DN 100 150 lbs', 1)).toEqual(['7307.91.00']);
    expect(topCodes('Porca sextavada M12 aço carbono', 1)).toEqual(['7318.16.00']);
    expect(topCodes('Arruela de pressão M10 inox', 1)).toEqual(['7318.21.00']);
  });

  it('localiza termos de chão de fábrica via NESH e desambigua homônimos industriais', () => {
    const graxeira = searchNcm(index, 'Graxeira Reta Rosca 1/4" BSP 19 fios em Aço Zincado', 5);
    expect(graxeira.hits[0]?.info.formatted).toBe('8487.90.00');
    expect(graxeira.unmatchedTerms).toEqual([]);

    expect(topCodes('Bico graxeiro M8 x 1,25 reto', 1)).toEqual(['8487.90.00']);
    expect(topCodes('Chaveta paralela aço 1045 DIN 6885 10x8x50', 1)).toEqual(['7318.24.00']);
    expect(topCodes('Luva galvanizada 1 pol BSP', 1)).toEqual(['7307.92.00']);
    expect(topCodes('Niple duplo aço carbono 1/2 NPT', 3).every((c) => c.startsWith('7307.'))).toBe(true);
    expect(topCodes('Polia canal B 2 canais ferro fundido 150mm', 1)).toEqual(['8483.50.10']);
    expect(topCodes('Correia em V perfil B-68 borracha', 3).every((c) => c.startsWith('4010.3'))).toBe(true);
    expect(topCodes('Selo mecânico eixo 30mm carbeto silício', 1)).toEqual(['8484.20.00']);
    expect(topCodes('Retentor 35x52x7 viton', 2)).toEqual(['4016.93.00', '8487.90.00']);
    expect(topCodes('Anel oring viton 20x3mm', 1)).toEqual(['4016.93.00']);
    expect(topCodes('Anel elástico eixo DIN 471 25mm seeger', 1)).toEqual(['7318.29.00']);
    expect(topCodes('Abraçadeira rosca sem fim inox 304 19-27mm', 1)).toEqual(['7326.90.90']);
    expect(topCodes('Engate rápido hidráulico 1/2 BSP aço', 2)).toEqual(['8481.80.99', '8481.20.90']);
    expect(topCodes('Mangueira hidráulica SAE 100R2 2 tramas aço 1/2', 2)).toEqual(['4009.21.10', '4009.22.10']);
    expect(topCodes('Pinhão / engrenagem Z20 ASA 60 aço 1045', 2)).toEqual(['8483.40.90', '8483.90.00']);
    expect(topCodes('Contatora tripolar 25A bobina 220VAC', 1)).toEqual(['8536.49.00']);
    expect(topCodes('Contatora 24VDC', 1)).toEqual(['8536.41.00']);
    expect(topCodes('Botoeira emergência cogumelo 22mm 1NF', 1)).toEqual(['8536.50.90']);
    expect(topCodes('Sensor indutivo M12 PNP NA 4mm', 1)).toEqual(['8536.50.90']);
    expect(topCodes('Termopar tipo K haste inox 300mm', 2)).toEqual(['9025.19.90', '9025.90.10']);
    expect(topCodes('Rolamento autocompensador de rolos 22210', 1)).toEqual(['8482.30.00']);
  });

  it('radical aproxima singular/plural sem colidir substantivos em -ia/-io', () => {
    expect(stem('rolamentos')).toBe(stem('rolamento'));
    expect(stem('flanges')).toBe(stem('flange'));
    expect(stem('construcoes')).toBe(stem('construcao'));
    expect(stem('polia')).toBe('polia');
    expect(stem('correia')).toBe('correia');
  });

  it('extrai NCMs de texto livre e formata no padrão Siscomex', () => {
    expect(extractNcmCodes('BUCHA 8483.30.29; LINGOTEIRA 84549090 x')).toEqual(['84833029', '84549090']);
    expect(formatNcm('84549090')).toBe('8454.90.90');
    expect(formatNcm('845490')).toBe('8454.90');
  });

  it('CEST vem da tabela do Convênio 142/2018 (rolamento = 01.049.00, autopeças)', () => {
    const cest = getNcmInfo(index, '84821010')!.taxes!.cest;
    expect(cest.map((c) => c.cest)).toContain('01.049.00');
    expect(cest.find((c) => c.cest === '01.049.00')?.segmentHint).toMatch(/Autopeças/);
  });
});

describe('Auditoria dos Motores Fiscais', () => {
  it('7. NCM com CEST e venda para revenda fica pendente de validação de segmento (7318.15.00)', () => {
    const st = analyzeIcmsSt({
      ncm: '7318.15.00',
      productDescription: 'Parafuso sextavado M12 industrial',
      ufOrigin: 'SP',
      ufDestination: 'MG',
      operationNature: 'venda',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
    });
    expect(st.cestCandidates.map((c) => c.cest)).toContain('10.058.00');
    expect(st.status).not.toBe('SEM_ENQUADRAMENTO_IDENTIFICADO');
  });

  it('8. Produto com CEST SEM incidência de ST na operação (compra para industrialização / Cláusula 9ª)', () => {
    const st = analyzeIcmsSt({
      ncm: '7318.15.00',
      ufOrigin: 'SP',
      ufDestination: 'MG',
      operationNature: 'compra',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
    });
    expect(st.cestCandidates.length).toBeGreaterThan(0);
    expect(st.status).toBe('SEM_ENQUADRAMENTO_IDENTIFICADO');
  });

  it('9. NCM inexistente não é tratado como sem ST: exige correção do código', () => {
    const st = analyzeIcmsSt({
      ncm: '8517.12.31',
      ufOrigin: 'SP',
      ufDestination: 'MG',
      operationNature: 'venda',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
    });
    expect(st.status).toBe('POSSIBILIDADE_ST_PENDENTE_VALIDACAO');
    expect(st.cestCandidates).toHaveLength(0);
  });

  it('9b. Conferência de NF-e aponta IPI destacado diferente da TIPI', () => {
    const ok = checkNfeItem(index, '84821010', { pIpi: 7.8 });
    expect(ok?.status).toBe('ok');
    const wrong = checkNfeItem(index, '84821010', { pIpi: 6.5 });
    expect(wrong?.status).toBe('atencao');
    expect(wrong?.ipiNote).toMatch(/TIPI/);
    const missing = checkNfeItem(index, '85171231', {});
    expect(missing?.status).toBe('erro');
    expect(missing?.ncmExists).toBe(false);
    const badCest = checkNfeItem(index, '84821010', { cest: '0107600' });
    expect(badCest?.status).toBe('atencao');
  });

  it('10. Operação interna (MG -> MG) define CFOP 5xxx na saída', () => {
    const cfop = determineCfop({
      direction: 'saida',
      operationNature: 'venda',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.status).toBe('determined');
    expect(cfop.suggestedCfop).toBe('5102');
  });

  it('11. Operação interestadual (SP -> MG na compra) define CFOP 2xxx', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'compra',
      originCode: '0',
      ufOrigin: 'SP',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('2102');
  });

  it('12. Compra para revenda com ST confirmada -> 2403', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'compra',
      originCode: '0',
      ufOrigin: 'SP',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'ST_CONFIRMADA',
      hasPreviousStWithheld: true,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('2403');
  });

  it('13. Compra para industrialização -> 1101 / 2101', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'compra',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('1101');
  });

  it('14. Compra para uso e consumo -> 1556 / 2556 com alerta de DIFAL na interestadual', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'compra',
      originCode: '0',
      ufOrigin: 'SP',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'consumption',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: true,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('2556');
    expect(cfop.caveats.some((c) => c.includes('DIFAL'))).toBe(true);
  });

  it('15. Compra para ativo imobilizado -> 2551 com orientação CIAP', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'compra',
      originCode: '0',
      ufOrigin: 'SP',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'fixed_asset',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: true,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('2551');
    expect(cfop.caveats.some((c) => c.includes('CIAP'))).toBe(true);
  });

  it('16. Venda para contribuinte interestadual de produção própria -> 6101', () => {
    const cfop = determineCfop({
      direction: 'saida',
      operationNature: 'industrializacao',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'RJ',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('6101');
  });

  it('17. Venda interestadual para não contribuinte -> 6108 (revenda) ou 6107 (produção)', () => {
    const revenda = determineCfop({
      direction: 'saida',
      operationNature: 'venda',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'SP',
      intendedUse: 'resale',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'nao',
      consumidorFinal: true,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(revenda.suggestedCfop).toBe('6108');

    const prod = determineCfop({
      direction: 'saida',
      operationNature: 'industrializacao',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'SP',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'nao',
      consumidorFinal: true,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(prod.suggestedCfop).toBe('6107');
  });

  it('18. Operação de industrialização avalia mudança de NCM entre insumo e produto acabado', () => {
    const ind = analyzeIndustrialization({
      inputNcm: '7208.51.00',
      inputDescription: 'Chapa grossa de aço carbono',
      outputNcm: '7308.90.90',
      outputDescription: 'Estrutura metálica soldada de caldeiraria',
      predominantMaterial: 'Aço carbono',
      industrialProcess: 'caldeiraria',
      application: 'Plataforma industrial',
      operationNature: 'industrializacao_propria',
      ufOrigin: 'MG',
      ufDestination: 'MG',
      regime: TaxRegime.REAL,
    });
    expect(ind.ncmChanged).toBe(true);
    expect(ind.inputNcmStatus).toBe('vigente');
    expect(ind.outputNcmStatus).toBe('vigente');
    expect(ind.icmsAndStImpact).toContain('NÃO se transfere automaticamente');
  });

  it('19. Operação de importação gera CFOP 3xxx na entrada', () => {
    const cfop = determineCfop({
      direction: 'entrada',
      operationNature: 'importacao',
      originCode: '1',
      ufOrigin: 'EX',
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('3101');
  });

  it('20. Operação de exportação gera CFOP 7101/7102, CST 41 / CSOSN 300 e sem ST', () => {
    const cfop = determineCfop({
      direction: 'saida',
      operationNature: 'exportacao',
      originCode: '0',
      ufOrigin: 'MG',
      ufEstablishment: 'MG',
      ufDestination: 'EX',
      intendedUse: 'industrialization',
      emitenteRegime: TaxRegime.REAL,
      destinatarioContribuinte: 'nao',
      consumidorFinal: false,
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
    });
    expect(cfop.suggestedCfop).toBe('7101');

    const cst = determineCstCsosn({
      regime: TaxRegime.SIMPLES,
      direction: 'saida',
      operationNature: 'exportacao',
      originCode: '0',
      icmsTreatment: 'nao_tributado',
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
      hasBaseReduction: false,
      isExempt: false,
      isDeferred: false,
      isSuspended: false,
      allowsSimplesCredit: false,
      ufEstablishment: 'MG',
      ufDestination: 'EX',
      intendedUse: 'industrialization',
      destinatarioContribuinte: 'nao',
      consumidorFinal: false,
    });
    expect(cst.systemType).toBe('CSOSN');
    expect(cst.code).toBe('0300');
    expect(cst.ibsCbsReference.cstIbsCbsSuggestion).toBe('410');
  });

  it('21. Emitente no Simples Nacional utiliza CSOSN e suporta origem estrangeira + redução/substituição', () => {
    const cstSimples = determineCstCsosn({
      regime: TaxRegime.SIMPLES,
      direction: 'saida',
      operationNature: 'venda',
      originCode: '2',
      icmsTreatment: 'tributado_integral',
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
      hasBaseReduction: false,
      isExempt: false,
      isDeferred: false,
      isSuspended: false,
      allowsSimplesCredit: true,
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'resale',
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
    });
    expect(cstSimples.systemType).toBe('CSOSN');
    expect(cstSimples.code).toBe('2101');
  });

  it('22. Emitente no Lucro Presumido utiliza CST 3 dígitos (ex: CST 220 com origem 2 + redução BC) sem crédito PIS/COFINS', () => {
    const cst220 = determineCstCsosn({
      regime: TaxRegime.PRESUMIDO,
      direction: 'saida',
      operationNature: 'venda',
      originCode: '2',
      icmsTreatment: 'reducao_base',
      stStatus: 'SEM_ENQUADRAMENTO_IDENTIFICADO',
      hasPreviousStWithheld: false,
      isSubstitutoTributario: false,
      hasBaseReduction: true,
      isExempt: false,
      isDeferred: false,
      isSuspended: false,
      allowsSimplesCredit: false,
      ufEstablishment: 'MG',
      ufDestination: 'MG',
      intendedUse: 'industrialization',
      destinatarioContribuinte: 'sim',
      consumidorFinal: false,
    });
    expect(cst220.systemType).toBe('CST');
    expect(cst220.code).toBe('220');
    expect(cst220.ibsCbsReference.cstIbsCbsSuggestion).toBe('200');
  });

  it('23. Emitente no Lucro Real apura créditos não cumulativos de PIS/COFINS na entrada tributada', () => {
    const sim = calculateTaxSimulation(
      createDefaultSimulationInput({
        regime: TaxRegime.REAL,
        intendedUse: 'resale',
        productValue: 10000,
        icmsEntryRatePercent: 12,
        creditIcmsLegallyAllowed: true,
        creditPisCofinsLegallyAllowed: true,
      })
    );
    expect(sim.creditoIcms).toBe(1200);
    // Lei 14.592/2023: crédito sobre (10.000 − 1.200 de ICMS) × 9,25%
    expect(sim.creditoPisCofins).toBe(814);
    // desembolso 10.000 + IPI 3,25% (325, não recuperável na revenda) − 1.200 − 814
    expect(sim.custoEfetivo).toBe(8311);
  });

  it('24. XML válido extrai itens reais com proveniência XML_ORIGINAL', () => {
    const validKey = makeValidAccessKey();
    const xml = `<nfeProc><NFe><infNFe Id="NFe${validKey}">
      <emit><CNPJ>12345678000195</CNPJ><xNome>Fornecedor Industrial SA</xNome><UF>SP</UF></emit>
      <dest><xNome>Detecta Manutenção Industrial Ltda.</xNome><UF>MG</UF></dest>
      <det nItem="1">
        <prod><cProd>ROL-6205</cProd><xProd>Rolamento Rígido Esferas 6205</xProd><NCM>8482.10.10</NCM><CFOP>6102</CFOP><uCom>UN</uCom><qCom>10</qCom><vProd>1500.00</vProd></prod>
        <imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST><vICMS>180.00</vICMS></ICMS00></ICMS></imposto>
      </det>
    </infNFe></NFe></nfeProc>`;
    const parsed = parseNfeXml(xml);
    expect(parsed.status).toBe('sucesso');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].provenance).toBe('XML_ORIGINAL');
    expect(parsed.items[0].ncm).toBe('8482.10.10');
    expect(parsed.items[0].vProd).toBe(1500);
  });

  it('25. XML inválido retorna erro_validacao sem inventar itens', () => {
    const parsed = parseNfeXml('<nota>conteudo incompleto sem det</nota>');
    expect(parsed.status).toBe('erro_validacao');
    expect(parsed.items).toHaveLength(0);
  });

  it('26. Chave de acesso sem XML valida DV Módulo 11 e retorna sem_acesso_xml sem inventar itens', () => {
    const validKey = makeValidAccessKey();
    const res = analyzeNfeAccessKeyWithoutXml(validKey);
    expect(res.status).toBe('sem_acesso_xml');
    expect(res.keyValidation?.isValidFormat).toBe(true);
    expect(res.keyValidation?.isValidDv).toBe(true);
    expect(res.issuerUf).toBe('MG');
    expect(res.items).toHaveLength(0);
  });

  it('27. Formação de preços (Markup e Margem Líquida alvo)', () => {
    const byMarkup = calculateTaxSimulation(
      createDefaultSimulationInput({
        regime: TaxRegime.REAL,
        productValue: 10000,
        creditIcmsLegallyAllowed: false,
        creditPisCofinsLegallyAllowed: false,
        ipiEntryRatePercent: 0,
        pricingMethod: 'markup',
        markupFactor: 1.5,
        icmsSaleRatePercent: 18,
        pisSaleRatePercent: 1.65,
        cofinsSaleRatePercent: 7.6,
      })
    );
    expect(byMarkup.precoVendaSemIpi).toBe(15000);
    expect(byMarkup.markupEfetivo).toBe(1.5);

    const byMargin = calculateTaxSimulation(
      createDefaultSimulationInput({
        regime: TaxRegime.REAL,
        productValue: 10000,
        creditIcmsLegallyAllowed: false,
        creditPisCofinsLegallyAllowed: false,
        ipiEntryRatePercent: 0,
        pricingMethod: 'margin',
        targetNetMarginPercent: 12.75,
        icmsSaleRatePercent: 18,
        pisSaleRatePercent: 1.65,
        cofinsSaleRatePercent: 7.6,
      })
    );
    // carga de venda = 18% + 9,25% × (1 − 18%) = 25,585% (PIS/COFINS sem ICMS na base, Tema 69)
    // 1 − 0,25585 − 0,1275 = 0,61665 => 10000 / 0,61665 = 16216,65
    expect(byMargin.precoVendaSemIpi).toBeCloseTo(16216.65, 1);
    expect(byMargin.margemLiquidaPercent).toBeCloseTo(12.75, 1);
  });

  it('28. Cálculo de importação direta (VA, II, IPI, PIS/COFINS-Imp, ICMS por dentro)', () => {
    const imp = calculateTaxSimulation(
      createDefaultSimulationInput({
        mode: CalculationMode.IMPORT,
        regime: TaxRegime.REAL,
        intendedUse: 'resale',
        productValue: 8000,
        freight: 1500,
        insurance: 500, // VA = 10000
        iiRatePercent: 14, // 1400
        ipiEntryRatePercent: 5, // (10000+1400)*5% = 570
        pisImportRatePercent: 2.1, // 210
        cofinsImportRatePercent: 9.65, // 965
        siscomexFee: 185,
        customsClearanceExpenses: 670,
        icmsImportRatePercent: 18,
        creditIcmsLegallyAllowed: true,
        creditPisCofinsLegallyAllowed: true,
        creditIpiLegallyAllowed: false,
      })
    );
    expect(imp.valorAduaneiro).toBe(10000);
    expect(imp.ii).toBe(1400);
    expect(imp.ipiEntrada).toBe(570);
    expect(imp.pisEntrada).toBe(210);
    expect(imp.cofinsEntrada).toBe(965);
    expect(imp.icmsImportacao).toBeGreaterThan(3000);
    expect(imp.calculationMemory.length).toBeGreaterThanOrEqual(8);
  });

  it('29. Cálculo de créditos tributários respeita vedações (Simples Nacional e Uso/Consumo)', () => {
    const simples = calculateTaxSimulation(
      createDefaultSimulationInput({
        regime: TaxRegime.SIMPLES,
        intendedUse: 'resale',
        productValue: 10000,
        creditIcmsLegallyAllowed: true,
        creditPisCofinsLegallyAllowed: true,
      })
    );
    expect(simples.totalCreditos).toBe(0);

    const consumption = calculateTaxSimulation(
      createDefaultSimulationInput({
        regime: TaxRegime.REAL,
        intendedUse: 'consumption',
        productValue: 10000,
        creditIcmsLegallyAllowed: true,
        creditPisCofinsLegallyAllowed: true,
      })
    );
    expect(consumption.totalCreditos).toBe(0);
  });

  it('30. Simulações comparativas utilizam o mesmo motor para Simples, Presumido e Real', () => {
    const cmp = runComparativeSimulation(
      createDefaultSimulationInput({
        productValue: 10000,
        icmsEntryRatePercent: 12,
        icmsSaleRatePercent: 18,
        simplesDasRatePercent: 9.5,
        markupFactor: 1.5,
      })
    );
    expect(cmp.simples.regime).toBe(TaxRegime.SIMPLES);
    expect(cmp.presumido.regime).toBe(TaxRegime.PRESUMIDO);
    expect(cmp.real.regime).toBe(TaxRegime.REAL);
    expect(cmp.simples.totalCreditos).toBe(0);
    expect(cmp.presumido.creditoPisCofins).toBe(0);
    expect(cmp.real.creditoPisCofins).toBe(814);
  });
});
