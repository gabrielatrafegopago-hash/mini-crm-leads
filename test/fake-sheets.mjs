// Planilha falsa em memória que responde como a API do Google Sheets (só o que o CRM usa).
export function criarPlanilha({ id = 'PLAN', titulo = 'Leads', linhas = [], colunas = 26 } = {}) {
  const st = { id, titulo, linhas: linhas.map(r => [...r]), colunas, chamadas: [] };
  const colN = l => l.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const tira = s => s.replace(/^'(.*)'$/, '$1').replace(/''/g, "'");
  function parse(a1) {
    const [aba, ref] = a1.includes('!') ? [tira(a1.slice(0, a1.lastIndexOf('!'))), a1.slice(a1.lastIndexOf('!') + 1)] : [tira(a1), ''];
    if (aba !== st.titulo) { const e = new Error('Unable to parse range'); e.status = 400; throw e; }
    let m = ref.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
    if (m) return { c1: colN(m[1]), r1: +m[2], c2: m[3] ? colN(m[3]) : colN(m[1]), r2: m[4] ? +m[4] : +m[2] };
    m = ref.match(/^(\d+):(\d+)$/);
    if (m) return { c1: 1, r1: +m[1], c2: st.colunas, r2: +m[2] };
    return { c1: 1, r1: 1, c2: st.colunas, r2: Infinity };
  }
  const corta = r => { const a = [...r]; while (a.length && (a[a.length - 1] === '' || a[a.length - 1] == null)) a.pop(); return a; };
  function ler(p) {
    const out = [];
    for (let r = p.r1; r <= Math.min(p.r2, st.linhas.length); r++) out.push(corta((st.linhas[r - 1] || []).slice(p.c1 - 1, p.c2).map(v => v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v))));
    while (out.length && !out[out.length - 1].length) out.pop();
    return out;
  }
  function escrever(r, c, v) { while (st.linhas.length < r) st.linhas.push([]); st.linhas[r - 1][c - 1] = v; }
  async function request({ url, method = 'GET', params = {}, data }) {
    st.chamadas.push({ method, url: decodeURIComponent(url), params, data });
    const u = new URL(url), path = decodeURIComponent(u.pathname.replace(`/v4/spreadsheets/${st.id}`, ''));
    if (!u.pathname.startsWith(`/v4/spreadsheets/${st.id}`)) { const e = new Error('not found'); e.response = { status: 404 }; throw e; }
    if (path === '' && method === 'GET' && !params.ranges)
      return { sheets: [{ properties: { sheetId: 7, title: st.titulo, gridProperties: { columnCount: st.colunas, rowCount: 1000 } } }] };
    if (path === '' && params.ranges) return { sheets: [{ data: [{ rowData: [{ values: st.validacoes || [] }] }] }] };
    if (path === ':batchUpdate') { for (const rq of data.requests) if (rq.appendDimension) st.colunas += rq.appendDimension.length; return {}; }
    if (path === '/values:batchUpdate') { for (const d of data.data) { const p = parse(d.range); escrever(p.r1, p.c1, d.values[0][0]); } return {}; }
    let m = path.match(/^\/values\/(.+):append$/);
    if (m) {
      let ultima = st.linhas.length; while (ultima > 0 && !(st.linhas[ultima - 1] || []).some(v => v !== '' && v != null)) ultima--;
      data.values.forEach((l, i) => l.forEach((v, j) => escrever(ultima + 1 + i, j + 1, v)));
      return { updates: { updatedRange: `'${st.titulo}'!A${ultima + 1}:Z${ultima + data.values.length}` } };
    }
    m = path.match(/^\/values\/(.+)$/);
    if (m && method === 'PUT') { const p = parse(m[1]); data.values[0].forEach((v, j) => escrever(p.r1, p.c1 + j, v)); return {}; }
    if (m) return { values: ler(parse(m[1])) };
    throw new Error('rota não simulada: ' + method + ' ' + path);
  }
  return { st, request };
}

export const CAB_TESTE = ['DATA DE CADASTRO', 'NOME', 'TELEFONE', 'EMAIL', 'CIDADE', 'ANÚNCIO', 'ORIGEM', 'LEAD RESPONDEU?', 'TENTATIIVAS DE CONTATO', 'OBSERVAÇÃO/ MOTIVO DE DESCARTE', 'PROPOSTA ENVIADA?', 'FECHOU?', 'DATA FECHAMENTO', 'VALOR'];
// Formatos copiados da planilha real (nomes e contatos inventados)
export const LINHAS_TESTE = [
  ['2026-07-20T15:31:45-05:00', 'Ana Teste', 'p:+5514991380425', 'ana@ex.com', 'lins', 'anuncio_teste-form-nativo_criativo-carrossel_todos-sensores', 'fb', 'SIM ', '6/EMAIL', 'ELETRICISTA, PASSEI ORÇ', 'SIM '],
  ['2026-08-10T22:18:40.000Z', 'Bruno Teste', '5512981409260', 'bruno@ex.com', 'Lorena', 'anuncio_teste', 'fb', 'SIM', '2', 'CATÁLOGO ', 'SIM', 'SIM', '31/08/2026', '691,6'],
  ['2026-09-05T11:13:00.000Z', 'Carla Teste', '5511972203850', 'carla@ex.com', 'Mauá', 'anuncio_teste', 'ig', 'sim', '1', 'sensor difuso', 'sim', 'sim ', '10/09/26', '3.740,00'],
  ['2026-10-01T12:03:38.000Z', 'Davi Teste', '5541987406572', 'davi@ex.com', 'Campo Largo', 'anuncio_teste', 'ig', 'NÃO', 'EMAIL', 'TEL INVÁLIDO '],
  ['2026-12-14T13:55:07.000Z', 'Eva Teste', '5584991330086', 'eva@ex.com', 'Natal', 'anuncio_teste', 'ig']
];
