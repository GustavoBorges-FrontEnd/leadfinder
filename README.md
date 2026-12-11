# LeadFinder

Plataforma SaaS de prospecção de clientes por segmento e localização.
Next.js 15 (App Router) · TypeScript · Tailwind · componentes no padrão shadcn/ui · Supabase (Auth + PostgreSQL + RLS).

---

## Status das etapas

| # | Etapa | Status |
|---|-------|--------|
| 1 | Estrutura, autenticação, banco completo com RLS, layout, tema claro/escuro | ✅ **Esta entrega** |
| 2 | Dashboard com gráficos (período, segmento, região, evolução de contatos) e atividades recentes | ✅ |
| 3 | Encontrar Leads — Google Places API (New), mapa, paginação, filtros, WhatsApp com mensagem pronta, limites do plano no backend | ✅ |
| 4 | Meus Leads — tabela, filtros, ordenação, seleção, edição, status, observações, histórico e exportação | ✅ |
| 5 | Exportação Excel (ExcelJS) e CSV, com escolha de colunas — do histórico de pesquisas (dados do usuário) | ✅ |
| 6a | Modelos de mensagem (criar, editar, duplicar, excluir, escolher na busca) + registro de contatos manuais | ✅ |
| 6b | WhatsApp normal: página WhatsApp (seu número, app ou WhatsApp Web, mensagem de teste, histórico, registrar respostas) | ✅ |
| 6c | WhatsApp Business Cloud API (envio oficial e respostas automáticas) | adiado — só se for necessário |
| 7 | Relatórios | ✅ |
| 7b | Planos e assinaturas (Stripe) | adiado — plataforma gratuita por enquanto (todos no Premium) |
| 8 | Painel administrativo | ✅ |
| 8b | Termos de uso, política de privacidade, baixar e excluir dados (LGPD) | ✅ (textos são rascunho) |

O menu lateral só mostra páginas que já funcionam; cada etapa acrescenta seus itens em `components/layout/nav-items.ts`.

---

## O que a Etapa 1 entrega

**Autenticação (Supabase Auth)**
- Cadastro com nome, aceite de termos e validação de senha (8+ caracteres, letras e números)
- Verificação de e-mail, com tela de “confira sua caixa de entrada” e reenvio do link
- Login com e-mail e senha, mensagem específica para e-mail não confirmado
- Recuperação de senha → link por e-mail → tela de nova senha
- Perfil (nome, empresa, telefone) e alteração de senha **exigindo a senha atual**
- Logout
- Proteção de rotas no middleware (valida o token com `getUser()`, não só o cookie) e `?next=` seguro contra open redirect
- Contas bloqueadas pelo admin são deslogadas e impedidas de entrar
- Registro de atividades de autenticação em `usage_logs` (quando a service role estiver configurada)
- Toda validação é feita no servidor (Server Actions + Zod)

**Banco de dados** — `supabase/migrations/20261203000001_initial_schema.sql`
As 12 tabelas pedidas: `users_profiles`, `subscriptions`, `plans`, `searches`, `leads`, `lead_notes`, `lead_status_history`, `message_templates`, `whatsapp_connections`, `message_history`, `usage_logs`, `consent_records`.

- RLS em todas as tabelas; cada usuário só vê os próprios dados
- O usuário **não** consegue alterar `role` nem `is_blocked` do próprio perfil (grants por coluna)
- O token do WhatsApp **não** é legível pelo cliente, nem pelo próprio dono (grants por coluna)
- `searches`, `subscriptions` e `usage_logs` só são gravados pelo backend → os limites do plano não podem ser burlados pelo frontend
- Envios pela Cloud API só podem ser registrados pelo backend; o usuário só registra envios manuais
- Lead único por conta via `unique (user_id, place_id)`
- Histórico de status preenchido automaticamente por trigger
- Perfil criado automaticamente no cadastro
- `consent_records` imutável (revogação = novo registro)
- Função `dashboard_stats()` para os indicadores

**Testado:** a migration foi executada em PostgreSQL 16 com um schema `auth` simulado e passou nos testes de isolamento: usuário B não lê nem altera leads de A, não insere em nome de A, não se promove a admin, não cria pesquisas diretamente; A não lê o próprio token; Place ID duplicado é rejeitado; histórico de status é gravado; envio `cloud_api` pelo cliente é bloqueado.

