# SupportDesk Lite

Aplicação **full-stack** de gerenciamento de chamados técnicos (*helpdesk*), desenvolvida como **projeto independente de portfólio** para demonstrar integração entre frontend React + TypeScript, API REST em Express, autenticação com Google via Firebase Authentication, verificação server-side com Firebase Admin SDK, persistência relacional em PostgreSQL (Neon), controle de acesso baseado em papéis (RBAC), hardening HTTP e preparação para execução em produção.

> **Aviso de escopo:** Este é um **projeto independente de portfólio** e demonstração técnica — **não** é um produto comercial, implantação para cliente pago, sistema com clientes reais ou aplicação homologada para dados sensíveis de produção.
>
> A aplicação também oferece uma **Live Demo** interativa (*Explore Live Demo* na tela de login) para avaliação sem conta Google; essa demonstração roda **exclusivamente em memória no navegador**, com dados fictícios e papéis simulados, completamente separada da autenticação real, da API Express e do banco PostgreSQL.

---

## 1. Visão Geral

O **SupportDesk Lite** possui dois modos claramente distintos na entrada da aplicação (`src/main.tsx`):

1. **Modo autenticado (persistente no servidor):**
   - O usuário autentica com Google via Firebase Authentication no navegador (`signInWithPopup`) e envia um `Bearer <ID Token>` em todas as requisições protegidas.
   - O servidor Express valida criptograficamente o ID Token no backend (Firebase Admin SDK), sincroniza o perfil na tabela `users` do PostgreSQL (Neon) e resolve o papel confiável (`admin`, `agent` ou `requester`) exclusivamente no banco de dados.
   - Todas as regras de permissão, isolamento de propriedade por solicitante e proteção de campos sensíveis são impostas no servidor e refletidas na interface React.
2. **Modo Live Demo (sandbox frontend-only em memória):**
   - Permite testar os papéis simulados (`Admin`, `Agent` e `Requester`) sem login Google, sem Firebase Authentication, sem chamadas às rotas `/api/*` e sem conexão ao Neon.

---

## 2. Tecnologias Utilizadas

As versões abaixo correspondem diretamente às dependências declaradas em `package.json`:

### Frontend
- **React** (`^19.0.1`) e **React DOM** (`^19.0.1`)
- **TypeScript** (`^7.0.2`)
- **Vite** (`^8.3.0`) e **@vitejs/plugin-react** (`^6.1.1`)
- **Tailwind CSS** (`^4.3.3`) via `@tailwindcss/vite` (`^4.3.3`) e `autoprefixer` (`^10.4.21`)
- **Lucide React** (`^0.546.0`) para iconografia e **Motion** (`^12.23.24`) para animações

### Backend e Build de Produção
- **Node.js** com **Express** (`^4.21.2`)
- **tsx** (`^4.21.0`) para execução TypeScript em desenvolvimento e testes
- **esbuild** (`^0.25.0`) para compilar `server.ts` (`build/server.js`) e `server/migrateCli.ts` (`build/migrate.js`)
- **dotenv** (`^17.2.3`) para carregamento opcional de variáveis locais via `.env`

### Autenticação e Banco de Dados
- **Firebase Web SDK** (`firebase` `^13.4.0`) — Google Sign-In no cliente
- **Firebase Admin SDK** (`firebase-admin` `^14.5.1`) — verificação de ID Tokens no servidor
- **PostgreSQL (Neon)** via driver **pg** (`^8.23.1`) e `@types/pg` (`^8.23.1`), com migrations SQL versionadas em `server/migrations/`

### Segurança HTTP e Testes
- **Helmet** (`^8.3.0`) — cabeçalhos de segurança HTTP
- **express-rate-limit** (`^8.7.5`) — limitação de requisições por grupo de rotas da API
- **Testes automatizados:** runner nativo do Node.js (`node:test` + `node:assert/strict`) executado com `npx tsx --test` e validação de renderização SSR com `react-dom/server`

*(Nota: `package.json` ainda mantém `@google/genai` `^2.4.0` como dependência ociosa não utilizada pela aplicação.)*

