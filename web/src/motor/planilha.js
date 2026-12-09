// Leitura das planilhas Excel (usada pelo comando de importação que roda no seu PC).
import ExcelJS from 'exceljs';
import { TIPOS, limpa } from './tipos.js';

const normaliza = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export const ehExcel = (nome) => /\.(xlsx|xlsm)$/i.test(nome) && !nome.startsWith('~$');

async function hash(buffer) {
  const d = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- conversão de valores ----------

function valorCelula(v) {
  if (v == null) return null;
  if (typeof v === 'object') {
    if (v instanceof Date) return v;
    if ('result' in v) return v.result;
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return v.text;
    if ('error' in v) return null;
  }
  return v;
}

function paraNumero(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');

function paraData(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number') return paraData(new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000)));
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function converter(valor, tipo) {
  const v = valorCelula(valor);
  if (tipo === 'numero') return paraNumero(v);
  if (tipo === 'data') return paraData(v);
  if (v instanceof Date) return paraData(v);
  const s = limpa(v);
  return s === '' ? null : s;
}

// ---------- leitura ----------

export async function lerPlanilha(buffer, tipo) {
  const t = TIPOS[tipo];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 1) ?? wb.worksheets[0];
  if (!ws) throw new Error('Planilha vazia');

  const posicao = {};
  ws.getRow(1).values.forEach((h, i) => {
    const k = normaliza(valorCelula(h));
    if (k && !(k in posicao)) posicao[k] = i;
  });

  const faltando = t.colunas.filter((c) => !(normaliza(c.header) in posicao)).map((c) => c.header);
  const obrigatorias = ['data', 'total', ...t.chaveDocumento];
  const faltandoObrig = t.colunas.filter((c) => obrigatorias.includes(c.col) && faltando.includes(c.header));
  if (faltandoObrig.length) throw new Error(`Colunas obrigatórias não encontradas: ${faltandoObrig.map((c) => c.header).join(', ')}`);

  const linhas = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const vals = row.values;
    const r = {};
    let vazia = true;
    for (const c of t.colunas) {
      const idx = posicao[normaliza(c.header)];
      const v = idx ? converter(vals[idx], c.tipo) : null;
      if (v != null) vazia = false;
      r[c.col] = v;
    }
    if (vazia) return;
    t.transformar?.(r);
    for (const d of t.derivadas) r[d.col] = d.calc(r);
    linhas.push(r);
  });
  return { linhas, faltando };
}

