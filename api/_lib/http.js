import { config } from './config.js';
import { sessaoDe } from './auth.js';

export function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export function corpo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

/** Confere método, tipo do envio (protege contra envio de outro site) e sessão. Devolve o usuário ou null. */
export async function exigir(req, res, metodo, { login = true, admin = false } = {}) {
  if (req.method !== metodo) {
    res.setHeader('Allow', metodo);
    json(res, 405, { ok: false, erro: 'Método não permitido.' });
    return null;
  }
  if (metodo === 'POST' && !String(req.headers['content-type'] || '').includes('application/json')) {
    json(res, 415, { ok: false, erro: 'Envie JSON.' });
    return null;
  }
  if (!login) return {};
  const u = await sessaoDe(req, config());
  if (!u) { json(res, 401, { ok: false, erro: 'Faça login para continuar.' }); return null; }
  if (admin && !u.admin) { json(res, 403, { ok: false, erro: 'Só quem administra os acessos pode fazer isso.' }); return null; }
  return u;
}

/** Erros esperados (ErroPublico) vão com a mensagem; o resto vira mensagem genérica, sem detalhes internos. */
export const tratar = fn => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (!e.publico) console.error(e);
    json(res, e.status || 500, { ok: false, erro: e.publico ? e.message : 'Erro no servidor. Tente de novo.' });
  }
};
