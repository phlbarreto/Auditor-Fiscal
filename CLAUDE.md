# Auditor Fiscal

Sistema web (Nuxt 3, SPA + SSR) para auditoria/correção de tributação de produtos (ICMS/ST e NCM) a partir de planilhas Excel e XMLs de NF-e, e para cadastro/atualização em lote no ERP **Siafw** (banco Firebird) através de uma API externa.

Idioma do projeto: **português (pt-BR)** — código, mensagens de UI, erros e commits.

## Comandos

```bash
npm run dev              # fluxo completo: verifica .env → sobe Postgres → migrations → seed admin → nuxt dev (:3000)
npm run dev:nuxt         # só o nuxt dev (banco já no ar)
npm run build            # build de produção
npm test                 # vitest run (todos os testes)
npm run test:watch       # vitest em modo watch
npm run test:coverage    # cobertura v8 (reporter "tree")
npx vitest run tests/unit/controllers/models/password.spec.ts   # um arquivo
npm run services:up        # sobe o Postgres local (docker, aguarda ficar saudável)
npm run services:stop      # para o container (mantém os dados)
npm run services:down      # remove o container E APAGA os dados locais
npm run migrations:create -- <nome>   # nova migration (node-pg-migrate)
npm run migrations:up[:homolog|:producao]   # aplica migrations (.env | .env.homolog | .env.producao)
npm run seed:admin[:homolog|:producao]      # cria o administrador (adm_site + fiscal)
npm run ncm:importar[:homolog|:producao] [-- arquivo.json]   # importa a Tabela NCM do Siscomex
npm run st:importar[:homolog|:producao] [-- arquivo.pdf]     # importa o Anexo 1 do RICMS/BA (PDF da SEFAZ; exige a Tabela NCM)
npm run cclasstrib:importar[:homolog|:producao] [-- tabela.xlsx]  # importa a tabela cClassTrib do Portal da NF-e
npm run lc214:importar[:homolog|:producao] [-- lcp214.htm]   # importa os anexos de bens da LC 214 (exige Tabela NCM e cClassTrib)
```

**Não rode `nuxt build` com o `npm run dev` do usuário no ar**: os dois usam a pasta `.nuxt`, e o build quebra o dev em execução.

### Bancos e ambientes
- **Local** (`.env`, padrão do `npm run dev`): [infra/compose.yaml](infra/compose.yaml), container `postgres-auditor`, `postgres:18-alpine3.22`, banco `auditor_local`, porta **5433** (a 5432 é do projeto expedição), usuário/senha `auditor`/`auditor_local`, volume nomeado. O compose fixa `name: auditor-fiscal` para não colidir com o compose do expedição (que também fica em `infra/`).
- **Staging** (`.env.homolog`) e **produção** (`.env.producao`): Neon. Não rode migrations, seeds ou testes contra eles sem pedido explícito.
- Todos os `.env*` são ignorados pelo git; o modelo é o [.env.example](.env.example). Variáveis: `DATABASE_URL` (lida pelo app em [infra/env.ts](infra/env.ts), que lança erro se faltar, e pelo node-pg-migrate) e `SEED_NOME`/`SEED_EMAIL`/`SEED_SENHA` (seed).
- `npm run dev` começa por [infra/verificar-env.js](infra/verificar-env.js): sem `.env`, ou com `DATABASE_URL`/`SEED_NOME`/`SEED_EMAIL`/`SEED_SENHA` vazios ou inválidos, falha listando tudo o que falta **antes** de subir o Docker (não há credenciais padrão). No Ctrl+C o banco **continua de pé** (decisão do usuário; diferente do expedição, que para o container); `services:stop` para.
- Validação e carga dos `.env` dos scripts ficam em [infra/ambiente.js](infra/ambiente.js) (`arquivoDoArgv`, `carregarEnv`, `errosDoAmbiente`, `exigirAmbiente`), usado pelo `verificar-env` e pelo seed.
- [infra/seed-admin.js](infra/seed-admin.js) (JS puro, roda com `node`): no banco local cria ou atualiza o usuário (roda a cada `npm run dev`); fora do localhost só roda se ainda **não existir nenhum** `adm_site` (serve para criar o primeiro administrador de um banco novo). Variáveis do shell têm precedência sobre o arquivo `.env`.

