import { useEffect, useMemo, useRef, useState } from 'react';
import { moedaCentavos, numero, pct, dataBR } from '../formato';
import { baixarExcel, type ListaInsight } from '../excel';
import { useEditarSituacao } from '../situacao';
import { usePode } from '../permissoes';

const POR_PAGINA = 200;
// o texto do card termina com "Maiores:" (os destaques); na lista completa isso não faz sentido
const semChamada = (t: string) => t.replace(/\s*(Maiores|Prioridade para contato|Melhores e piores|Participação por fornecedor):?\s*$/, '');

function formatar(v: any, tipo: string) {
  if (v == null || v === '') return '—';
  if (tipo === 'moeda') return moedaCentavos(v);
  if (tipo === 'pct') return pct(v);
  if (tipo === 'pp') return `${v >= 0 ? '+' : ''}${numero(Math.round(v * 10) / 10)} p.p.`;
  if (tipo === 'data') return dataBR(v);
  if (tipo === 'int') return numero(v);
  return String(v);
}

interface Props {
  insight: { titulo: string; texto: string; lista: ListaInsight };
  contexto: string[];
  onFechar: () => void;
}

export default function InsightDetalhe({ insight, contexto, onFechar }: Props) {
  const podeExportar = usePode('exportar');
  const ref = useRef<HTMLDialogElement>(null);
  const { colunas, linhas, total } = insight.lista;
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const editar = useEditarSituacao();
  const colProposta = editar ? colunas.findIndex((c) => c.nome === 'Proposta') : -1; // listas de propostas: abrir para alterar a situação

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    let r = t ? linhas.filter((l) => l.some((v, i) => colunas[i].tipo === 'texto' && String(v ?? '').toLowerCase().includes(t))) : linhas;
    if (ordem) {
      const { col, dir } = ordem;
      r = [...r].sort((a, b) => {
        const x = a[col];
        const y = b[col];
        if (x == null) return 1;
        if (y == null) return -1;
        return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')) * dir;
      });
    }
    return r;
  }, [linhas, colunas, busca, ordem]);

  const ordenar = (col: number) =>
    setOrdem((o) => (o?.col === col ? (o.dir === -1 ? { col, dir: 1 } : null) : { col, dir: colunas[col].tipo === 'texto' ? 1 : -1 }));

  const exportar = async () => {
    setGerando(true);
    setErro(null);
    try {
      await baixarExcel(insight.titulo, semChamada(insight.texto), { colunas, linhas: filtradas, total: busca ? filtradas.length : total }, [
        ...contexto,
        ...(busca ? [`Busca na lista: ${busca}`] : []),
      ]);
    } catch (e: any) {
      setErro(`Não foi possível gerar o Excel: ${e.message}`);
    } finally {
      setGerando(false);
    }
  };

  return (
    <dialog ref={ref} className="detalhe-insight" onClose={onFechar} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="detalhe-conteudo">
        <header className="detalhe-cabecalho">
          <div>
            <h3>{insight.titulo}</h3>
            <p className="sutil">{semChamada(insight.texto)}</p>
          </div>
          <button className="botao link fechar" onClick={() => ref.current?.close()} aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="detalhe-acoes">
          <input type="search" placeholder="Buscar na lista…" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(POR_PAGINA); }} />
          <span className="sutil pequeno">
            {numero(filtradas.length)} {filtradas.length === 1 ? 'linha' : 'linhas'}
            {total && total > linhas.length ? ` (lista limitada às ${numero(linhas.length)} maiores de ${numero(total)})` : ''}
          </span>
          {podeExportar && (
            <button className="botao primario" onClick={exportar} disabled={gerando || !filtradas.length}>
              {gerando ? 'Gerando…' : 'Baixar Excel'}
            </button>
          )}
        </div>
        {erro && <div className="faixa erro">{erro}</div>}
        {colProposta >= 0 && <p className="sutil pequeno">Clique no número de uma proposta para ver o histórico e alterar a situação.</p>}
        <div className="detalhe-tabela">
          <table>
            <thead>
              <tr>
                {colunas.map((c, i) => (
                  <th key={i} className={c.tipo === 'texto' ? '' : 'num'} onClick={() => ordenar(i)} title="Clique para ordenar">
                    {c.nome}
                    {ordem?.col === i ? (ordem.dir === 1 ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, mostrar).map((l, k) => (
                <tr key={k}>
                  {colunas.map((c, i) => (
                    <td key={i} className={c.tipo === 'texto' ? '' : 'num'} title={c.tipo === 'texto' && l[i] ? String(l[i]) : undefined}>
                      {i === colProposta && l[i] ? (
                        <button className="celula-editar" onClick={() => editar!(String(l[i]))} title="Ver e alterar a situação desta proposta">
                          {formatar(l[i], c.tipo)} <span className="lapis" aria-hidden>✎</span>
                        </button>
                      ) : (
                        formatar(l[i], c.tipo)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {filtradas.length > mostrar && (
            <button className="botao" onClick={() => setMostrar((m) => m + POR_PAGINA * 5)}>
              Mostrar mais ({numero(filtradas.length - mostrar)} restantes)
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
