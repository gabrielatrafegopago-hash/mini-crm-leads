# Mini CRM de leads

CRM simples em cima de uma planilha do Google Sheets: funil, busca, filtros, responsável, botão de WhatsApp e ficha de atendimento.
A planilha continua sendo a fonte da verdade: o CRM lê e grava nela, e quem editar direto na planilha também aparece no CRM.

**Um repositório, um projeto na Vercel por cliente.** O código é o mesmo, só mudam as variáveis de ambiente.
Corrigiu aqui no `main`, todos os clientes atualizam sozinhos.

| Cliente | Endereço | Perfil |
|---|---|---|
| EBAC | `ebac-crm.vercel.app` | EBAC |
| Markecode | `markecode-crm.vercel.app` | MARKECODE |

Custo: R$ 0 (Vercel Hobby, Google Cloud e cron-job.org nos planos gratuitos).

## Como funciona

```
navegador ──(login Google)──> /api/login  ──> cookie de sessão (7 dias)
navegador ──> /api/carregar | /api/salvar | /api/criar-colunas ──(conta de serviço)──> Google Sheets
cron-job.org ──(a cada 5 min, com chave)──> /api/importar-meta ──> Graph API da Meta ──> Google Sheets
```

- `public/index.html`: a tela (sem build). Aberta fora da Vercel, mostra uma prévia com dados de exemplo.
- `api/`: funções da Vercel. `api/_lib/` tem planilha, login, Meta e configuração.
- `test/`: testes (`npm test`) e servidor local com planilha falsa (`npm run dev`).

## Configuração única (serve para todos os clientes)

### 1. Google Cloud (≈10 min)
1. Em https://console.cloud.google.com crie um projeto, ex.: **mini-crm-leads**.
2. **APIs e serviços > Biblioteca**: ative **Google Sheets API**.
3. **Tela de permissão OAuth**: tipo *Externo*, nome "CRM de leads", seu e-mail de suporte. Escopos: só os básicos (e-mail, perfil). Depois clique em **Publicar app** (com escopos básicos não precisa de verificação do Google; se ficar em "Teste", só os usuários de teste conseguem entrar).
4. **Credenciais > Criar credenciais > ID do cliente OAuth** > *Aplicativo da Web*.
   Em **Origens JavaScript autorizadas** coloque o endereço de cada cliente: `https://ebac-crm.vercel.app`, `https://markecode-crm.vercel.app`.
   O **ID do cliente** gerado vai em `GOOGLE_CLIENT_ID` (o mesmo em todos os projetos).
5. **Credenciais > Criar credenciais > Conta de serviço**, ex.: `crm-planilhas`. Sem papéis. Abra a conta > **Chaves > Adicionar chave > JSON**: baixa um arquivo. O conteúdo inteiro desse arquivo vai em `GOOGLE_SERVICE_ACCOUNT`. Guarde o arquivo em lugar seguro e não o envie para o GitHub.

### 2. Dar acesso à planilha
Em cada planilha de cliente: **Compartilhar** > adicione o e-mail da conta de serviço (`crm-planilhas@SEU-PROJETO.iam.gserviceaccount.com`) como **Editor**.

## Publicar um cliente na Vercel (≈5 min por cliente)
1. Vercel > **Add New > Project** > importe este repositório do GitHub.
2. **Project Name**: `ebac-crm` (vira `ebac-crm.vercel.app`). Framework Preset: **Other**. Não precisa de comando de build.
3. **Environment Variables**: cole as do cliente (tabela abaixo e `.env.example`).
4. **Deploy**. Abra o endereço, entre com uma conta Google da lista e, se o CRM pedir, clique em **Configuração > Criar na planilha** para as colunas que faltarem.

Para o próximo cliente, repita: mesmo repositório, outro nome de projeto, outras variáveis.

### Variáveis por cliente

| Variável | EBAC | Markecode |
|---|---|---|
| `CLIENTE` | EBAC | Markecode |
| `PERFIL` | EBAC | MARKECODE |
| `SHEET_ID` | `1kj2MOApmbqXL4nqGgbqOWgi2ChhZGnZMsMVEtbCH6vE` | ID da planilha (o trecho entre `/d/` e `/edit` no link) |
| `ABA` | Andamento dos Leads | nome da aba dos leads |
| `ALLOWED_EMAILS` | `@ebac.ind.br` | e-mails da equipe Markecode |
| `META_IMPORTAR` | **false** (a planilha já recebe os leads por outra integração) | true, se não houver integração |
| `META_FORM_IDS` | 898529399385828 (forms_ebac_julho_v1, só se um dia ligar) | IDs dos formulários |
| `GOOGLE_CLIENT_ID` | o mesmo nos dois | o mesmo nos dois |
| `GOOGLE_SERVICE_ACCOUNT` | o mesmo nos dois (secreto) | o mesmo nos dois (secreto) |

`SESSION_SECRET` é opcional: vazio, o CRM gera um segredo por cliente a partir da chave da conta de serviço.
Para `CRON_SECRET` (só com importação do Meta), use uma senha aleatória longa, de 32 caracteres ou mais, de um gerador de senhas.

## Leads do Meta a cada 5 minutos (cron-job.org, grátis)
Só para clientes com `META_IMPORTAR=true`.
1. **Token da Meta**: Gerenciador de Negócios > Configurações > **Usuários do sistema** > usuário admin com acesso à página do cliente > **Gerar token** com `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads`, `ads_read`. Vai em `META_TOKEN` (não expira).
2. Crie uma conta em https://cron-job.org > **Create cronjob**:
   - URL: `https://markecode-crm.vercel.app/api/importar-meta`
   - Schedule: a cada 5 minutos
   - **Advanced > Headers**: `Authorization` = `Bearer <CRON_SECRET do cliente>`
   - Ative "notify on failure" para receber e-mail se falhar.
3. Cada chamada busca os leads das últimas `META_JANELA_HORAS` horas e grava só os que ainda não estão na planilha (mesmo telefone ou e-mail = repetido). Se o agendador falhar por um tempo, a chamada seguinte recupera os leads perdidos (dentro da janela de 72 h).

Responde algo como `{"ok":true,"recebidos":3,"gravados":1,"duplicados":2}`.

## Segurança
- Só entra quem está em `ALLOWED_EMAILS` (conferido no login e a cada chamada: tirar um e-mail da lista corta o acesso na hora).
- A sessão é um cookie `HttpOnly` assinado com `SESSION_SECRET`; envios só em JSON (bloqueia formulários de outros sites).
- A chave da conta de serviço e o token da Meta ficam só nas variáveis da Vercel, nunca no navegador nem no Git.
- A conta de serviço só enxerga as planilhas compartilhadas com ela.

## Desenvolvimento
```
npm install
npm test        # testes das funções com uma planilha falsa
npm run dev     # http://localhost:3000 com planilha falsa; o cookie de login aparece no terminal
```
