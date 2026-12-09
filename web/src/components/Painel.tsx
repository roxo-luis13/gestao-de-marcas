import { useEffect, useState } from 'react';
import { api, Filtro, Tipo } from '../api';
import Filtros from './Filtros';
import Kpis, { Kpi } from './Kpis';
import Insights from './Insights';
import InsightDetalhe from './InsightDetalhe';
import GraficoMensal from './GraficoMensal';
import Ranking from './Ranking';
import Tabela from './Tabela';
import { moedaCurta, moeda, numero, pct, dataBR, mesCurto } from '../formato';

const varia = (a?: number, b?: number) => (a != null && b ? a / b - 1 : null);
const taxa = (x: any) => (x && x.ganho + x.perdido ? x.ganho / (x.ganho + x.perdido) : null);
const margem = (x: any) => (x && x.valor ? 1 - x.custo / x.valor : null);
const ticket = (x: any) => (x && x.documentos ? x.valor / x.documentos : null);

function kpisDe(tipo: Tipo, r: any): Kpi[] {
  const a = r.atual;
  const b = r.anterior;
  if (tipo === 'propostas') {
    return [
      { rotulo: 'Valor em propostas', valor: moedaCurta(a.valor), variacao: varia(a.valor, b.valor) },
      { rotulo: 'Propostas emitidas', valor: numero(a.documentos), variacao: varia(a.documentos, b.documentos) },
      { rotulo: 'Conversão (valor)', valor: pct(taxa(a)), dica: 'Ganho ÷ (ganho + perdido)', variacaoPP: taxa(a) != null && taxa(b) != null ? taxa(a)! - taxa(b)! : null },
      { rotulo: 'Ganho (virou pedido)', valor: moedaCurta(a.ganho), variacao: varia(a.ganho, b.ganho) },
      { rotulo: 'Sem decisão', valor: moedaCurta(a.aberto), dica: 'Aguardando, projetos, provável etc.' },
      { rotulo: 'Margem média', valor: pct(a.margem / 100), dica: 'Média da coluna MARGEM ponderada pelo valor' },
    ];
  }
  const base: Kpi[] = [
    { rotulo: tipo === 'notas' ? 'Faturado' : 'Valor em pedidos', valor: moedaCurta(a.valor), variacao: varia(a.valor, b.valor) },
    { rotulo: tipo === 'notas' ? 'Notas emitidas' : 'Pedidos', valor: numero(a.documentos), variacao: varia(a.documentos, b.documentos) },
    { rotulo: 'Ticket médio', valor: moedaCurta(ticket(a)), variacao: varia(ticket(a) ?? undefined, ticket(b) ?? undefined) },
    { rotulo: tipo === 'notas' ? 'Clientes faturados' : 'Clientes', valor: numero(a.clientes), variacao: varia(a.clientes, b.clientes) },
    {
      rotulo: 'Margem bruta est.',
      valor: pct(margem(a)),
      dica: '1 − (custo médio × qtde) ÷ valor',
      variacaoPP: margem(a) != null && margem(b) != null ? margem(a)! - margem(b)! : null,
    },
  ];
  if (tipo === 'pedidos') base.push({ rotulo: 'Em aberto', valor: moedaCurta(a.aberto), dica: `${numero(a.docsAbertos)} pedidos com status Aberto no período` });
  return base;
}

const RANKINGS: Record<Tipo, { chave: string; titulo: string; campo?: string }[]> = {
  propostas: [
    { chave: 'situacao', titulo: 'Por situação', campo: 'situacao' },
    { chave: 'cliente', titulo: 'Maiores clientes', campo: 'cliente' },
    { chave: 'linha', titulo: 'Por marca', campo: 'linha' },
    { chave: 'vendedor', titulo: 'Por vendedor', campo: 'vendedor' },
    { chave: 'motivo', titulo: 'Motivos de perda', campo: 'motivo' },
  ],
  pedidos: [
    { chave: 'cliente', titulo: 'Maiores clientes', campo: 'cliente' },
    { chave: 'fornecedor', titulo: 'Por fornecedor', campo: 'fornecedor' },
    { chave: 'vendedor', titulo: 'Por vendedor', campo: 'vendedor' },
    { chave: 'status', titulo: 'Por status', campo: 'status' },
    { chave: 'uf', titulo: 'Por UF', campo: 'uf' },
  ],
  notas: [
    { chave: 'operacao', titulo: 'Por operação', campo: 'operacao' },
    { chave: 'cliente', titulo: 'Maiores clientes', campo: 'cliente' },
    { chave: 'fornecedor', titulo: 'Por fornecedor', campo: 'fornecedor' },
    { chave: 'vendedor', titulo: 'Por vendedor', campo: 'vendedor' },
    { chave: 'uf', titulo: 'Por UF', campo: 'uf' },
  ],
};

const NOME_DOCS: Record<string, string> = { propostas: 'propostas', pedidos: 'pedidos', notas: 'notas fiscais' };

