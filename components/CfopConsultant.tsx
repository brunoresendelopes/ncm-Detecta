import React, { useState, useEffect } from 'react';
import { CfopConsultation, NcmData, BRAZIL_STATES, SavedClient } from '../types';
import { searchNcm } from '../services/geminiService';

const CFOP_DESCRIPTIONS: Record<string, string> = {
  // Entrada Normal
  '1102': 'Compra para comercialização (Dentro do Estado)',
  '2102': 'Compra para comercialização (De outro Estado)',
  '3102': 'Compra para comercialização (Do Exterior)',
  // Entrada ST
  '1403': 'Compra para comercialização de mercadoria sujeita a ST (Dentro do Estado)',
  '2403': 'Compra para comercialização de mercadoria sujeita a ST (De outro Estado)',
  // Entrada Uso/Consumo
  '1556': 'Compra de material para uso ou consumo (Dentro do Estado)',
  '2556': 'Compra de material para uso ou consumo (De outro Estado)',
  '1407': 'Compra de mercadoria para uso ou consumo sujeita a ST (Dentro do Estado)',
  '2407': 'Compra de mercadoria para uso ou consumo sujeita a ST (De outro Estado)',
  // Entrada Ativo
  '1551': 'Compra de bem para o ativo imobilizado (Dentro do Estado)',
  '2551': 'Compra de bem para o ativo imobilizado (De outro Estado)',
  '1406': 'Compra de bem para o ativo imobilizado sujeita a ST (Dentro do Estado)',
  '2406': 'Compra de bem para o ativo imobilizado sujeita a ST (De outro Estado)',
  // Entrada Industrialização
  '1101': 'Compra para industrialização (Dentro do Estado)',
  '2101': 'Compra para industrialização (De outro Estado)',
  '1401': 'Compra para industrialização de mercadoria sujeita a ST (Dentro do Estado)',
  '2401': 'Compra para industrialização de mercadoria sujeita a ST (De outro Estado)',
  
  // Saída Produção Normal
  '5101': 'Venda de produção do estabelecimento (Dentro do Estado)',
  '6101': 'Venda de produção do estabelecimento (Para outro Estado)',
  '7101': 'Venda de produção do estabelecimento (Para o Exterior)',
  // Saída Produção ST
  '5401': 'Venda de produção sujeita a ST, como contribuinte substituto (Dentro do Estado)',
  '6401': 'Venda de produção sujeita a ST, como contribuinte substituto (Para outro Estado)',
  
  // Saída Comercialização Normal
  '5102': 'Venda de mercadoria adquirida ou recebida de terceiros (Dentro do Estado)',
  '6102': 'Venda de mercadoria adquirida ou recebida de terceiros (Para outro Estado)',
  '7102': 'Venda de mercadoria de terceiros (Para o Exterior)',
  // Saída Comercialização ST
  '5403': 'Venda de mercadoria adquirida ou recebida de terceiros sujeita a ST, como substituto (Dentro do Estado)',
  '6403': 'Venda de mercadoria adquirida ou recebida de terceiros sujeita a ST, como substituto (Para outro Estado)',
  '5405': 'Venda de mercadoria adquirida de terceiros sujeita a ST, como substituído (Dentro do Estado)',
  '6404': 'Venda de mercadoria sujeita a ST, cujo imposto já tenha sido retido anteriormente (Para outro Estado)',
};

interface CstOption {
  code: string;
  label: string;
  type: 'cst' | 'csosn';
  isSt: boolean;
  stWithheld: boolean;
}

