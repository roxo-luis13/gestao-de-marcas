import { useEffect, useState } from 'react';
import { api, Filtro, Tipo } from '../api';
import { dataBR, moedaCentavos, numero } from '../formato';
import { useEditarSituacao } from '../situacao';
import { usePode } from '../permissoes';

const MONETARIAS = new Set(['total', 'unitario', 'custo_medio', 'custo_liq', 'venda_liq', 'frete']);

function celula(col: any, v: any) {
  if (v == null || v === '') return <span className="sutil">—</span>;
  if (col.tipo === 'data') return dataBR(v);
  if (col.tipo === 'numero') return MONETARIAS.has(col.col) ? moedaCentavos(v) : numero(v);
  return v;
}

export default function Tabela({ tipo, filtro, versao }: { tipo: Tipo; filtro: Filtro; versao: number }) {
  const podeExportar = usePode('exportar');
  const [pagina, setPagina] = useState(1);
  const [ordem, setOrdem] = useState({ col: 'data', dir: 'desc' });
  const [res, setRes] = useState<any>(null);
  const [todasColunas, setTodasColunas] = useState(false);
  const porPagina = 50;
  const editar = useEditarSituacao();

  useEffect(() => setPagina(1), [filtro]);
  useEffect(() => {
    let cancelado = false;
    api
      .linhas(tipo, filtro, { pagina, porPagina, ordem: ordem.col, direcao: ordem.dir })
      .then((r) => !cancelado && setRes(r))
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [tipo, filtro, pagina, ordem, versao]);

  if (!res) return <p className="sutil">Carregando…</p>;
  const colunas = todasColunas ? res.colunas : res.padrao.map((c: string) => res.colunas.find((x: any) => x.col === c)).filter(Boolean);
  const paginas = Math.max(1, Math.ceil(res.total / porPagina));
  const ordenar = (col: string) => setOrdem((o) => ({ col, dir: o.col === col && o.dir === 'desc' ? 'asc' : 'desc' }));

  return (
    <div className="tabela-cartao">
      <div className="tabela-topo">
        <span className="sutil">{numero(res.total)} linhas</span>
        <div className="tabela-acoes">
          <label className="pequeno">
            <input type="checkbox" checked={todasColunas} onChange={(e) => setTodasColunas(e.target.checked)} /> Todas as colunas
          </label>
          {podeExportar && (
            <button className="botao" onClick={() => api.baixarCsv(tipo, filtro)}>
              Exportar para Excel (CSV)
            </button>
          )}
        </div>
      </div>
      <div className="tabela-rolagem">
        <table>
          <thead>
            <tr>
              {colunas.map((c: any) => (
                <th key={c.col} onClick={() => ordenar(c.col)} className={c.tipo === 'numero' ? 'num' : ''} aria-sort={ordem.col === c.col ? (ordem.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  {c.rotulo}
                  {ordem.col === c.col && <span aria-hidden>{ordem.dir === 'asc' ? ' ▲' : ' ▼'}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {res.dados.map((r: any, i: number) => (
              <tr key={i}>
                {colunas.map((c: any) => (
                  <td key={c.col} className={c.tipo === 'numero' ? 'num' : ''} title={c.tipo === 'texto' ? r[c.col] ?? '' : undefined}>
                    {tipo === 'propostas' && c.col === 'situacao' && editar ? (
                      <button className="celula-editar" onClick={() => editar(r.numero)} title="Alterar a situação desta proposta">
                        {celula(c, r[c.col])}
                        {r.situacao_planilha !== undefined && r.situacao !== r.situacao_planilha && <span className="selo-alterada" title={`Na planilha: ${r.situacao_planilha ?? '—'}`}>site</span>}
                        <span className="lapis" aria-hidden>✎</span>
                      </button>
                    ) : (
                      celula(c, r[c.col])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="paginacao">
        <button className="botao" disabled={pagina <= 1} onClick={() => setPagina(1)}>
          «
        </button>
        <button className="botao" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
          ‹ Anterior
        </button>
        <span>
          Página {numero(pagina)} de {numero(paginas)}
        </span>
        <button className="botao" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
          Próxima ›
        </button>
        <button className="botao" disabled={pagina >= paginas} onClick={() => setPagina(paginas)}>
          »
        </button>
      </div>
    </div>
  );
}
