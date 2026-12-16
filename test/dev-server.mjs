// Servidor local para ver o CRM sem Vercel e sem Google: usa a planilha falsa em memória.
// Uso: npm run dev  → http://localhost:3000  (o login é simulado com um cookie de teste)
import http from 'node:http';
import fs from 'node:fs';
import { deps } from '../api/_lib/google.js';
import { assinar } from '../api/_lib/auth.js';
import { criarPlanilha, CAB_TESTE, LINHAS_TESTE } from './fake-sheets.mjs';

const SEG = 'dev-'.padEnd(40, 'x');
Object.assign(process.env, { CLIENTE: 'EBAC', LOGO: '/logos/ebac.webp', PERFIL: 'EBAC', SHEET_ID: 'PLAN', ABA: 'Andamento dos Leads', ALLOWED_EMAILS: 'dev@local.test', ADMINS: 'dev@local.test', ACESSOS_SHEET_ID: 'ACESSOS', SESSION_SECRET: SEG, GOOGLE_CLIENT_ID: '' });
export const plan = criarPlanilha({ titulo: 'Andamento dos Leads', linhas: [CAB_TESTE, ...LINHAS_TESTE] });
export const acessos = criarPlanilha({ id: 'ACESSOS', titulo: 'Usuarios', linhas: [] });   // usuários e senhas (planilha separada)
deps.request = opts => (String(opts.url).includes('/ACESSOS') ? acessos : plan).request(opts);
export const COOKIE_DEV = assinar({ email: 'dev@local.test', nome: 'Dev Local' }, SEG);

const rotas = {};
for (const f of fs.readdirSync(new URL('../api', import.meta.url))) if (f.endsWith('.js')) rotas[f.slice(0, -3)] = (await import(`../api/${f}`)).default;

export const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const m = u.pathname.match(/^\/api\/([\w-]+)$/);
  if (m && rotas[m[1]]) {
    let b = ''; for await (const c of req) b += c;
    req.body = b ? (() => { try { return JSON.parse(b); } catch { return b; } })() : undefined;
    return rotas[m[1]](req, res);
  }
  if (u.pathname === '/') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(fs.readFileSync(new URL('../public/index.html', import.meta.url))); }
  const TIPOS = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };
  const ext = (u.pathname.match(/\.\w+$/) || [''])[0];
  if (TIPOS[ext] && !u.pathname.includes('..')) {
    try { const b = fs.readFileSync(new URL('../public' + decodeURIComponent(u.pathname), import.meta.url)); res.setHeader('Content-Type', TIPOS[ext]); return res.end(b); } catch {}
  }
  res.statusCode = 404; res.end('não encontrado');
});
if (process.argv[1].endsWith('dev-server.mjs')) {
  server.listen(3000, () => console.log('http://localhost:3000  — cookie de login: crm_session=' + COOKIE_DEV));
}