---

## 3. Arquitetura

### Estrutura Geral (Frontend, Backend, Autenticação e Banco)

- **Frontend (`src/`):** SPA em React 19 + Vite. O componente `AuthenticatedEntryGate` (`src/main.tsx`) decide entre o workspace autenticado real (`App.tsx`), o fluxo de seleção/sandbox da Live Demo (`DemoRoleSelector.tsx` / `DemoWorkspace.tsx`) ou a tela de login (`LoginScreen.tsx`).
- **Backend (`server.ts` e `server/`):** servidor Express que:
  - Em desenvolvimento (`npm run dev`), acopla `vite.middlewares` para servir o frontend com HMR opcional (`DISABLE_HMR`).
  - Em produção (`npm start`), **não** inicializa o Vite; serve os estáticos compilados de `dist/` com fallback SPA para rotas frontend, retorna `404` JSON para rotas `/api/*` e `/assets/*` inexistentes e expõe `GET /api/health`.
- **Provedor de identidade (Firebase Authentication):** emite e renova ID Tokens JWT assinados após login com Google no navegador.
- **Banco de dados (Neon PostgreSQL):** armazena usuários sincronizados (`users`) e chamados (`tickets`), mantendo histórico de migrations em `schema_migrations`.

### Fluxo de Autenticação e Autorização Server-Side

```text
Navegador (Firebase Web SDK - Google Sign-In)
   │
   ├─► POST /api/auth/verify (Bearer <ID Token>)
   │      └─ requireAuth -> verifica assinatura/validade via Firebase Admin SDK
   │
   ├─► GET /api/me (Bearer <ID Token>)
   │      ├─ requireAuth -> popula req.user
   │      └─ syncAuthenticatedUser -> INSERT/UPDATE em users (novo usuário = 'requester')
   │
   └─► /api/tickets* (authenticatedFetch com Bearer Token + retry único em 401)
          ├─ 1. requireAuth       -> valida Firebase ID Token e popula req.user
          ├─ 2. requireActiveUser -> SELECT somente leitura em users por firebase_uid;
          │                          exige registro existente e is_active = TRUE; popula req.currentUser
          ├─ 3. requireRole(...)  -> valida req.currentUser.role contra os papéis permitidos
          └─ 4. Handler SQL       -> validação de entrada, isolamento por created_by_user_id e SQL parametrizado
```

### Responsabilidade dos Middlewares

- **`requireAuth` (`server/middleware/requireAuth.ts`):** extrai o token `Authorization: Bearer ...` (até `16384` caracteres), valida via `verifyFirebaseIdToken` (Firebase Admin) e anexa `req.user`. Tokens ausentes, malformados ou inválidos retornam HTTP `401`.
- **`requireActiveUser` (`server/middleware/requireActiveUser.ts`):** executa somente um `SELECT` em `users` filtrando por `firebase_uid`. Nunca cria nem promove usuários, rejeita usuários não sincronizados (`403 USER_NOT_SYNCED`) ou desativados (`403 ACCOUNT_DISABLED`) e popula `req.currentUser` diretamente do banco.
- **`requireRole` (`server/middleware/requireRole.ts`):** autoriza apenas os papéis permitidos para o endpoint (`403 FORBIDDEN` caso contrário).

### Papéis, Propriedade e Isolamento de Chamados

| Operação | Admin | Agent | Requester |
| :--- | :---: | :---: | :---: |
| Listar chamados (`GET /api/tickets`) | Todos (inclui legados `NULL`) | Todos (inclui legados `NULL`) | Apenas os próprios (`created_by_user_id = currentUser.id`) |
| Consultar chamado por ID (`GET /api/tickets/:id`) | Qualquer chamado | Qualquer chamado | Apenas os próprios (`404` para terceiros e legados) |
| Criar chamado (`POST /api/tickets`) | Sim (`requester` e `status` informados) | Sim (`requester` e `status` informados) | Sim (`requester` derivado do perfil e `status = 'Open'` impostos no servidor) |
| Editar `title`, `description`, `priority` (`PATCH /api/tickets/:id`) | Qualquer chamado | Qualquer chamado | Apenas os próprios chamados |
| Editar `status` ou `requester` (`PATCH /api/tickets/:id`) | Sim | Sim | Não (`403 FORBIDDEN` no backend; somente leitura na UI) |
| Enviar `created_by_user_id`, `role` ou campos protegidos | Rejeitado (`400`) | Rejeitado (`400`) | Rejeitado (`400`) |
| Excluir chamado (`DELETE /api/tickets/:id`) | Sim (`requireRole('admin')`) | Não (`403 FORBIDDEN`; oculto na UI) | Não (`403 FORBIDDEN`; oculto na UI) |

