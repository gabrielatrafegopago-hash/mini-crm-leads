import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { deps as gdeps } from '../api/_lib/google.js';
import { limparCache } from '../api/_lib/planilha.js';
import { assinar } from '../api/_lib/auth.js';
import { gerarHash, conferirSenha, limparCacheAcessos, CAB_ACESSOS, bloqueado, registrarErro } from '../api/_lib/acessos.js';
import { criarPlanilha, CAB_TESTE, LINHAS_TESTE } from './fake-sheets.mjs';
import login from '../api/login.js';
import usuarios from '../api/usuarios.js';
import carregar from '../api/carregar.js';
import sessao from '../api/sessao.js';

const SEG = 'x'.repeat(40);
let leads, acessos;
beforeEach(() => {
  Object.assign(process.env, { CLIENTE: 'EBAC', PERFIL: 'EBAC', SHEET_ID: 'PLAN', ABA: 'Andamento dos Leads', ALLOWED_EMAILS: '*', ADMINS: 'chefe@gmail.com', ACESSOS_SHEET_ID: 'ACESSOS', SESSION_SECRET: SEG, META_IMPORTAR: 'false' });
  leads = criarPlanilha({ titulo: 'Andamento dos Leads', linhas: [CAB_TESTE, ...LINHAS_TESTE] });
  acessos = criarPlanilha({ id: 'ACESSOS', titulo: 'Usuarios', linhas: [] });
  gdeps.request = opts => (String(opts.url).includes('/ACESSOS') ? acessos : leads).request(opts);
  limparCache(); limparCacheAcessos();
});

let ipN = 0;
function chamar(fn, { method = 'GET', body, cookie = '', ip } = {}) {
  return new Promise(resolve => {
    const res = { statusCode: 200, h: {}, setHeader(k, v) { this.h[k.toLowerCase()] = v; }, end(b) { resolve({ status: this.statusCode, h: this.h, body: JSON.parse(b), cookie: String(this.h['set-cookie'] || '').split(';')[0] }); } };
    fn({ method, body, headers: { cookie, 'x-forwarded-for': ip || '10.0.0.' + (++ipN), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) } }, res);
  });
}
const chefe = () => 'crm_session=' + encodeURIComponent(assinar({ email: 'chefe@gmail.com', nome: 'Chefe' }, SEG));
const post = (fn, body, cookie) => chamar(fn, { method: 'POST', body, cookie });

test('senha: guarda só o hash e confere', () => {
  const h = gerarHash('segredo123');
  assert.match(h, /^scrypt\$/); assert.ok(!h.includes('segredo123'));
  assert.ok(conferirSenha('segredo123', h));
  assert.ok(!conferirSenha('segredo124', h));
  assert.ok(!conferirSenha('segredo123', ''));
});

test('admin Google cria usuário; a pessoa entra com senha e lê os leads', async () => {
  const s = await chamar(sessao, { cookie: chefe() });
  assert.equal(s.body.senha, true); assert.equal(s.body.usuario.admin, true);

  const c = await post(usuarios, { acao: 'criar', usuario: 'Maria.Silva', nome: 'Maria Silva' }, chefe());
  assert.equal(c.status, 200); assert.equal(c.body.usuario.usuario, 'maria.silva');
  const senha = c.body.senha;
  assert.ok(senha && senha.length >= 10);
  assert.deepEqual(acessos.st.linhas[0], CAB_ACESSOS);
  assert.ok(!JSON.stringify(acessos.st.linhas).includes(senha), 'senha não pode ir para a planilha');

  assert.equal((await post(login, { usuario: 'maria.silva', senha: 'errada123' })).status, 403);
  const l = await post(login, { usuario: 'MARIA.SILVA ', senha });
  assert.equal(l.status, 200); assert.equal(l.body.usuario.via, 'senha'); assert.equal(l.body.usuario.admin, false);
  const r = await chamar(carregar, { cookie: l.cookie });
  assert.equal(r.status, 200); assert.equal(r.body.dados.rows.length, 5);

  // usuário comum não administra
  assert.equal((await chamar(usuarios, { cookie: l.cookie })).status, 403);
  const lista = await chamar(usuarios, { cookie: chefe() });
  assert.deepEqual(lista.body.usuarios.map(u => u.usuario), ['maria.silva']);
  assert.ok(!('hash' in lista.body.usuarios[0]));
});