export default function Painel({ tipo, versao }: { tipo: Tipo; versao: number }) {
  const chaveLS = `gm.filtro.${tipo}`;
  const [meta, setMeta] = useState<any>(null);
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const [resumo, setResumo] = useState<any>(null);
  const [insights, setInsights] = useState<any[] | null>(null);
  const [opcoes, setOpcoes] = useState<Record<string, any[]> | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [detalheMes, setDetalheMes] = useState<any>(null);

  useEffect(() => {
    api
      .meta(tipo)
      .then((m) => {
        setMeta(m);
        setFiltro((atual) => {
          if (atual) return atual;
          const salvo = localStorage.getItem(chaveLS);
          if (salvo) return JSON.parse(salvo);
          return m.max ? { de: `${m.max.slice(0, 4)}-01-01`, ate: m.max, campos: {} } : { campos: {} };
        });
      })
      .catch((e) => setErro(e.message));
  }, [tipo, versao]);

  useEffect(() => {
    if (!filtro) return;
    localStorage.setItem(chaveLS, JSON.stringify(filtro));
    let cancelado = false;
    const t = setTimeout(() => {
      setCarregando(true);
      setErro(null);
      Promise.all([api.resumo(tipo, filtro), api.opcoes(tipo, filtro), api.insights(tipo, filtro)])
        .then(([r, o, i]) => {
          if (cancelado) return;
          setResumo(r);
          setOpcoes(o);
          setInsights(i);
        })
        .catch((e) => !cancelado && setErro(e.message))
        .finally(() => !cancelado && setCarregando(false));
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [filtro, versao]);

  if (erro && !meta) return <div className="vazio erro">Erro: {erro}</div>;
  if (!meta || !filtro) return <div className="vazio">Carregando…</div>;
  if (!meta.linhas) {
    return (
      <div className="vazio">
        <h2>{meta.titulo}</h2>
        <p>Ainda não há dados desta base. Confira se há arquivos com esse nome na pasta de origem e clique em <b>Atualizar dados</b>.</p>
      </div>
    );
  }

  const contexto: string[] = [
              meta.titulo,
              filtro.de || filtro.ate ? `Período: ${dataBR(filtro.de)} a ${dataBR(filtro.ate)}` : 'Período: tudo',
              ...Object.entries(filtro.campos ?? {})
                .filter(([, v]) => v?.length)
                .map(([k, v]) => `${meta.filtros?.find((x: any) => x.campo === k)?.rotulo ?? k}: ${v.map((x) => x || '(vazio)').join(', ')}`),
              ...(filtro.busca ? [`Busca: ${filtro.busca}`] : []),
            ];

  const abrirMes = async (mes: string, anterior: boolean) => {
    try {
      const r = await api.documentosMes(tipo, filtro, mes, anterior);
      if (!r.lista.linhas.length) return;
      const nome = NOME_DOCS[tipo];
      setDetalheMes({
        titulo: `${numero(r.lista.total)} ${nome} de ${mesCurto(r.mes)}${anterior ? ' (ano anterior)' : ''}`,
        texto: `Total de ${moeda(r.valor)}. Documentos emitidos em ${mesCurto(r.mes)}, com os filtros da tela${anterior ? ' (mesmo mês do ano anterior)' : ''}, do maior para o menor valor.`,
        lista: r.lista,
        contexto: [...contexto.filter((c) => !c.startsWith('Período')), `Mês: ${mesCurto(r.mes)}`],
      });
    } catch (e: any) {
      setErro(e.message);
    }
  };

  const alternarValor = (campo: string, valor: string) => {
    const atuais = filtro.campos?.[campo] ?? [];
    const novos = atuais.includes(valor) ? atuais.filter((v) => v !== valor) : [...atuais, valor];
    setFiltro({ ...filtro, campos: { ...filtro.campos, [campo]: novos } });
  };

  return (
    <div className={`painel ${carregando ? 'carregando' : ''}`}>
      <Filtros meta={meta} opcoes={opcoes} filtro={filtro} onChange={setFiltro} />
      {erro && <div className="faixa erro">Erro: {erro}</div>}
      {resumo && (
        <>
          <Kpis itens={kpisDe(tipo, resumo)} />
          <Insights
            itens={insights}
            contexto={contexto}
          />
          <section className="cartao">
            <h3>Valor por mês</h3>
            <p className="sutil pequeno">Clique numa barra para ver os documentos daquele mês.</p>
            <GraficoMensal dados={resumo.mensal} onMes={abrirMes} />
            {detalheMes && <InsightDetalhe insight={detalheMes} contexto={detalheMes.contexto} onFechar={() => setDetalheMes(null)} />}
          </section>
          <div className="grade-rankings">
            {RANKINGS[tipo].map((rk) =>
              resumo.rankings[rk.chave] ? (
                <Ranking
                  key={rk.chave}
                  titulo={rk.titulo}
                  dados={resumo.rankings[rk.chave]}
                  selecionados={rk.campo ? filtro.campos?.[rk.campo] ?? [] : []}
                  onClique={rk.campo ? (nome) => alternarValor(rk.campo!, nome === '(vazio)' ? '' : nome) : undefined}
                />
              ) : null
            )}
          </div>
          <Tabela tipo={tipo} filtro={filtro} versao={versao} />
        </>
      )}
    </div>
  );
}
