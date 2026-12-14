import { google } from './google.js';
import { ErroPublico } from './config.js';

const B = 'https://sheets.googleapis.com/v4/spreadsheets';

export function letra(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const q = t => `'${String(t).replace(/'/g, "''")}'`;
const vurl = (id, a1) => `${B}/${id}/values/${encodeURIComponent(a1)}`;

const cacheAba = new Map();
export const limparCache = () => cacheAba.clear();

async function aba(cfg) {
  if (!cfg.sheetId) throw new ErroPublico('SHEET_ID não configurado.', 500);
  const k = cfg.sheetId + '|' + cfg.aba, c = cacheAba.get(k);
  if (c && Date.now() - c.t < 300000) return c.v;
  let d;
  try {
    d = await google({ url: `${B}/${cfg.sheetId}`, params: { fields: 'sheets.properties(sheetId,title,gridProperties)' } });
  } catch (e) {
    const st = e?.response?.status || e?.status;
    if (st === 403 || st === 404) throw new ErroPublico('O CRM não tem acesso à planilha. Compartilhe a planilha com o e-mail da conta de serviço como Editor.', 500);
    throw e;
  }
  const ps = (d.sheets || []).map(s => s.properties);
  const p = cfg.aba ? ps.find(x => x.title === cfg.aba) : ps[0];
  if (!p) throw new ErroPublico(`Aba "${cfg.aba}" não encontrada na planilha.`, 500);
  const v = { title: p.title, sheetId: p.sheetId, colunas: p.gridProperties?.columnCount || 26 };
  cacheAba.set(k, { t: Date.now(), v });
  return v;
}

async function tudo(cfg, info) {
  const d = await google({ url: vurl(cfg.sheetId, q(info.title)), params: { valueRenderOption: 'FORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' } });
  return d.values || [];
}

async function listas(cfg, info, n) {
  const h = cfg.linhaCab;
  try {
    const d = await google({ url: `${B}/${cfg.sheetId}`, params: {
      ranges: `${q(info.title)}!A${h + 1}:${letra(n)}${h + 1}`, includeGridData: true,
      fields: 'sheets.data.rowData.values.dataValidation' } });
    const cel = d.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values || [];
    return await Promise.all(Array.from({ length: n }, async (_, i) => {
      const c = cel[i]?.dataValidation?.condition;
      if (!c) return null;
      if (c.type === 'ONE_OF_LIST') return (c.values || []).map(v => String(v.userEnteredValue));
      if (c.type === 'ONE_OF_RANGE' && c.values?.[0]?.userEnteredValue) {
        const r = await google({ url: vurl(cfg.sheetId, c.values[0].userEnteredValue.replace(/^=/, '')) });
        return (r.values || []).flat().map(String).filter(Boolean);
      }
      return null;
    }));
  } catch {
    return Array(n).fill(null); // sem listas suspensas o CRM usa as opções padrão
  }
}

/** Cabeçalho, listas suspensas e linhas preenchidas, como o Google mostra na tela. */
export async function carregar(cfg) {
  const info = await aba(cfg), h = cfg.linhaCab;
  const vals = await tudo(cfg, info);
  const headers = (vals[h - 1] || []).map(String);
  const n = headers.length;
  if (!n) throw new ErroPublico(`A linha ${h} da aba "${info.title}" está vazia: ela deveria ter os títulos das colunas.`, 500);
  const rows = [];
  for (let i = h; i < vals.length; i++) {
    const v = Array.from({ length: n }, (_, j) => String(vals[i]?.[j] ?? ''));
    if (v.some(c => c !== '')) rows.push({ row: i + 1, v });
  }
  return {
    cliente: cfg.cliente, perfil: cfg.perfil, headers, listas: await listas(cfg, info, n), rows,
    responsaveis: cfg.responsaveis, descarte: cfg.descarte,
    meta: { ativa: cfg.meta.ativa, token: !!cfg.meta.token, pagina: cfg.meta.pagina, formularios: cfg.meta.formularios.length }
  };
}

export function conv(v, t) {
  if (v === null || v === undefined || v === '') return '';
  if (t === 'date') {
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
  }
  if (t === 'number' || t === 'money') { const n = Number(v); return Number.isFinite(n) ? n : String(v); }
  return String(v);
}

function validas(changes, n) {
  if (!Array.isArray(changes)) throw new ErroPublico('Nada para salvar.');
  return changes.filter(c => Number.isInteger(c?.col) && c.col >= 1 && c.col <= n)
    .map(c => ({ col: c.col, value: conv(c.value, c.type) }));
}

/** Grava as mudanças de um lead (row) ou cria um lead novo (row vazio). Devolve o número da linha. */
export async function salvar(cfg, { row, changes, guard }) {
  const info = await aba(cfg), h = cfg.linhaCab, a = q(info.title);
  const head = (await google({ url: vurl(cfg.sheetId, `${a}!${h}:${h}`) })).values?.[0] || [];
  const ch = validas(changes, head.length);
  if (row) {
    if (!Number.isInteger(row) || row <= h) throw new ErroPublico('Linha inválida.');
    if (guard && Number.isInteger(guard.col)) {
      const v = await google({ url: vurl(cfg.sheetId, `${a}!${letra(guard.col)}${row}`) });
      if (String(v.values?.[0]?.[0] ?? '') !== String(guard.val ?? ''))
        throw new ErroPublico('A planilha mudou (linhas ordenadas ou apagadas). Clique em Atualizar e tente de novo.', 409);
    }
    if (ch.length) await google({ method: 'POST', url: `${B}/${cfg.sheetId}/values:batchUpdate`, data: {
      valueInputOption: 'RAW', data: ch.map(c => ({ range: `${a}!${letra(c.col)}${row}`, values: [[c.value]] })) } });
    return row;
  }
  if (!ch.length) throw new ErroPublico('Preencha o lead antes de salvar.');
  const linha = Array(head.length).fill('');
  ch.forEach(c => { linha[c.col - 1] = c.value; });
  return acrescentar(cfg, info, [linha]);
}

async function acrescentar(cfg, info, linhas) {
  const r = await google({ method: 'POST', url: `${vurl(cfg.sheetId, `${q(info.title)}!A${cfg.linhaCab}`)}:append`,
    params: { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' }, data: { values: linhas } });
  const m = String(r.updates?.updatedRange || '').match(/![A-Z]+(\d+)/);
  return m ? Number(m[1]) : null;
}

/** Cria no fim da aba as colunas que faltam. */
export async function criarColunas(cfg, titulos) {
  const info = await aba(cfg), h = cfg.linhaCab, a = q(info.title);
  const head = ((await google({ url: vurl(cfg.sheetId, `${a}!${h}:${h}`) })).values?.[0] || []).map(String);
  const tem = new Set(head.map(x => x.trim().toUpperCase()));
  const novos = (Array.isArray(titulos) ? titulos : []).map(t => String(t).trim()).filter(t => t && t.length <= 80 && !tem.has(t.toUpperCase())).slice(0, 20);
  if (novos.length) {
    const faltam = head.length + novos.length - info.colunas;
    if (faltam > 0) {
      await google({ method: 'POST', url: `${B}/${cfg.sheetId}:batchUpdate`, data: { requests: [
        { appendDimension: { sheetId: info.sheetId, dimension: 'COLUMNS', length: faltam } }] } });
      limparCache();
    }
    const ini = head.length + 1;
    await google({ method: 'PUT', url: vurl(cfg.sheetId, `${a}!${letra(ini)}${h}:${letra(ini + novos.length - 1)}${h}`),
      params: { valueInputOption: 'RAW' }, data: { values: [novos] } });
  }
  return carregar(cfg);
}

/* ---------- leads vindos do Meta ---------- */

export const COLS_LEAD = {
  data: ['DATA DE CADASTRO', 'DATA00', 'DATA', 'DATA CADASTRO'],
  nome: ['NOME', 'NOME COMPLETO'],
  telefone: ['TELEFONE', 'WHATSAPP', 'CELULAR'],
  email: ['EMAIL', 'E-MAIL'],
  cidade: ['CIDADE'],
  estado: ['ESTADO', 'UF'],
  empresa: ['EMPRESA'],
  cnpj: ['CNPJ'],
  segmento: ['SEGMENTO DA EMPRESA', 'QUAL O SEGMENTO?', 'SEGMENTO'],
  anuncio: ['ANÚNCIO', 'ANÚNCIO/ MÁQUINA', 'ANUNCIO MAQUINA'],
  origem: ['ORIGEM'],
  datadora: ['JÁ POSSUI DATADORA?']
};
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const telChave = t => String(t || '').replace(/\D/g, '').slice(-9);

/** Grava leads já traduzidos ({data, nome, telefone, ...}), pulando quem já está na planilha. */
export async function gravarLeads(cfg, leads) {
  if (!leads.length) return { gravados: 0, duplicados: 0 };
  const info = await aba(cfg), h = cfg.linhaCab;
  const vals = await tudo(cfg, info);
  const head = (vals[h - 1] || []).map(norm);
  const col = {};
  for (const [k, al] of Object.entries(COLS_LEAD)) {
    const i = head.findIndex(x => al.map(norm).includes(x));
    if (i >= 0) col[k] = i;
  }
  const existe = new Set();
  if (cfg.deduplicar) for (let i = h; i < vals.length; i++) {
    const t = telChave(vals[i]?.[col.telefone]), e = String(vals[i]?.[col.email] || '').trim().toLowerCase();
    if (col.telefone !== undefined && t) existe.add('t:' + t);
    if (col.email !== undefined && e) existe.add('e:' + e);
  }
  const linhas = [];
  let duplicados = 0;
  for (const l of leads) {
    if (!l.nome && !l.telefone && !l.email) continue;
    const t = telChave(l.telefone), e = String(l.email || '').trim().toLowerCase();
    if (cfg.deduplicar && ((t && existe.has('t:' + t)) || (e && existe.has('e:' + e)))) { duplicados++; continue; }
    const linha = Array(head.length).fill('');
    for (const [k, i] of Object.entries(col)) if (l[k] !== undefined) linha[i] = String(l[k]);
    linhas.push(linha);
    if (t) existe.add('t:' + t);
    if (e) existe.add('e:' + e);
  }
  if (linhas.length) await acrescentar(cfg, info, linhas);
  return { gravados: linhas.length, duplicados };
}
