import { useState } from 'react';
import InsightDetalhe from './InsightDetalhe';
import { numero } from '../formato';

const NIVEIS: Record<string, { icone: string; rotulo: string }> = {
  positivo: { icone: '▲', rotulo: 'Positivo' },
  alerta: { icone: '!', rotulo: 'Atenção' },
  info: { icone: 'i', rotulo: 'Info' },
};

export default function Insights({ itens, contexto = [] }: { itens: any[] | null; contexto?: string[] }) {
  const [aberto, setAberto] = useState<any>(null);
  return (
    <section className="cartao insights">
      <h3>Insights</h3>
      <p className="sutil pequeno">Calculados automaticamente com os filtros acima. Clique num insight para ver a lista completa e baixar em Excel.</p>
      {!itens ? (
        <p className="sutil">Calculando…</p>
      ) : !itens.length ? (
        <p className="sutil">Sem insights para esta seleção.</p>
      ) : (
        <div className="grade-insights">
          {itens.map((i, k) => (
            <article
              key={k}
              className={`insight ${i.nivel}${i.lista ? ' clicavel' : ''}`}
              {...(i.lista
                ? {
                    role: 'button',
                    tabIndex: 0,
                    title: 'Ver lista completa',
                    onClick: () => setAberto(i),
                    onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setAberto(i)),
                  }
                : {})}
            >
              <header>
                <span className="selo" aria-hidden>
                  {NIVEIS[i.nivel]?.icone}
                </span>
                <span className="nivel">{NIVEIS[i.nivel]?.rotulo}</span>
              </header>
              <h4>{i.titulo}</h4>
              <p>{i.texto}</p>
              {i.itens?.length > 0 && (
                <ul>
                  {i.itens.map((it: any, j: number) => (
                    <li key={j}>
                      <span className="it-rotulo" title={it.rotulo}>
                        {it.rotulo}
                      </span>
                      <span className="it-valor">{it.valor}</span>
                      {it.detalhe && <span className="it-detalhe sutil">{it.detalhe}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {i.lista && (
                <div className="ver-lista">
                  Ver lista completa ({numero(i.lista.total ?? i.lista.linhas.length)}) →
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {aberto && <InsightDetalhe insight={aberto} contexto={contexto} onFechar={() => setAberto(null)} />}
    </section>
  );
}
