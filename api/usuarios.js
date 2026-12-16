// Tela de administração dos acessos com usuário e senha.
// GET: lista (só admin). POST {acao}: criar, redefinir, papel, remover (só admin) e minha-senha (quem entrou com senha).
import { config, ErroPublico } from './_lib/config.js';
import { assinar, cookieSessao } from './_lib/auth.js';
import { conferirSenha, gerarHash, gravarUsuario, lerUsuarios, normUsuario, senhaAleatoria, validarSenha, versaoSenha } from './_lib/acessos.js';
import { corpo, exigir, json, tratar } from './_lib/http.js';

const publico = u => ({ usuario: u.usuario, nome: u.nome, papel: u.papel, atualizado: u.atualizado });
const nomeOk = n => String(n || '').trim().slice(0, 80);

export default tratar(async (req, res) => {
  const cfg = config();
  if (req.method === 'GET') {
    if (!(await exigir(req, res, 'GET', { admin: true }))) return;
    const us = await lerUsuarios(cfg, { fresco: true });
    return json(res, 200, { ok: true, usuarios: us.filter(u => u.ativo && u.hash).map(publico).sort((a, b) => a.usuario.localeCompare(b.usuario)) });
  }

  const b = corpo(req);
  const acao = String(b.acao || '');

  if (acao === 'minha-senha') {
    const eu = await exigir(req, res, 'POST');
    if (!eu) return;
    if (eu.via !== 'senha') throw new ErroPublico('Quem entra com a conta Google não tem senha no CRM.');
    const u = (await lerUsuarios(cfg, { fresco: true })).find(x => x.usuario === eu.email && x.ativo);
    if (!u || !conferirSenha(String(b.atual || ''), u.hash)) throw new ErroPublico('A senha atual não confere.', 403);
    const nova = validarSenha(b.nova);
    const salvo = await gravarUsuario(cfg, { ...u, hash: gerarHash(nova) });
    // a sessão continua aberta com a senha nova; as outras sessões desse usuário caem
    res.setHeader('Set-Cookie', cookieSessao(assinar({ email: salvo.usuario, nome: salvo.nome || salvo.usuario, via: 'senha', v: versaoSenha(salvo.hash) }, cfg.sessionSecret)));
    return json(res, 200, { ok: true });
  }

  const eu = await exigir(req, res, 'POST', { admin: true });
  if (!eu) return;
  const us = await lerUsuarios(cfg, { fresco: true });

  if (acao === 'criar') {
    const usuario = normUsuario(b.usuario);
    const existente = us.find(x => x.usuario === usuario);
    if (existente && existente.ativo && existente.hash) throw new ErroPublico(`Já existe o usuário ${usuario}.`, 409);
    const gerada = !String(b.senha || '').trim();
    const senha = gerada ? senhaAleatoria() : validarSenha(b.senha);
    const u = await gravarUsuario(cfg, { linha: existente?.linha, usuario, nome: nomeOk(b.nome) || usuario, hash: gerarHash(senha), papel: b.papel === 'admin' ? 'admin' : 'usuario', ativo: true });
    return json(res, 200, { ok: true, usuario: publico(u), senha: gerada ? senha : undefined });
  }

  const usuario = String(b.usuario || '').trim().toLowerCase();
  const u = us.find(x => x.usuario === usuario && x.ativo && x.hash);
  if (!u) throw new ErroPublico('Usuário não encontrado.', 404);
  const souEu = eu.via === 'senha' && eu.email === u.usuario;

  if (acao === 'redefinir') {
    const gerada = !String(b.senha || '').trim();
    const senha = gerada ? senhaAleatoria() : validarSenha(b.senha);
    await gravarUsuario(cfg, { ...u, hash: gerarHash(senha) });
    return json(res, 200, { ok: true, senha: gerada ? senha : undefined });
  }
  if (acao === 'papel') {
    if (souEu) throw new ErroPublico('Você não pode mudar o seu próprio papel.');
    const salvo = await gravarUsuario(cfg, { ...u, papel: b.papel === 'admin' ? 'admin' : 'usuario' });
    return json(res, 200, { ok: true, usuario: publico(salvo) });
  }
  if (acao === 'remover') {
    if (souEu) throw new ErroPublico('Você não pode remover o seu próprio acesso.');
    await gravarUsuario(cfg, { ...u, hash: '', ativo: false });
    return json(res, 200, { ok: true });
  }
  throw new ErroPublico('Ação desconhecida.');
});