## Stack

- Nuxt 3.21 / Vue 3 / TypeScript, Pinia (setup stores), Vuetify (`vuetify-nuxt-module`, tema escuro `customTheme`) + Tailwind
- `vue3-toastify` exposto como `$toast` via [plugins/toast.ts](plugins/toast.ts)
- PostgreSQL via `pg` (Pool) + `node-pg-migrate` 9 (carrega migrations via jiti, por isso `exports.up` CommonJS funciona com `"type": "module"`; a v8 quebrava); senhas com `bcrypt`; validação com `zod` 4
- Excel: `read-excel-file` / `write-excel-file`; XML: `fast-xml-parser`; PDF: `pdfjs-dist` (só no script do Anexo 1); similaridade textual: `string-similarity`
- Testes: Vitest 4 + `@nuxt/test-utils` 4 + happy-dom + `@vue/test-utils`

## Arquitetura

Estrutura padrão do Nuxt com auto-import (composables, utils, stores, components não precisam de `import`).

### Backend (Nitro, `server/`)
- Rotas por arquivo em [server/api/v1/](server/api/v1/) (padrão do projeto expedição):
  - `POST /login` (pública) · `DELETE /logout` (pública, idempotente) · `GET /user` (usuário da sessão + `features`) · `POST /users` (exige permissão `adm_site`) · `POST /ncm/validar`, `POST /ncm/referencias`, `GET /ncm/:codigo`, `POST /nfe/importar`, `GET /nfe/resumo`, `GET /st/anexo`, `GET /ibs-cbs/tabelas` (permissão `fiscal`)
