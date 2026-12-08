import { moeda, moedaCurta, numero, pct } from '../formato';

interface Props {
  titulo: string;
  dados: { total: number; itens: { nome: string; valor: number; documentos: number; outros?: boolean }[] };
  selecionados: string[];
  onClique?: (nome: string) => void;
}

export default function Ranking({ titulo, dados, selecionados, onClique }: Props) {
  const max = Math.max(...dados.itens.filter((i) => !i.outros).map((i) => i.valor || 0), 1);
  return (
    <section className="cartao ranking">
      <h3>{titulo}</h3>
      {!dados.itens.length ? (
        <p className="sutil">Sem dados.</p>
      ) : (
        <ul>
          {dados.itens.map((i) => {
            const sel = selecionados.includes(i.nome === '(vazio)' ? '' : i.nome);
            const clicavel = onClique && !i.outros;
            return (
              <li
                key={i.nome}
                className={`${sel ? 'selecionado' : ''} ${clicavel ? 'clicavel' : ''} ${i.outros ? 'outros' : ''}`}
                onClick={clicavel ? () => onClique!(i.nome) : undefined}
                title={`${i.nome}\n${moeda(i.valor)} · ${numero(i.documentos)} documentos${clicavel ? '\nClique para filtrar' : ''}`}
              >
                <div className="rk-topo">
                  <span className="rk-nome">{i.nome}</span>
                  <span className="rk-valor">{moedaCurta(i.valor)}</span>
                  <span className="rk-pct sutil">{pct(dados.total ? i.valor / dados.total : 0, 0)}</span>
                </div>
                {!i.outros && (
                  <div className="rk-trilho">
                    <div className="rk-barra" style={{ width: `${Math.max(((i.valor || 0) / max) * 100, 0.5)}%` }} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
