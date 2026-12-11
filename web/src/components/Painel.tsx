import { useEffect, useState } from 'react';
import Secao from './Secao';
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
      { rotulo: 'Ganho (virou pedido)', valor: moedaCurta(a.ganho), variacao: varia(a.ganho, b.ganho) },
      { rotulo: 'Propostas emitidas', valor: numero(a.documentos), variacao: varia(a.documentos, b.documentos) },
      {
        rotulo: 'Conversão (valor)',
        valor: pct(taxa(a)),
        dica: 'Ganho ÷ (ganho + perdido)',
        variacaoPP: taxa(a) != null && taxa(b) != null ? taxa(a)! - taxa(b)! : null,
        anel: taxa(a),
        largo: true,
      },
      { rotulo: 'Sem decisão', valor: moedaCurta(a.aberto), dica: 'Aguardando, projetos, provável etc.' },
      { rotulo: 'Margem média', valor: pct(a.margem / 100), dica: 'Média da coluna MARGEM ponderada pelo valor', anel: a.margem != null ? a.margem / 100 : null },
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
      anel: margem(a),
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

function rotuloPeriodo(f: Filtro) {
  if (!f.de && !f.ate) return 'tudo';
  if (f.de && f.ate && f.de.slice(0, 4) === f.ate.slice(0, 4) && f.de.slice(5) === '01-01') return f.de.slice(0, 4);
  return `${dataBR(f.de)} a ${dataBR(f.ate)}`;
}

const NOME_DOCS: Record<string, string> = { propostas: 'propostas', pedidos: 'pedidos', notas: 'notas fiscais' };

