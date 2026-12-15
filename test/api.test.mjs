import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { deps as gdeps } from '../api/_lib/google.js';
import { deps as mdeps, traduzir } from '../api/_lib/meta.js';
import { limparCache, letra, conv } from '../api/_lib/planilha.js';
import { assinar, verificar, permitido } from '../api/_lib/auth.js';
import { criarPlanilha, CAB_TESTE, LINHAS_TESTE } from './fake-sheets.mjs';
import sessao from '../api/sessao.js';
import carregar from '../api/carregar.js';
import salvar from '../api/salvar.js';
import criarColunas from '../api/criar-colunas.js';
import importar from '../api/importar-meta.js';

const SEG = 'x'.repeat(40), CRON = 'c'.repeat(40);
let plan;
beforeEach(() => {
  Object.assign(process.env, { CLIENTE: 'EBAC', PERFIL: 'EBAC', SHEET_ID: 'PLAN', ABA: 'Andamento dos Leads', ALLOWED_EMAILS: 'ana@cliente.com, @equipe.com', SESSION_SECRET: SEG, CRON_SECRET: CRON, META_IMPORTAR: 'false', META_ORIGEM: 'plataforma', META_TOKEN: 'tok', META_FORM_IDS: '898529399385828' });
  plan = criarPlanilha({ titulo: 'Andamento dos Leads', linhas: [CAB_TESTE, ...LINHAS_TESTE] });
  gdeps.request = plan.request;
  limparCache();
});

function chamar(fn, { method = 'GET', body, cookie = '', headers = {} } = {}) {
  return new Promise(resolve => {
    const res = { statusCode: 200, h: {}, setHeader(k, v) { this.h[k.toLowerCase()] = v; }, end(b) { resolve({ status: this.statusCode, h: this.h, body: JSON.parse(b) }); } };
    fn({ method, body, headers: { cookie, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...headers } }, res);
  });
}
const logado = (email = 'ana@cliente.com') => 'crm_session=' + encodeURIComponent(assinar({ email, nome: 'Ana' }, SEG));

test('letras de coluna e conversão de valores', () => {
  assert.equal(letra(1), 'A'); assert.equal(letra(26), 'Z'); assert.equal(letra(27), 'AA'); assert.equal(letra(15), 'O');
  assert.equal(conv('2026-12-14', 'date'), '14/12/2026');
  assert.equal(conv('691.6', 'money'), 691.6);
  assert.equal(conv('7/EMAIL', 'contador'), '7/EMAIL');
});

test('sessão: assinatura, validade e lista de e-mails', () => {
  const t = assinar({ email: 'a@b.com' }, SEG);
  assert.equal(verificar(t, SEG).email, 'a@b.com');
  assert.equal(verificar(t + 'x', SEG), null);
  assert.equal(verificar(t, 'y'.repeat(40)), null);
  assert.equal(verificar(t, SEG, Date.now() + 8 * 864e5), null);
  assert.ok(permitido('Fulano@Cliente.com', ['@cliente.com']));
  assert.ok(!permitido('fulano@cliente.com.br.evil.com', ['@cliente.com']));
  assert.ok(!permitido('x@gmail.com', ['ana@cliente.com']));
  assert.ok(permitido('qualquer@gmail.com', ['*']));
  assert.ok(!permitido('', ['*']));
  assert.throws(() => assinar({}, 'curto'));
});

test('sem login: carregar devolve 401; sessao informa cliente', async () => {
  assert.equal((await chamar(carregar)).status, 401);
  const s = await chamar(sessao);
  assert.equal(s.body.cliente, 'EBAC'); assert.equal(s.body.usuario, null);
  // e-mail removido da lista perde acesso mesmo com cookie válido
  assert.equal((await chamar(carregar, { cookie: logado('saiu@cliente.com') })).status, 401);
});

test('carregar lê cabeçalho e histórico como a planilha mostra', async () => {
  const r = await chamar(carregar, { cookie: logado() });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.dados.headers, CAB_TESTE);
  assert.equal(r.body.dados.rows.length, 5);
  assert.equal(r.body.dados.rows[0].row, 2);
  assert.equal(r.body.dados.rows[1].v[13], '691,6');
  assert.equal(r.body.dados.rows[4].v[13], '');
});

