import { config } from './_lib/config.js';
import { carregar } from './_lib/planilha.js';
import { exigir, json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  if (!(await exigir(req, res, 'GET'))) return;
  json(res, 200, { ok: true, dados: await carregar(config()) });
});