### Proteção de Sessão no Cliente (`authenticatedFetch` e `AuthContext`)

- `src/lib/authenticatedFetch.ts` compara o `uid` ativo antes e depois da chamada, força no máximo uma renovação via `getIdToken(true)` em resposta HTTP `401` e descarta respostas obsoletas se a conta mudar durante uma requisição (`AUTH_IDENTITY_CHANGED`).
- `src/main.tsx` monta `<App key={user.firebaseUid} />` para descartar o estado React anterior ao trocar de conta ou sair.

---

## 4. Estrutura do Projeto

```text
.
├── .env.example
├── .gitignore
├── README.md
├── bun.lock
├── index.html
├── metadata.json
├── package.json
├── server.ts
├── tsconfig.json
├── vite.config.ts
├── public/
│   └── favicon.svg
├── server/
│   ├── db.ts
│   ├── migrate.ts
│   ├── migrateCli.ts
│   ├── __tests__/
│   │   ├── productionServer.test.ts
│   │   └── securityHardening.test.ts
│   ├── lib/
│   │   └── firebaseAdmin.ts
│   ├── middleware/
│   │   ├── requireActiveUser.ts
│   │   ├── requireAuth.ts
│   │   ├── requireRole.ts
│   │   ├── security.ts
│   │   └── __tests__/
│   │       └── rbacMiddleware.test.ts
│   ├── migrations/
│   │   ├── 001_init_tickets.sql
│   │   ├── 002_seed_initial_tickets.sql
│   │   ├── 003_create_users.sql
│   │   └── 004_add_ticket_owner.sql
│   ├── routes/
│   │   ├── auth.ts
│   │   ├── me.ts
│   │   ├── tickets.ts
│   │   └── __tests__/
│   │       └── ticketsRbac.test.ts
│   ├── services/
│   │   └── userSync.ts
│   ├── types/
│   │   └── express.d.ts
│   └── validation/
│       └── ticketValidation.ts
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── components/
    │   ├── BrandLogo.tsx
    │   ├── ConfirmDeleteModal.tsx
    │   ├── DemoRoleSelector.tsx
    │   ├── DemoWorkspace.tsx
    │   ├── Header.tsx
    │   ├── LoginScreen.tsx
    │   ├── SettingsPlaceholder.tsx
    │   ├── Sidebar.tsx
    │   ├── SummaryCards.tsx
    │   ├── TicketFilters.tsx
    │   ├── TicketModal.tsx
    │   ├── TicketStatusDisplay.tsx
    │   ├── TicketTable.tsx
    │   └── Toast.tsx
    ├── contexts/
    │   ├── AuthContext.tsx
    │   └── DemoContext.tsx
    ├── data/
    │   └── initialTickets.ts
    ├── demo/
    │   ├── demoTickets.ts
    │   └── __tests__/
    │       └── demoSandbox.test.ts
    ├── lib/
    │   ├── authenticatedFetch.ts
    │   ├── authSync.ts
    │   ├── firebase.ts
    │   ├── permissions.ts
    │   └── __tests__/
    │       ├── authenticatedFetch.test.ts
    │       ├── authSync.test.ts
    │       └── permissions.test.ts
    ├── services/
    │   └── ticketService.ts
    └── types/
        ├── auth.ts
        └── ticket.ts
```

---

## 5. Execução em Desenvolvimento e Produção

### Comandos declarados em `package.json`

