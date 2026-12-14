import { JWT } from 'google-auth-library';

let cliente = null;

function credenciais() {
  const bruto = String(process.env.GOOGLE_SERVICE_ACCOUNT || '').trim();
  if (!bruto) throw new Error('GOOGLE_SERVICE_ACCOUNT não configurada.');
  // aceita o JSON da chave colado direto ou em base64
  const txt = bruto.startsWith('{') ? bruto : Buffer.from(bruto, 'base64').toString('utf8');
  const j = JSON.parse(txt);
  return { email: j.client_email, key: j.private_key };
}

async function requestReal(opts) {
  if (!cliente) {
    const { email, key } = credenciais();
    cliente = new JWT({ email, key, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  }
  const r = await cliente.request({ ...opts, retry: true });
  return r.data;
}

// Os testes trocam deps.request por uma planilha falsa em memória.
export const deps = { request: requestReal };
export const google = opts => deps.request(opts);