- [server/middleware/auth.ts](server/middleware/auth.ts): **todo** caminho `/api/*` exige sessão, exceto `ROTAS_PUBLICAS` em [server/utils/auth.ts](server/utils/auth.ts) (método + caminho exato; o caminho é decodificado e comparado em minúsculas, então na dúvida exige sessão). Popula `event.context.auth = { userId, sessionId, features }`. Rota nova pública precisa entrar em `ROTAS_PUBLICAS`.
- [server/utils/http.ts](server/utils/http.ts): `usuarioLogado` (401), `exigirPermissao(event, ...)` (403), `validar(schema, dados)` (zod, 400 com `data.erros`), `comErrosDeNegocio(acao)` (traduz `ValidationError`/`UnauthorizedError`/`NotFoundError` para 400/401/404 com `data.action`; erro desconhecido vira 500 genérico e é logado). Handlers sempre lançam `createError` ou passam por `comErrosDeNegocio`.
- Sessão: cookie httpOnly `session_id` (SameSite=Lax, 12h, [server/utils/sessao.ts](server/utils/sessao.ts)). [models/session.ts](models/session.ts) `findOneValidAndRenew` valida e renova numa só query: expira com 12h de inatividade e grava no banco no máximo 1x/min (`updated_at`); quando renova, o middleware reenvia o cookie.
- Permissões: coluna `users.features` (varchar[]), constantes em `PERMISSOES` ([utils/constants.ts](utils/constants.ts)): `adm_site` (cadastrar usuários) e `fiscal` (ferramentas ICMS/NCM/XML). No servidor são conferidas no banco a cada request. Para conceder: `UPDATE users SET features = array_append(features, '<permissao>') WHERE email = '<email>' AND NOT ('<permissao>' = ANY(features));`
- Arquivos de servidor importam do `h3` explicitamente (não dependem de auto-import) para poderem ser testados num app h3 puro.
- Schemas zod em [server/schemas/](server/schemas/).
- [server/middleware/log.ts](server/middleware/log.ts): loga método + URL de cada request (roda depois do `auth`, por ordem alfabética, então requests barrados com 401 não são logados).
- Camadas fora de `server/` (importadas com `~/`):
  - [models/](models/) — regras de domínio + SQL cru: `user` (email duplicado vira `ValidationError`), `session` (token 96 hex, 12h deslizantes), `authentication`, `password` (bcrypt, 10 salt rounds).
  - [infra/database.ts](infra/database.ts) — `query(sql, params)` sobre um Pool criado no carregamento do módulo (importar o módulo já conecta/lê env).
  - [infra/errors.ts](infra/errors.ts) — erros customizados `ValidationError` (400), `UnauthorizedError` (401), `NotFoundError` (404), `InternalServerError` (500), todos com `action` e `toJSON()`.
  - [infra/migrations/](infra/migrations/) — tabelas `users`, `sessions`, `user_activation_tokens`, `ncm_versoes`, `ncm`, `nfe_notas`, `nfe_itens`, `st_anexo_versoes`, `st_anexo_itens`, `cclasstrib_versoes`, `cclasstrib`, `lc214_versoes` e `lc214_itens` (CommonJS `exports.up`).
  - Tabela NCM: [infra/importar-ncm.js](infra/importar-ncm.js) lê o JSON do Siscomex ([infra/ncm-tabela.js](infra/ncm-tabela.js) monta o caminho completo da hierarquia, porque muitas folhas se chamam só "Outros") e grava uma **versão** (`ncm_versoes`, só uma `ativa`). É idempotente pela vigência + ato; sem argumento, usa o `assets/Tabela_NCM_*.json` mais recente; no `npm run dev` roda com `--opcional`. [models/ncm.ts](models/ncm.ts) guarda em memória os códigos de 8 dígitos vigentes da versão ativa e recarrega quando outra versão é ativada.
  - Anexo 1 do RICMS/BA (ST): a SEFAZ-BA só publica em PDF. [infra/anexo-st.js](infra/anexo-st.js) (JS puro, testado) lê pela **posição** de cada trecho (`pdfjs-dist`), porque item, CEST e NCM ficam centralizados na célula e o texto corrido embaralha as linhas:
    - âncora = número do item; notas, "Redação anterior" e itens entre aspas são âncoras de descarte; nas outras colunas, linhas próximas formam blocos que vão para a âncora mais próxima (bloco que alcança duas âncoras é dividido; linha que continua na página seguinte volta ao item anterior)
    - a numeração só cresce: item repetido/menor é tabela de redação anterior (o item 9 vem duplicado); aspas são removidas em acordos/MVAs, não na descrição (“Starter”)
    - `conferirAnexo`: todo NCM existe na Tabela NCM, numeração sem saltos, item sem NCM só se remeter a outro anexo (1.1 autopeças e porta a porta, Conv. 142/18) — se falhar, nada é gravado
    - `restricaoDoItem`: palavras da descrição do item que não estão no texto oficial do NCM (ex.: "construção" no 3917, "abraçadeiras" no 7326); embalagem/capacidade e "exceto … CEST" não contam. Calculada na importação (precisa da tabela NCM no banco) e gravada em `st_anexo_itens.restricao`
    - [infra/importar-anexo-st.js](infra/importar-anexo-st.js): versão por UF (`st_anexo_versoes`, só uma ativa), idempotente pelo sha256 do PDF; sem argumento usa o `assets/anexo1*.pdf` mais recente; no `npm run dev` roda com `--opcional`. Com o PDF de 2026: 327 itens, 262 com NCM (325 códigos), 32 linhas de redação anterior descartadas, 84 itens sem restrição. [models/st.ts](models/st.ts) guarda os itens da versão ativa em memória
  - Reforma tributária (IBS/CBS):
    - [infra/cclasstrib.js](infra/cclasstrib.js) lê a planilha do Portal da NF-e (aba `cClass <data>`; versão pelo nome do arquivo, ex. v1.71): código, CST, `pRedIBS`/`pRedCBS`, coluna ANEXO (1–16 = anexo da LC 214; números maiores são códigos de artigo), `indNFe`/`indNFCe`. [infra/importar-cclasstrib.js](infra/importar-cclasstrib.js) grava a versão (idempotente pelo sha256)
    - [infra/lc214.js](infra/lc214.js) lê os anexos de **bens** da LC 214 no HTML compilado do Planalto (`assets/lcp214.htm`, windows-1252): remove `<strike>`, ignora anexo revogado (XIV, pela LC 227/2026), respeita `rowspan`. NCM na coluna NCM/SH ou dentro da descrição (anexos I, VII, VIII, XV), com **exceções** ("exceto … 0709.5"). Código citado na lei que não existe na Tabela NCM é aviso (há vários no Anexo IX)
    - restrição: anexos de **finalidade** (IV, V, VI, IX, XII, XIII: dispositivos médicos, acessibilidade, nutrição, insumos agropecuários) sempre restritos; nos demais, `restricaoDoItem` (de [infra/anexo-st.js](infra/anexo-st.js), com palavras extras do texto da lei). Com o texto atual: 327 itens, 35 cobrem o NCM inteiro
    - [infra/importar-lc214.js](infra/importar-lc214.js) confere que cada anexo tem um único cClassTrib de venda (NF-e e NFC-e) na tabela ativa — ex.: Anexo IV → 200030 (o 200005 é só para órgão público). [models/ibscbs.ts](models/ibscbs.ts) guarda as duas tabelas ativas em memória
  - `assets/` guarda arquivos de trabalho **não versionados** (planilhas de clientes, tabela do Siscomex, PDF do Anexo 1, planilha cClassTrib, HTML da LC 214).
