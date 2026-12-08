// Banco de dados na nuvem (Postgres na Neon), consultado pela internet com o usuário SOMENTE LEITURA.
// A string de conexão de leitura entra no site na hora do build (variável DATABASE_URL_READONLY);
// ela nunca fica no repositório. A de escrita nunca chega ao navegador.
//
// Consultas pedidas no mesmo instante são juntadas e enviadas numa única chamada (menos espera).
import { neon, neonConfig } from '@neondatabase/serverless';

/* global __DATABASE_URL_READONLY__, __NEON_FETCH_ENDPOINT__ */
const URL_LEITURA = __DATABASE_URL_READONLY__;
if (__NEON_FETCH_ENDPOINT__) neonConfig.fetchEndpoint = () => __NEON_FETCH_ENDPOINT__; // só em testes locais
neonConfig.disableWarningInBrowsers = true;

export const bancoConfigurado = !!URL_LEITURA;
const sql = URL_LEITURA ? neon(URL_LEITURA, { fullResults: true }) : null;

const NUMERICOS = new Set([20, 21, 23, 700, 701, 1700]); // int8, int2, int4, float4, float8, numeric
const MAX_LOTE = 40;

// Converte "?" em $1, $2… (fora de textos entre aspas)
function placeholders(texto) {
  let i = 0;
  let aspas = null;
  let out = '';
  for (const ch of texto) {
    if (aspas) {
      if (ch === aspas) aspas = null;
      out += ch;
    } else if (ch === "'" || ch === '"') {
      aspas = ch;
      out += ch;
    } else if (ch === '?') out += `$${++i}`;
    else out += ch;
  }
  return out;
}

function converter(res, arrayMode) {
  const nums = res.fields.map((f) => NUMERICOS.has(f.dataTypeID));
  const num = (v) => (v == null ? v : typeof v === 'number' ? v : Number(v));
  if (arrayMode) return { colunas: res.fields.map((f) => f.name), linhas: res.rows.map((r) => r.map((v, i) => (nums[i] ? num(v) : v))) };
  return res.rows.map((r) => {
    for (const [i, f] of res.fields.entries()) if (nums[i]) r[f.name] = num(r[f.name]);
    return r;
  });
}

let fila = [];
let agendado = false;

async function enviar(lote) {
  if (lote.length === 1) {
    const p = lote[0];
    try {
      p.ok(converter(await sql.query(p.texto, p.params, { arrayMode: p.arrayMode }), p.arrayMode));
    } catch (e) {
      p.falha(e);
    }
    return;
  }
  try {
    const res = await sql.transaction(
      lote.map((p) => sql.query(p.texto, p.params, { arrayMode: p.arrayMode })),
      { readOnly: true }
    );
    res.forEach((r, i) => lote[i].ok(converter(r, lote[i].arrayMode)));
  } catch {
    // se uma consulta do lote falhar, as outras rodam separadas (cada uma com seu próprio erro)
    await Promise.all(lote.map((p) => enviar([p])));
  }
}

function descarregar() {
  agendado = false;
  const todas = fila;
  fila = [];
  for (let i = 0; i < todas.length; i += MAX_LOTE) enviar(todas.slice(i, i + MAX_LOTE));
}

/** Executa uma consulta; devolve as linhas como objetos. Parâmetros com "?". */
export function q(texto, params = [], { arrayMode = false } = {}) {
  if (!sql) return Promise.reject(new Error('Banco de dados não configurado neste site (falta DATABASE_URL_READONLY no build).'));
  return new Promise((ok, falha) => {
    fila.push({ texto: params.length ? placeholders(texto) : texto, params, arrayMode, ok, falha });
    if (!agendado) {
      agendado = true;
      setTimeout(descarregar, 0);
    }
  });
}

/** Primeira linha do resultado. */
export const um = async (texto, params = []) => (await q(texto, params))[0];
