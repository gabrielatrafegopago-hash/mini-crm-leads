import { config, ErroPublico } from './_lib/config.js';
import { assinar, cookieSessao, permitido, validarGoogle } from './_lib/auth.js';
import { corpo, exigir, json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  if (!exigir(req, res, 'POST', { login: false })) return;
  const cfg = config();
  const { credential } = corpo(req);
  if (!credential || typeof credential !== 'string') throw new ErroPublico('Login inválido.', 400);
  const p = await validarGoogle(credential, cfg.googleClientId);
  if (!p.email_verified || !permitido(p.email, cfg.emails))
    throw new ErroPublico(`A conta ${p.email} não tem acesso a este CRM. Peça para liberarem seu e-mail.`, 403);
  const usuario = { email: p.email.toLowerCase(), nome: p.name || p.email };
  res.setHeader('Set-Cookie', cookieSessao(assinar(usuario, cfg.sessionSecret)));
  json(res, 200, { ok: true, usuario });
});