- [interface/](interface/) — tipos TS compartilhados (user, produto, anexo, recurso).

### Frontend
- Páginas ([pages/](pages/)):
  - `/` — home pública com login embutido ([components/LoginForm.vue](components/LoginForm.vue)): deslogado vê a apresentação e o formulário (com aviso se `?sessao=expirada`); logado vê as ferramentas (as fiscais só com a permissão `fiscal`). `/login` só redireciona para `/` mantendo a query.
  - `/classificar-ibs-cbs` (permissão `fiscal`) — confere `PRO_ST_IBS_CBS`/`PRO_CLAS_IBS_CBS` com os anexos da LC 214 (`GET /ibs-cbs/tabelas`; classificação no navegador, [utils/ibscbs.ts](utils/ibscbs.ts) `classificarIbsCbs`):
    - a planilha do Siafw vem com os zeros apagados pelo Excel (0 → "000", 1 → "000001"); `PRO_SAI_REF_*_RED` e `PRO_REF` são opcionais; os campos `_RED` guardam o **percentual cheio** de redução (60 ou 100). As alíquotas de referência (%IBS UF, %CBS) não são alteradas
    - NCM em item sem restrição → cClassTrib do anexo (diverge, aceite em lote); só em itens com restrição → **revisar** (sem proposta: aplicar uma redução ou manter); fora dos anexos → 000001; cClassTrib de operação sem anexo (ex. 410xxx) → revisar
    - referência do fornecedor: cClassTrib da NF-e de entrada (via `/ncm/referencias`, confiança média ou alta), só como evidência
    - relatório (Resumo, Produtos, Revisão, Para o Siafw com `PRO_COD`, CST e cClassTrib em texto e as 3 reduções de saída) via `montarRelatorioIbsCbs`
    - cliente real (Simples híbrido, piscinas): 159 de 225 conferem em 000001; 66 em revisão (cloro × "água sanitária", algicidas e barrilha × insumos agropecuários, bicarbonato × nutrição enteral, kits de teste × reagentes de diagnóstico)
  - `/corrigir-icms` (permissão `fiscal`) — confere a tributação da planilha do Siafw com o **Anexo 1 do RICMS/BA** (`GET /st/anexo`; comparação no navegador, [utils/st.ts](utils/st.ts)):
    - colunas pelo cabeçalho: `PRO_COD`, `PRO_NOME`, `PRO_CF` + `PRO_CSO` (Simples, `CFOP_CODSN` opcional) ou `PRO_ST2` (normal, `PRO_ICMS` opcional); o regime é escolhido na tela. O NCM passa por `/ncm/validar` (zero perdido, descrição oficial)
    - `PRO_ST2` = origem + CST num número (0 = "000", 10 = "010", 560 = origem 5 + CST 60): compara os 2 últimos dígitos e preserva a origem
    - só a dimensão ST (`REGRAS_ICMS`): NCM no anexo (prefixo de 4–8 dígitos) pede CSOSN 201/202/203/500 ou CST 10/30/60/70; fora, o contrário. Esperado: 500 / 102, CST 60 / 00; CFOP 5.102↔5.405 e 6.102↔6.404 (CFOP vazio fica vazio); `PRO_ICMS` 0 na ST e 20,5 fora. CST 20/40 fora da ST confere
    - divergência **restrita** quando todos os itens do anexo que casaram têm restrição: decisão manual (Aceitar/Manter); as sem restrição podem ser aceitas em lote (inclui NCM fora do anexo com ST)
    - relatório com 4 abas via `montarRelatorioIcms`: Resumo (redação, modificações, totais, fora da comparação), Produtos, Divergências (descrição oficial do NCM, item/CEST e descrição do anexo, restrição) e Para o Siafw (só as aceitas: `PRO_COD` + `PRO_CSO`/`CFOP_CODSN` ou `PRO_ST2`/`PRO_ICMS`)
  - `/validar-ncm` (permissão `fiscal`) — confere a planilha do Siafw (`PRO_COD`, `PRO_NOME`, `PRO_CF` pelo cabeçalho; `PRO_REF` opcional) contra a **Tabela NCM oficial** e contra o **NCM dos fornecedores**:
    - situações: válido / corrigido automaticamente / corrigido manualmente / corrigido pelo fornecedor / pendente; regras em [utils/ncm.ts](utils/ncm.ts) (`classificarNcm`)
    - corrige sozinho só erro de digitação com **uma única** opção na mesma posição de 4 dígitos (zero à esquerda perdido, dígitos a mais, um faltando, um trocado); com mais de uma, lista candidatos para o usuário escolher (o código digitado é conferido em `GET /api/v1/ncm/:codigo`)
    - **não sugere classificação pelo texto legal** (nome comercial × texto do NCM acertou ~3%); a classificação é conferida pelos **fornecedores**: `POST /ncm/referencias` casa cada produto com `nfe_itens` ([utils/fornecedores.ts](utils/fornecedores.ts) `montarIndice`/`buscarReferencia`):
      - `PRO_REF` = código no fornecedor (≥4 caracteres) ou descrição por palavras com peso IDF (sem medidas/embalagem; pares de palavras com peso 0,3); a **marca** (nome do fornecedor + palavras exclusivas dos itens dele) restringe a busca ao fornecedor dela, porque marcas diferentes geravam divergências falsas
      - confiança alta/média/baixa (`LIMIARES`, calibrados com 449 produtos × 37 notas reais); sem marca no máximo média; empate entre NCMs rebaixa
      - divergência compara com o NCM do cliente (`ncmCliente`), não com o final; o usuário aceita (vira `corrigido_fornecedor`) ou mantém, nunca automático; lote só para alta confiança e NCM do fornecedor vigente
    - relatório Excel com 4 abas via `montarRelatorio`: Resumo (vigência, ato, base de fornecedores, totais de divergência), Produtos (com NCM e descrição oficial do fornecedor), **Divergências com fornecedores** (descrição oficial do NCM do cliente e do fornecedor lado a lado, nota de origem, confiança, decisão) e Para o Siafw (`PRO_COD` numérico, `PRO_CF` em texto)
  - `/corrigir-ncm` (antigo) — sugere NCM por similaridade de descrição contra uma base enviada pelo usuário (`corrigirProduto`, limiares 0.4/0.45)
  - `/importar-xml` (permissão `fiscal`) — monta a **base de produtos de fornecedores** a partir dos XMLs de NF-e de entrada (referência de NCM para auditar o cadastro do cliente):
    - leitura no navegador por [utils/nfe.ts](utils/nfe.ts) `lerNfe` (função pura, reaproveitável no servidor): **tudo como texto** (número apagaria o zero à esquerda do NCM/EAN/código); só NF-e modelo 55 autorizada (cStat 100/150), produção; eventos, NFC-e, XML sem protocolo são ignorados com motivo
    - CNPJ do cliente = destinatário mais frequente (`listarDestinatarios`, trocável na tela); `separarDoCliente` descarta notas emitidas pelo próprio cliente (o NCM delas vem do cadastro auditado) e as de outro destinatário; sem entidade `empresas` (o `destinatario_documento` fica gravado)
    - lê também o grupo `IBSCBS` de cada item (CST e cClassTrib, obrigatórios no regime normal desde 08/2026)
    - marca itens com NCM fora da Tabela NCM vigente (via `/ncm/validar`); salva em blocos de 100 em `POST /nfe/importar` ([models/nfe.ts](models/nfe.ts): um único SQL com CTE, `ON CONFLICT (chave) DO NOTHING`, itens só das notas novas — idempotente; reenviar uma nota já gravada completa o CST/cClassTrib dos itens que estavam sem, e a resposta traz `atualizados`); o XML inteiro não é guardado; Excel dos itens via `montarPlanilhaItens`
  - `/siafw/cadastrar`, `/siafw/atualizar` — importa Excel (1ª linha = nomes de colunas do Firebird) e grava no Siafw pela API Firebird (contrato 3.0):
    - a tabela vem de `GET /recursos` ([components/SeletorRecursoFdb.vue](components/SeletorRecursoFdb.vue)) e as colunas aceitas de `GET /recursos/:recurso`, que vai para o `contrato` da store; o cabeçalho da planilha é conferido contra ele ao carregar
    - cadastro com 3 modos ([components/CadastrarFdb.vue](components/CadastrarFdb.vue)): só novos (`POST`), novos e existentes (`PUT`) ou substituir todos (`POST …/substituir`, que apaga a tabela; a API faz backup e guarda as linhas apagadas na auditoria). A atualização usa `PATCH`
    - `useApiFDB().processar(modo)`: simula em `/validar`. Com erros → [components/Dialog/OcorrenciasFdb.vue](components/Dialog/OcorrenciasFdb.vue) com a tabela por linha e coluna, sem gravar. Só avisos → o mesmo diálogo com "Gravar mesmo assim" (`confirmarGravacao`). Substituir → **sempre** confirma ("Apagar e substituir", com quantos serão apagados). Sem nada → grava a planilha inteira numa requisição (uma transação na API). O e-mail do usuário logado vai em `usuario`, para o registro de auditoria da API
