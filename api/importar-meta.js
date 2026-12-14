import crypto from 'node:crypto';
import { config, ErroPublico } from './_lib/config.js';
import { buscarLeads } from './_lib/meta.js';
import { gravarLeads } from './_lib/planilha.js';
import { json, tratar } from './_lib/http.js';

// Chamado pelo agendador (cron-job.org) com o cabeçalho  Authorization: Bearer <CRON_SECRET>
export default tratar(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return json(res, 405, { ok: false, erro: 'Método não permitido.' }); }
  const cfg = config();
  const dado = Buffer.from(String(req.headers.authorization || ''));
  const certo = Buffer.from('Bearer ' + cfg.cronSecret);
  if (cfg.cronSecret.length < 32 || dado.length !== certo.length || !crypto.timingSafeEqual(dado, certo))
    return json(res, 401, { ok: false, erro: 'Não autorizado.' });
  if (!cfg.meta.ativa) throw new ErroPublico('Importação desligada (META_IMPORTAR não é true).', 400);
  const leads = await buscarLeads(cfg.meta);
  const r = await gravarLeads(cfg, leads);
  json(res, 200, { ok: true, recebidos: leads.length, ...r });
});
