// Insights calculados automaticamente a partir dos filtros da tela.
// Cada insight: { nivel: 'positivo' | 'alerta' | 'info', titulo, texto, itens?: [{ rotulo, valor, detalhe? }] }

import { abrirBanco } from './db.js';
import { TIPOS } from './tipos.js';
import { montarWhere, resumo, SITUACAO_GANHA, SITUACAO_PERDIDA } from './consultas.js';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const moedaCompacta = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const R$ = (v) => (Math.abs(v ?? 0) >= 100000 ? moedaCompacta.format(v ?? 0) : moeda.format(v ?? 0));
const pct = (v, casas = 1) =>
  `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const sinal = (v, casas = 1) => `${v >= 0 ? '+' : ''}${pct(v, casas)}`;
const pp = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`;
const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const n = (v) => Number(v ?? 0).toLocaleString('pt-BR');

function somarDias(iso, dias) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function porCampo(tipo, w, campo) {
  const db = abrirBanco();
  return new Map(
    db
      .prepare(`SELECT COALESCE("${campo}", '(vazio)') AS k, SUM(total) AS v FROM ${TIPOS[tipo].tabela} ${w.sql} GROUP BY 1`)
      .all(...w.params)
      .map((r) => [r.k, r.v ?? 0])
  );
}

function dataReferencia(tipo, f) {
  const db = abrirBanco();
  const max = db.prepare(`SELECT MAX(data) AS m FROM ${TIPOS[tipo].tabela}`).get().m;
  return f.ate && f.ate < max ? f.ate : max;
}

const NOME_VALOR = { propostas: 'em propostas', pedidos: 'em pedidos', notas: 'faturados' };

// ---------- insights comuns ----------

function variacaoPeriodo(tipo, r) {
  const a = r.atual.valor;
  const b = r.anterior.valor;
  if (!a && !b) return null;
  if (!b) {
    return { nivel: 'info', titulo: 'Período sem base de comparação', texto: `${R$(a)} ${NOME_VALOR[tipo]} no período. Não há dados no mesmo período do ano anterior.` };
  }
  const v = a / b - 1;
  return {
    nivel: v > 0.05 ? 'positivo' : v < -0.05 ? 'alerta' : 'info',
    titulo: `${sinal(v)} vs. mesmo período do ano anterior`,
    texto: `${R$(a)} ${NOME_VALOR[tipo]} no período, contra ${R$(b)} no mesmo intervalo do ano anterior. ` +
      `Foram ${n(r.atual.documentos)} documentos (${n(r.anterior.documentos)} antes) e ${n(r.atual.clientes)} clientes (${n(r.anterior.clientes)} antes).`,
  };
}

function concentracao(tipo, w) {
  const vals = [...porCampo(tipo, w, 'cliente').values()].filter((v) => v > 0).sort((a, b) => b - a);
  const total = vals.reduce((s, v) => s + v, 0);
  if (vals.length < 5 || !total) return null;
  const top10 = vals.slice(0, 10).reduce((s, v) => s + v, 0) / total;
  let acum = 0;
  let k = 0;
  while (k < vals.length && acum / total < 0.8) acum += vals[k++];
  return {
    nivel: top10 > 0.5 ? 'alerta' : 'info',
    titulo: `Os 10 maiores clientes são ${pct(top10, 0)} do valor`,
    texto: `${n(k)} de ${n(vals.length)} clientes (${pct(k / vals.length, 0)}) respondem por 80% do valor no período (curva A).` +
      (top10 > 0.5 ? ' A carteira está concentrada: perder um grande cliente teria impacto alto.' : ''),
  };
}

function variacaoClientes(tipo, w, wAnt) {
  const atual = porCampo(tipo, w, 'cliente');
  const ant = porCampo(tipo, wAnt, 'cliente');
  const nomes = new Set([...atual.keys(), ...ant.keys()]);
  const deltas = [...nomes].map((c) => ({ c, a: atual.get(c) ?? 0, b: ant.get(c) ?? 0 })).map((x) => ({ ...x, d: x.a - x.b }));
  const sobe = deltas.filter((x) => x.d > 0 && x.b > 0).sort((a, b) => b.d - a.d).slice(0, 5);
  const desce = deltas.filter((x) => x.d < 0 && x.a > 0).sort((a, b) => a.d - b.d).slice(0, 5);
  const fmt = (x) => ({ rotulo: x.c, valor: `${x.d > 0 ? '+' : ''}${R$(x.d)}`, detalhe: `${R$(x.b)} → ${R$(x.a)}` });
  const out = [];
  if (sobe.length) out.push({ nivel: 'positivo', titulo: 'Clientes que mais cresceram', texto: 'Diferença contra o mesmo período do ano anterior (sem contar clientes novos).', itens: sobe.map(fmt) });
  if (desce.length) out.push({ nivel: 'alerta', titulo: 'Clientes que mais caíram (e ainda compram)', texto: 'Diferença contra o mesmo período do ano anterior.', itens: desce.map(fmt) });

  const sumiram = deltas.filter((x) => x.a <= 0 && x.b > 0).sort((a, b) => b.b - a.b);
  if (sumiram.length) {
    out.push({
      nivel: 'alerta',
      titulo: `${n(sumiram.length)} clientes do ano anterior sem movimento neste período`,
      texto: `Eles somaram ${R$(sumiram.reduce((s, x) => s + x.b, 0))} no mesmo período do ano anterior e nada agora. Maiores:`,
      itens: sumiram.slice(0, 5).map((x) => ({ rotulo: x.c, valor: R$(x.b), detalhe: 'no ano anterior' })),
    });
  }
  return out;
}

