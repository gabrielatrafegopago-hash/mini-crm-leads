// Login com usuário e senha. Os acessos ficam numa planilha separada e fechada (ACESSOS_SHEET_ID),
// compartilhada só com a conta de serviço — nunca na planilha de leads, que pode estar aberta por link.
// A senha nunca é guardada: só o resultado do scrypt com um sal aleatório por usuário.
import crypto from 'node:crypto';
import { google } from './google.js';
import { ErroPublico } from './config.js';

const B = 'https://sheets.googleapis.com/v4/spreadsheets';
export const ABA_ACESSOS = 'Usuarios';
export const CAB_ACESSOS = ['USUARIO', 'NOME', 'SENHA', 'PAPEL', 'ATIVO', 'ATUALIZADO EM'];
const SCRYPT = { N: 16384, r: 8, p: 1 };

/* ---------- senha ---------- */
export function gerarHash(senha) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(senha), sal, 32, SCRYPT);
  return `scrypt$${sal.toString('base64url')}$${h.toString('base64url')}`;
}
const HASH_FALSO = gerarHash(crypto.randomBytes(12).toString('hex'));
export function conferirSenha(senha, hash) {
  const [t, s, h] = String(hash || HASH_FALSO).split('$');
  if (t !== 'scrypt' || !s || !h) return false;
  const esperado = Buffer.from(h, 'base64url');
  const recebido = crypto.scryptSync(String(senha || ''), Buffer.from(s, 'base64url'), esperado.length, SCRYPT);
  return crypto.timingSafeEqual(esperado, recebido) && !!hash;
}
// muda sempre que a senha muda: sessões abertas com a senha antiga deixam de valer
export const versaoSenha = hash => crypto.createHash('sha256').update(String(hash)).digest('base64url').slice(0, 12);

export function senhaAleatoria() {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(12), b => a[b % a.length]).join('');
}
export function validarSenha(s) {
  s = String(s || '');
  if (s.length < 8) throw new ErroPublico('A senha precisa ter pelo menos 8 caracteres.');
  if (s.length > 200) throw new ErroPublico('Senha longa demais.');
  return s;
}
export function normUsuario(u) {
  u = String(u || '').trim().toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(u)) throw new ErroPublico('Usuário inválido: use de 3 a 60 letras sem acento, números, ponto, hífen ou @.');
  return u;
}

/* ---------- planilha de acessos ---------- */
let cache = null;
const limpar = () => { cache = null; };
export const limparCacheAcessos = limpar;

async function pedir(cfg, opts) {
  if (!cfg.acessosId) throw new ErroPublico('Login com senha não configurado (falta ACESSOS_SHEET_ID na Vercel).', 500);
  try { return await google(opts); } catch (e) {
    const st = e?.response?.status || e?.status;
    if (st === 400 || st === 403 || st === 404)
      throw new ErroPublico(`O CRM não consegue abrir a planilha de acessos. Confira se ela tem a aba "${ABA_ACESSOS}" e está compartilhada com a conta de serviço como Editor.`, 500);
    throw e;
  }
}
const url = (cfg, a1) => `${B}/${cfg.acessosId}/values/${encodeURIComponent(a1)}`;

export async function lerUsuarios(cfg, { fresco = false } = {}) {
  if (!cfg.acessosId) return [];
  if (!fresco && cache && cache.id === cfg.acessosId && Date.now() - cache.t < 30000) return cache.v;
  const d = await pedir(cfg, { url: url(cfg, `'${ABA_ACESSOS}'!A1:F2000`) });
  const vals = d.values || [];
  const v = vals.slice(1).map((r, i) => ({
    linha: i + 2,
    usuario: String(r[0] || '').trim().toLowerCase(),
    nome: String(r[1] || '').trim(),
    hash: String(r[2] || '').trim(),
    papel: String(r[3] || '').trim().toLowerCase() === 'admin' ? 'admin' : 'usuario',
    ativo: !/^n/i.test(String(r[4] || 'sim').trim()),
    atualizado: String(r[5] || '')
  })).filter(u => u.usuario);
  cache = { t: Date.now(), id: cfg.acessosId, v, linhas: vals.length };
  return v;
}

/** Grava a linha de um usuário (nova ou existente). RAW: nada vira fórmula. */
export async function gravarUsuario(cfg, u) {
  const us = await lerUsuarios(cfg, { fresco: true });
  let linha = u.linha;
  if (!linha) {
    if (!cache.linhas) await pedir(cfg, { url: url(cfg, `'${ABA_ACESSOS}'!A1:F1`), method: 'PUT', params: { valueInputOption: 'RAW' }, data: { values: [CAB_ACESSOS] } });
    linha = Math.max(1, cache.linhas || 1, ...us.map(x => x.linha)) + 1;
  }
  const vals = [u.usuario, u.nome || '', u.hash || '', u.papel === 'admin' ? 'admin' : 'usuario', u.ativo === false ? 'NÃO' : 'SIM', new Date().toISOString()];
  await pedir(cfg, { url: url(cfg, `'${ABA_ACESSOS}'!A${linha}:F${linha}`), method: 'PUT', params: { valueInputOption: 'RAW' }, data: { values: [vals] } });
  limpar();
  return { ...u, linha };
}

/* ---------- tentativas erradas ---------- */
// Por instância do servidor: 5 erros seguidos no mesmo usuário (ou 20 no mesmo IP) bloqueiam por 15 minutos.
const erros = new Map();
const JANELA = 15 * 60 * 1000;
function chaves(usuario, ip) { return ['u:' + usuario, 'ip:' + (ip || '?')]; }
export function bloqueado(usuario, ip, agora = Date.now()) {
  return chaves(usuario, ip).some((k, i) => { const e = erros.get(k); return e && agora - e.t < JANELA && e.n >= (i ? 20 : 5); });
}
export function registrarErro(usuario, ip, agora = Date.now()) {
  for (const k of chaves(usuario, ip)) {
    const e = erros.get(k);
    erros.set(k, e && agora - e.t < JANELA ? { n: e.n + 1, t: e.t } : { n: 1, t: agora });
  }
  if (erros.size > 5000) erros.clear();
}
export function limparErros(usuario) { erros.delete('u:' + usuario); }
