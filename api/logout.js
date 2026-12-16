import { cookieSair } from './_lib/auth.js';
import { exigir, json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  if (!(await exigir(req, res, 'POST', { login: false }))) return;
  res.setHeader('Set-Cookie', cookieSair());
  json(res, 200, { ok: true });
});
