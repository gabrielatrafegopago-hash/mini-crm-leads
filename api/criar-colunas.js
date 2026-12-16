import { config } from './_lib/config.js';
import { criarColunas } from './_lib/planilha.js';
import { corpo, exigir, json, tratar } from './_lib/http.js';

export default tratar(async (req, res) => {
  if (!(await exigir(req, res, 'POST'))) return;
  json(res, 200, { ok: true, dados: await criarColunas(config(), corpo(req).titulos) });
});
