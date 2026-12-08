import { pct } from '../formato';

export interface Kpi {
  rotulo: string;
  valor: string;
  variacao?: number | null; // variação relativa vs ano anterior
  variacaoPP?: number | null; // variação em pontos percentuais
  dica?: string;
}

function Delta({ v, pp }: { v?: number | null; pp?: number | null }) {
  const x = v ?? pp;
  if (x == null || !Number.isFinite(x)) return <span className="delta neutro">sem comparação</span>;
  const cls = x > 0.005 ? 'sobe' : x < -0.005 ? 'desce' : 'neutro';
  const seta = cls === 'sobe' ? '▲' : cls === 'desce' ? '▼' : '■';
  const texto = pp != null ? `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.` : `${x >= 0 ? '+' : ''}${pct(x)}`;
  return (
    <span className={`delta ${cls}`}>
      <span aria-hidden>{seta}</span> {texto} <span className="sutil">vs. ano ant.</span>
    </span>
  );
}

export default function Kpis({ itens }: { itens: Kpi[] }) {
  return (
    <section className="kpis">
      {itens.map((k) => (
        <div className="kpi" key={k.rotulo} title={k.dica}>
          <div className="kpi-rotulo">
            {k.rotulo}
            {k.dica && <span className="info" aria-label={k.dica}>ⓘ</span>}
          </div>
          <div className="kpi-valor">{k.valor}</div>
          {(k.variacao !== undefined || k.variacaoPP !== undefined) && <Delta v={k.variacao} pp={k.variacaoPP} />}
        </div>
      ))}
    </section>
  );
}