```bash
# Desenvolvimento: Express + Vite middleware na porta configurada (padrão 3000)
npm run dev

# Verificação de tipos TypeScript (tsc --noEmit)
npm run lint

# Build de produção: gera dist/, build/server.js e build/migrate.js
npm run build

# Execução do servidor HTTP compilado de produção (NODE_ENV=production node build/server.js)
npm start

# Execução isolada da CLI de migrations em desenvolvimento (tsx server/migrateCli.ts)
npm run migrate

# Execução isolada da CLI de migrations compilada para produção (NODE_ENV=production node build/migrate.js)
npm run migrate:prod

# Pré-visualização estática apenas do build Vite (sem API Express)
npm run preview

# Limpeza dos artefatos de build (dist/, build/, server.js)
npm run clean
```

### Separação entre Servidor HTTP e CLI de Migrations

- **`build/server.js`:** servidor HTTP compilado a partir de `server.ts`. Em `NODE_ENV=production`, serve os arquivos estáticos de `dist/`, aplica fallback SPA para rotas de interface e retorna `404` JSON para `/api/*` e `/assets/*` inexistentes. Valida `PORT` (`1..65535`, fallback `3000`).
- **`build/migrate.js`:** CLI independente compilada a partir de `server/migrateCli.ts`, mantendo `server/migrate.ts` como biblioteca pura sem efeitos colaterais na importação. A CLI encerra o pool PostgreSQL tanto no sucesso quanto na falha, retorna código de saída não zero em erro e omite credenciais nos logs.
- **`SKIP_MIGRATIONS=true`:** impede a execução de `runMigrations()` durante a inicialização do servidor HTTP (`startServer()`). Em ambientes de produção, execute `npm run migrate:prod` explicitamente antes de subir o servidor com `SKIP_MIGRATIONS=true`.

> As migrations SQL em `server/migrations/` (`001` a `004`) devem ser aplicadas apenas mediante execução intencional e autorizada no banco alvo; nunca são executadas automaticamente como parte da documentação ou de validações estáticas.

---

## 6. Configuração de Ambiente (`.env.example`)

As variáveis documentadas em `.env.example` estão separadas por escopo de exposição (nunca inclua secrets ou credenciais reais em arquivos versionados; `.env*` e arquivos de chaves/service accounts são ignorados no `.gitignore`, mantendo `!.env.example`):

### Backend (somente servidor — nunca prefixar com `VITE_`)
- `DATABASE_URL` *(obrigatória para API e migrations)*: string de conexão PostgreSQL/Neon com TLS (`sslmode=require`), usada em `server/db.ts`. Em produção/Vercel com Neon, utilize a connection string *pooled* (`-pooler`).
- `PG_POOL_MAX` *(opcional; inteiro `1..20`)*: limite máximo de conexões do pool PostgreSQL por instância (`server/db.ts`). Quando omitida/vazia, usa `10` em execução standalone/desenvolvimento e `3` por instância aquecida na Vercel (`VERCEL === '1'`).
- `FIREBASE_PROJECT_ID` *(opcional; padrão `supportdesk-lite-fa2b3`)*: ID do projeto Firebase verificado pelo Firebase Admin SDK (`server/lib/firebaseAdmin.ts`).
- `PORT` *(opcional; padrão `3000`)*: porta HTTP válida entre `1` e `65535` (`server.ts`).
- `NODE_ENV` *(opcional; `"development"` ou `"production"`)*: em `"production"`, serve `dist/`, desativa Vite e ativa cabeçalhos de produção.
- `ENABLE_HSTS` *(opcional; padrão `"true"` em produção)*: defina `"false"` apenas em testes HTTP locais sem TLS (`server/middleware/security.ts`).
- `SKIP_MIGRATIONS` *(opcional; padrão `"false"`)*: defina `"true"` em produção após rodar `npm run migrate:prod` separadamente.