**Etapa 3 — testado:** as funções de classificação celular/fixo, montagem do link `wa.me`, troca de variáveis na mensagem, filtros e cálculo de distância passaram em testes automatizados. A chamada real à Places API e o mapa não puderam ser testados aqui (precisam da sua chave do Google).

**Dashboard / relatórios — testado:** a migration 2 rodou no PostgreSQL 16; as funções dos gráficos, a atividade recente e a view do relatório devolveram os números certos, e o RLS bloqueou um contato apontando para a pesquisa de outro usuário. As colunas do relatório passaram em teste automatizado. A geração do arquivo Excel em si não pôde ser executada aqui (o ExcelJS não está instalado neste ambiente).

**Meus Leads — testado:** a migration 3 rodou no PostgreSQL 16; status, contato informado, observação e registro de contato funcionaram, o último contato é atualizado sozinho, a soma da cota do Google confere, um lead do Google sem Place ID é recusado e outro usuário não consegue anotar no lead de alguém. Filtros, colunas de exportação e link do Maps passaram em teste automatizado. As chamadas reais à Place Details API e o Excel não puderam ser executados aqui.

**Painel admin — testado:** a migration 4 rodou no PostgreSQL 16; a lista de usuários (busca, filtros de bloqueados e admins, plano manual), os indicadores, o uso das APIs e a auditoria devolveram os dados certos; um usuário comum recebe “permission denied” ao tentar chamar as funções de admin, e não consegue alterar `app_settings`.

**WhatsApp / LGPD — testado:** a migration 5 rodou no PostgreSQL 16; número inválido é recusado, resposta só pode ser registrada ligada a um lead do próprio usuário, o plano padrão virou Premium e excluir o usuário apaga perfil, leads, pesquisas e assinaturas em cascata. Os links do WhatsApp (app e Web) e a normalização do número passaram em teste automatizado.

**Não testado aqui:** o app Next.js não foi compilado nem executado neste ambiente (sem acesso à internet para instalar pacotes). Os arquivos passaram em verificação de sintaxe. Rode `npm run build` e `npm run typecheck` na sua máquina — se aparecer algum erro, me mande a saída.

---

## Como rodar

### 1. Instalar

```bash
npm install
cp .env.example .env.local
```

### 2. Criar o projeto no Supabase

1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo, de preferência).
2. **Project Settings → API**: copie `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`, `anon public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `service_role` → `SUPABASE_SERVICE_ROLE_KEY` (essa é secreta, só servidor).
3. **SQL Editor**: cole o arquivo **`supabase/instalacao_completa.sql`** inteiro e clique em **Run** (ele junta todas as migrations abaixo, em ordem). Se preferir rodar uma a uma, a ordem é:
   1. `20261203000001_initial_schema.sql`
   2. `20261203000002_contacts_and_charts.sql`
   3. `20261203000003_my_leads.sql`
   4. `20261211000004_admin.sql`
   5. `20261211000005_whatsapp_free_lgpd.sql`
   6. `20261211000006_backfill_profiles.sql` (cria o perfil de contas criadas antes das migrations)
   7. `20261211000007_openstreetmap.sql` (OpenStreetMap como fonte padrão)

### 3. Configurar o Auth

**Authentication → URL Configuration**
- Site URL: `http://localhost:3000` (em produção, o seu domínio)
- Redirect URLs: `http://localhost:3000/**` e `https://SEU-DOMINIO/**`

**Authentication → Providers → Email**: deixe “Confirm email” ativado.

**Authentication → Email Templates** — troque o link dos templates para o formato abaixo (funciona melhor com renderização no servidor):

*Confirm signup*
```html
<h2>Confirme seu e-mail</h2>
<p>Clique para ativar sua conta no LeadFinder:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/dashboard">Confirmar e-mail</a></p>
```

*Reset password*
```html
<h2>Redefinir senha</h2>
<p>Clique para criar uma nova senha:</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha">Redefinir senha</a></p>
```

