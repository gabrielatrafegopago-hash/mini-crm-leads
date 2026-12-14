import { ErroPublico } from './config.js';

// Nomes das perguntas do formulário da Meta aceitos para cada coluna
export const PERGUNTAS = {
  nome: ['full_name', 'nome', 'nome_completo', 'name', 'first_name'],
  telefone: ['phone_number', 'telefone', 'whatsapp', 'celular', 'phone'],
  email: ['email', 'e_mail'],
  cidade: ['city', 'cidade'],
  estado: ['state', 'estado', 'uf'],
  empresa: ['company_name', 'empresa', 'nome_da_empresa', 'company'],
  cnpj: ['cnpj'],
  segmento: ['segmento', 'qual_o_segmento', 'segmento_da_empresa', 'qual_o_segmento_da_empresa'],
  anuncio: ['ad_name', 'anuncio', 'maquina'],
  datadora: ['ja_possui_datadora', 'possui_datadora', 'voce_ja_possui_datadora']
};
const chave = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export const deps = { fetch: (...a) => fetch(...a) };

async function graph(m, caminho, params) {
  const u = new URL(`https://graph.facebook.com/${m.api}/${caminho}`);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  let url = u.toString();
  const itens = [];
  for (let pag = 0; url && pag < 50; pag++) {
    const r = await deps.fetch(url, { headers: { Authorization: `Bearer ${m.token}` } });
    const j = await r.json().catch(() => ({}));
    if (j.error) throw new ErroPublico('Meta: ' + j.error.message, 502);
    itens.push(...(j.data || []));
    url = j.paging?.next || '';
  }
  return itens;
}

/** Traduz um lead da Meta ({created_time, field_data, ad_name, platform}) para as colunas da planilha. */
export function traduzir(l, m, nomeForm = '') {
  const flat = {};
  const put = (k, v) => {
    const kk = chave(k);
    if (!kk || v === null || v === undefined || v === '' || typeof v === 'object' && !Array.isArray(v)) return;
    if (!flat[kk]) flat[kk] = Array.isArray(v) ? v.join(', ') : String(v);
  };
  (l.field_data || []).forEach(x => put(x.name, x.values));
  Object.entries(l).forEach(([k, v]) => put(k, v));
  const out = {};
  for (const [k, al] of Object.entries(PERGUNTAS)) { const hit = al.find(c => flat[c]); if (hit) out[k] = flat[hit]; }
  if (!out.anuncio && nomeForm) out.anuncio = nomeForm;
  out.data = l.created_time || new Date().toISOString();
  out.origem = m.origem === 'plataforma' ? (l.platform || '') : l.platform === 'ig' ? `${m.origem} · Instagram` : m.origem;
  return out;
}

/** Busca os leads das últimas N horas dos formulários configurados. */
export async function buscarLeads(m, agora = Date.now()) {
  if (!m.token) throw new ErroPublico('META_TOKEN não configurado.', 400);
  let forms = m.formularios.map(id => ({ id, nome: '' }));
  if (!forms.length) {
    if (!m.pagina) throw new ErroPublico('Configure META_FORM_IDS ou META_PAGE_ID.', 400);
    forms = (await graph(m, `${m.pagina}/leadgen_forms`, { fields: 'id,name', limit: 100 })).map(f => ({ id: f.id, nome: f.name }));
  }
  const desde = Math.floor(agora / 1000) - m.janelaHoras * 3600;
  const filtro = JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: desde }]);
  const leads = [];
  for (const f of forms) {
    const ls = await graph(m, `${f.id}/leads`, { fields: 'created_time,field_data,ad_name,campaign_name,platform', filtering: filtro, limit: 500 });
    ls.forEach(l => leads.push(traduzir(l, m, f.nome)));
  }
  return leads.sort((a, b) => new Date(a.data) - new Date(b.data));
}