function novosClientes(tipo, f) {
  if (!f.de) return null;
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const wTudo = montarWhere(tipo, f, { semPeriodo: true });
  const wPer = montarWhere(tipo, f);
  const primeiras = db
    .prepare(`SELECT cliente, MIN(data) AS primeira FROM ${t.tabela} ${wTudo.sql} GROUP BY cliente HAVING MIN(data) >= ?`)
    .all(...wTudo.params, f.de);
  if (!primeiras.length) return null;
  const novos = new Set(primeiras.map((p) => p.cliente));
  const valores = porCampo(tipo, wPer, 'cliente');
  const lista = [...novos].map((c) => ({ c, v: valores.get(c) ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  if (!lista.length) return null;
  const minData = db.prepare(`SELECT MIN(data) AS m FROM ${t.tabela}`).get().m;
  return {
    nivel: 'positivo',
    titulo: `${n(lista.length)} clientes novos no período`,
    texto: `Primeiro ${tipo === 'notas' ? 'faturamento' : 'pedido'} desde ${dataBR(minData)} (início da base), somando ${R$(lista.reduce((s, x) => s + x.v, 0))}. Maiores:`,
    itens: lista.slice(0, 5).map((x) => ({ rotulo: x.c, valor: R$(x.v) })),
  };
}

function margemBruta(r) {
  const ma = r.atual.valor ? 1 - r.atual.custo / r.atual.valor : null;
  const mb = r.anterior.valor ? 1 - r.anterior.custo / r.anterior.valor : null;
  if (ma == null) return null;
  return {
    nivel: mb != null && ma - mb < -0.02 ? 'alerta' : mb != null && ma - mb > 0.02 ? 'positivo' : 'info',
    titulo: `Margem bruta estimada de ${pct(ma)}`,
    texto: `Calculada como 1 − (custo médio × qtde) ÷ valor.` + (mb != null ? ` No mesmo período do ano anterior foi ${pct(mb)} (${pp(ma - mb)}).` : ''),
  };
}

function mixFornecedor(tipo, w, wAnt) {
  const a = porCampo(tipo, w, 'fornecedor');
  const b = porCampo(tipo, wAnt, 'fornecedor');
  const ta = [...a.values()].reduce((s, v) => s + v, 0);
  const tb = [...b.values()].reduce((s, v) => s + v, 0);
  if (!ta) return null;
  const lista = [...new Set([...a.keys(), ...b.keys()])]
    .map((k) => ({ k, sa: (a.get(k) ?? 0) / ta, sb: tb ? (b.get(k) ?? 0) / tb : 0, va: a.get(k) ?? 0 }))
    .sort((x, y) => y.sa - x.sa);
  const lider = lista[0];
  const itens = lista.slice(0, 6).map((x) => ({
    rotulo: x.k,
    valor: pct(x.sa),
    detalhe: tb ? `${pp(x.sa - x.sb)} vs. ano anterior` : R$(x.va),
  }));
  return {
    nivel: lider.sa > 0.6 ? 'alerta' : 'info',
    titulo: `${lider.k} representa ${pct(lider.sa, 0)} do valor`,
    texto: lider.sa > 0.6 ? 'Dependência alta de um único fornecedor. Participação por fornecedor:' : 'Participação por fornecedor:',
    itens,
  };
}

// ---------- específicos ----------

function clientesInativos(tipo, f) {
  const db = abrirBanco();
  const t = TIPOS[tipo];
  const ref = dataReferencia(tipo, f);
  if (!ref) return null;
  const w = montarWhere(tipo, f, { semPeriodo: true });
  const limite = somarDias(ref, -90);
  const desde = somarDias(ref, -365);
  const wx = montarWhere(tipo, f, { semPeriodo: true, alias: 'x' });
  const rows = db
    .prepare(
      `WITH ult AS (SELECT cliente, MAX(data) AS ultima FROM ${t.tabela} ${w.sql} GROUP BY cliente)
       SELECT u.cliente, u.ultima, SUM(x.total) AS valor12m
       FROM ult u JOIN ${t.tabela} x ON x.cliente = u.cliente
       ${wx.sql ? `${wx.sql} AND` : 'WHERE'} x.data > date(u.ultima, '-365 days')
         AND u.ultima < ? AND u.ultima >= ?
       GROUP BY u.cliente, u.ultima ORDER BY valor12m DESC`
    )
    .all(...w.params, ...wx.params, limite, desde);
  if (!rows.length) return null;
  return {
    nivel: 'alerta',
    titulo: `${n(rows.length)} clientes sem ${tipo === 'notas' ? 'faturamento' : 'pedido'} há mais de 90 dias`,
    texto: `Compraram nos 12 meses até ${dataBR(ref)}, mas nada desde ${dataBR(limite)}. Juntos somaram ${R$(rows.reduce((s, r) => s + (r.valor12m ?? 0), 0))} nos 12 meses antes da última compra. Prioridade para contato:`,
    itens: rows.slice(0, 6).map((r) => ({ rotulo: r.cliente, valor: R$(r.valor12m), detalhe: `última em ${dataBR(r.ultima)}` })),
  };
}

function pedidosEmAberto(f) {
  const db = abrirBanco();
  const w = montarWhere('pedidos', { ...f, campos: { ...(f.campos ?? {}), status: ['Aberto'] } }, { semPeriodo: true });
  const r = db
    .prepare(`SELECT COUNT(DISTINCT numero) AS docs, SUM(total) AS valor, MIN(data) AS antigo FROM pedidos ${w.sql}`)
    .get(...w.params);
  if (!r.docs) return null;
  const ref = dataReferencia('pedidos', {});
  const velhos = db
    .prepare(`SELECT COUNT(DISTINCT numero) AS docs, SUM(total) AS valor FROM pedidos ${w.sql} ${w.sql ? 'AND' : 'WHERE'} data < ?`)
    .get(...w.params, somarDias(ref, -60));
  const maiores = db
    .prepare(`SELECT numero, cliente, data, SUM(total) AS valor FROM pedidos ${w.sql} GROUP BY numero, cliente, data ORDER BY valor DESC LIMIT 5`)
    .all(...w.params);
  return {
    nivel: velhos.docs ? 'alerta' : 'info',
    titulo: `${n(r.docs)} pedidos em aberto: ${R$(r.valor)}`,
    texto: `Carteira a faturar (todas as datas). ${velhos.docs ? `${n(velhos.docs)} deles (${R$(velhos.valor)}) foram emitidos há mais de 60 dias. ` : ''}O mais antigo é de ${dataBR(r.antigo)}. Maiores:`,
    itens: maiores.map((m) => ({ rotulo: `${m.numero} · ${m.cliente}`, valor: R$(m.valor), detalhe: dataBR(m.data) })),
  };
}

function conversao(r) {
  const taxa = (x) => (x.ganho + x.perdido ? x.ganho / (x.ganho + x.perdido) : null);
  const taxaN = (x) => (x.docsGanhos + x.docsPerdidos ? x.docsGanhos / (x.docsGanhos + x.docsPerdidos) : null);
  const a = taxa(r.atual);
  if (a == null) return null;
  const b = taxa(r.anterior);
  return {
    nivel: b != null && a - b < -0.03 ? 'alerta' : b != null && a - b > 0.03 ? 'positivo' : 'info',
    titulo: `Conversão de ${pct(a)} em valor`,
    texto: `Das propostas já decididas no período, ${R$(r.atual.ganho)} viraram pedido e ${R$(r.atual.perdido)} foram perdidas. ` +
      `Em quantidade, ${pct(taxaN(r.atual) ?? 0)} das propostas foram ganhas.` +
      (b != null ? ` No mesmo período do ano anterior a conversão em valor foi ${pct(b)} (${pp(a - b)}).` : '') +
      ` Ainda há ${R$(r.atual.aberto)} em propostas sem decisão (aguardando, projetos etc.).`,
  };
}

function motivosPerda(rk) {
  const itens = rk.motivo?.itens ?? [];
  const total = rk.motivo?.total ?? 0;
  if (!total) return null;
  const semMotivo = itens.find((i) => i.nome === '(vazio)');
  const principais = itens.filter((i) => i.nome !== '(vazio)' && !i.outros).slice(0, 5);
  const share = semMotivo ? semMotivo.valor / total : 0;
  return {
    nivel: share > 0.3 ? 'alerta' : 'info',
    titulo: principais.length ? `Principal motivo de perda: ${principais[0].nome}` : 'Perdas sem motivo informado',
    texto: `${R$(total)} em propostas perdidas no período.` + (share > 0.05 ? ` ${pct(share, 0)} desse valor está sem motivo registrado.` : ''),
    itens: principais.map((i) => ({ rotulo: i.nome, valor: pct(i.valor / total, 0), detalhe: R$(i.valor) })),
  };
}

function propostasParadas(f) {
  const db = abrirBanco();
  const ref = dataReferencia('propostas', {});
  const corte = somarDias(ref, -30);
  const w = montarWhere('propostas', { ...f, campos: { ...(f.campos ?? {}), situacao: ['Aguardando'] } }, { semPeriodo: true });
  const e = w.sql ? `${w.sql} AND` : 'WHERE';
  const r = db
    .prepare(`SELECT COUNT(DISTINCT numero) AS docs, SUM(total) AS valor FROM propostas ${e} data < ?`)
    .get(...w.params, corte);
  if (!r.docs) return null;
  const maiores = db
    .prepare(
      `SELECT numero, cliente, vendedor, data, SUM(total) AS valor FROM propostas ${e} data < ?
       GROUP BY numero, cliente, vendedor, data ORDER BY valor DESC LIMIT 6`
    )
    .all(...w.params, corte);
  return {
    nivel: 'alerta',
    titulo: `${n(r.docs)} propostas "Aguardando" há mais de 30 dias`,
    texto: `Somam ${R$(r.valor)} (todas as datas, emitidas antes de ${dataBR(corte)}). Vale cobrar retorno ou dar baixa. Maiores:`,
    itens: maiores.map((m) => ({ rotulo: `${m.numero} · ${m.cliente}`, valor: R$(m.valor), detalhe: `${m.vendedor ?? '—'} · ${dataBR(m.data)}` })),
  };
}

function conversaoPor(campo, rotulo, w) {
  const db = abrirBanco();
  const rows = db
    .prepare(
      `SELECT COALESCE("${campo}", '(vazio)') AS k,
        SUM(CASE WHEN situacao IN (${SITUACAO_GANHA.map((s) => `'${s}'`).join(',')}) THEN total ELSE 0 END) AS g,
        SUM(CASE WHEN situacao IN (${SITUACAO_PERDIDA.map((s) => `'${s}'`).join(',')}) THEN total ELSE 0 END) AS p,
        COUNT(DISTINCT CASE WHEN situacao IN (${[...SITUACAO_GANHA, ...SITUACAO_PERDIDA].map((s) => `'${s}'`).join(',')}) THEN numero END) AS d
       FROM propostas ${w.sql} GROUP BY 1`
    )
    .all(...w.params)
    .filter((r) => r.d >= 20 && r.g + r.p > 0)
    .map((r) => ({ ...r, t: r.g / (r.g + r.p) }))
    .sort((a, b) => b.t - a.t);
  if (rows.length < 3) return null;
  const fmt = (r) => ({ rotulo: r.k, valor: pct(r.t, 0), detalhe: `${n(r.d)} decididas · ${R$(r.g)} ganhos` });
  return {
    nivel: 'info',
    titulo: `Conversão por ${rotulo}`,
    texto: `Em valor, considerando só quem teve 20 ou mais propostas decididas no período. Melhores e piores:`,
    itens: [...rows.slice(0, 3).map(fmt), ...rows.slice(-3).reverse().filter((r) => !rows.slice(0, 3).includes(r)).map(fmt)],
  };
}

// ---------- montagem ----------

export function gerarInsights(tipo, f = {}) {
  const r = resumo(tipo, f);
  const w = montarWhere(tipo, f);
  const wAnt = montarWhere(tipo, f, { deslocarAnos: -1 });
  const lista = [];
  const add = (x) => (Array.isArray(x) ? lista.push(...x) : x && lista.push(x));

  add(variacaoPeriodo(tipo, r));
  if (tipo === 'propostas') {
    add(conversao(r));
    add(propostasParadas(f));
    add(motivosPerda(r.rankings));
    add(conversaoPor('vendedor', 'vendedor', w));
    add(conversaoPor('linha', 'linha', w));
    add(concentracao(tipo, w));
  } else {
    if (tipo === 'pedidos') add(pedidosEmAberto(f));
    add(margemBruta(r));
    if (tipo === 'notas') add(clientesInativos(tipo, f));
    add(variacaoClientes(tipo, w, wAnt));
    add(novosClientes(tipo, f));
    add(concentracao(tipo, w));
    add(mixFornecedor(tipo, w, wAnt));
  }
  return lista;
}