const CST_OPTIONS: CstOption[] = [
  // Regime Normal (CST)
  { code: '00', label: '00 - Tributada integralmente (Normal)', type: 'cst', isSt: false, stWithheld: false },
  { code: '10', label: '10 - Tributada e com cobrança de ICMS por ST (Substituto)', type: 'cst', isSt: true, stWithheld: false },
  { code: '20', label: '20 - Com redução de base de cálculo', type: 'cst', isSt: false, stWithheld: false },
  { code: '30', label: '30 - Isenta/Não tributada com cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  { code: '40', label: '40 - Isenta', type: 'cst', isSt: false, stWithheld: false },
  { code: '41', label: '41 - Não tributada', type: 'cst', isSt: false, stWithheld: false },
  { code: '50', label: '50 - Suspensão', type: 'cst', isSt: false, stWithheld: false },
  { code: '60', label: '60 - ICMS cobrado anteriormente por ST (Substituído)', type: 'cst', isSt: true, stWithheld: true },
  { code: '70', label: '70 - Com redução de base de cálculo e cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  { code: '90', label: '90 - Outros', type: 'cst', isSt: false, stWithheld: false },
  
  // Variations with origins
  { code: '100', label: '100 - Estrangeira - Direta (Tributada integralmente)', type: 'cst', isSt: false, stWithheld: false },
  { code: '110', label: '110 - Estrangeira - Importação direta com cobrança de ICMS por ST (Substituto)', type: 'cst', isSt: true, stWithheld: false },
  { code: '130', label: '130 - Estrangeira - Importação direta, Isenta/Não tributada com cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  { code: '160', label: '160 - Estrangeira - Importação direta, com ICMS cobrado anteriormente por ST (Substituído)', type: 'cst', isSt: true, stWithheld: true },
  { code: '170', label: '170 - Estrangeira - Importação direta, com redução de base e cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  { code: '200', label: '200 - Estrangeira - Adquirida mercado interno (Normal)', type: 'cst', isSt: false, stWithheld: false },
  { code: '210', label: '210 - Estrangeira - Mercado interno com cobrança de ICMS por ST (Substituto)', type: 'cst', isSt: true, stWithheld: false },
  { code: '230', label: '230 - Estrangeira - Mercado interno, Isenta/Não tributada com cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  { code: '260', label: '260 - Estrangeira - Mercado interno com ICMS cobrado por ST (Substituído)', type: 'cst', isSt: true, stWithheld: true },
  { code: '270', label: '270 - Estrangeira - Mercado interno com redução de base e cobrança de ICMS por ST', type: 'cst', isSt: true, stWithheld: false },
  
  // Simples Nacional (CSOSN)
  { code: '101', label: '101 - Simples - Tributada com permissão de crédito', type: 'csosn', isSt: false, stWithheld: false },
  { code: '102', label: '102 - Simples - Tributada sem permissão de crédito', type: 'csosn', isSt: false, stWithheld: false },
  { code: '103', label: '103 - Simples - Isenta de ICMS', type: 'csosn', isSt: false, stWithheld: false },
  { code: '201', label: '201 - Simples - Com permissão de crédito e cobrança de ICMS por ST', type: 'csosn', isSt: true, stWithheld: false },
  { code: '202', label: '202 - Simples - Sem permissão de crédito e cobrança de ICMS por ST', type: 'csosn', isSt: true, stWithheld: false },
  { code: '203', label: '203 - Simples - Isenta/Não tributada com cobrança de ICMS por ST', type: 'csosn', isSt: true, stWithheld: false },
  { code: '300', label: '300 - Simples - Imune', type: 'csosn', isSt: false, stWithheld: false },
  { code: '400', label: '400 - Simples - Não tributada', type: 'csosn', isSt: false, stWithheld: false },
  { code: '500', label: '500 - Simples - ICMS cobrado anteriormente por ST (Substituído)', type: 'csosn', isSt: true, stWithheld: true },
  { code: '900', label: '900 - Simples - Outros', type: 'csosn', isSt: false, stWithheld: false }
];

const getExitCstSuggestion = (
  cstSelected: string,
  regime: 'simples' | 'normal',
  hasSt: boolean,
  isEndCons: boolean,
  isContrib: boolean,
  toState: string,
  userState: string,
  exitCfop: string
): { code: string; label: string; explanation: string } => {
  const cleanCst = cstSelected.replace(/\D/g, '');
  const selectedOption = CST_OPTIONS.find(o => o.code === cstSelected);
  const isCsosn = selectedOption?.type === 'csosn';

  // Determine origin digit
  let originDigit = '0';
  if (cleanCst.length === 3 && !isCsosn) {
    originDigit = cleanCst.substring(0, 1);
  }

  if (regime === 'simples') {
    if (hasSt) {
      const code = '500';
      const codeWithOrigin = originDigit + '500';
      return {
        code: codeWithOrigin,
        label: `CSOSN ${codeWithOrigin} - ICMS cobrado anteriormente por ST (Substituído)`,
        explanation: `Como sua empresa é optante pelo Simples Nacional e a mercadoria possui Substituição Tributária (ICMS-ST já retido anteriormente), a sua revenda é emitida sob o CSOSN ${codeWithOrigin} (ou simplesmente ${code}), sem destaque de ICMS na nota.`
      };
    } else {
      const code = '102';
      const codeWithOrigin = originDigit + '102';
      return {
        code: codeWithOrigin,
        label: `CSOSN ${codeWithOrigin} - Tributada sem permissão de crédito`,
        explanation: `Sua empresa é do Simples Nacional. Para a revenda padrão desta mercadoria sob o regime normal (sem ST), utilize o CSOSN ${codeWithOrigin} (ou simplesmente ${code}).`
      };
    }
  } else {
    // Regime Normal
    if (hasSt) {
      const isExitSubstitute = exitCfop.endsWith('403'); // 5403 ou 6403

      if (isExitSubstitute) {
        const baseCst = '10';
        const fullCst = originDigit === '0' ? '10' : originDigit + baseCst;
        return {
          code: fullCst,
          label: `CST ${fullCst} - Tributada e com cobrança de ICMS por ST (Substituto)`,
          explanation: `Como você está vendendo para fora do Estado para revenda (${toState}) e há incidência de ST na operação, você atuará como SUBSTITUTO TRIBUTÁRIO. Deve emitir com CST ${fullCst} e calcular a retenção do ICMS-ST.`
        };
      } else {
        const baseCst = '60';
        const fullCst = originDigit === '0' ? '60' : originDigit + baseCst;
        return {
          code: fullCst,
          label: `CST ${fullCst} - ICMS cobrado anteriormente por ST (Substituído)`,
          explanation: `Como o ICMS-ST já foi retido anteriormente nas etapas anteriores da cadeia, você atua como o SUBSTITUÍDO. Na sua venda (seja para consumidor final ou interna), não há destaque do imposto. Use o CST ${fullCst}, preservando o dígito de origem ${originDigit} da mercadoria estrangeira.`
        };
      }
    } else {
      // Venda padrão (sem ST)
      const baseCst = '00';
      const fullCst = originDigit === '0' ? '00' : originDigit + baseCst;
      return {
        code: fullCst,
        label: `CST ${fullCst} - Tributada integralmente`,
        explanation: `Sua empresa está sob o Regime Normal. Para esta venda padrão tributada integralmente de mercadoria sem ST, use o CST ${fullCst}.`
      };
    }
  }
};

const CfopConsultant: React.FC = () => {
  const [userState, setUserState] = useState(() => localStorage.getItem('user_state') || 'MG');
  const [userRegime, setUserRegime] = useState<'simples' | 'normal'>(() => {
    return (localStorage.getItem('cfop_user_regime') as 'simples' | 'normal') || 'normal';
  });
  const [originalCfop, setOriginalCfop] = useState('');
  const [originalCst, setOriginalCst] = useState('60'); // Default to 60 for Substituição Tributária
  const [clientCnpj, setClientCnpj] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCnae, setClientCnae] = useState('');
  const [isSearchingCnpj, setIsSearchingCnpj] = useState(false);
  const [cnpjError, setCnpjError] = useState<string | null>(null);
  const [isContributor, setIsContributor] = useState(true);
  const [isEndConsumer, setIsEndConsumer] = useState(true);

  const [savedClients, setSavedClients] = useState<SavedClient[]>([]);
  const [isManualEntry, setIsManualEntry] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editingClientName, setEditingClientName] = useState<string>('');

  const [originState, setOriginState] = useState('SP');
  const [destinationState, setDestinationState] = useState('MG');
  const [ncmQuery, setNcmQuery] = useState('');
  const [isSearchingNcm, setIsSearchingNcm] = useState(false);
  const [intendedUse, setIntendedUse] = useState<'resale' | 'consumption' | 'fixed_asset' | 'industrialization'>('resale');
  
  const [result, setResult] = useState<CfopConsultation | null>(null);
  const [history, setHistory] = useState<CfopConsultation[]>([]);

  useEffect(() => {
    localStorage.setItem('user_state', userState);
  }, [userState]);

  useEffect(() => {
    localStorage.setItem('cfop_user_regime', userRegime);
  }, [userRegime]);

  useEffect(() => {
    const savedHistory = localStorage.getItem('cfop_history_v2');
    if (savedHistory) setHistory(JSON.parse(savedHistory));
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('cfop_saved_clients');
    if (saved) {
      try {
        setSavedClients(JSON.parse(saved));
      } catch (e) {
        console.error('Erro ao carregar clientes salvos', e);
      }
    }
  }, []);

  const handleSaveClient = () => {
    const cleanCnpj = clientCnpj.replace(/\D/g, '');
    if (!cleanCnpj || !clientName) return;

    const newClient: SavedClient = {
      id: Date.now().toString(),
      cnpj: clientCnpj,
      name: clientName.trim(),
      state: destinationState,
      isContributor,
      isEndConsumer,
      cnae: clientCnae || undefined,
      timestamp: Date.now()
    };

    // Filter out existing by CNPJ and add new client at the beginning
    const updated = [newClient, ...savedClients.filter(c => c.cnpj.replace(/\D/g, '') !== cleanCnpj)];
    setSavedClients(updated);
    localStorage.setItem('cfop_saved_clients', JSON.stringify(updated));
  };

  const handleDeleteSavedClient = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = savedClients.filter(c => c.id !== id);
    setSavedClients(updated);
    localStorage.setItem('cfop_saved_clients', JSON.stringify(updated));
    if (editingClientId === id) {
      setEditingClientId(null);
    }
  };

  const handleSelectSavedClient = (client: SavedClient) => {
    setClientCnpj(client.cnpj);
    setClientName(client.name);
    setDestinationState(client.state);
    setIsContributor(client.isContributor);
    setIsEndConsumer(!!client.isEndConsumer);
    setClientCnae(client.cnae || '');
    setIsManualEntry(false);
  };

  const handleSaveEditedName = (id: string) => {
    if (!editingClientName.trim()) return;
    const updated = savedClients.map(c => {
      if (c.id === id) {
        return { ...c, name: editingClientName.trim() };
      }
      return c;
    });
    setSavedClients(updated);
    localStorage.setItem('cfop_saved_clients', JSON.stringify(updated));
    setEditingClientId(null);

    // Se o cliente atualmente selecionado for este CNPJ, atualiza o nome na tela também
    const clientToEdit = savedClients.find(c => c.id === id);
    if (clientToEdit && clientCnpj.replace(/\D/g, '') === clientToEdit.cnpj.replace(/\D/g, '')) {
      setClientName(editingClientName.trim());
    }
  };

  const existingClient = savedClients.find(c => c.cnpj.replace(/\D/g, '') === clientCnpj.replace(/\D/g, ''));
  const isIdenticalToSaved = existingClient 
    ? existingClient.name === clientName.trim() && 
      existingClient.state === destinationState && 
      existingClient.isContributor === isContributor && 
      existingClient.isEndConsumer === isEndConsumer &&
      (existingClient.cnae || '') === (clientCnae || '')
    : false;

  const isAlreadySaved = savedClients.some(c => c.cnpj.replace(/\D/g, '') === clientCnpj.replace(/\D/g, ''));

  const saveToHistory = (consultation: CfopConsultation) => {
    const newHistory = [consultation, ...history.filter(h => h.id !== consultation.id)].slice(0, 5);
    setHistory(newHistory);
    localStorage.setItem('cfop_history_v2', JSON.stringify(newHistory));
  };

  const deleteHistoryItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const newHistory = history.filter(h => h.id !== id);
    setHistory(newHistory);
    localStorage.setItem('cfop_history_v2', JSON.stringify(newHistory));
  };

  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem('cfop_history_v2');
  };

  const detectSt = (ncmData: NcmData[]): { hasSt: boolean; alerts: string[] } => {
    if (ncmData.length === 0) return { hasSt: false, alerts: [] };
    
    const primary = ncmData[0];
    const hasCest = !!primary.cest;
    const statusNote = primary.statusNote?.toLowerCase() || '';
    const description = primary.description.toLowerCase();
    
    const stKeywords = ['substituição tributária', 'st', 'icms-st', 'icms st', 'retido'];
    const hasStKeyword = stKeywords.some(k => statusNote.includes(k) || description.includes(k));
    
    const alerts: string[] = [];
    if (hasCest || hasStKeyword) {
      alerts.push(`Este item possui indícios de Substituição Tributária no NCM (CEST: ${primary.cest || 'Não informado'}).`);
    }
    
    const exemptionKeywords = ['isenção', 'isento', 'redução de base', 'regime especial', 'diferimento'];
    if (exemptionKeywords.some(k => statusNote.includes(k) || description.includes(k))) {
      alerts.push("Possível isenção, redução de base ou regime especial de ICMS detectado no NCM.");
    }

    return { hasSt: hasCest || hasStKeyword, alerts };
  };

  const formatCnpj = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length <= 2) return cleaned;
    if (cleaned.length <= 5) return `${cleaned.slice(0, 2)}.${cleaned.slice(2)}`;
    if (cleaned.length <= 8) return `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5)}`;
    if (cleaned.length <= 12) return `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5, 8)}/${cleaned.slice(8)}`;
    return `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5, 8)}/${cleaned.slice(8, 12)}-${cleaned.slice(12, 14)}`;
  };

  const formatNcm = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length <= 4) return cleaned;
    if (cleaned.length <= 6) return `${cleaned.slice(0, 4)}.${cleaned.slice(4)}`;
    return `${cleaned.slice(0, 4)}.${cleaned.slice(4, 6)}.${cleaned.slice(6, 8)}`;
  };

  const handleCnpjLookup = async () => {
    const cleanCnpj = clientCnpj.replace(/\D/g, '');
    if (cleanCnpj.length !== 14) {
      setCnpjError('O CNPJ deve conter exatamente 14 dígitos.');
      return;
    }

    setIsSearchingCnpj(true);
    setCnpjError(null);
    setClientName('');
    setClientCnae('');

    try {
      const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cleanCnpj}`);
      if (!response.ok) {
        throw new Error('CNPJ não encontrado ou indisponível.');
      }
      const data = await response.json();
      if (data.razao_social) {
        setClientName(data.razao_social);
        if (data.uf && BRAZIL_STATES.includes(data.uf)) {
          setDestinationState(data.uf);
        }
        if (data.cnae_fiscal_descricao) {
          setClientCnae(data.cnae_fiscal_descricao);
          // Auto-deduce ICMS contributor: If CNAE mentions services that do not collect ICMS (like tech, consulting, medical)
          const lowerCnae = data.cnae_fiscal_descricao.toLowerCase();
          const likelyServiceOnly = ['consultoria', 'desenvolvimento', 'tecnologia', 'médico', 'odonto', 'arquitetura', 'engenharia', 'advocacia', 'ensino'].some(k => lowerCnae.includes(k));
          setIsContributor(!likelyServiceOnly);
        } else {
          setIsContributor(true);
        }
      } else {
        throw new Error('Dados incompletos retornados.');
      }
    } catch (err: any) {
      console.error('Erro na consulta de CNPJ:', err);
      setCnpjError('CNPJ inválido ou API pública instável. Você pode configurar o Estado de destino manualmente.');
    } finally {
      setIsSearchingCnpj(false);
    }
  };

  const convertCfop = (
    cfop: string,
    fromState: string,
    toState: string,
    isEntry: boolean,
    cstSelected: string,
    use: 'resale' | 'consumption' | 'fixed_asset' | 'industrialization',
    isContrib: boolean = true,
    isEndCons: boolean = false
  ): string => {
    if (!cfop || cfop.length < 4) return '';
    
    const cleanCst = cstSelected.replace(/\D/g, '');
    const isStWithheld = ['60', '160', '260', '500'].includes(cleanCst);
    const hasSt = isStWithheld || ['10', '30', '70', '110', '130', '170', '201', '202', '203', '210', '230', '270'].includes(cleanCst);

    if (isEntry) {
      let prefix = '1';
      if (fromState === 'EX') prefix = '3';
      else if (fromState !== userState) prefix = '2';
      
      if (use === 'consumption') {
        return hasSt ? prefix + '407' : prefix + '556';
      }
      
      if (use === 'fixed_asset') {
        return hasSt ? prefix + '406' : prefix + '551';
      }

      if (use === 'industrialization') {
        return hasSt ? prefix + '401' : prefix + '101';
      }
      
      // Default: Resale
      return hasSt ? prefix + '403' : prefix + '102';
    } else {
      // Exit
      if (use === 'consumption' || use === 'fixed_asset') return '';
      
      let prefix = '5';
      if (toState === 'EX') prefix = '7';
      else if (toState !== userState) prefix = '6';
      
      if (use === 'industrialization') {
        return hasSt ? prefix + '401' : prefix + '101'; // returns e.g. 5401/6401 or 5101/6101
      }
      
      // Default: Resale
      if (hasSt) {
        // Selling to a non-taxpayer (Não Contribuinte), which is always an end consumer
        if (!isContrib) {
          return toState === userState ? '5405' : '6108'; // Interstate to non-taxpayer is 6108
        }

        // Selling to a taxpayer (Contribuinte) who is an End Consumer (Consumidor Final)
        if (isEndCons) {
          return toState === userState ? '5405' : '6404'; // Interstate to taxpayer end consumer of ST is 6404
        }

        if (isStWithheld) {
          return toState === userState ? '5405' : '6404';
        }
        return toState === userState ? '5403' : '6403';
      }
      
      if (!isContrib && toState !== userState) {
        return '6108'; // Venda para não contribuinte interestadual sem ST
      }
      return prefix + '102'; // returns e.g. 5102/6102
    }
  };

  const getCfopRationale = (
    cfop: string,
    isEntry: boolean,
    cst: string,
    use: 'resale' | 'consumption' | 'fixed_asset' | 'industrialization',
    toState: string,
    userState: string,
    isContrib: boolean = true,
    isEndCons: boolean = false
  ): string => {
    if (!cfop) return '';
    const cleanCst = cst.replace(/\D/g, '');
    const isStWithheld = ['60', '160', '260', '500'].includes(cleanCst);
    const hasSt = isStWithheld || ['10', '30', '70', '110', '130', '170', '201', '202', '203', '210', '230', '270'].includes(cleanCst);

    if (isEntry) {
      if (use === 'consumption') {
        return hasSt
          ? `Sua empresa está adquirindo um item sujeito a ICMS-ST para consumo interno. Como não há crédito fiscal nem revenda, o registro de entrada nos seus livros é feito sob o CFOP de uso/consumo com ST (${cfop}).`
          : `Compra padrão de material para uso ou consumo, sem incidência de Substituição Tributária. Entrada registrada sob o CFOP de uso/consumo normal (${cfop}).`;
      }
      if (use === 'fixed_asset') {
        return hasSt
          ? `Sua empresa está adquirindo um bem para o ativo imobilizado que possui incidência de ICMS-ST. O registro de entrada deve refletir a ST no ativo com o CFOP ${cfop}.`
          : `Compra padrão de bem para o ativo imobilizado, sem incidência de Substituição Tributária. Entrada registrada sob o CFOP de ativo normal (${cfop}).`;
      }
      if (use === 'industrialization') {
        return hasSt
          ? `Insumo sujeito à Substituição Tributária adquirido para processo de industrialização. Mesmo com ST, a classificação correta de entrada industrial é o CFOP ${cfop}.`
          : `Compra padrão de insumos e matérias-primas para processo produtivo (sem ST). Entrada registrada sob o CFOP ${cfop}.`;
      }
      // resale (comercialização)
      return hasSt
        ? `Mercadoria sujeita à Substituição Tributária adquirida para fins de revenda futura. A entrada correta nos seus livros fiscais é o CFOP ${cfop}.`
        : `Mercadoria tributada pelo regime comum de ICMS adquirida para fins de revenda normal. Entrada registrada sob o CFOP ${cfop}.`;
    } else {
      // Saída (Venda)
      if (use === 'industrialization') {
        return hasSt
          ? `Venda de produto fabricado por você que está sujeito à ST. Você atua como o CONTRIBUINTE SUBSTITUTO, responsável por recolher a ST da cadeia subsequente. Use o CFOP ${cfop}.`
          : `Venda de produto de fabricação própria sob o regime normal de tributação (sem ST). Use o CFOP ${cfop}.`;
      }
      
      // resale (comercialização)
      if (hasSt) {
        if (!isContrib) {
          if (toState === userState) {
            return `Venda interna de mercadoria com ST destinada a Não Contribuinte (Consumidor Final). O imposto já foi retido anteriormente nas etapas anteriores. Use o CFOP ${cfop}.`;
          } else {
            return `Venda interestadual destinada a Não Contribuinte (Consumidor Final). Como não há cadeia subsequente e o destinatário não é contribuinte do ICMS, usa-se o CFOP ${cfop}, com o recolhimento do DIFAL conforme a EC 87/15.`;
          }
        }

        if (isEndCons) {
          if (toState === userState) {
            return `Como você adquiriu a mercadoria com ICMS-ST já recolhido anteriormente e está revendendo internamente para um Contribuinte que atuará como Consumidor Final, use o CFOP ${cfop} (Substituído).`;
          } else {
            return `Venda interestadual para Contribuinte do ICMS que utilizará a mercadoria como Consumidor Final (Uso/Consumo ou Ativo). Por ser Consumidor Final, não haverá nova comercialização subsequente, portanto você não atua como substituto tributário (não recolhe ST sob o 6403), faturando como substituído sob o CFOP ${cfop}, podendo incidir o DIFAL-ST conforme acordo entre os Estados.`;
          }
        }

        if (isStWithheld) {
          if (toState === userState) {
            return `Como você adquiriu a mercadoria com ICMS-ST já recolhido anteriormente (CST ${cst}) e está revendendo dentro do seu Estado, você é o SUBSTITUÍDO. A sua venda interna NÃO gera novo débito de ICMS próprio nem de ST. Use o CFOP ${cfop} para faturar.`;
          } else {
            return `Venda interestadual de mercadoria que teve o imposto retido anteriormente. Sendo destinada a revendedor/contribuinte, se houver Convênio/Protocolo com o estado de destino (${toState}), você poderá ter que reter a ST novamente usando CFOP 6403, caso contrário use o CFOP ${cfop}.`;
          }
        } else {
          return `Venda de mercadoria com ST onde você é o responsável pela retenção do imposto (Substituto Tributário) na saída. Use o CFOP ${cfop}.`;
        }
      }
      return `Venda padrão de mercadoria adquirida de terceiros sob o regime normal de tributação (sem ST). Use o CFOP ${cfop}.`;
    }
  };

  const handleConsult = async () => {
    if (!originalCfop || originalCfop.length < 4) return;

    setResult(null);
    let alerts: string[] = [];
    let productDescription = '';

    try {
      if (ncmQuery.trim()) {
        setIsSearchingNcm(true);
        const cleanNcm = ncmQuery.replace(/\D/g, '');
        const ncmData = await searchNcm(cleanNcm);
        const stInfo = detectSt(ncmData);
        alerts = stInfo.alerts;
        if (ncmData.length > 0) {
          productDescription = ncmData[0].description;
        }
      }

      const entry = convertCfop(originalCfop, originState, userState, true, originalCst, intendedUse);
      const exit = convertCfop(originalCfop, userState, destinationState, false, originalCst, intendedUse, isContributor, isEndConsumer);
      const internalExit = convertCfop(originalCfop, userState, userState, false, originalCst, intendedUse, isContributor, isEndConsumer);

      const hasSt = ['10', '30', '60', '70', '110', '130', '160', '170', '210', '230', '260', '270', '201', '202', '203', '500'].includes(originalCst.replace(/\D/g, ''));
      const exitCstInfo = getExitCstSuggestion(originalCst, userRegime, hasSt, isEndConsumer, isContributor, destinationState, userState, exit);

      const newConsultation: CfopConsultation = {
        id: Date.now().toString(),
        productDescription,
        ncm: ncmQuery,
        originalCfop,
        originalCst,
        clientCnpj: clientCnpj || undefined,
        clientName: clientName || undefined,
        originState,
        userState,
        destinationState,
        suggestedEntryCfop: entry,
        suggestedExitCfop: exit,
        suggestedInternalExitCfop: internalExit,
        intendedUse,
        isContributor,
        isEndConsumer,
        userRegime,
        suggestedExitCst: exitCstInfo.code,
        suggestedExitCstLabel: exitCstInfo.label,
        suggestedExitCstExplanation: exitCstInfo.explanation,
        hasSt,
        alerts,
        timestamp: Date.now()
      };

      setResult(newConsultation);
      saveToHistory(newConsultation);
    } catch (error) {
      console.error("Erro na consulta de CFOP:", error);
    } finally {
      setIsSearchingNcm(false);
    }
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const isAtypical = (cfop: string) => {
    const atypicalPrefixes = ['59', '69', '55', '65', '56', '66'];
    return atypicalPrefixes.some(p => cfop.startsWith(p));
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="bg-white rounded-3xl p-8 shadow-sm border border-slate-100">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-black text-slate-900 flex items-center gap-3">
              <i className="fas fa-exchange-alt text-blue-600 animate-pulse"></i> Consultor de CFOP 2.0
            </h2>
            <p className="text-slate-500 text-sm mt-1">Defina CFOPs de entrada e saída com precisão baseada em CST, finalidade de compra e CNPJ do cliente.</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-2 rounded-2xl border border-slate-200">
            <div className="flex items-center gap-1.5 border-r border-slate-200 pr-3 mr-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-2">Meu Estado:</span>
              <select 
                value={userState}
                onChange={(e) => setUserState(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-sm font-bold text-blue-600 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {BRAZIL_STATES.filter(s => s !== 'EX').map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Meu Regime:</span>
              <div className="flex bg-white p-0.5 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setUserRegime('normal')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${userRegime === 'normal' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  Regime Normal
                </button>
                <button
                  type="button"
                  onClick={() => setUserRegime('simples')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${userRegime === 'simples' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  Simples Nacional
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Form Side */}
          <div className="space-y-6">
            
            {/* CNPJ / Client Search Section */}
            <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Cliente / Destinatário (Opcional)</span>
                <div className="flex items-center gap-3">
                  {clientName && !isManualEntry && (
                    <span className="bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-md border border-emerald-100">
                      Localizado
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualEntry(!isManualEntry);
                      if (!isManualEntry) {
                        // clear when turning on manual
                      }
                    }}
                    className="text-[10px] font-black text-blue-600 hover:text-blue-700 hover:underline uppercase tracking-wider cursor-pointer"
                  >
                    {isManualEntry ? 'Usar Busca CNPJ' : 'Cadastro Manual'}
                  </button>
                </div>
              </div>

              {/* Saved Clients List */}
              {savedClients.length > 0 && (
                <div className="bg-white rounded-xl p-3 border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                      <i className="fas fa-star text-amber-500 animate-pulse"></i> Clientes Recorrentes ({savedClients.length})
                    </span>
                    {clientCnpj && (
                      <button
                        type="button"
                        onClick={() => {
                          setClientCnpj('');
                          setClientName('');
                          setClientCnae('');
                          setIsManualEntry(false);
                        }}
                        className="text-[9px] font-bold text-red-500 hover:underline uppercase cursor-pointer"
                      >
                        Limpar Seleção
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {savedClients.map(client => {
                      const isSelected = clientCnpj.replace(/\D/g, '') === client.cnpj.replace(/\D/g, '');
                      const isEditingThis = editingClientId === client.id;
                      return (
                        <div 
                          key={client.id}
                          onClick={() => {
                            if (!isEditingThis) {
                              handleSelectSavedClient(client);
                            }
                          }}
                          className={`flex items-center justify-between p-2 rounded-lg border text-xs transition-all cursor-pointer ${
                            isSelected 
                              ? 'bg-blue-50/50 border-blue-300 text-blue-900 font-bold' 
                              : 'bg-slate-50/50 border-slate-100 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate pr-2 flex-grow">
                            <i className={`fas fa-building ${isSelected ? 'text-blue-600' : 'text-slate-400'} text-[10px] shrink-0`}></i>
                            {isEditingThis ? (
                              <div className="flex items-center gap-1.5 flex-grow">
                                <input
                                  type="text"
                                  value={editingClientName}
                                  onChange={(e) => setEditingClientName(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-bold text-slate-800 w-full focus:ring-1 focus:ring-blue-500 outline-none"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSaveEditedName(client.id);
                                  }}
                                  className="text-emerald-600 hover:text-emerald-700 p-1 cursor-pointer shrink-0"
                                  title="Salvar"
                                >
                                  <i className="fas fa-check text-[11px]"></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingClientId(null);
                                  }}
                                  className="text-red-500 hover:text-red-600 p-1 cursor-pointer shrink-0"
                                  title="Cancelar"
                                >
                                  <i className="fas fa-times text-[11px]"></i>
                                </button>
                              </div>
                            ) : (
                              <div className="truncate">
                                <p className="font-bold truncate leading-tight text-slate-800">{client.name}</p>
                                <p className="text-[10px] text-slate-400 font-mono font-medium">{client.cnpj}</p>
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="bg-slate-100 text-slate-600 text-[10px] px-1.5 py-0.5 rounded font-bold font-mono">
                              {client.state}
                            </span>
                            {!isEditingThis && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingClientId(client.id);
                                  setEditingClientName(client.name);
                                }}
                                className="text-slate-400 hover:text-blue-600 p-1 rounded hover:bg-slate-100 transition-all cursor-pointer"
                                title="Editar nome"
                              >
                                <i className="fas fa-pen text-[9px]"></i>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleDeleteSavedClient(e, client.id)}
                              className="text-slate-300 hover:text-red-500 p-1 rounded hover:bg-slate-100 transition-all cursor-pointer"
                              title="Remover"
                            >
                              <i className="fas fa-trash-alt text-[10px]"></i>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {isManualEntry ? (
                /* Manual Entry Form */
                <div className="space-y-3 bg-white p-4 rounded-xl border border-slate-200">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-2">Cadastrar Cliente Manualmente</p>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">CNPJ do Cliente</label>
                    <input 
                      type="text" 
                      value={clientCnpj}
                      onChange={(e) => setClientCnpj(formatCnpj(e.target.value))}
                      placeholder="00.000.000/0001-00"
                      maxLength={18}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Nome / Razão Social</label>
                    <input 
                      type="text" 
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Ex: Minha Empresa LTDA"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm font-bold"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">UF Destino</label>
                      <select 
                        value={destinationState}
                        onChange={(e) => setDestinationState(e.target.value)}
                        className="w-full px-2 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-xs font-bold cursor-pointer"
                      >
                        {BRAZIL_STATES.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Contribuinte</label>
                      <div className="flex items-center gap-1 mt-2">
                        <input 
                          type="checkbox" 
                          id="contrib_manual" 
                          checked={isContributor}
                          onChange={(e) => setIsContributor(e.target.checked)}
                          className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <label htmlFor="contrib_manual" className="font-bold text-slate-700 cursor-pointer text-[10px] select-none">
                          {isContributor ? 'Sim' : 'Não'}
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Cons. Final</label>
                      <div className="flex items-center gap-1 mt-2">
                        <input 
                          type="checkbox" 
                          id="end_consumer_manual" 
                          checked={isEndConsumer}
                          onChange={(e) => setIsEndConsumer(e.target.checked)}
                          className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <label htmlFor="end_consumer_manual" className="font-bold text-slate-700 cursor-pointer text-[10px] select-none">
                          {isEndConsumer ? 'Sim' : 'Não'}
                        </label>
                      </div>
                    </div>
                  </div>
                  
                  <button
                    type="button"
                    onClick={handleSaveClient}
                    disabled={!clientName || clientCnpj.replace(/\D/g, '').length !== 14 || isIdenticalToSaved}
                    className={`w-full py-2.5 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-sm mt-2 cursor-pointer ${
                      isIdenticalToSaved
                        ? 'bg-slate-300 border-slate-400 text-slate-500 cursor-default opacity-60'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    <i className={`fas ${isIdenticalToSaved ? 'fa-check' : 'fa-save'}`}></i>
                    {isIdenticalToSaved 
                      ? 'Cliente Salvo na Memória' 
                      : existingClient 
                        ? 'Atualizar Cliente na Memória' 
                        : 'Cadastrar na Memória'}
                  </button>
                </div>
              ) : (
                /* Search Lookup Form */
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <div className="relative flex-grow">
                      <input 
                        type="text" 
                        value={clientCnpj}
                        onChange={(e) => setClientCnpj(formatCnpj(e.target.value))}
                        placeholder="CNPJ do Cliente (Ex: 00.000.000/0001-00)"
                        maxLength={18}
                        className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-sm"
                      />
                      <i className="fas fa-building absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm"></i>
                    </div>
                    <button
                      type="button"
                      onClick={handleCnpjLookup}
                      disabled={isSearchingCnpj || clientCnpj.replace(/\D/g, '').length !== 14}
                      className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-3 rounded-xl text-xs font-bold transition-all disabled:opacity-40 shrink-0 flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSearchingCnpj ? <i className="fas fa-sync fa-spin"></i> : <i className="fas fa-search-location"></i>}
                      Buscar
                    </button>
                  </div>

                  {cnpjError && (
                    <p className="text-[10px] text-amber-600 font-medium leading-normal italic">{cnpjError}</p>
                  )}

                  {clientName && (
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs space-y-3">
                      <div>
                        <label className="block text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">Razão Social / Nome do Cliente (Editável)</label>
                        <input
                          type="text"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none font-bold text-slate-800 text-xs"
                          placeholder="Nome da Empresa"
                        />
                      </div>
                      {clientCnae && (
                        <p className="text-slate-500 leading-normal font-medium"><strong className="text-[10px] text-slate-400 uppercase tracking-wider block">Atividade Principal:</strong> {clientCnae}</p>
                      )}
                      <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1.5 border-t border-slate-100">
                        <div>
                          <span className="text-[9px] text-slate-400 font-bold block uppercase tracking-wider">Estado</span>
                          <span className="font-mono font-bold text-blue-600 text-sm">{destinationState}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 font-bold block uppercase tracking-wider">Contribuição ICMS</span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <input 
                              type="checkbox" 
                              id="contrib" 
                              checked={isContributor}
                              onChange={(e) => setIsContributor(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <label htmlFor="contrib" className="font-bold text-slate-700 cursor-pointer text-[10px] select-none">
                              {isContributor ? 'Contribuinte' : 'Não Contribuinte'}
                            </label>
                          </div>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 font-bold block uppercase tracking-wider">Destinatário</span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <input 
                              type="checkbox" 
                              id="end_consumer_lookup" 
                              checked={isEndConsumer}
                              onChange={(e) => setIsEndConsumer(e.target.checked)}
                              className="rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <label htmlFor="end_consumer_lookup" className="font-bold text-slate-700 cursor-pointer text-[10px] select-none">
                              {isEndConsumer ? 'Consumidor Final' : 'Revendedor/Produtor'}
                            </label>
                          </div>
                        </div>
                      </div>

                      {/* Add quick save option for looked up client */}
                      <button
                        type="button"
                        onClick={handleSaveClient}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border flex items-center justify-center gap-1.5 mt-2 cursor-pointer ${
                          isIdenticalToSaved
                            ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-default'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 shadow-sm'
                        }`}
                        disabled={isIdenticalToSaved}
                      >
                        <i className={`fas ${isIdenticalToSaved ? 'fa-check text-emerald-500' : 'fa-save text-emerald-600'}`}></i>
                        {isIdenticalToSaved 
                          ? 'Cliente Salvo na Memória' 
                          : existingClient 
                            ? 'Atualizar nos Clientes Recorrentes' 
                            : 'Salvar nos Clientes Recorrentes'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Invoice Origin Data */}
            <div className="space-y-4">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">Dados da Nota de Origem</span>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">CFOP de Origem</label>
                  <input 
                    type="text" 
                    value={originalCfop}
                    onChange={(e) => setOriginalCfop(e.target.value.replace(/\D/g, '').substring(0, 4))}
                    onKeyDown={(e) => e.key === 'Enter' && handleConsult()}
                    placeholder="Ex: 5102, 6403"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">Estado Emissor</label>
                  <select 
                    value={originState}
                    onChange={(e) => setOriginState(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm cursor-pointer"
                  >
                    {BRAZIL_STATES.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">CST / CSOSN da Nota</label>
                  <select
                    value={originalCst}
                    onChange={(e) => setOriginalCst(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm cursor-pointer"
                  >
                    <optgroup label="Regime Normal (CST)">
                      {CST_OPTIONS.filter(o => o.type === 'cst').map(o => (
                        <option key={o.code} value={o.code}>{o.label}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Simples Nacional (CSOSN)">
                      {CST_OPTIONS.filter(o => o.type === 'csosn').map(o => (
                        <option key={o.code} value={o.code}>{o.label}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">NCM do Produto (Opcional)</label>
                  <input 
                    type="text" 
                    value={ncmQuery}
                    onChange={(e) => setNcmQuery(formatNcm(e.target.value))}
                    onKeyDown={(e) => e.key === 'Enter' && handleConsult()}
                    placeholder="Ex: 8482.10.10"
                    maxLength={10}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Target Settings */}
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Parâmetros de Destino</span>
                {!clientName && (
                  <span className="text-[10px] text-slate-400 italic">Preencha o CNPJ para auto-selecionar</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">Destino da sua Operação</label>
                  <select 
                    value={destinationState}
                    onChange={(e) => setDestinationState(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm cursor-pointer"
                  >
                    {BRAZIL_STATES.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5 ml-1">Finalidade da sua Compra</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'resale', label: 'Revenda', icon: 'fa-shopping-cart' },
                      { id: 'industrialization', label: 'Industrializ.', icon: 'fa-industry' },
                      { id: 'consumption', label: 'Uso/Consumo', icon: 'fa-box-open' },
                      { id: 'fixed_asset', label: 'Imobilizado', icon: 'fa-building' }
                    ].filter(use => use.id === 'resale' || use.id === 'industrialization').map(use => (
                      <button
                        key={use.id}
                        type="button"
                        onClick={() => setIntendedUse(use.id as any)}
                        className={`flex items-center justify-center gap-2 py-3 rounded-xl border transition-all ${intendedUse === use.id ? 'bg-blue-600 border-blue-600 text-white shadow-md' : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'}`}
                      >
                        <i className={`fas ${use.icon} text-xs`}></i>
                        <span className="text-xs font-bold">{use.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <span className="text-[9px] text-slate-400 uppercase font-black ml-1 block">Outros usos (não geram faturamento de saída):</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'consumption', label: 'Material para Uso ou Consumo', icon: 'fa-box-open' },
                    { id: 'fixed_asset', label: 'Ativo Imobilizado', icon: 'fa-building' }
                  ].map(use => (
                    <button
                      key={use.id}
                      type="button"
                      onClick={() => setIntendedUse(use.id as any)}
                      className={`flex items-center justify-center gap-2 py-3 rounded-xl border transition-all ${intendedUse === use.id ? 'bg-indigo-600 border-indigo-600 text-white shadow-md' : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'}`}
                    >
                      <i className={`fas ${use.icon} text-xs`}></i>
                      <span className="text-xs font-bold">{use.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Run Button */}
            <button 
              onClick={handleConsult}
              disabled={isSearchingNcm || originalCfop.length < 4}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg shadow-blue-600/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSearchingNcm ? <i className="fas fa-sync fa-spin"></i> : <i className="fas fa-magic"></i>}
              {isSearchingNcm ? 'Analisando NCM com IA...' : 'Classificar Operações (2.0)'}
            </button>
          </div>

          {/* Results Side */}
          <div className="bg-slate-50 rounded-3xl p-6 border border-slate-200 flex flex-col justify-center min-h-[450px]">
            {result ? (
              <div className="space-y-6 animate-in zoom-in-95 duration-300 w-full">
                
                {/* Header info */}
                <div className="border-b border-slate-200 pb-4">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Operação Analisada</p>
                      <h3 className="text-xl font-black text-slate-900 font-mono">
                        CFOP {result.originalCfop} + CST {result.originalCst}
                      </h3>
                      {result.clientName && (
                        <p className="text-xs text-blue-600 font-bold mt-1 uppercase flex items-center gap-1">
                          <i className="fas fa-user-tie"></i> {result.clientName}
                        </p>
                      )}
                    </div>
                    <span className={`text-[9px] font-black px-3 py-1 rounded-full ${result.hasSt ? 'bg-amber-100 text-amber-800 border border-amber-200' : 'bg-blue-100 text-blue-800 border border-blue-200'}`}>
                      {result.hasSt ? 'COM ICMS-ST' : 'REGIME NORMAL'}
                    </span>
                  </div>
                  {result.productDescription && (
                    <div className="p-3 bg-white border border-slate-200 rounded-xl mt-3 flex gap-2">
                      <i className="fas fa-info-circle text-blue-600 mt-0.5 text-xs"></i>
                      <div>
                        <p className="text-[9px] font-bold uppercase text-slate-400">NCM {result.ncm} localizado:</p>
                        <p className="text-xs text-slate-600 font-medium italic">{result.productDescription}</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Entry Suggestion */}
                <div className="space-y-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative">
                  <div className="flex justify-between items-start">
                    <p className="text-[9px] font-black text-blue-600 uppercase tracking-wider">
                      1. Como escriturar a Entrada (Compra)
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    {/* CFOP Block */}
                    <div className="space-y-1 relative pr-4">
                      <button 
                        onClick={() => copyToClipboard(result.suggestedEntryCfop, 'entry')}
                        className="absolute top-0 right-0 text-slate-300 hover:text-blue-600 transition-colors cursor-pointer"
                        title="Copiar CFOP"
                      >
                        <i className={`fas ${copiedId === 'entry' ? 'fa-check text-emerald-500' : 'fa-copy'}`}></i>
                      </button>
                      <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">CFOP de Entrada</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-mono font-black text-slate-900">
                          {result.suggestedEntryCfop}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 leading-snug">
                        {CFOP_DESCRIPTIONS[result.suggestedEntryCfop] || 'Código de Entrada'}
                      </p>
                    </div>

                    {/* CST Block */}
                    <div className="space-y-1 relative pl-0 md:pl-4 border-t md:border-t-0 md:border-l border-slate-100 pt-4 md:pt-0">
                      <button 
                        onClick={() => copyToClipboard(result.originalCst || '', 'entry_cst')}
                        className="absolute top-0 right-0 text-slate-300 hover:text-blue-600 transition-colors cursor-pointer"
                        title="Copiar CST"
                      >
                        <i className={`fas ${copiedId === 'entry_cst' ? 'fa-check text-emerald-500' : 'fa-copy'}`}></i>
                      </button>
                      <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">CST de Entrada (Nota Origem)</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-mono font-black text-blue-600">
                          {result.originalCst}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 leading-snug">
                        Situação Tributária do fornecedor
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed font-medium mt-2 pt-2 border-t border-slate-100">
                    {getCfopRationale(result.suggestedEntryCfop, true, result.originalCst || '60', result.intendedUse || 'resale', result.destinationState, result.userState, result.isContributor, result.isEndConsumer)}
                  </p>
                </div>

                {/* Exit Suggestion */}
                {result.suggestedExitCfop ? (
                  <div className="space-y-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative">
                    <div className="flex justify-between items-start">
                      <p className="text-[9px] font-black text-emerald-600 uppercase tracking-wider">
                        2. Como faturar a Saída (Venda)
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                      {/* CFOP Block */}
                      <div className="space-y-1 relative pr-4">
                        <button 
                          onClick={() => copyToClipboard(result.suggestedExitCfop, 'exit')}
                          className="absolute top-0 right-0 text-slate-300 hover:text-emerald-600 transition-colors cursor-pointer"
                          title="Copiar CFOP"
                        >
                          <i className={`fas ${copiedId === 'exit' ? 'fa-check text-emerald-500' : 'fa-copy'}`}></i>
                        </button>
                        <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">CFOP de Saída</p>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-mono font-black text-slate-900">
                            {result.suggestedExitCfop}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-500 leading-snug">
                          {CFOP_DESCRIPTIONS[result.suggestedExitCfop] || 'Código de Saída'}
                        </p>
                      </div>

                      {/* CST / CSOSN Block */}
                      {result.suggestedExitCst && (
                        <div className="space-y-1 relative pl-0 md:pl-4 border-t md:border-t-0 md:border-l border-slate-100 pt-4 md:pt-0">
                          <button 
                            onClick={() => copyToClipboard(result.suggestedExitCst!, 'exit_cst')}
                            className="absolute top-0 right-0 text-slate-300 hover:text-emerald-600 transition-colors cursor-pointer"
                            title="Copiar CST"
                          >
                            <i className={`fas ${copiedId === 'exit_cst' ? 'fa-check text-emerald-500' : 'fa-copy'}`}></i>
                          </button>
                          <p className="text-[9px] font-black uppercase text-slate-400 tracking-wider">
                            {result.userRegime === 'simples' ? 'CSOSN de Saída' : 'CST de Saída'}
                          </p>
                          <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-mono font-black text-emerald-600">
                              {result.suggestedExitCst}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-slate-500 leading-snug">
                            {result.suggestedExitCstLabel?.replace(/^\d+\s*-\s*/, '') || 'Código de Situação Tributária'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed font-medium">
                      <p>
                        <strong className="text-slate-800">CFOP: </strong> 
                        {getCfopRationale(result.suggestedExitCfop, false, result.originalCst || '60', result.intendedUse || 'resale', result.destinationState, result.userState, result.isContributor, result.isEndConsumer)}
                      </p>
                      {result.suggestedExitCstExplanation && (
                        <p className="bg-emerald-50/50 p-2.5 rounded-xl border border-emerald-100 text-[11px]">
                          <strong className="text-emerald-800">{result.userRegime === 'simples' ? 'CSOSN' : 'CST'}: </strong> 
                          {result.suggestedExitCstExplanation}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100 flex gap-3 items-center">
                    <i className="fas fa-info-circle text-indigo-500"></i>
                    <p className="text-xs text-indigo-900 font-semibold leading-normal">
                      A finalidade de compra selecionada é {result.intendedUse === 'consumption' ? 'Uso/Consumo' : 'Ativo Imobilizado'}. Portanto, não há uma CFOP de saída (venda) para este item, pois ele permanecerá no seu estabelecimento.
                    </p>
                  </div>
                )}

                {/* Alerts Section */}
                {result.alerts.length > 0 && (
                  <div className="space-y-2">
                    {result.alerts.map((alert, idx) => (
                      <div key={idx} className="p-3 bg-amber-50 rounded-xl border border-amber-100 flex gap-3">
                        <i className="fas fa-exclamation-triangle text-amber-600 mt-0.5 text-xs shrink-0"></i>
                        <p className="text-xs text-amber-800 leading-relaxed font-semibold">{alert}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-400 py-10">
                <i className="fas fa-calculator text-5xl mb-4 opacity-20"></i>
                <p className="text-sm font-black uppercase tracking-wider text-slate-400">Classificação Fiscal</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">Preencha os dados fiscais ao lado e clique em consultar para ver as orientações de faturamento.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Atypical CFOP Warning */}
      {result && isAtypical(result.originalCfop) && (
        <div className="bg-red-50 border border-red-100 rounded-3xl p-6 flex gap-4 items-start animate-in slide-in-from-top-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <i className="fas fa-exclamation-triangle text-red-600"></i>
          </div>
          <div>
            <h4 className="text-red-900 font-bold text-sm">CFOP de Origem Atípico para Faturamento Comercial</h4>
            <p className="text-red-800 text-xs mt-1 leading-relaxed">
              O CFOP informado ({result.originalCfop}) refere-se comumente a remessas, devoluções, transferências ou outras operações acessórias que não constituem uma operação de venda clássica. Verifique com atenção antes de registrar o faturamento.
            </p>
          </div>
        </div>
      )}

      {/* Recent Queries History */}
      {history.length > 0 && (
        <div className="bg-white rounded-3xl p-8 shadow-sm border border-slate-100">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
              <i className="fas fa-history text-slate-400"></i> Consultas Recentes (CFOP 2.0)
            </h3>
            <button onClick={clearHistory} className="text-[10px] font-black text-red-500 uppercase tracking-widest hover:underline cursor-pointer">Limpar Tudo</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {history.map(item => (
              <div 
                key={item.id} 
                onClick={() => {
                  setOriginalCfop(item.originalCfop);
                  if (item.originalCst) setOriginalCst(item.originalCst);
                  if (item.clientCnpj) setClientCnpj(item.clientCnpj);
                  if (item.clientName) setClientName(item.clientName);
                  setOriginState(item.originState);
                  setDestinationState(item.destinationState);
                  setNcmQuery(item.ncm || '');
                  if (item.intendedUse) setIntendedUse(item.intendedUse);
                  if (item.userRegime) setUserRegime(item.userRegime);
                  setResult(item);
                }}
                className="p-4 bg-slate-50 rounded-2xl border border-slate-200 hover:border-blue-500 cursor-pointer transition-all group relative"
              >
                <button 
                  onClick={(e) => deleteHistoryItem(e, item.id)}
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-red-50 border border-red-100 flex items-center justify-center text-red-500 md:bg-white md:border-slate-200 md:text-slate-300 hover:text-red-600 hover:border-red-200 transition-all opacity-100 md:opacity-0 md:group-hover:opacity-100 z-20 cursor-pointer"
                  title="Remover"
                >
                  <i className="fas fa-times text-xs"></i>
                </button>
                <div className="flex justify-between items-start mb-2 pr-6">
                  <span className="text-[10px] font-bold text-slate-400">{new Date(item.timestamp).toLocaleDateString()}</span>
                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${item.hasSt ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                    {item.hasSt ? 'COM ST' : 'NORMAL'}
                  </span>
                </div>
                <p className="text-sm font-black text-slate-800 line-clamp-1 group-hover:text-blue-600 transition-colors pr-6">
                  {item.clientName || item.productDescription || `CFOP ${item.originalCfop}`}
                </p>
                <div className="flex gap-4 mt-3 pt-2 border-t border-slate-200/60">
                  <div>
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Origem</p>
                    <p className="text-xs font-mono font-bold text-slate-900">{item.originalCfop} (CST {item.originalCst})</p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Sugerida</p>
                    <p className="text-xs font-mono font-bold text-emerald-600">{item.suggestedExitCfop || item.suggestedEntryCfop}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default CfopConsultant;
