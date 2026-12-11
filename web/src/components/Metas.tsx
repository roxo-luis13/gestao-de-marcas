import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MESES, moeda, moedaCurta, pct } from '../formato';
import { usePode } from '../permissoes';
import { Anel } from './Kpis';
import {
  ate,
  carregarMetas,
  carregarRealizado,
  Escopo,
  GERAL,
  Meta,
  metaAcumulada,
  metaDe,
  NOMES_OPERACAO,
  nomeMarca,
  Operacao,
  Realizado,
  realizadoDe,
  salvarMetas,
} from '../metas';

type Periodo = 'mes' | 'acumulado' | 'ano';
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Aba Meta: painel (meta × realizado) e, para quem pode, o preenchimento das metas. */
export default function Metas() {
  const podeEditar = usePode('editar_metas');
  const hoje = new Date();
  const anoAtual = hoje.getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [op, setOp] = useState<Operacao>(() => (localStorage.getItem('gm.meta.op') as Operacao) || 'ambas');
  const [parte, setParte] = useState<'painel' | 'preencher'>('painel');
  const [metas, setMetas] = useState<Meta[] | null>(null);
  const [reais, setReais] = useState<Realizado[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => localStorage.setItem('gm.meta.op', op), [op]);
  const anoCarregado = useRef<number | null>(null);
  useEffect(() => {
    let cancelado = false;
    // ao trocar de ano limpa a tela; depois de salvar, recarrega sem piscar
    if (anoCarregado.current !== ano) {
      setMetas(null);
      setReais(null);
    }
    anoCarregado.current = ano;
    Promise.all([carregarMetas(ano), carregarRealizado(ano)])
      .then(([m, r]) => {
        if (cancelado) return;
        setMetas(m);
        setReais(r);
        setErro(null);
      })
      .catch((e) => !cancelado && setErro(`Não foi possível carregar as metas: ${e.message}`));
    return () => {
      cancelado = true;
    };
  }, [ano, versao]);

  const anos = [anoAtual + 1, anoAtual, anoAtual - 1, anoAtual - 2, anoAtual - 3];

  return (
    <div className="metas">
      <header className="metas-topo">
        <div>
          <h2>Meta</h2>
          <p className="sutil pequeno">Faturamento das notas fiscais de {op === 'ambas' ? 'Revenda e Industrialização' : NOMES_OPERACAO[op]}.</p>
        </div>
        <div className="metas-controles">
          {podeEditar && (
            <nav className="abas metas-partes" role="tablist">
              <button role="tab" aria-selected={parte === 'painel'} className={parte === 'painel' ? 'ativa' : ''} onClick={() => setParte('painel')}>
                Painel
              </button>
              <button role="tab" aria-selected={parte === 'preencher'} className={parte === 'preencher' ? 'ativa' : ''} onClick={() => setParte('preencher')}>
                Preencher metas
              </button>
            </nav>
          )}
          <label className="filtro-campo">
            <span>Ano</span>
            <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          {parte === 'painel' && (
            <label className="filtro-campo">
              <span>Mês</span>
              <select value={mes} onChange={(e) => setMes(Number(e.target.value))}>
                {MESES_LONGOS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="filtro-campo">
            <span>Operação</span>
            <select value={op} onChange={(e) => setOp(e.target.value as Operacao)}>
              {(Object.keys(NOMES_OPERACAO) as Operacao[]).map((o) => (
                <option key={o} value={o}>
                  {NOMES_OPERACAO[o]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {erro && <div className="faixa erro">{erro}</div>}
      {!metas || !reais ? (
        !erro && <div className="vazio">Carregando metas…</div>
      ) : parte === 'preencher' && podeEditar ? (
        <Preencher ano={ano} op={op} metas={metas} reais={reais} onSalvo={() => setVersao((v) => v + 1)} />
      ) : (
        <Painel ano={ano} mes={mes} op={op} metas={metas} reais={reais} podeEditar={podeEditar} onPreencher={() => setParte('preencher')} />
      )}
    </div>
  );
}

// ---------- painel ----------

/** Quanto do período já passou (1 = inteiro): serve para dizer se o ritmo está bom. */
function decorrido(ano: number, mes: number, periodo: Periodo) {
  const h = new Date();
  const ha = h.getFullYear();
  const hm = h.getMonth() + 1;
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const fracMes = ano < ha || (ano === ha && mes < hm) ? 1 : ano === ha && mes === hm ? h.getDate() / diasNoMes : 0;
  if (periodo === 'mes') return fracMes;
  if (periodo === 'acumulado') return (mes - 1 + fracMes) / mes;
  if (ano < ha) return 1;
  if (ano > ha) return 0;
  return (hm - 1 + h.getDate() / new Date(ano, hm, 0).getDate()) / 12;
}

function situacao(real: number, meta: number | undefined, frac: number) {
  if (!meta) return 'neutra';
  if (real >= meta) return 'ok';
  const ritmo = frac > 0 ? real / (meta * frac) : 1;
  return ritmo >= 1 ? 'ok' : ritmo >= 0.85 ? 'atencao' : 'ruim';
}

function Barra({ real, meta, frac }: { real: number; meta?: number; frac: number }) {
  const p = meta ? Math.min(1, real / meta) : 0;
  return (
    <div className="meta-barra" aria-hidden>
      <span className={situacao(real, meta, frac)} style={{ width: `${p * 100}%` }} />
      {meta && frac > 0 && frac < 1 ? <i style={{ left: `${frac * 100}%` }} title="Onde deveria estar hoje" /> : null}
    </div>
  );
}

function Painel({
  ano,
  mes,
  op,
  metas,
  reais,
  podeEditar,
  onPreencher,
}: {
  ano: number;
  mes: number;
  op: Operacao;
  metas: Meta[];
  reais: Realizado[];
  podeEditar: boolean;
  onPreencher: () => void;
}) {
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [vendedorMv, setVendedorMv] = useState('');
  const h = new Date();
  const mesAtual = ano === h.getFullYear() && mes === h.getMonth() + 1;
  const mesesFaltando = ano < h.getFullYear() ? 0 : ano > h.getFullYear() ? 12 : 12 - h.getMonth(); // contando o mês atual

  const metaP = (e: Escopo, p: Periodo) => (p === 'mes' ? metaDe(metas, e, op, mes) : p === 'acumulado' ? metaAcumulada(metas, e, op, mes) : metaDe(metas, e, op, 0));
  const realP = (e: Escopo, p: Periodo, a = ano) => realizadoDe(reais, e, op, a, p === 'mes' ? [mes] : p === 'acumulado' ? ate(mes) : ate(12));

  // cartões da meta geral
  const mMes = metaP(GERAL, 'mes');
  const rMes = realP(GERAL, 'mes');
  const fracMes = decorrido(ano, mes, 'mes');
  const projecao = mesAtual && fracMes > 0 ? rMes / fracMes : null;
  const mAc = metaP(GERAL, 'acumulado');
  const rAc = realP(GERAL, 'acumulado');
  const rAcAnt = realP(GERAL, 'acumulado', ano - 1);
  const mAno = metaP(GERAL, 'ano');
  const rAno = realP(GERAL, 'ano');
  const faltaAno = mAno != null ? Math.max(0, mAno - rAno) : null;

  const grafico = Array.from({ length: 12 }, (_, i) => ({
    mes: MESES[i],
    meta: metaDe(metas, GERAL, op, i + 1) ?? null,
    realizado: realizadoDe(reais, GERAL, op, ano, [i + 1]) || null,
    anterior: realizadoDe(reais, GERAL, op, ano - 1, [i + 1]) || null,
  }));
  const temMetaMensal = grafico.some((g) => g.meta != null);

  // linhas das tabelas
  const escopos = (f: (m: Meta) => boolean) => {
    const vistos = new Map<string, Escopo>();
    for (const m of metas) if (f(m)) vistos.set(`${m.marca}|${m.vendedor}`, { marca: m.marca, vendedor: m.vendedor });
    return [...vistos.values()];
  };
  const linhas = (es: Escopo[]) =>
    es
      .map((e) => ({ e, meta: metaP(e, periodo), real: realP(e, periodo) }))
      .filter((l) => l.meta != null)
      .sort((a, b) => (b.meta ?? 0) - (a.meta ?? 0));
  const porMarca = linhas(escopos((m) => !!m.marca && !m.vendedor));
  const porVendedor = linhas(escopos((m) => !m.marca && !!m.vendedor));
  const mv = linhas(escopos((m) => !!m.marca && !!m.vendedor));
  const vendedoresMv = [...new Set(mv.map((l) => l.e.vendedor))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const mvFiltrada = vendedorMv ? mv.filter((l) => l.e.vendedor === vendedorMv) : mv;
  const fracP = decorrido(ano, mes, periodo);
  const nomePeriodo = periodo === 'mes' ? `${MESES_LONGOS[mes - 1]}/${ano}` : periodo === 'acumulado' ? `jan–${MESES[mes - 1]}/${ano}` : String(ano);

  const semNada = !metas.length;

  return (
    <>
      {semNada && (
        <div className="faixa info">
          Nenhuma meta preenchida para {ano}.{' '}
          {podeEditar ? (
            <button className="botao link" onClick={onPreencher}>
              Preencher metas
            </button>
          ) : (
            'Peça a um gestor para preencher.'
          )}
        </div>
      )}
      <div className="metas-cartoes">
        <section className="kpi destaque meta-destaque">
          <div className="kpi-rotulo">
            Meta de {MESES_LONGOS[mes - 1]}/{ano}
          </div>
          <div className="kpi-valor">{moedaCurta(rMes)}</div>
          <div className="meta-de">{mMes != null ? <>de {moeda(mMes)} · <b>{pct(rMes / mMes)}</b></> : 'sem meta para o mês'}</div>
          <Barra real={rMes} meta={mMes} frac={fracMes} />
          <div className="meta-rodape">
            {mMes != null && <span>{rMes >= mMes ? `Meta batida: +${moeda(rMes - mMes)}` : `Faltam ${moeda(mMes - rMes)}`}</span>}
            {projecao != null && <span>Projeção do mês: {moeda(projecao)}{mMes ? ` (${pct(projecao / mMes, 0)})` : ''}</span>}
          </div>
        </section>
        <CartaoAnel
          rotulo={`Acumulado jan–${MESES[mes - 1]}`}
          real={rAc}
          meta={mAc}
          frac={decorrido(ano, mes, 'acumulado')}
          extra={rAcAnt ? `${rAc >= rAcAnt ? '▲' : '▼'} ${pct(rAc / rAcAnt - 1)} vs. ${ano - 1}` : undefined}
        />
        <CartaoAnel
          rotulo={`Meta do ano ${ano}`}
          real={rAno}
          meta={mAno}
          frac={decorrido(ano, mes, 'ano')}
          extra={
            faltaAno != null && faltaAno > 0
              ? `Faltam ${moedaCurta(faltaAno)}${mesesFaltando > 0 ? ` · ${moedaCurta(faltaAno / mesesFaltando)}/mês até dezembro` : ''}`
              : faltaAno === 0
                ? 'Meta do ano batida'
                : undefined
          }
        />
      </div>

      <section className="cartao metas-grafico">
        <div className="secao-titulo-fixo">
          <h3>Mês a mês</h3>
          <span className="sutil pequeno">{temMetaMensal ? 'Meta mensal, realizado e o mesmo mês do ano anterior' : 'Sem metas mensais: só o realizado'}</span>
        </div>
        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={grafico} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--grade)" />
              <XAxis dataKey="mes" tick={{ fill: 'var(--texto-2)', fontSize: 12 }} axisLine={{ stroke: 'var(--borda)' }} tickLine={false} />
              <YAxis tickFormatter={(v) => moedaCurta(v)} tick={{ fill: 'var(--texto-2)', fontSize: 12 }} axisLine={false} tickLine={false} width={80} />
              <Tooltip
                formatter={(v: any, n: any) => [moeda(v), n]}
                contentStyle={{ background: 'var(--superficie)', border: '1px solid var(--borda)', borderRadius: 10, color: 'var(--texto-1)' }}
                cursor={{ fill: 'var(--hover)' }}
              />
              <Legend verticalAlign="top" align="right" height={28} iconType="square" formatter={(v) => <span style={{ color: 'var(--texto-1)' }}>{v}</span>} />
              {temMetaMensal && <Bar dataKey="meta" name="Meta" fill="var(--serie-ref)" radius={[4, 4, 0, 0]} maxBarSize={26} />}
              <Bar dataKey="realizado" name={`Realizado ${ano}`} fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Line dataKey="anterior" name={String(ano - 1)} stroke="var(--texto-2)" strokeDasharray="4 4" dot={false} strokeWidth={1.5} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="metas-periodo">
        <span className="sutil pequeno">Tabelas abaixo:</span>
        {(
          [
            ['mes', `Mês (${MESES[mes - 1]})`],
            ['acumulado', `Acumulado jan–${MESES[mes - 1]}`],
            ['ano', `Ano ${ano}`],
          ] as [Periodo, string][]
        ).map(([p, r]) => (
          <button key={p} className={`chip ${periodo === p ? 'ativo' : ''}`} onClick={() => setPeriodo(p)}>
            {r}
          </button>
        ))}
      </div>

      <div className="metas-tabelas">
        {podeEditar && (
          <TabelaMetas titulo="Por marca" periodo={nomePeriodo} linhas={porMarca} nome={(e) => nomeMarca(e.marca)} frac={fracP} vazio="Nenhuma meta por marca." />
        )}
        <TabelaMetas
          titulo={podeEditar ? 'Por vendedor' : 'Minha meta'}
          periodo={nomePeriodo}
          linhas={porVendedor}
          nome={(e) => e.vendedor}
          frac={fracP}
          vazio={podeEditar ? 'Nenhuma meta por vendedor.' : 'Nenhuma meta sua, ou o seu login ainda não foi ligado a um vendedor (peça ao administrador).'}
        />
        <TabelaMetas
          titulo={podeEditar ? 'Por marca e vendedor' : 'Minha meta por marca'}
          periodo={nomePeriodo}
          linhas={mvFiltrada}
          nome={(e) => (vendedorMv || !podeEditar ? nomeMarca(e.marca) : `${e.vendedor} · ${nomeMarca(e.marca)}`)}
          frac={fracP}
          vazio="Nenhuma meta por marca e vendedor."
          largo
          acao={
            podeEditar && vendedoresMv.length > 1 ? (
              <select value={vendedorMv} onChange={(e) => setVendedorMv(e.target.value)} aria-label="Vendedor">
                <option value="">Todos os vendedores</option>
                {vendedoresMv.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            ) : null
          }
        />
      </div>
    </>
  );
}

function CartaoAnel({ rotulo, real, meta, frac, extra }: { rotulo: string; real: number; meta?: number; frac: number; extra?: string }) {
  return (
    <section className={`kpi com-anel meta-cartao ${situacao(real, meta, frac)}`}>
      <div className="kpi-rotulo">{rotulo}</div>
      <div className="kpi-linha">
        {meta ? <Anel v={real / meta} /> : null}
        <div>
          <div className="kpi-valor">{moedaCurta(real)}</div>
          <div className="sutil pequeno">{meta != null ? <>de {moedaCurta(meta)} · <b>{pct(real / meta)}</b></> : 'sem meta'}</div>
        </div>
      </div>
      {extra && <div className="sutil pequeno meta-extra">{extra}</div>}
    </section>
  );
}

function TabelaMetas({
  titulo,
  periodo,
  linhas,
  nome,
  frac,
  vazio,
  largo,
  acao,
}: {
  titulo: string;
  periodo: string;
  linhas: { e: Escopo; meta?: number; real: number }[];
  nome: (e: Escopo) => string;
  frac: number;
  vazio: string;
  largo?: boolean;
  acao?: ReactNode;
}) {
  const tm = linhas.reduce((a, l) => a + (l.meta ?? 0), 0);
  const tr = linhas.reduce((a, l) => a + l.real, 0);
  return (
    <section className={`cartao meta-tabela ${largo ? 'largo' : ''}`}>
      <div className="secao-titulo-fixo">
        <h3>{titulo}</h3>
        <span className="sutil pequeno">{periodo}</span>
        {acao && <span className="meta-tabela-acao">{acao}</span>}
      </div>
      {!linhas.length ? (
        <p className="sutil">{vazio}</p>
      ) : (
        <ul className="meta-linhas">
          {linhas.map((l) => (
            <li key={`${l.e.marca}|${l.e.vendedor}`}>
              <div className="meta-linha-topo">
                <b title={l.e.marca || l.e.vendedor}>{nome(l.e)}</b>
                <span className={`meta-pct ${situacao(l.real, l.meta, frac)}`}>{l.meta ? pct(l.real / l.meta, 0) : '—'}</span>
              </div>
              <Barra real={l.real} meta={l.meta} frac={frac} />
              <div className="meta-linha-valores sutil pequeno">
                <span>{moeda(l.real)}</span>
                <span>meta {moeda(l.meta)}</span>
              </div>
            </li>
          ))}
          {linhas.length > 1 && (
            <li className="meta-total">
              <div className="meta-linha-topo">
                <b>Total destas metas</b>
                <span className="meta-pct">{tm ? pct(tr / tm, 0) : '—'}</span>
              </div>
              <div className="meta-linha-valores sutil pequeno">
                <span>{moeda(tr)}</span>
                <span>meta {moeda(tm)}</span>
              </div>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

// ---------- preencher ----------

type Tipo = 'geral' | 'marca' | 'vendedor' | 'marca_vendedor';
const NOMES_TIPO: Record<Tipo, string> = { geral: 'Geral da empresa', marca: 'Por marca', vendedor: 'Por vendedor', marca_vendedor: 'Por marca e vendedor' };

const fmtValor = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
/** "1.234,56", "1234,56", "1234.56", "R$ 1.234" → número; vazio → null; inválido → NaN */
function lerValor(s: string): number | null {
  const t = s.replace(/R\$|\s/g, '');
  if (!t) return null;
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}

function Preencher({ ano, op, metas, reais, onSalvo }: { ano: number; op: Operacao; metas: Meta[]; reais: Realizado[]; onSalvo: () => void }) {
  const [tipo, setTipo] = useState<Tipo>('geral');
  const [vendedor, setVendedor] = useState('');
  const [busca, setBusca] = useState('');
  const [edicoes, setEdicoes] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);

  // ao trocar de ano as edições não valem mais
  useEffect(() => setEdicoes({}), [ano]);

  const chave = (o: Operacao, e: Escopo, mes: number) => `${o}|${e.marca}|${e.vendedor}|${mes}`;
  const original = (e: Escopo, mes: number) => metas.find((m) => m.operacao === op && m.mes === mes && m.marca === e.marca && m.vendedor === e.vendedor)?.valor ?? null;
  const texto = (e: Escopo, mes: number) => edicoes[chave(op, e, mes)] ?? fmtValor(original(e, mes));
  const mudar = (e: Escopo, mes: number, v: string) => setEdicoes((x) => ({ ...x, [chave(op, e, mes)]: v }));

  // listas: o que faturou nos dois anos + o que já tem meta
  const anterior = (e: Escopo) => realizadoDe(reais, e, op, ano - 1, ate(12));
  const { marcas, vendedores } = useMemo(() => {
    const ms = new Set<string>();
    const vs = new Set<string>();
    for (const r of reais) if (r.nivel === 'detalhe') {
      if (r.marca) ms.add(r.marca);
      if (r.vendedor) vs.add(r.vendedor);
    }
    for (const m of metas) {
      if (m.marca) ms.add(m.marca);
      if (m.vendedor) vs.add(m.vendedor);
    }
    return { marcas: [...ms], vendedores: [...vs].sort((a, b) => a.localeCompare(b, 'pt-BR')) };
  }, [reais, metas]);
  const vendedorSel = vendedor || vendedores[0] || '';

  let escopos: Escopo[] =
    tipo === 'geral'
      ? [GERAL]
      : tipo === 'marca'
        ? marcas.map((marca) => ({ marca, vendedor: '' }))
        : tipo === 'vendedor'
          ? vendedores.map((v) => ({ marca: '', vendedor: v }))
          : marcas
              .map((marca) => ({ marca, vendedor: vendedorSel }))
              .filter((e) => anterior(e) > 0 || realizadoDe(reais, e, op, ano, ate(12)) > 0 || metas.some((m) => m.marca === e.marca && m.vendedor === e.vendedor));
  const b = busca.trim().toLowerCase();
  if (b) escopos = escopos.filter((e) => `${e.marca} ${e.vendedor}`.toLowerCase().includes(b));
  // com meta primeiro, depois quem mais faturou no ano anterior
  const temMeta = (e: Escopo) => Array.from({ length: 13 }, (_, m) => texto(e, m)).some((t) => t);
  escopos.sort((x, y) => Number(temMeta(y)) - Number(temMeta(x)) || anterior(y) - anterior(x));

  const repartir = (e: Escopo, modo: 'igual' | 'sazonal') => {
    const anual = lerValor(texto(e, 0));
    if (anual == null || Number.isNaN(anual)) return setAviso({ texto: 'Preencha antes a meta do ano dessa linha.', erro: true });
    const pesos = Array.from({ length: 12 }, (_, i) => (modo === 'sazonal' ? realizadoDe(reais, e, op, ano - 1, [i + 1]) : 1));
    const somaPesos = pesos.reduce((a, x) => a + x, 0);
    const ps = somaPesos > 0 ? pesos : pesos.map(() => 1);
    const total = ps.reduce((a, x) => a + x, 0);
    const valores = ps.map((p) => Math.round((anual * p) / total));
    valores[11] = Math.round((anual - valores.slice(0, 11).reduce((a, x) => a + x, 0)) * 100) / 100; // fecha a soma exata
    setEdicoes((x) => {
      const n = { ...x };
      valores.forEach((v, i) => (n[chave(op, e, i + 1)] = fmtValor(v)));
      return n;
    });
    if (modo === 'sazonal' && somaPesos === 0) setAviso({ texto: 'Sem faturamento no ano anterior para essa linha: repartido em partes iguais.' });
  };

  // alterações de verdade (diferentes do que está gravado)
  const alteracoes = Object.entries(edicoes)
    .map(([k, v]) => {
      const [o, marca, vend, m] = k.split('|');
      const mes = Number(m);
      const orig = metas.find((x) => x.operacao === o && x.mes === mes && x.marca === marca && x.vendedor === vend)?.valor ?? null;
      return { ano, mes, operacao: o as Operacao, marca, vendedor: vend, valor: lerValor(v), orig };
    })
    .filter((x) => !(x.valor === x.orig || (x.valor == null && x.orig == null)));
  const invalidas = alteracoes.filter((x) => Number.isNaN(x.valor));

  const salvar = async () => {
    if (invalidas.length) return setAviso({ texto: `${invalidas.length} valor(es) inválido(s): use números, como 150.000 ou 150000,50.`, erro: true });
    setSalvando(true);
    try {
      await salvarMetas(alteracoes.map(({ orig, ...x }) => x));
      setEdicoes({});
      setAviso({ texto: `${alteracoes.length} meta(s) salva(s).` });
      onSalvo();
    } catch (e: any) {
      setAviso({ texto: `Não foi possível salvar: ${e.message}`, erro: true });
    } finally {
      setSalvando(false);
    }
  };

  const nome = (e: Escopo) => (tipo === 'geral' ? 'Empresa (todas as marcas e vendedores)' : tipo === 'vendedor' ? e.vendedor : nomeMarca(e.marca));

  return (
    <section className="cartao metas-form">
      <div className="metas-form-topo">
        <div className="visitas-sub">
          {(Object.keys(NOMES_TIPO) as Tipo[]).map((t) => (
            <button key={t} className={`chip ${tipo === t ? 'ativo' : ''}`} onClick={() => setTipo(t)}>
              {NOMES_TIPO[t]}
            </button>
          ))}
        </div>
        <div className="metas-form-acoes">
          {tipo === 'marca_vendedor' && (
            <label className="filtro-campo">
              <span>Vendedor</span>
              <select value={vendedorSel} onChange={(e) => setVendedor(e.target.value)}>
                {vendedores.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          )}
          {tipo !== 'geral' && <input type="search" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />}
          <button className="botao primario" disabled={!alteracoes.length || salvando} onClick={salvar}>
            {salvando ? 'Salvando…' : alteracoes.length ? `Salvar ${alteracoes.length} alteração(ões)` : 'Nada para salvar'}
          </button>
        </div>
      </div>
      <p className="sutil pequeno">
        Metas de <b>{NOMES_OPERACAO[op]}</b> para <b>{ano}</b> (troque a operação no topo). Preencha a meta do ano e/ou a de cada mês, em reais. Deixe em
        branco para não ter meta. Sem meta mensal, o painel usa a anual repartida por igual. <b>÷12</b> reparte a meta do ano em partes iguais;{' '}
        <b>Sazonal</b> reparte como foi o faturamento de {ano - 1}.
      </p>
      {aviso && (
        <div className={`faixa ${aviso.erro ? 'erro' : 'ok'}`}>
          {aviso.texto}
          <button className="fechar" onClick={() => setAviso(null)} aria-label="Fechar">
            ×
          </button>
        </div>
      )}
      <div className="tabela-rolagem">
        <table className="tabela-metas">
          <thead>
            <tr>
              <th className="col-nome">{tipo === 'vendedor' ? 'Vendedor' : tipo === 'geral' ? '' : 'Marca'}</th>
              <th className="num">Faturado {ano - 1}</th>
              <th className="num col-anual">Meta {ano}</th>
              <th />
              {MESES.map((m) => (
                <th key={m} className="num">
                  {m}
                </th>
              ))}
              <th className="num">Soma meses</th>
            </tr>
          </thead>
          <tbody>
            {!escopos.length && (
              <tr>
                <td colSpan={17} className="sutil">
                  Nada encontrado.
                </td>
              </tr>
            )}
            {escopos.map((e) => {
              const somaMeses = Array.from({ length: 12 }, (_, i) => lerValor(texto(e, i + 1))).reduce<number | null>(
                (a, v) => (v == null || Number.isNaN(v) ? a : (a ?? 0) + v),
                null
              );
              const anual = lerValor(texto(e, 0));
              const difere = somaMeses != null && anual != null && !Number.isNaN(anual) && Math.abs(somaMeses - anual) > 0.5;
              return (
                <tr key={`${e.marca}|${e.vendedor}`}>
                  <td className="col-nome" title={e.marca || e.vendedor}>
                    {nome(e)}
                  </td>
                  <td className="num sutil">{moedaCurta(anterior(e))}</td>
                  {[0].map((m) => (
                    <td key={m} className="col-anual">
                      <CampoValor valor={texto(e, m)} onChange={(v) => mudar(e, m, v)} rotulo={`Meta ${ano} de ${nome(e)}`} />
                    </td>
                  ))}
                  <td className="col-repartir">
                    <button className="botao link" title="Repartir a meta do ano em 12 partes iguais" onClick={() => repartir(e, 'igual')}>
                      ÷12
                    </button>
                    <button className="botao link" title={`Repartir como foi o faturamento de ${ano - 1}`} onClick={() => repartir(e, 'sazonal')}>
                      Sazonal
                    </button>
                  </td>
                  {MESES.map((m, i) => (
                    <td key={m}>
                      <CampoValor valor={texto(e, i + 1)} onChange={(v) => mudar(e, i + 1, v)} rotulo={`Meta de ${m}/${ano} de ${nome(e)}`} />
                    </td>
                  ))}
                  <td className={`num ${difere ? 'meta-difere' : 'sutil'}`} title={difere ? 'A soma dos meses é diferente da meta do ano' : undefined}>
                    {somaMeses == null ? '—' : moedaCurta(somaMeses)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function CampoValor({ valor, onChange, rotulo }: { valor: string; onChange: (v: string) => void; rotulo: string }) {
  const n = lerValor(valor);
  return (
    <input
      className={`campo-meta ${Number.isNaN(n) ? 'invalido' : ''}`}
      inputMode="decimal"
      aria-label={rotulo}
      value={valor}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => n != null && !Number.isNaN(n) && onChange(fmtValor(n))}
    />
  );
}
