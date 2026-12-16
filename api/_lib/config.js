// Tudo o que muda de um cliente para outro vem das variáveis de ambiente do projeto na Vercel.
import crypto from 'node:crypto';

// Sem SESSION_SECRET, deriva um segredo da chave privada da conta de serviço (que já é secreta),
// separado por cliente. Trocar a chave da conta de serviço desloga todo mundo, o que é o esperado.
function segredoSessao(e) {
  if (e.SESSION_SECRET) return e.SESSION_SECRET;
  const conta = String(e.GOOGLE_SERVICE_ACCOUNT || '').trim();
  if (!conta) return '';
  return crypto.createHash('sha256').update('crm-sessao|' + (e.CLIENTE || '') + '|' + conta).digest('base64url');
}

// Logo: LOGO na Vercel, ou /logos/<cliente>.webp (ex.: EBAC → /logos/ebac.webp). Cor: COR em #rrggbb.
const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function logoDe(e) {
  const v = String(e.LOGO || '').trim();
  if (/^(\/[\w./-]+|https:\/\/[^\s"'<>]+)$/.test(v)) return v;
  return e.CLIENTE ? '/logos/' + slug(e.CLIENTE) + '.webp' : '';
}

const lista = v => String(v || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean);

export function config() {
  const e = process.env;
  return {
    cliente: e.CLIENTE || 'CRM',
    logo: logoDe(e),
    cor: /^#[0-9a-f]{6}$/i.test(String(e.COR || '').trim()) ? String(e.COR).trim() : '',
    perfil: String(e.PERFIL || 'COMPLETO').toUpperCase(),
    sheetId: e.SHEET_ID || '',
    aba: e.ABA || '',
    linhaCab: Math.max(1, Number(e.LINHA_CABECALHO) || 1),
    emails: lista(e.ALLOWED_EMAILS).map(s => s.toLowerCase()),
    admins: lista(e.ADMINS).map(s => s.toLowerCase()).filter(s => s !== '*'),   // contas Google que administram os acessos
    acessosId: String(e.ACESSOS_SHEET_ID || '').trim(),                           // planilha fechada com usuários e senhas
    googleClientId: e.GOOGLE_CLIENT_ID || '',
    sessionSecret: segredoSessao(e),
    cronSecret: e.CRON_SECRET || '',
    responsaveis: lista(e.RESPONSAVEIS),
    descarte: lista(e.PALAVRAS_DESCARTE),
    deduplicar: e.DEDUPLICAR !== 'false',
    meta: {
      ativa: e.META_IMPORTAR === 'true',
      token: e.META_TOKEN || '',
      pagina: e.META_PAGE_ID || '',
      formularios: lista(e.META_FORM_IDS),
      origem: e.META_ORIGEM || 'Meta Ads',          // 'plataforma' grava fb / ig
      janelaHoras: Math.max(1, Number(e.META_JANELA_HORAS) || 72),
      api: e.META_API || 'v22.0'
    }
  };
}

export class ErroPublico extends Error {
  constructor(msg, status = 400) { super(msg); this.publico = true; this.status = status; }
}
