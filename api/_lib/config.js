// Tudo o que muda de um cliente para outro vem das variáveis de ambiente do projeto na Vercel.
const lista = v => String(v || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean);

export function config() {
  const e = process.env;
  return {
    cliente: e.CLIENTE || 'CRM',
    perfil: String(e.PERFIL || 'COMPLETO').toUpperCase(),
    sheetId: e.SHEET_ID || '',
    aba: e.ABA || '',
    linhaCab: Math.max(1, Number(e.LINHA_CABECALHO) || 1),
    emails: lista(e.ALLOWED_EMAILS).map(s => s.toLowerCase()),
    googleClientId: e.GOOGLE_CLIENT_ID || '',
    sessionSecret: e.SESSION_SECRET || '',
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