test('remover ou redefinir a senha derruba a sessão aberta', async () => {
  const c = await post(usuarios, { acao: 'criar', usuario: 'joao', nome: 'João', senha: 'senhaboa1' }, chefe());
  assert.equal(c.body.senha, undefined);
  const l = await post(login, { usuario: 'joao', senha: 'senhaboa1' });
  assert.equal((await chamar(carregar, { cookie: l.cookie })).status, 200);

  const nova = await post(usuarios, { acao: 'redefinir', usuario: 'joao' }, chefe());
  assert.ok(nova.body.senha);
  limparCacheAcessos();
  assert.equal((await chamar(carregar, { cookie: l.cookie })).status, 401);
  const l2 = await post(login, { usuario: 'joao', senha: nova.body.senha });
  assert.equal(l2.status, 200);

  await post(usuarios, { acao: 'remover', usuario: 'joao' }, chefe());
  limparCacheAcessos();
  assert.equal((await chamar(carregar, { cookie: l2.cookie })).status, 401);
  assert.equal((await post(login, { usuario: 'joao', senha: nova.body.senha })).status, 403);
  // recriar reaproveita a mesma linha
  await post(usuarios, { acao: 'criar', usuario: 'joao', senha: 'outrasenha' }, chefe());
  assert.equal(acessos.st.linhas.filter(x => x[0] === 'joao').length, 1);
});

test('troca da própria senha e admin com senha', async () => {
  await post(usuarios, { acao: 'criar', usuario: 'ana', senha: 'primeira1', papel: 'admin' }, chefe());
  const l = await post(login, { usuario: 'ana', senha: 'primeira1' });
  assert.equal(l.body.usuario.admin, true);
  assert.equal((await post(usuarios, { acao: 'minha-senha', atual: 'errada', nova: 'segunda22' }, l.cookie)).status, 403);
  assert.equal((await post(usuarios, { acao: 'minha-senha', atual: 'primeira1', nova: 'curta' }, l.cookie)).status, 400);
  const t = await post(usuarios, { acao: 'minha-senha', atual: 'primeira1', nova: 'segunda22' }, l.cookie);
  assert.equal(t.status, 200);
  limparCacheAcessos();
  assert.equal((await chamar(carregar, { cookie: t.cookie })).status, 200, 'continua logada com o cookie novo');
  assert.equal((await chamar(carregar, { cookie: l.cookie })).status, 401, 'cookie antigo cai');
  // não pode se remover nem mudar o próprio papel
  assert.equal((await post(usuarios, { acao: 'remover', usuario: 'ana' }, t.cookie)).status, 400);
  assert.equal((await post(usuarios, { acao: 'papel', usuario: 'ana', papel: 'usuario' }, t.cookie)).status, 400);
  // conta Google fora de ADMINS não administra
  const outro = 'crm_session=' + encodeURIComponent(assinar({ email: 'x@gmail.com', nome: 'X' }, SEG));
  assert.equal((await post(usuarios, { acao: 'criar', usuario: 'zzz' }, outro)).status, 403);
});

test('tentativas erradas bloqueiam por 15 minutos', async () => {
  await post(usuarios, { acao: 'criar', usuario: 'bia', senha: 'certinha1' }, chefe());
  for (let i = 0; i < 5; i++) assert.equal((await post(login, { usuario: 'bia', senha: 'nao' + i })).status, 403);
  assert.equal((await post(login, { usuario: 'bia', senha: 'certinha1' })).status, 429);
  const t0 = 1e12; registrarErro('x', '1.1.1.1', t0);
  assert.ok(!bloqueado('x', '1.1.1.1', t0 + 16 * 60 * 1000));
});

test('sem ACESSOS_SHEET_ID o login por senha fica desligado', async () => {
  process.env.ACESSOS_SHEET_ID = '';
  assert.equal((await chamar(sessao)).body.senha, false);
  assert.equal((await post(login, { usuario: 'a', senha: 'b' })).status, 400);
});
