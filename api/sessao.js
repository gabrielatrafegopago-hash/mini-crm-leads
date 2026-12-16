import { config } from './_lib/config.js';
import { sessaoDe } from './_lib/auth.js';
import { json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  const cfg = config();
  json(res, 200, { ok: true, modo: 'api', cliente: cfg.cliente, logo: cfg.logo, cor: cfg.cor, googleClientId: cfg.googleClientId, senha: !!cfg.acessosId, usuario: await sessaoDe(req, cfg) });
});
