// Banco de dados na nuvem (Postgres no Supabase), consultado pela API do Supabase com a chave
// PUBLISHABLE (pública por natureza). Ela só consegue LER: no banco, o papel "anon" não tem
// permissão de gravar, e as consultas rodam em funções somente leitura (veja migrations/0001).
// Quem entra com e-mail e senha e está liberado como importador também grava, mas só pelas
// funções imp_* (migrations/0002), que conferem a permissão no próprio banco.
//
// Consultas pedidas no mesmo instante são juntadas e enviadas numa única chamada (menos espera).

/* global __SUPABASE_URL__, __SUPABASE_KEY__ */
const URL_API = (__SUPABASE_URL__ || '').replace(/\/+$/, '');
const CHAVE = __SUPABASE_KEY__;

export const bancoConfigurado = !!(URL_API && CHAVE);
const MAX_LOTE = 40;

// Token de quem está logado (vem da tela). Sem ele, as chamadas usam só a chave pública.
let token = null;
export function definirSessao(t) {
  token = t || null;
}

// Troca cada "?" (fora de textos entre aspas) pelo parâmetro correspondente, lido do jsonb $1.
function placeholders(texto, params) {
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
    } else if (ch === '?') {
      const v = params[i];
      const ref = `($1->>${i++})`;
      out += v == null ? 'NULL' : typeof v === 'number' ? `(${ref}::${Number.isInteger(v) ? 'bigint' : 'float8'})` : ref;
    } else out += ch;
  }
  return out;
}

function converter(linhas, arrayMode) {
  if (!arrayMode) return linhas;
  const colunas = linhas.length ? Object.keys(linhas[0]) : [];
  return { colunas, linhas: linhas.map((l) => colunas.map((c) => l[c])) };
}

export async function rpc(funcao, corpo) {
  let res;
  const headers = { apikey: CHAVE, 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    res = await fetch(`${URL_API}/rest/v1/rpc/${funcao}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(corpo),
    });
  } catch (e) {
    throw new Error(`Não foi possível conectar ao banco de dados: ${e.message}`);
  }
  const texto = await res.text();
  let dados;
  try { dados = JSON.parse(texto); } catch { dados = null; }
  if (!res.ok) {
    const err = new Error(dados?.message || `Erro do banco (HTTP ${res.status}): ${texto.slice(0, 200)}`);
    err.code = dados?.code;
    err.status = res.status;
    throw err;
  }
  return dados;
}

let fila = [];
let agendado = false;

async function enviar(lote) {
  if (lote.length === 1) {
    const p = lote[0];
    try {
      p.ok(converter(await rpc('consultar', { consulta: p.texto, parametros: p.params }), p.arrayMode));
    } catch (e) {
      p.falha(e);
    }
    return;
  }
  try {
    const res = await rpc('consultar_lote', { consultas: lote.map((p) => ({ q: p.texto, p: p.params })) });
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
  if (!bancoConfigurado) return Promise.reject(new Error('Banco de dados não configurado neste site (faltam SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no build).'));
  const limpo = texto.trim().replace(/;\s*$/, '');
  return new Promise((ok, falha) => {
    fila.push({ texto: params.length ? placeholders(limpo, params) : limpo, params, arrayMode, ok, falha });
    if (!agendado) {
      agendado = true;
      setTimeout(descarregar, 0);
    }
  });
}

/** Primeira linha do resultado. */
export const um = async (texto, params = []) => (await q(texto, params))[0];