**SMTP próprio (antes de ir para produção):** o envio de e-mail embutido do Supabase tem limite baixo por hora e serve só para testes. Configure um SMTP (Resend, Amazon SES, Brevo etc.) em **Project Settings → Authentication → SMTP Settings**.

### 4. Rodar

```bash
npm run dev
```

Acesse `http://localhost:3000`, crie uma conta, confirme o e-mail e entre.

### 5. Tornar-se administrador

No SQL Editor:
```sql
update public.users_profiles set role = 'admin' where email = 'seu@email.com';
```

---

## Dashboard, modelos de mensagem e relatórios

**Registro de contatos sem dados do Google.** Cada clique no botão WhatsApp grava uma linha em `message_history` com `channel = 'manual'`, a data, a pesquisa de origem (`search_id`) e o modelo usado — **sem telefone e sem texto**. É o que alimenta “Contatos realizados”, o gráfico de evolução e os relatórios. Cada empresa conta uma vez por pesquisa.

**Dashboard** (`/dashboard`): 6 indicadores; filtro de 7, 30 ou 90 dias; gráficos de leads encontrados por dia, evolução dos contatos, leads por segmento e por região (cada um com “Ver tabela”); atividades recentes (pesquisas e contatos). Os dados vêm das funções `dashboard_stats`, `dashboard_charts` e `recent_activity`, que respeitam o RLS.

**Modelos de mensagem** (`/mensagens`): criar, editar, duplicar e excluir, com variáveis `{{nome_empresa}}`, `{{cidade}}`, `{{bairro}}`, `{{segmento}}` e prévia. Na busca, o usuário escolhe o modelo e pode ajustar o texto só para aquela pesquisa.

**Relatórios** (`/relatorios`): resumo do período, segmentos e regiões pesquisados, histórico paginado e download em **Excel** (aba “Pesquisas” com cabeçalho, filtros, colunas dimensionadas e linhas zebradas + aba “Resumo” por segmento e região) ou **CSV** (separador `;`, abre direto no Excel em português). O usuário escolhe as colunas. Histórico e exportação exigem plano com `search_history` (Profissional e Premium).

“Leads salvos” e “Taxa de conversão” dependem do CRM (Meus Leads), que ainda não foi feito: aparecem zerados até lá. “Respostas recebidas” depende da integração oficial do WhatsApp (Cloud API).

## Meus Leads (CRM)

**Como funciona dentro das regras do Google.** Ao salvar um lead (em Encontrar Leads, marcando as empresas e clicando em “Salvar em Meus Leads”), o banco guarda **só o Place ID** e o que é do usuário: segmento/cidade da pesquisa de origem, status, observações, histórico e os dados de contato que ele mesmo digitar (identificação, pessoa de contato, telefone, e-mail). Nome, endereço, telefone do Google, site e avaliações **não são gravados**: são consultados na Place Details API a cada exibição e ficam só na memória da aba.

| O que aparece | Quando consulta o Google | SKU | Grátis/mês | Trava |
|---|---|---|---|---|
| Nome, categoria, endereço (lista) | ao abrir cada página da lista (15 leads) | Place Details Pro | 5.000 | `GOOGLE_MONTHLY_DETAILS_BASIC_CAP=4900` |
| Telefone, site, nota (painel do lead) | ao abrir um lead | Place Details Enterprise | 1.000 | `GOOGLE_MONTHLY_DETAILS_CONTACT_CAP=950` |

Voltar a uma página ou lead já visto na mesma aba não consulta de novo. Se a cota acabar, o cliente vê só “Não foi possível carregar os dados agora…”; os dados do próprio usuário (status, contatos, observações) continuam aparecendo normalmente.

**Funcionalidades:** abas por status com contadores; busca nos campos do usuário (identificação, contato, segmento, cidade); filtro por segmento e cidade; filtro por nome do Google na página atual; ordenação por data salva, último contato, status, segmento e cidade; seleção individual e de toda a página; mudar status em massa; excluir em massa; status direto na tabela; painel do lead com dados do Google, WhatsApp com modelo e prévia, “não contatar”, edição dos dados de contato, observações, histórico (mudanças de status e contatos); exportação Excel/CSV de selecionados, filtrados ou todos, com escolha de colunas.

