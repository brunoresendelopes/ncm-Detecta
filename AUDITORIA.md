# Auditoria — NCM Inteligente (03/12/2026)

## Causa do problema relatado (8454.90.90 não localizado)

A "base oficial estruturada" do app tinha **27 NCMs digitados à mão** (`src/data/ncmCatalog.ts`). Qualquer outro
código — como 8454.90.90 — dependia da IA (Gemini). Se a IA falhasse ou não fosse configurada, a busca retornava
erro. A tabela NCM vigente tem 10.516 códigos de 8 dígitos.

## Erros encontrados nos dados antigos (conferidos contra TIPI/TEC/NCM vigentes)

| Item | App antigo | Correto (base vigente) |
|---|---|---|
| 8517.12.31 | listado como código | não existe na NCM |
| 7306.30.00 | código "vigente" | desdobrado em 7306.30.10 / 7306.30.90 (Res. Gecex 812/2025, vigência 01/02/2026) |
| IPI rolamentos 8482.10.10 / 8482.20.10 | 6,5% | 7,8% |
| IPI 8483.40.10, 8483.40.90, 8483.10.90, 8483.60.90 | 3,25% | 0% |
| IPI 8481.80.95, 8481.20.90, 7308.90.10 | 3,25% | 0% |
| IPI 8546.90.00 | 0% | 9,75% |
| IPI 8487.90.00 | 3,25% | 6,5% |
| IPI 4016.91.00 / 4016.93.00 | 9,75% | 6,5% / 5,2% |
| II rolamentos | 14% | 16% |
| CEST rolamentos | 01.076.00 | 01.049.00 |
| CEST acessórios para tubos (73.07) | 10.056.00 | 10.046.00 |

## Outros problemas corrigidos

- **Segurança:** em produção sem build, o servidor servia a pasta do projeto inteira como estática
  (`express.static(process.cwd())`) — expunha `data/detecta_workspace.json` e `.env.local`. O servidor compilado
  também ficava dentro da pasta pública `dist/`. Agora: só `dist/` é servido, e o servidor fica em `server-dist/`.
- `.env.local` citado no README nunca era lido pelo servidor (a chave só funcionava dentro do AI Studio).
  Agora `.env`/`.env.local` são carregados.
- Nome de modelo `gemini-4-hydrogen` fixo no código; não consigo confirmar que exista. Agora é configurável
  (`GEMINI_MODEL`, padrão `gemini-2.5-flash`).
- "Verificar vigência" dos favoritos perguntava à IA. Agora confere direto na tabela carregada.
- Simulador:
  - PIS/COFINS na venda calculados sobre o preço cheio. Agora é sobre preço − ICMS (STF, Tema 69).
  - Crédito de PIS/COFINS na compra incluía o ICMS destacado. Agora o ICMS fica fora da base (Lei 14.592/2023).
  - AFRMM ficava fora da base do ICMS-Importação. Agora entra na base.
  - IPI do fornecedor era ignorado por padrão. Agora entra no custo, exceto quando gera crédito.
- CFOP: retorno de industrialização e de conserto não orientavam a cobrança (5124/6124; peças em
  5101/5102 + serviço com ISS, item 14.01 da LC 116).
- `vitest` estava em `dependencies` (ia para produção). Movido para `devDependencies`.

## Removido (não agregava)

- Formulário de "Classificação Industrial Guiada" com 15 campos, que só repassava os dados à IA.
- Rotas `/api/search`, `/api/classify` e `/api/legislative-updates`, que dependiam da IA.
- Alertas normativos estáticos (datados e sem manutenção).
- Decodificação isolada de chave de acesso na tela do NCM (sem o XML, a chave não traz os itens).
- Pasta `migrated_prompt_history/` (histórico do AI Studio, não usada pelo app — o original continua no zip enviado).

## Adicionado

- Base fiscal completa e atualizável (`npm run update-data` ou botão no app).
- Busca por hierarquia: "Outras" herda o texto dos níveis acima. Inclui sinônimos industriais,
  tolerância a erro de digitação e peso maior para termos raros.
- Código inexistente → mostra os desdobramentos válidos do nível mais próximo.
- Navegação em árvore, validação de lista (CSV), conferência de NF-e por XML (NCM / IPI / CEST, CSV).
- Ficha com IPI e Ex, II e BK/BIT, PIS/COFINS diferenciado, CEST, notas de classificação e códigos vizinhos.
- Favoritos com observação, conferidos automaticamente.

## Limitações que continuam

- ICMS por produto (reduções de base, como o Conv. 52/91, e benefícios de MG) não está na base. Não encontrei uma
  fonte estruturada confiável do Anexo I/II do Conv. 52/91 — a que achei tinha códigos duplicados e inexistentes.
- TIPI, TEC, SPED e CEST vêm de espelhos públicos dos arquivos oficiais (o ambiente onde trabalhei não acessa
  sites gov.br). No seu computador, a atualização tenta a NCM direto do Siscomex.
- O motor de CFOP/CST e o simulador foram revisados nos pontos acima, não reescritos.
