import { config } from './_lib/config.js';
import { salvar } from './_lib/planilha.js';
import { corpo, exigir, json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  if (!(await exigir(req, res, 'POST'))) return;
  const { row, changes, guard } = corpo(req);
  json(res, 200, { ok: true, row: await salvar(config(), { row: row || null, changes, guard }) });
});
