import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { ErroPublico } from './config.js';
import { lerUsuarios, versaoSenha } from './acessos.js';

const COOKIE = 'crm_session';
const DURACAO = 7 * 24 * 3600; // 7 dias

function segredo(s) {
  if (!s || s.length < 32) throw new Error('SESSION_SECRET ausente ou curto (mínimo 32 caracteres).');
  return s;
}

export function assinar(dados, s, agora = Date.now()) {
  const corpo = Buffer.from(JSON.stringify({ ...dados, exp: Math.floor(agora / 1000) + DURACAO })).toString('base64url');
  const sig = crypto.createHmac('sha256', segredo(s)).update(corpo).digest('base64url');
  return corpo + '.' + sig;
}

export function verificar(token, s, agora = Date.now()) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [corpo, sig] = token.split('.');
  const esperado = crypto.createHmac('sha256', segredo(s)).update(corpo).digest();
  let recebido;
  try { recebido = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (recebido.length !== esperado.length || !crypto.timingSafeEqual(recebido, esperado)) return null;
  let d;
  try { d = JSON.parse(Buffer.from(corpo, 'base64url').toString()); } catch { return null; }
  if (!d.exp || d.exp * 1000 < agora) return null;
  return d;
}

/** Lista de e-mails liberados: e-mail exato ou "@dominio.com.br" para um domínio inteiro. */
export function permitido(email, lista) {
  email = String(email || '').toLowerCase().trim();
  if (!email) return false;
  if (lista.includes('*')) return true;              // * = qualquer conta Google verificada
  return lista.some(p => p.startsWith('@') ? email.endsWith(p) : email === p);
}

export async function validarGoogle(credential, clientId) {
  if (!clientId) throw new ErroPublico('Login não configurado (GOOGLE_CLIENT_ID).', 500);
  try {
    const t = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
    return t.getPayload();
  } catch {
    throw new ErroPublico('Não foi possível confirmar o login do Google. Tente de novo.', 401);
  }
}

function lerCookie(req, nome) {
  const c = String(req.headers.cookie || '');
  for (const parte of c.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return '';
}

export const eAdmin = (email, cfg) => !!email && cfg.admins.length > 0 && permitido(email, cfg.admins);

export async function sessaoDe(req, cfg) {
  const d = verificar(lerCookie(req, COOKIE), cfg.sessionSecret);
  if (!d) return null;
  if (d.via === 'senha') {
    // usuário removido, desativado ou com senha trocada perde o acesso (a lista é relida a cada 30 s)
    if (!cfg.acessosId) return null;
    const u = (await lerUsuarios(cfg)).find(x => x.usuario === d.email && x.ativo && x.hash);
    if (!u || versaoSenha(u.hash) !== d.v) return null;
    return { email: u.usuario, nome: u.nome || u.usuario, via: 'senha', admin: u.papel === 'admin' };
  }
  // quem foi tirado da lista perde o acesso na hora, mesmo com sessão aberta
  if (!permitido(d.email, cfg.emails)) return null;
  return { email: d.email, nome: d.nome || '', via: 'google', admin: eAdmin(d.email, cfg) };
}

export function cookieSessao(token) {
  const seguro = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DURACAO}${seguro}`;
}
export function cookieSair() {
  const seguro = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${seguro}`;
}