test('salvar altera só as células mudadas e confere se a linha ainda é o mesmo lead', async () => {
  const ok = await chamar(salvar, { method: 'POST', cookie: logado(), body: { row: 2, changes: [{ col: 9, value: '7/EMAIL', type: 'contador' }, { col: 13, value: '2026-12-14', type: 'date' }], guard: { col: 2, val: 'Ana Teste' } } });
  assert.equal(ok.status, 200);
  assert.equal(plan.st.linhas[1][8], '7/EMAIL');
  assert.equal(plan.st.linhas[1][12], '14/12/2026');
  assert.equal(plan.st.linhas[1][7], 'SIM ', 'célula não enviada fica como estava');
  const mudou = await chamar(salvar, { method: 'POST', cookie: logado(), body: { row: 3, changes: [{ col: 9, value: '3' }], guard: { col: 2, val: 'Outro Nome' } } });
  assert.equal(mudou.status, 409);
  assert.equal(plan.st.linhas[2][8], '2');
});

test('salvar sem row cria um lead novo no fim', async () => {
  const r = await chamar(salvar, { method: 'POST', cookie: logado(), body: { row: null, changes: [{ col: 2, value: 'Novo Lead' }, { col: 14, value: '1500.5', type: 'money' }] } });
  assert.equal(r.body.row, 7);
  assert.equal(plan.st.linhas[6][1], 'Novo Lead');
  assert.equal(plan.st.linhas[6][13], 1500.5);
});

test('POST sem JSON é recusado (proteção contra envio de outro site)', async () => {
  const r = await chamar(salvar, { method: 'POST', cookie: logado(), headers: { 'content-type': 'text/plain' }, body: {} });
  assert.equal(r.status, 415);
});

test('criar colunas acrescenta RESPONSÁVEL na coluna O', async () => {
  const r = await chamar(criarColunas, { method: 'POST', cookie: logado(), body: { titulos: ['RESPONSÁVEL', 'NOME'] } });
  assert.equal(r.status, 200);
  assert.equal(plan.st.linhas[0][14], 'RESPONSÁVEL');
  assert.equal(r.body.dados.headers.length, 15);
});

test('importar-meta: exige a chave do agendador e grava sem duplicar', async () => {
  process.env.META_IMPORTAR = 'true';
  assert.equal((await chamar(importar)).status, 401);
  assert.equal((await chamar(importar, { headers: { authorization: 'Bearer errado' } })).status, 401);
  mdeps.fetch = async url => ({ json: async () => ({ data: [
    { created_time: '2026-12-14T18:00:00+0000', platform: 'ig', ad_name: 'Anúncio X', field_data: [{ name: 'nome_completo', values: ['Lead Meta'] }, { name: 'telefone', values: ['+5511955554444'] }, { name: 'email', values: ['meta@ex.com'] }, { name: 'cidade', values: ['Campinas'] }] },
    { created_time: '2026-12-14T17:00:00+0000', platform: 'fb', field_data: [{ name: 'full_name', values: ['Repetida'] }, { name: 'phone_number', values: ['+55 55 84 99133-0086'] }] }
  ] }) });
  const r = await chamar(importar, { headers: { authorization: 'Bearer ' + CRON } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.recebidos, r.body.gravados, r.body.duplicados], [2, 1, 1]);
  const nova = plan.st.linhas[6];
  assert.deepEqual(nova.slice(0, 7), ['2026-12-14T18:00:00+0000', 'Lead Meta', '+5511955554444', 'meta@ex.com', 'Campinas', 'Anúncio X', 'ig']);
  const r2 = await chamar(importar, { headers: { authorization: 'Bearer ' + CRON } });
  assert.equal(r2.body.gravados, 0, 'rodar de novo não duplica');
});

test('sem SESSION_SECRET, o segredo vem da conta de serviço e muda por cliente', async () => {
  const { config } = await import('../api/_lib/config.js');
  delete process.env.SESSION_SECRET;
  process.env.GOOGLE_SERVICE_ACCOUNT = '{"client_email":"x","private_key":"k"}';
  const a = config().sessionSecret;
  assert.ok(a.length >= 32);
  process.env.CLIENTE = 'Outro cliente';
  assert.notEqual(config().sessionSecret, a);
  delete process.env.GOOGLE_SERVICE_ACCOUNT;
  assert.equal(config().sessionSecret, '');
});

test('traduzir usa o nome do formulário quando falta o anúncio', () => {
  const t = traduzir({ created_time: 'x', field_data: [{ name: 'full_name', values: ['A'] }] }, { origem: 'Meta Ads' }, 'formulario_teste');
  assert.equal(t.anuncio, 'formulario_teste'); assert.equal(t.origem, 'Meta Ads');
});
