import { config, ErroPublico } from './_lib/config.js';
import { assinar, cookieSessao, eAdmin, permitido, validarGoogle } from './_lib/auth.js';
import { bloqueado, conferirSenha, lerUsuarios, limparErros, registrarErro, versaoSenha } from './_lib/acessos.js';
import { corpo, exigir, json, tratar } from './_lib/http.js';

const ipDe = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();

export default tratar(async (req, res) => {
  if (!(await exigir(req, res, 'POST', { login: false }))) return;
  const cfg = config();
  const b = corpo(req);

  // usuário e senha
  if (b.usuario !== undefined || b.senha !== undefined) {
    if (!cfg.acessosId) throw new ErroPublico('O login com usuário e senha não está ligado neste CRM.', 400);
    const usuario = String(b.usuario || '').trim().toLowerCase().slice(0, 60);
    const senha = String(b.senha || '').slice(0, 200);
    const ip = ipDe(req);
    if (!usuario || !senha) throw new ErroPublico('Preencha usuário e senha.', 400);
    if (bloqueado(usuario, ip)) throw new ErroPublico('Muitas tentativas erradas. Espere 15 minutos e tente de novo.', 429);
    const u = (await lerUsuarios(cfg, { fresco: true })).find(x => x.usuario === usuario && x.ativo && x.hash);
    const ok = conferirSenha(senha, u?.hash);          // confere mesmo sem usuário, para não revelar quem existe
    if (!u || !ok) { registrarErro(usuario, ip); throw new ErroPublico('Usuário ou senha incorretos.', 403); }
    limparErros(usuario);
    res.setHeader('Set-Cookie', cookieSessao(assinar({ email: u.usuario, nome: u.nome || u.usuario, via: 'senha', v: versaoSenha(u.hash) }, cfg.sessionSecret)));
    return json(res, 200, { ok: true, usuario: { email: u.usuario, nome: u.nome || u.usuario, via: 'senha', admin: u.papel === 'admin' } });
  }

  // conta Google
  const { credential } = b;
  if (!credential || typeof credential !== 'string') throw new ErroPublico('Login inválido.', 400);
  const p = await validarGoogle(credential, cfg.googleClientId);
  if (!p.email_verified || !permitido(p.email, cfg.emails))
    throw new ErroPublico(`A conta ${p.email} não tem acesso a este CRM. Peça para liberarem seu e-mail.`, 403);
  const email = p.email.toLowerCase();
  const usuario = { email, nome: p.name || p.email };
  res.setHeader('Set-Cookie', cookieSessao(assinar(usuario, cfg.sessionSecret)));
  json(res, 200, { ok: true, usuario: { ...usuario, via: 'google', admin: eAdmin(email, cfg) } });
});
