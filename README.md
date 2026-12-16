# CRM de leads EBAC

CRM simples em cima da planilha de leads da EBAC no Google Sheets: funil, busca, filtros, responsável, botão de WhatsApp e ficha de atendimento.
A planilha continua sendo a fonte da verdade: o CRM lê e grava nela, e quem editar direto na planilha também aparece no CRM.

Endereço: https://ebac-crm.vercel.app (projeto próprio na Vercel; um push no `main` publica).

## Como funciona
```
navegador ──(login Google)──> /api/login ──> cookie de sessão (7 dias)
navegador ──> /api/carregar | /api/salvar | /api/criar-colunas ──(conta de serviço)──> Google Sheets
```
- `public/index.html`: a tela (sem build). Aberta fora da Vercel, mostra uma prévia com dados de exemplo.
- `api/`: funções da Vercel. `api/_lib/` tem planilha, login, Meta e configuração.
- `test/`: testes (`npm test`) e servidor local com planilha falsa (`npm run dev`).

## Variáveis na Vercel
| Variável | Valor |
|---|---|
| `CLIENTE` | EBAC |
| `PERFIL` | EBAC |
| `SHEET_ID` | `1kj2MOApmbqXL4nqGgbqOWgi2ChhZGnZMsMVEtbCH6vE` |
| `ABA` | Andamento dos Leads |
| `ALLOWED_EMAILS` | `*` (qualquer conta Google), um domínio com `@` ou e-mails separados por vírgula |
| `ACESSOS_SHEET_ID` | (opcional) planilha separada e fechada, aba `Usuarios`, para o login com usuário e senha |
| `ADMINS` | contas Google que gerenciam os acessos com senha na tela Acessos |
| `META_IMPORTAR` | false (a planilha já recebe os leads por outra integração) |
| `GOOGLE_CLIENT_ID` | ID do cliente OAuth do projeto Google Cloud deste CRM |
| `GOOGLE_SERVICE_ACCOUNT` | conteúdo do JSON da conta de serviço deste CRM (secreto) |

A conta de serviço precisa estar compartilhada como **Editor** na planilha. Opcionais: `SESSION_SECRET`, `RESPONSAVEIS`, `PALAVRAS_DESCARTE`, `LINHA_CABECALHO`, `LOGO`, e as `META_*` / `CRON_SECRET` se um dia ligar a importação direta do Meta (`/api/importar-meta`).

## Segurança
- Só entra quem passa por `ALLOWED_EMAILS` (conferido no login e a cada chamada).
- Login com usuário e senha: a senha fica só em hash (scrypt) na planilha de acessos; trocar a senha ou remover o usuário encerra as sessões abertas; 5 erros seguidos bloqueiam o usuário por 15 minutos.
- A sessão é um cookie `HttpOnly` assinado; envios só em JSON.
- A chave da conta de serviço fica só na Vercel, nunca no navegador nem no Git.

## Desenvolvimento
```
npm install
npm test        # testes com uma planilha falsa
npm run dev     # http://localhost:3000 com planilha falsa; o cookie de login aparece no terminal
```
