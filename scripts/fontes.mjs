// De onde vêm as planilhas: uma pasta do computador ou uma pasta do Google Drive.
// Cada fonte devolve uma lista de { nome, tamanho, modificado, ler() → Buffer }.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function pastaLocal(pasta) {
  if (!fs.existsSync(pasta)) throw new Error(`Pasta não encontrada: ${pasta}`);
  return {
    descricao: `pasta ${path.basename(pasta) || pasta}`,
    async listar() {
      return fs.readdirSync(pasta).map((nome) => {
        const caminho = path.join(pasta, nome);
        const st = fs.statSync(caminho);
        return { nome, tamanho: st.size, modificado: st.mtime.toISOString(), ler: async () => fs.readFileSync(caminho) };
      });
    },
  };
}

// ---------------- Google Drive ----------------
// Usa uma "conta de serviço" do Google Cloud com acesso só de leitura à pasta compartilhada com ela.
//   GOOGLE_SERVICE_ACCOUNT_JSON = conteúdo do arquivo .json da conta de serviço
//   DRIVE_PASTA                 = link da pasta (https://drive.google.com/drive/folders/...) ou só o ID
const API = 'https://www.googleapis.com/drive/v3';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PLANILHA_GOOGLE = 'application/vnd.google-apps.spreadsheet';

function idDaPasta(valor) {
  const v = (valor || '').trim();
  const m = v.match(/folders\/([\w-]+)/) || v.match(/[?&]id=([\w-]+)/);
  return m ? m[1] : v;
}

async function token(conta) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const cabeca = b64({ alg: 'RS256', typ: 'JWT' });
  const corpo = b64({ iss: conta.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: conta.token_uri || 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 });
  const assinatura = crypto.createSign('RSA-SHA256').update(`${cabeca}.${corpo}`).sign(conta.private_key, 'base64url');
  const res = await fetch(conta.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabeca}.${corpo}.${assinatura}` }),
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google recusou a conta de serviço: ${dados.error_description || dados.error || res.status}`);
  return dados.access_token;
}

export function googleDrive() {
  const bruto = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const pasta = idDaPasta(process.env.DRIVE_PASTA);
  if (!bruto || !pasta) throw new Error('Faltam GOOGLE_SERVICE_ACCOUNT_JSON e/ou DRIVE_PASTA para ler do Google Drive.');
  let conta;
  try { conta = JSON.parse(bruto); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON não é um JSON válido (cole o conteúdo inteiro do arquivo .json).'); }
  if (!conta.client_email || !conta.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON não parece uma chave de conta de serviço (faltam client_email/private_key).');
  let acesso;
  const chamar = async (url) => {
    acesso ??= await token(conta);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${acesso}` } });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      const msg = d.error?.message || `HTTP ${res.status}`;
      if (res.status === 404) throw new Error(`Pasta ou arquivo não encontrado no Drive. Compartilhe a pasta com ${conta.client_email}. (${msg})`);
      throw new Error(`Erro do Google Drive: ${msg}`);
    }
    return res;
  };
  return {
    descricao: 'Google Drive',
    async listar() {
      const arquivos = [];
      let pagina;
      do {
        const p = new URLSearchParams({
          q: `'${pasta}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id, name, mimeType, size, modifiedTime)',
          pageSize: '1000',
          supportsAllDrives: 'true',
          includeItemsFromAllDrives: 'true',
        });
        if (pagina) p.set('pageToken', pagina);
        const d = await (await chamar(`${API}/files?${p}`)).json();
        arquivos.push(...d.files);
        pagina = d.nextPageToken;
      } while (pagina);
      return arquivos.map((f) => {
        const nativa = f.mimeType === PLANILHA_GOOGLE; // Planilha Google: exportada como .xlsx
        return {
          nome: nativa && !/\.xlsx$/i.test(f.name) ? `${f.name}.xlsx` : f.name,
          tamanho: f.size != null ? Number(f.size) : null,
          modificado: f.modifiedTime,
          ler: async () => {
            const url = nativa ? `${API}/files/${f.id}/export?mimeType=${encodeURIComponent(XLSX)}` : `${API}/files/${f.id}?alt=media&supportsAllDrives=true`;
            return Buffer.from(await (await chamar(url)).arrayBuffer());
          },
        };
      });
    },
  };
}