**Telefone para o WhatsApp:** se o usuário informou um telefone de contato, ele tem prioridade; senão usa o do Google. Abrir o WhatsApp registra o contato e, se o lead estava “Novo” ou “Pendente”, muda para “Contatado”.

**Excel de Meus Leads:** traz os dados do usuário e a coluna **“Abrir no Google Maps”** (link clicável montado a partir do Place ID), que leva direto à empresa. Nome e telefone do Google não entram, pelos termos de uso.

**Planos:** salvar leads, mudar status e exportar valem para todos os planos; observações exigem `full_crm` (Profissional e Premium).

## Painel do administrador (`/admin`)

Aparece no menu, na seção **Plataforma**, só para quem tem `role = 'admin'` (veja “Tornar-se administrador”). A proteção não depende do menu: as páginas chamam `requireAdmin()`, cada ação confere no banco se quem pediu é admin, e as funções SQL que leem dados de todos os usuários (`admin_users`, `admin_overview`, `admin_api_usage`) só podem ser executadas pela service role.

| Aba | O que tem |
|---|---|
| **Visão geral** | usuários cadastrados, ativos em 30 dias, assinaturas ativas, contas bloqueadas; pesquisas, leads, contatos e bloqueios por cota no mês; gráficos de cadastros e pesquisas por dia; assinaturas por plano; consumo da cota do Google |
| **Usuários** | busca por e-mail/nome/empresa, filtros (bloqueados, administradores), plano, uso no mês, último acesso; painel “Gerenciar” para **bloquear/desbloquear** (com motivo; também bane no Supabase Auth, então a pessoa é desconectada), **definir plano manual** (cortesia/testes, não mexe em assinatura paga) e **dar/tirar acesso de admin** (ninguém consegue bloquear a si mesmo nem tirar o próprio acesso) |
| **Assinaturas** | pagas e manuais, filtro por status, problemas de pagamento, receita mensal estimada (soma dos preços dos planos) |
| **Planos** | editar nome, descrição, preço, limite mensal de pesquisas, recursos de cada plano, ID do preço no Stripe e se está visível |
| **Uso das APIs** | consumo da cota gratuita do Google, chamadas por dia e por API, usuários que mais consomem, bloqueios por cota e **registro de auditoria** das ações dos administradores |
| **Configurações** | abrir/fechar novos cadastros, plano de quem não tem assinatura, **aviso para todos os usuários** (faixa no topo das páginas), trava da faixa gratuita do Google, limites mensais de cada API e páginas por pesquisa |

As configurações ficam na tabela `app_settings` e **substituem** as variáveis de ambiente equivalentes (`DEFAULT_PLAN_ID`, `GOOGLE_FREE_TIER_ONLY`, `GOOGLE_MONTHLY_*_CAP`, `GOOGLE_MAX_PAGES_PER_SEARCH`), que passam a valer só como padrão inicial.

## WhatsApp normal (`/whatsapp`)

A plataforma **não envia mensagens sozinha**: ela abre a conversa no WhatsApp do usuário com a mensagem pronta, e ele revisa e envia. Automatizar um WhatsApp comum (bots via WhatsApp Web) viola os termos do WhatsApp e costuma levar ao banimento do número.

- **Seu número**: cada usuário cadastra o próprio número (ex.: 21 98930-2715) para receber a **mensagem de teste** e ver como o cliente vai receber.
- **Abrir no aplicativo ou no WhatsApp Web**: a escolha vale para todos os botões de WhatsApp da plataforma (`wa.me` ou `web.whatsapp.com/send`).
- **Histórico**: cada conversa aberta aparece na lista. Quando o cliente responde no seu WhatsApp, o usuário clica em **“Registrar resposta”**: o lead passa para “Respondeu” e o indicador “Respostas recebidas” do dashboard conta. Registros podem ser desfeitos.
- **Boas práticas** na própria página, e o modelo padrão agora termina oferecendo ao cliente a opção de não receber mais mensagens.

## Plataforma gratuita

A migration 5 define o **Premium como plano padrão**: todos os usuários têm todos os recursos sem pagar. Para cobrar no futuro, mude o plano padrão em **Administração › Configurações** e integre um gateway de pagamento. O controle de custo continua sendo a trava da cota gratuita do Google.