- Auth no cliente: [middleware/auth.global.ts](middleware/auth.global.ts). **Toda página é privada**, exceto as com `definePageMeta({ publica: true })`; `permissao: ["fiscal"]` exige a permissão (tipos em [types/page-meta.d.ts](types/page-meta.d.ts); use string literal no `definePageMeta`). As regras ficam em funções puras em [utils/navegacao.ts](utils/navegacao.ts) (`decidirNavegacao`, `redirectSeguro` contra open redirect, `precisaRevalidar`):
  - deslogado → `/?redirect=<destino>`; sessão que caiu → também `&sessao=expirada`; sem permissão → `/`
  - só 401 desloga; API fora do ar com usuário carregado segue (toast), sem usuário → erro 503
  - revalida na navegação se a última validação tem mais de 5 min; `useUser` usa `useRequestFetch()` para repassar o cookie no SSR
  - [plugins/manter-sessao.client.ts](plugins/manter-sessao.client.ts): "manter conectado", revalida a cada 10 min com a aba visível (as ferramentas Excel/XML não chamam a API)
- Stores: [stores/MainStore.ts](stores/MainStore.ts) (loading, estado do Excel/payload Siafw, `recursos`/`recursoSelecionado`/`contrato` vindos da API Firebird, `ocorrencias` do diálogo) e [stores/UserStore.ts](stores/UserStore.ts).
- Composables: `useApiFDB` (status, recursos, contrato, simulação e gravação na API Firebird), `useRecurso` (cabeçalho da planilha × contrato), `useLogin`, `useUser`, `useCurrentTime`.