### Frontend Público (embutido no bundle `dist/` via `VITE_*`)
- `VITE_FIREBASE_API_KEY` *(obrigatória para login Google real)*: Web API Key pública do aplicativo Web no Firebase (`src/lib/firebase.ts`). Antes de publicar, restrinja HTTP referrers e APIs permitidas no Google Cloud / Firebase Console.
- `VITE_FIREBASE_APP_ID` *(opcional)*: Web App ID público do Firebase (`src/lib/firebase.ts`).

### Desenvolvimento apenas
- `DISABLE_HMR` *(opcional; padrão `"false"`)*: quando `"true"`, desabilita HMR e *file watching* do Vite em desenvolvimento (`server.ts` e `vite.config.ts`).

---

## 7. Segurança

### Controles Implementados
- **Verificação criptográfica de identidade:** Firebase Admin SDK valida os ID Tokens em `requireAuth`.
- **Verificação de conta ativa no banco:** `requireActiveUser` exige usuário sincronizado e `is_active = TRUE` no PostgreSQL.
- **RBAC e propriedade:** `requireRole` + filtros SQL (`created_by_user_id`) e rejeição de campos gerenciados pelo servidor (`ticketValidation.ts`).
- **Queries parametrizadas:** todas as consultas SQL no backend utilizam parâmetros posicionais (`$1`, `$2`, ...).
- **Cabeçalhos HTTP (`Helmet`):** `X-Powered-By` desabilitado, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups` (para popups de login Google), `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: SAMEORIGIN` e `Strict-Transport-Security` habilitados apenas em produção (`ENABLE_HSTS !== 'false'`), limite de payload JSON de `64kb` e `Cache-Control: no-store` em respostas de autenticação/API.
- **Rate limiting (`express-rate-limit`):** políticas independentes por janela de 15 minutos em `POST /api/auth/verify` (`30` req), `/api/me` (`60` req) e `/api/tickets` (`120` req).

### Limitações de Segurança Conhecidas
- **Sem certificação formal ou pentest:** este projeto não passou por *penetration testing* externo ou certificação formal de segurança.
- **Proxy reverso e `MemoryStore`:** em desenvolvimento e no servidor standalone (`server.ts`), `trust proxy` permanece `false`. No entrypoint serverless da Vercel (`server/vercel.ts` / `api/index.js`), `trust proxy` é configurado explicitamente como `1` (um salto) apenas quando `VERCEL === '1'` — nunca `trust proxy = true`. O comportamento exato do proxy reverso e da extração de IP na Vercel ainda requer validação em **Preview Deployment**; além disso, o `MemoryStore` do `express-rate-limit` permanece local por instância em memória.
- **CSP:** `Content-Security-Policy` está desabilitado (`contentSecurityPolicy: false`) aguardando inventário definitivo de origens de produção.

---

## 8. Live Demo Sandbox

- **Acesso sem conta Google:** iniciada pelo botão **Explore Live Demo** na tela de login (`DemoRoleSelector.tsx` e `DemoWorkspace.tsx`).
- **Isolamento estrito:** não importa nem chama `firebase`, `AuthContext`, `authenticatedFetch`, `ticketService`, `/api/auth`, `/api/me`, `/api/tickets`, `localStorage`, `sessionStorage` ou `indexedDB`, e não acessa o Neon.
- **Papéis simulados e dados fictícios:** permite alternar entre **Admin**, **Agent** e **Requester** sobre um conjunto fictício de chamados (`DEMO-101` a `DEMO-106`) mantido exclusivamente em memória no navegador (`DemoContext.tsx` / `src/demo/demoTickets.ts`).
- **Sem autorização real de backend:** a simulação de papéis aplica regras apenas no sandbox em memória e não concede acesso às rotas protegidas da API.
- **Ciclo de vida:** sair do modo demo (*Exit Demo*) ou recarregar a página reinicia toda a sessão para o estado inicial.

---

## 9. Testes, Validação e Limitações

### Executando a Suíte Automatizada

```bash
npx tsx --test \
  server/middleware/__tests__/rbacMiddleware.test.ts \
  server/routes/__tests__/ticketsRbac.test.ts \
  server/__tests__/productionServer.test.ts \
  server/__tests__/securityHardening.test.ts \
  src/demo/__tests__/demoSandbox.test.ts \
  src/lib/__tests__/authenticatedFetch.test.ts \
  src/lib/__tests__/authSync.test.ts \
  src/lib/__tests__/permissions.test.ts