## LGPD

- **Termos de Uso** (`/termos`) e **Política de Privacidade** (`/privacidade`): páginas públicas, com link no cadastro e no rodapé das telas de login. São **rascunhos**: preencha razão social, CNPJ, endereço, e-mails e encarregado em `lib/legal.ts`, troque `DRAFT` para `false` e peça a revisão de um advogado antes de vender.
- **Baixar meus dados** (Meu perfil › Seus dados): arquivo JSON com perfil, pesquisas, leads, observações, histórico, modelos, contatos, consentimentos e registros de uso do usuário.
- **Excluir minha conta**: pede a senha e a palavra EXCLUIR; apaga o usuário e, em cascata, todos os dados dele. O último administrador não consegue se excluir.
- **Não contatar**: pedidos de quem não quer mais ser procurado ficam em `consent_records` e escondem o botão de WhatsApp daquele número.

## Credenciais necessárias por etapa

| Etapa | Serviço | Variáveis | Onde obter |
|---|---|---|---|
| 1 | Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Painel do Supabase → Project Settings → API |
| 3 | Google Places API (New) | `GOOGLE_PLACES_API_KEY` | Google Cloud Console → ative “Places API (New)” e faturamento → crie uma chave restrita a essa API |
| 3 | Google Maps JavaScript API | `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Outra chave, restrita por referenciador HTTP ao seu domínio e só à “Maps JavaScript API” |
| 6 | WhatsApp Business Cloud API | `WHATSAPP_APP_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_CONFIG_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `TOKEN_ENCRYPTION_KEY` | Meta for Developers → app do tipo Business com o produto WhatsApp; Embedded Signup para cada cliente conectar o próprio número. Para um SaaS em que vários clientes conectam números, a Meta exige que o app passe pela verificação de empresa e pela revisão de permissões |
| 7 | Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_PRICE_*` | Dashboard do Stripe → Developers → API keys; crie um produto/preço por plano. Confirme na sua conta quais métodos brasileiros (cartão, Pix, Boleto) funcionam para cobrança **recorrente** — se Pix recorrente for essencial, vale comparar com Asaas ou Mercado Pago antes da Etapa 7 |

Antes da Etapa 3, confirme no Google Cloud Console os preços atuais por SKU da Places API e defina alertas de orçamento — o custo por pesquisa é o que vai determinar os limites dos planos (a tabela `plans` já vem com valores iniciais que você deve ajustar).

---

## Fonte de dados da busca: OpenStreetMap (padrão) ou Google

Em **Administração › Configurações › Fonte de dados da busca** o administrador escolhe de onde vêm as empresas. A troca vale na hora, sem novo deploy.

| | OpenStreetMap (padrão) | Google Maps |
|---|---|---|
| Custo / cadastro | grátis, sem chave e sem cartão | exige chave e cartão no Google Cloud (a trava mantém em R$ 0) |
| Empresas | menos, varia por cidade | muito mais |
| Telefone e site | quando cadastrados no OSM | na maioria |
| Avaliações | não existem | sim |
| Guardar e exportar | **permitido** (licença ODbL, citando a fonte) | proibido pelos termos |

**Com OpenStreetMap:**
- A busca usa o **Nominatim** (localizar cidade/bairro) e a **Overpass API** (listar estabelecimentos por categoria). Cada segmento corresponde a etiquetas do OSM (ex.: restaurantes = `amenity=restaurant` e `amenity=fast_food`; ver `lib/osm.ts`). “Outro segmento” procura o texto no nome e na categoria.
- O mapa usa **Leaflet** com os tiles públicos do OpenStreetMap (para muito tráfego, troque `NEXT_PUBLIC_MAP_TILES_URL` por um provedor de tiles).
- **Exportar Excel** direto dos resultados: empresa, telefone (celular/fixo), **link do WhatsApp**, **mensagem pronta**, endereço, site e link do mapa, mais uma aba “Fonte” com a atribuição.
- Em **Meus Leads**, empresas do OSM guardam nome, telefone, endereço e site (sem consultas externas), e a exportação inclui empresa, telefone, link do WhatsApp e mensagem.
- Os servidores públicos do OSM são gratuitos e pedem uso moderado: há cache (região por 7 dias, resultados por 30 minutos), limite por usuário e o `User-Agent` identifica o site (preencha `OSM_CONTACT_EMAIL`).
- A atribuição “© OpenStreetMap contributors” aparece no mapa, na lista e nas planilhas, como exige a licença.

## Etapa 3 — Encontrar Leads (Google Places)

### Decisão de produto: os dados do Google não são guardados nem exportados

A cláusula 3.2.3 (*No Scraping / No Caching*) dos termos do Google Maps Platform proíbe exportar, extrair ou salvar conteúdo do Google Maps (incluindo nomes, endereços e avaliações de empresas) fora dos serviços, e só permite guardar o **Place ID**. Por isso:

- Os resultados da busca **só aparecem na tela** (lista + mapa) e somem ao sair da página.
- O banco guarda apenas **os parâmetros da pesquisa** que o usuário digitou (segmento, cidade, bairro, raio, filtros) e **quantos** resultados vieram — isso alimenta o dashboard e o limite do plano.
- O contato é feito pelo botão **WhatsApp**, que abre `wa.me` com a mensagem já preenchida para o usuário revisar e enviar.
- A exportação Excel (Etapa 5) vai incluir só dados que o próprio usuário digitar, nunca dados do Google.
- Exceção (LGPD): quando o usuário marca uma empresa como **“não contatar”**, o número é guardado em `consent_records`. É o registro mínimo para respeitar o descadastramento, e o botão de WhatsApp some para aquele número em buscas futuras.

### Como funciona

1. O navegador chama `POST /api/places/search` (nunca o Google diretamente — a chave fica no servidor).
2. O backend valida login, conta bloqueada, **limite mensal do plano**, **filtros permitidos no plano** e **rate limit** (15 chamadas/minuto por usuário).
3. Se houver raio, o backend localiza o centro do bairro/cidade e usa `locationBias`; depois descarta o que estiver fora do raio.
4. A Places API devolve até 20 resultados por página e no máximo 3 páginas (60 empresas). A interface busca as páginas em sequência com barra de progresso e botão **Parar**. Só a primeira página conta como uma pesquisa do plano.
5. Filtros de telefone, site, endereço, nota e avaliações são aplicados no backend. Empresas fechadas definitivamente são descartadas.
6. Na tela: mapa com marcadores sincronizados com a lista, filtro por nome, “só celulares”, ordenação e paginação de 10 em 10.
7. Pesquisas que falham não contam no limite do plano.

**Celular × fixo:** no Brasil, números com 9 dígitos começando por 9 são marcados como **Celular** (botão verde). Fixos mostram “Tentar WhatsApp”, porque podem não ter WhatsApp. Para outros países a classificação não é feita.

**Mensagem:** editável na própria página, com as variáveis `{{nome_empresa}}`, `{{cidade}}`, `{{bairro}}` e `{{segmento}}`. Fica salva no navegador; a gestão de modelos no banco vem na Etapa 6.

### Configurar o Google

1. [console.cloud.google.com](https://console.cloud.google.com) → crie um projeto e **ative o faturamento**.
2. **APIs e serviços → Biblioteca**: ative **Places API (New)** e **Maps JavaScript API**.
3. **Credenciais → Criar chave de API** (chave do servidor):
   - Restrições de API: só **Places API (New)**.
   - Restrição de aplicativo: endereços IP do seu servidor (na Vercel, que não tem IP fixo, deixe sem restrição de aplicativo, mas **mantenha** a restrição de API).
   - Coloque em `GOOGLE_PLACES_API_KEY`.
4. **Outra chave** (navegador, para o mapa):
   - Restrição de aplicativo: **Sites** → `http://localhost:3000/*` e `https://SEU-DOMINIO/*`.
   - Restrições de API: só **Maps JavaScript API**.
   - Coloque em `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`.