### Dependência externa: API Firebird
Serviço separado (repositório `api-fdb`), chamado pelo navegador em `http://localhost:2610`: `/status`, `/recursos`, `/recursos/:recurso`, `/recursos/:recurso/validar`, `POST`/`PATCH`/`PUT /recursos/:recurso` e `POST /recursos/:recurso/substituir`. Tipos do contrato em [interface/recurso.ts](interface/recurso.ts). O front exige que `/status` retorne `version === apiFdbCurrentVersion` ([utils/constants.ts](utils/constants.ts)); ao mudar a versão do contrato, atualize essa constante junto com a `VERSAO_CONTRATO` da API (e a `version` do package.json acompanha).
- Testes: a URL é externa ao Nuxt, então `registerEndpoint` não a intercepta. Use `vi.stubGlobal("$fetch", vi.fn())` (exemplo em [tests/unit/composables/useApiFDB.spec.ts](tests/unit/composables/useApiFDB.spec.ts)). O `v-dialog` precisa de `visualViewport`, que o happy-dom não tem: troque-o por um stub (`VDialog: { template: "<div><slot /></div>" }`).

## Testes

- Config: [vitest.config.ts](vitest.config.ts) usa `defineVitestConfig`, ambiente padrão `nuxt` (happy-dom), `globals: true` (sem importar `describe/test/expect/vi`; tipos via `vitest/globals` no [tsconfig.json](tsconfig.json)). `.nuxtrc` habilita `setups.@nuxt/test-utils`.
- Testes puros de servidor/modelo devem declarar `// @vitest-environment node` no topo (ex.: bcrypt nativo).
- Layout: `tests/unit/{models,server,utils,pages,infra}` e `tests/integration/api/...`, arquivos `*.spec.ts`, descrições em português.
- Componentes/páginas: `mountSuspended` de `@nuxt/test-utils/runtime` no ambiente nuxt padrão (Vuetify e Pinia funcionam); prepare o estado com `useUserStore()` e use a opção `route` para query string.
- Models: mockar `~/infra/database` (`vi.mock("~/infra/database", () => ({ query: vi.fn() }))`), porque importar o módulo real cria o Pool e exige `DATABASE_URL`.
- Rotas: [tests/unit/server/rotas.spec.ts](tests/unit/server/rotas.spec.ts) monta um app h3 (`createApp` + middleware + `createRouter`) e chama via `toWebHandler(app)(new Request(...))`, com os models mockados. O h3 puro não serializa `message` no corpo do erro (o Nitro serializa); confira `status`/`data`.
- Mock de módulo: `vi.mock("bcrypt", { spy: true })` + `vi.mocked(fn).mockRejectedValueOnce(...)`. Coloque `vi.mock` no topo do arquivo (é hoisted; dentro de `test` gera warning e virará erro).
- Testes de integração da API dependem de servidor + PostgreSQL rodando (ainda não há setup/orquestração para isso).

## Convenções

- Conventional Commits em português (`feat:`, `fix:`, `chore:`, `style:`, `refactor:`), PRs a partir de branches de feature para `main`.
- Formatação: Prettier (aspas duplas, ponto e vírgula, trailing comma) + `.editorconfig` (2 espaços).
- Respostas de erro da API seguem o formato `{ name, message, action, status_code }` de `infra/errors.ts`.
