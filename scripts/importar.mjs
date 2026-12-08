// Importa as planilhas de uma pasta (ex.: C:\Origem) para o banco na nuvem.
// Uso: npm run importar -- "C:\Origem"        (lê só arquivos novos ou alterados)
//      npm run importar -- "C:\Origem" --tudo  (reimporta todos)
// Precisa de DATABASE_URL no .env (usuário com permissão de escrita).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { conectar, descreverConexao } from './banco.mjs';
import { TIPOS, tipoDoArquivo, todasColunas } from '../web/src/motor/tipos.js';
import { ehExcel, lerPlanilha } from '../web/src/motor/planilha.js';

const args = process.argv.slice(2);
const forcar = args.includes('--tudo');
const pasta = args.find((a) => !a.startsWith('--')) ?? 'C:\\Origem';
const LOTE = 2000; // linhas por envio

const ehFormatoAntigo = (nome) => /\.(xls|xlsb|csv)$/i.test(nome) && tipoDoArquivo(nome) && !nome.startsWith('~$');
const agora = () => new Date().toISOString();
const n = (v) => Number(v).toLocaleString('pt-BR');

if (!fs.existsSync(pasta)) {
  console.error(`Pasta não encontrada: ${pasta}`);
  process.exit(1);
}

async function gravar(db, tipo, nomeArquivo, linhas) {
  const t = TIPOS[tipo];
  const cols = todasColunas(tipo).map((c) => c.col);
  const listaCols = cols.map((c) => `"${c}"`).join(',');
  const chave = (r) => t.chaveDocumento.map((k) => r[k] ?? '').join('|');
  const exprChave = t.chaveDocumento.map((k) => `COALESCE("${k}",'')`).join(` || '|' || `);

  await db.query('BEGIN');
  try {
    // 1) remove o que veio antes deste mesmo arquivo
    await db.query(`DELETE FROM ${t.tabela} WHERE arquivo = $1`, [nomeArquivo]);
    // 2) documentos deste arquivo que vieram de OUTRO arquivo são substituídos (sem duplicar)
    const chaves = [...new Set(linhas.map(chave))];
    const { rowCount: substituidas } = await db.query(`DELETE FROM ${t.tabela} WHERE (${exprChave}) = ANY($1::text[])`, [chaves]);
    // 3) insere em lotes
    for (let i = 0; i < linhas.length; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE).map((r) => {
        const o = { arquivo: nomeArquivo };
        for (const c of cols) o[c] = r[c] ?? null;
        return o;
      });
      await db.query(
        `INSERT INTO ${t.tabela} (${listaCols}, arquivo)
         SELECT ${listaCols}, arquivo FROM json_populate_recordset(NULL::${t.tabela}, $1::json)`,
        [JSON.stringify(lote)]
      );
      process.stdout.write(`\r  enviando ${n(Math.min(i + LOTE, linhas.length))} de ${n(linhas.length)} linhas…`);
    }
    await db.query('COMMIT');
    process.stdout.write('\n');
    return { substituidas };
  } catch (e) {
    await db.query('ROLLBACK');
    process.stdout.write('\n');
    throw e;
  }
}

const db = conectar();
let idImp;
const detalhes = [];
let status = 'ok';