5. **Faturamento → Orçamentos e alertas**: crie um alerta de orçamento mensal.
6. Para testar todos os filtros antes de existir assinatura, use `DEFAULT_PLAN_ID=premium` no `.env.local`.

### Usar o Google sem pagar (modo faixa gratuita — ligado por padrão)

O Google Maps Platform dá, todo mês, uma quantidade de chamadas sem custo para cada SKU: 10.000 para Essentials, 5.000 para Pro e 1.000 para Enterprise. Essa cota é da **conta de faturamento inteira**, não de cada usuário do LeadFinder.

| O que o LeadFinder usa | SKU | Grátis/mês | Trava no app |
|---|---|---|---|
| Cada página de resultados (com telefone, site e avaliações) | Text Search Enterprise | 1.000 | `GOOGLE_MONTHLY_TEXT_SEARCH_CAP=950` |
| Localizar o centro na busca por raio | Text Search Pro | 5.000 | `GOOGLE_MONTHLY_GEOCODE_CAP=4900` |
| Mapa na tela de resultados | Dynamic Maps (Essentials) | 10.000 | ~1 carregamento por pesquisa, fica bem abaixo |

Com `GOOGLE_FREE_TIER_ONLY=true`, o servidor conta as chamadas do mês e **para de chamar o Google antes do limite**. Ao atingir, os usuários veem “A cota gratuita mensal do Google foi atingida”, e a busca volta no mês seguinte. Os 50 e 100 de margem cobrem pesquisas simultâneas.

