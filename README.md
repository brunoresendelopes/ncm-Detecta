# NCM Inteligente — Detecta Manutenção Industrial

Consulta e conferência fiscal de NCM com a **tabela NCM vigente completa** (≈10,5 mil códigos de 8 dígitos),
TIPI (IPI), TEC (Imposto de Importação), tratamentos diferenciados de PIS/COFINS (tabelas SPED) e CEST
(Convênio ICMS 142/2018). Funciona sem internet e sem IA; a IA é opcional.

## Ferramentas

| Módulo | O que faz |
|---|---|
| **NCM › Pesquisar** | Por código (`8454.90.90`, `84549090`, `8454`) ou descrição (`bucha de bronze`), com sinônimos de chão de fábrica e tolerância a erro de digitação. Resultados agrupados por posição. |
| **NCM › Ficha** | Hierarquia oficial, IPI (com Ex), II (BK/BIT), PIS/COFINS diferenciado, CEST, pontos de atenção e códigos vizinhos. Copiar com/sem pontos. |
| **NCM › Navegar na tabela** | Árvore Seção → Capítulo → Posição → Subposição → Item → Subitem. |
| **NCM › Validar lista** | Cole o cadastro de produtos (qualquer formato); aponta NCM inexistente, sugere os válidos e exporta CSV. |
| **NCM › Conferir NF-e** | Lê XMLs: NCM inexistente, IPI destacado diferente da TIPI e CEST incompatível. Exporta CSV. |
| **NCM › Sugestão por IA** | Só aparece com `GEMINI_API_KEY`. Códigos inexistentes devolvidos pela IA são descartados. |
| **CFOP, CST & ST** | Sugestão de CFOP, CST/CSOSN e análise de ICMS-ST. |
| **Simulador Tributário** | Custo, créditos e formação de preço (nacional e importação), comparativo entre regimes. |
| **Favoritos & Config.** | Favoritos com observação, histórico, clientes, parâmetros, backup e **atualização da base fiscal**. |

## Como rodar

Requer Node.js 20.12 ou mais novo.

```bash
npm install
npm run dev          # desenvolvimento: http://localhost:3000
# ou produção:
npm run build
npm start
```

IA opcional: copie `.env.example` para `.env` e preencha `GEMINI_API_KEY`.

## Atualizar a base fiscal

A base vem pronta em `fiscal-data/fiscal-dataset.json`. Para atualizar (recomendado mensalmente ou após
nova Resolução Gecex / alteração da TIPI):

- pelo app: **Favoritos & Config. › Base fiscal & Fontes › Atualizar base agora**, ou
- pelo terminal: `npm run update-data`

O script tenta baixar a NCM direto do Portal Único Siscomex; TIPI, TEC, tabelas SPED de PIS/COFINS e CEST
vêm de espelhos públicos gerados a partir dos arquivos oficiais
([davezant/imposto-produtos-brasil](https://github.com/davezant/imposto-produtos-brasil), domínio público;
[OCA/l10n-brazil](https://github.com/OCA/l10n-brazil), CEST).

## Testes

```bash
npm test       # 34 cenários (busca NCM, CEST, CFOP, CST, ST, NF-e, simulador)
npm run lint   # checagem de tipos
```

## Limitações

- ICMS: alíquotas internas, reduções de base (ex.: Convênio 52/91) e benefícios estaduais não estão na base — o
  app indica o que conferir no RICMS.
- PIS/COFINS: só regras em que a tabela SPED indica NCM. Ausência não garante tributação padrão.
- CEST: o NCM constar do anexo não basta; a descrição do item e a internalização pela UF também precisam bater.
- A classificação fiscal final é responsabilidade do contribuinte.