try {
  await db.connect();
  console.log(`Conectado em ${descreverConexao()}`);
  console.log(`Lendo a pasta ${pasta}${forcar ? ' (reimportando tudo)' : ''}\n`);
  idImp = (await db.query('INSERT INTO importacoes (inicio, origem, status) VALUES ($1, $2, $3) RETURNING id', [agora(), `pasta ${path.basename(pasta) || pasta}`, 'rodando'])).rows[0].id;

  const nomes = fs.readdirSync(pasta).sort((a, b) => a.localeCompare(b));
  for (const nome of nomes.filter(ehFormatoAntigo)) {
    detalhes.push({ arquivo: nome, situacao: 'ignorado', mensagem: 'Formato antigo: abra no Excel e use "Salvar como" → .xlsx' });
    console.log(`! ${nome}: formato não suportado (salve como .xlsx)`);
  }

  for (const nome of nomes.filter(ehExcel)) {
    const tipo = tipoDoArquivo(nome);
    if (!tipo) continue;
    const caminho = path.join(pasta, nome);
    const st = fs.statSync(caminho);
    const modificado = st.mtime.toISOString();
    const anterior = (await db.query('SELECT hash, tamanho, modificado_em FROM arquivos WHERE nome = $1', [nome])).rows[0];
    if (!forcar && anterior && Number(anterior.tamanho) === st.size && anterior.modificado_em === modificado) {
      detalhes.push({ arquivo: nome, tipo, situacao: 'sem alteração' });
      console.log(`= ${nome}: sem alteração`);
      continue;
    }
    try {
      const buffer = fs.readFileSync(caminho);
      const hash = crypto.createHash('sha256').update(buffer).digest('hex');
      if (!forcar && anterior && anterior.hash === hash) {
        await db.query('UPDATE arquivos SET tamanho = $1, modificado_em = $2 WHERE nome = $3', [st.size, modificado, nome]);
        detalhes.push({ arquivo: nome, tipo, situacao: 'sem alteração' });
        console.log(`= ${nome}: sem alteração`);
        continue;
      }
      console.log(`> ${nome} (${TIPOS[tipo].titulo})`);
      const { linhas, faltando } = await lerPlanilha(buffer, tipo);
      const r = await gravar(db, tipo, nome, linhas);
      await db.query(
        `INSERT INTO arquivos (nome, tipo, hash, tamanho, modificado_em, importado_em, linhas) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (nome) DO UPDATE SET tipo=excluded.tipo, hash=excluded.hash, tamanho=excluded.tamanho,
           modificado_em=excluded.modificado_em, importado_em=excluded.importado_em, linhas=excluded.linhas`,
        [nome, tipo, hash, st.size, modificado, agora(), linhas.length]
      );
      detalhes.push({
        arquivo: nome,
        tipo,
        situacao: anterior ? 'atualizado' : 'novo',
        linhas: linhas.length,
        substituidas: r.substituidas,
        aviso: faltando.length ? `Colunas não encontradas: ${faltando.join(', ')}` : undefined,
      });
      console.log(`  ok: ${n(linhas.length)} linhas${r.substituidas ? ` (${n(r.substituidas)} linhas de outros arquivos substituídas)` : ''}`);
      if (faltando.length) console.log(`  aviso: colunas não encontradas: ${faltando.join(', ')}`);
    } catch (e) {
      status = 'com erros';
      detalhes.push({ arquivo: nome, tipo, situacao: 'erro', mensagem: e.message });
      console.log(`  ERRO: ${e.message}`);
    }
  }
  if (detalhes.some((d) => d.situacao === 'ignorado') && status === 'ok') status = 'com avisos';
} catch (e) {
  status = 'com erros';
  detalhes.push({ situacao: 'erro', mensagem: e.message });
  console.error(`\nFalhou: ${e.message}`);
  process.exitCode = 1;
} finally {
  const importados = detalhes.filter((d) => d.situacao === 'novo' || d.situacao === 'atualizado');
  const resumo = importados.length
    ? `${importados.length} arquivo(s) importado(s), ${n(importados.reduce((s, d) => s + d.linhas, 0))} linhas`
    : detalhes.some((d) => d.situacao === 'erro')
      ? 'Erro ao importar'
      : !detalhes.length
        ? 'Nenhum arquivo geral.prop / geral.pv / geral.nf encontrado'
        : 'Nenhuma alteração encontrada';
  if (idImp) {
    await db
      .query('UPDATE importacoes SET fim = $1, status = $2, resumo = $3, detalhes = $4 WHERE id = $5', [agora(), status, resumo, JSON.stringify(detalhes), idImp])
      .catch(() => {});
  }
  console.log(`\n${resumo}.`);
  await db.end().catch(() => {});
}