**Quantas pesquisas cabem:** com `GOOGLE_MAX_PAGES_PER_SEARCH=1` (padrão no modo grátis) são ~950 pesquisas de até 20 empresas por mês, somando todos os usuários. Com `3`, são ~316 pesquisas de até 60 empresas.

**Importante:**
- O Google **exige um cartão** cadastrado na conta de faturamento mesmo para uso gratuito; a trava é o que garante a fatura zerada.
- Não use a mesma chave em outro projeto: chamadas feitas fora do LeadFinder consomem a mesma cota e a trava não as enxerga.
- Os limites gratuitos são definidos pelo Google e podem mudar. Confira a página *Google Maps Platform → Pricing* de tempos em tempos e ajuste as variáveis.
- Como reforço, crie um **alerta de orçamento** de R$ 1 em *Faturamento → Orçamentos e alertas* — se algo escapar, você fica sabendo no mesmo dia.
- O administrador vê o consumo da cota no topo da página Encontrar Leads.
- Para um SaaS com muitos clientes, a faixa gratuita acaba rápido. Quando a plataforma tiver receita, desligue a trava (`GOOGLE_FREE_TIER_ONLY=false`) e use os limites dos planos para controlar o custo.

**Custo (fora do modo grátis):** como pedimos telefone, site e avaliações, cada página de resultados é cobrada no SKU mais caro do Text Search (*Enterprise*), e a busca por raio faz uma chamada extra para localizar o centro. Uma pesquisa completa pode usar até 4 chamadas. Confira os preços atuais em *Google Maps Platform → Pricing* e ajuste `monthly_search_limit` na tabela `plans` para o seu custo caber no preço dos planos.

---

## Estrutura

```
app/
  (auth)/           login, cadastro, verificar-email, recuperar-senha, redefinir-senha + actions.ts
  (app)/            área logada: layout com sidebar, dashboard, perfil
  auth/confirm/     destino dos links de e-mail (verifyOtp / exchangeCode)
components/
  ui/               button, input, label, card, alert, form-field (shadcn-style)
  layout/           app-shell, sidebar, theme-toggle, page-header, nav-items
  brand/            logo e painel de radar das telas de login
lib/
  supabase/         client (browser), server, middleware, admin (service role)
  validations/      schemas Zod
  auth.ts           requireUser / requireAdmin
  activity.ts       registro de atividades em usage_logs
supabase/migrations/
types/
```

## Segurança — o que já está aplicado

- Chaves secretas só em variáveis sem `NEXT_PUBLIC_`; `lib/supabase/admin.ts` e `lib/activity.ts` importam `server-only` (o build falha se forem parar no navegador)
- Cabeçalhos de segurança em `next.config.mjs` (X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy)
- Rate limiting de autenticação: o Supabase Auth já limita tentativas de login, cadastro e envio de e-mail (ajuste em Authentication → Rate Limits). O rate limiting das rotas de busca e envio entra nas Etapas 3 e 6, junto com essas rotas.
- Mensagem neutra na recuperação de senha (não revela se o e-mail existe)