```

### Estado Atual de Verificação

#### 1. Testes automatizados, tipagem e build (execução local — auditoria Etapa 7, Lote 5.3)

| Verificação | Resultado | Escopo |
| :--- | :---: | :--- |
| **Testes automatizados (`npx tsx --test`)** | **PASS (73/73)** | `rbacMiddleware.test.ts` (9), `ticketsRbac.test.ts` (14 testes / 22 cenários), `productionServer.test.ts` (8, incluindo subprocesso real de `build/server.js` com `SKIP_MIGRATIONS=true` e verificação do bundle `dist/`), `securityHardening.test.ts` (4), `demoSandbox.test.ts` (7), `authenticatedFetch.test.ts` (12 testes / 15 cenários), `authSync.test.ts` (11) e `permissions.test.ts` (8). |
| **TypeScript (`npm run lint`)** | **PASS** | `tsc --noEmit` concluído sem erros. |
| **Build de produção (`npm run build`)** | **PASS** | Compilação de `dist/`, `build/server.js` e `build/migrate.js` sem erros. |

#### 2. Testes manuais em navegador (histórico anterior — Preview do Google AI Studio, Chrome no Android)

Executados anteriormente com contas Google reais autenticadas no Preview:
- **Admin:** login Google, visualização dos seis chamados legados, criação de chamado, persistência após recarregar a página, edição de título e exclusão do chamado de teste.
- **Requester:** login Google, ocultação dos chamados legados sem proprietário, criação e edição do próprio chamado, proteção do campo de status e ausência da ação de exclusão.
- **Isolamento entre Requesters:** segunda conta `Requester` não visualizou o chamado criado pela primeira conta.
- **Agent:** conta promovida temporariamente para `Agent` por SQL autorizado no Neon visualizou os chamados legados e o chamado do `Requester`, criou/editou chamados e não recebeu opção de exclusão. *(Após os testes, o usuário informou ter revertido a promoção temporária e removido os chamados de teste.)*

#### 3. Verificações `NOT RUN` neste ciclo
- Execução real de `npm run migrate` / `npm run migrate:prod` e consultas/escritas diretas no Neon (`NOT RUN` para preservar o banco sem alterações não autorizadas).
- Testes E2E completos com login Google real após as mudanças finais (Etapa 7, Lotes 5.1 e 5.2) e publicação externa (`NOT RUN`).

### Limitações Conhecidas

- **Uso exclusivo de portfólio:** não indicado para dados reais de clientes sem governança, auditoria em produção e infraestrutura dedicada.
- **Gestão de papéis:** novos usuários autenticados recebem automaticamente o papel `requester`; não há interface administrativa para gerenciar usuários ou promover papéis (`agent`/`admin` exigem atualização autorizada diretamente no banco).
- **Tela Settings (`src/components/SettingsPlaceholder.tsx`):** placeholder visual somente leitura.
- **Consistência de idioma (padronização concluída na Etapa 7, Lote 5.2):** todas as mensagens de autenticação voltadas ao usuário (`src/components/LoginScreen.tsx`, `src/lib/firebase.ts`, `src/lib/authSync.ts` e `src/contexts/AuthContext.tsx`) foram padronizadas em inglês, alinhadas ao workspace e à Live Demo. Apenas descrições internas não exibidas ao usuário (como nomes de casos de teste em `src/lib/__tests__/permissions.test.ts`) permanecem em português, e a validação E2E interativa com popup Google real após essa alteração permanece `NOT RUN`.
- **Configurações manuais pré-deploy pendentes:** adicionar o domínio definitivo em *Authorized Domains* e restringir HTTP referrers/APIs da `VITE_FIREBASE_API_KEY` no Firebase/Google Cloud Console; separar banco/branch de produção no Neon e autorizar a execução inicial de `npm run migrate:prod`.