// Busca um bloco de dados quando o bloco aparece e quando o filtro muda (espera 250 ms para juntar cliques seguidos)
function useConsulta<T>(buscar: () => Promise<T>, deps: any[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  useEffect(() => {
    let cancelado = false;
    const t = setTimeout(() => {
      setCarregando(true);
      setErro(null);
      buscar()
        .then((d) => !cancelado && setDados(d))
        .catch((e) => !cancelado && setErro(e.message))
        .finally(() => !cancelado && setCarregando(false));
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, deps);
  return { dados, erro, carregando };
}

function Estado({ erro, vazio }: { erro: string | null; vazio: boolean }) {
  if (erro) return <div className="faixa erro">Erro: {erro}</div>;
  return vazio ? <p className="sutil">Carregando…</p> : null;
}

function BlocoInsights({ tipo, filtro, versao, contexto }: { tipo: Tipo; filtro: Filtro; versao: number; contexto: string[] }) {
  const { dados, erro, carregando } = useConsulta(() => api.insights(tipo, filtro), [tipo, filtro, versao]);
  return (
    <div className={carregando ? 'carregando' : ''}>
      {erro ? <Estado erro={erro} vazio={false} /> : <Insights itens={dados} contexto={contexto} />}
    </div>
  );
}

function BlocoMensal({ tipo, filtro, versao, contexto, onErro }: { tipo: Tipo; filtro: Filtro; versao: number; contexto: string[]; onErro: (m: string) => void }) {
  const { dados, erro, carregando } = useConsulta(() => api.mensal(tipo, filtro), [tipo, filtro, versao]);
  const [detalheMes, setDetalheMes] = useState<any>(null);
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
      onErro(e.message);
    }
  };
  return (
    <div className={carregando ? 'carregando' : ''}>
      <Estado erro={erro} vazio={!dados} />
      {dados && <GraficoMensal dados={dados} onMes={abrirMes} />}
      {detalheMes && <InsightDetalhe insight={detalheMes} contexto={detalheMes.contexto} onFechar={() => setDetalheMes(null)} />}
    </div>
  );
}

function BlocoRankings({ tipo, filtro, versao, onClique }: { tipo: Tipo; filtro: Filtro; versao: number; onClique: (campo: string, nome: string) => void }) {
  const { dados, erro, carregando } = useConsulta(() => api.rankings(tipo, filtro), [tipo, filtro, versao]);
  return (
    <div className={carregando ? 'carregando' : ''}>
      <Estado erro={erro} vazio={!dados} />
      {dados && (
        <div className="grade-rankings">
          {RANKINGS[tipo].map((rk) =>
            dados[rk.chave] ? (
              <Ranking
                key={rk.chave}
                titulo={rk.titulo}
                dados={dados[rk.chave]}
                selecionados={rk.campo ? filtro.campos?.[rk.campo] ?? [] : []}
                onClique={rk.campo ? (nome) => onClique(rk.campo!, nome === '(vazio)' ? '' : nome) : undefined}
              />
            ) : null
          )}
        </div>
      )}
    </div>
  );
}

export default function Painel({ tipo, versao }: { tipo: Tipo; versao: number }) {
  const chaveLS = `gm.filtro.${tipo}`;
  const [meta, setMeta] = useState<any>(null);
  const [filtro, setFiltro] = useState<Filtro | null>(null);
  const [erroMeta, setErroMeta] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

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
      .catch((e) => setErroMeta(e.message));
  }, [tipo, versao]);

  useEffect(() => {
    if (filtro) localStorage.setItem(chaveLS, JSON.stringify(filtro));
  }, [filtro]);

  // Os números do topo vêm primeiro; as opções dos filtros logo depois, sem segurar a tela
  const kpis = useConsulta(() => (filtro ? api.kpis(tipo, filtro) : Promise.resolve(null)), [filtro, versao]);
  const [opcoes, setOpcoes] = useState<Record<string, any[]> | null>(null);
  useEffect(() => {
    if (!filtro || !kpis.dados) return;
    let cancelado = false;
    api.opcoes(tipo, filtro).then((o) => !cancelado && setOpcoes(o)).catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [kpis.dados]);
  // curva do bloco principal (o motor guarda o resultado: a seção "Valor por mês" reaproveita)
  const [serie, setSerie] = useState<number[] | undefined>();
  useEffect(() => {
    if (!filtro || !kpis.dados) return;
    let cancelado = false;
    api
      .mensal(tipo, filtro)
      .then((m: any[]) => !cancelado && setSerie(m.map((x) => x.valor ?? 0)))
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [kpis.dados]);

  if (erroMeta && !meta) return <div className="vazio erro">Erro: {erroMeta}</div>;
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

  const alternarValor = (campo: string, valor: string) => {
    const atuais = filtro.campos?.[campo] ?? [];
    const novos = atuais.includes(valor) ? atuais.filter((v) => v !== valor) : [...atuais, valor];
    setFiltro({ ...filtro, campos: { ...filtro.campos, [campo]: novos } });
  };

  const props = { tipo, filtro, versao };
  return (
    <div className="painel">
      <Filtros meta={meta} opcoes={opcoes} filtro={filtro} onChange={setFiltro} />
      {erro && <div className="faixa erro">Erro: {erro}</div>}
      {kpis.erro && <div className="faixa erro">Erro: {kpis.erro}</div>}
      <div className={kpis.carregando ? 'carregando' : ''}>
        {kpis.dados ? <Kpis itens={kpisDe(tipo, kpis.dados)} serie={serie} periodo={rotuloPeriodo(filtro)} /> : !kpis.erro && <div className="kpis-esqueleto" aria-label="Carregando números" />}
      </div>
      <Secao id="insights" titulo="Insights" dica="Calculados automaticamente com os filtros acima. Clique num insight para ver a lista completa e baixar em Excel.">
        <BlocoInsights {...props} contexto={contexto} />
      </Secao>
      <Secao id="mensal" titulo="Valor por mês" dica="Clique numa barra para ver os documentos daquele mês.">
        <BlocoMensal {...props} contexto={contexto} onErro={setErro} />
      </Secao>
      <Secao id="rankings" titulo="Rankings" dica="Clique num item para filtrar a tela por ele.">
        <BlocoRankings {...props} onClique={alternarValor} />
      </Secao>
      <Secao id="registros" titulo="Registros">
        <Tabela tipo={tipo} filtro={filtro} versao={versao} />
      </Secao>
    </div>
  );
}
