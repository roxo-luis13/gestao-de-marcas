import { pct } from '../formato';

export interface Kpi {
  rotulo: string;
  valor: string;
  variacao?: number | null; // variação relativa vs ano anterior
  variacaoPP?: number | null; // variação em pontos percentuais
  dica?: string;
  /** 0 a 1: desenha um anel (conversão, margem) */
  anel?: number | null;
  /** ocupa duas colunas no mosaico */
  largo?: boolean;
}

function Delta({ v, pp }: { v?: number | null; pp?: number | null }) {
  const x = v ?? pp;
  if (x == null || !Number.isFinite(x)) return <span className="delta neutro">sem comparação</span>;
  const cls = x > 0.005 ? 'sobe' : x < -0.005 ? 'desce' : 'neutro';
  const seta = cls === 'sobe' ? '▲' : cls === 'desce' ? '▼' : '■';
  const texto = pp != null ? `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.` : `${x >= 0 ? '+' : ''}${pct(x)}`;
  return (
    <span className={`delta ${cls}`}>
      <span aria-hidden>{seta}</span> {texto} <span className="delta-ref">vs. ano ant.</span>
    </span>
  );
}

export function Anel({ v }: { v: number }) {
  const p = Math.max(0, Math.min(1, v)) * 100;
  return (
    <svg className="kpi-anel" viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r="15.9" className="anel-fundo" />
      <circle cx="18" cy="18" r="15.9" className="anel-valor" strokeDasharray={`${p} ${100 - p}`} strokeDashoffset="25" />
    </svg>
  );
}

/** Curva do bloco principal: valores mês a mês (área preenchida). */
function Curva({ serie }: { serie: number[] }) {
  if (serie.length < 2) return null;
  const max = Math.max(...serie) || 1;
  const pts = serie.map((v, i) => [(i / (serie.length - 1)) * 600, 150 - (v / max) * 120]);
  const linha = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
  return (
    <svg className="kpi-curva" viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden>
      <path d={`M${linha} L600,160 L0,160Z`} className="curva-area" />
      <path d={`M${linha}`} className="curva-linha" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Bloco({ k, classe = '' }: { k: Kpi; classe?: string }) {
  return (
    <div className={`kpi ${k.largo ? 'largo' : ''} ${k.anel != null ? 'com-anel' : ''} ${classe}`} title={k.dica}>
      <div className="kpi-rotulo">
        {k.rotulo}
        {k.dica && <span className="info" aria-label={k.dica}>ⓘ</span>}
      </div>
      <div className="kpi-corpo">
        {k.anel != null && <Anel v={k.anel} />}
        <div>
          <div className="kpi-valor">{k.valor}</div>
          {(k.variacao !== undefined || k.variacaoPP !== undefined) && <Delta v={k.variacao} pp={k.variacaoPP} />}
        </div>
      </div>
    </div>
  );
}

/**
 * Mosaico: o primeiro número em destaque (com a curva do período), quatro "vagas" ao lado
 * (um número largo ocupa duas) e o restante numa faixa embaixo.
 */
export default function Kpis({ itens, serie, periodo }: { itens: Kpi[]; serie?: number[]; periodo?: string }) {
  const [principal, ...resto] = itens;
  const lado: Kpi[] = [];
  let vagas = 0;
  let i = 0;
  for (; i < resto.length; i++) {
    const tam = resto[i].largo ? 2 : 1;
    if (vagas + tam > 4) break;
    lado.push(resto[i]);
    vagas += tam;
  }
  const baixo = resto.slice(i);
  return (
    <section className="mosaico">
      <div className="mosaico-topo">
        <div className="kpi destaque">
          <div className="kpi-rotulo">
            {principal.rotulo}
            {periodo && <span className="kpi-periodo"> · {periodo}</span>}
          </div>
          <div className="kpi-valor">{principal.valor}</div>
          {(principal.variacao !== undefined || principal.variacaoPP !== undefined) && <Delta v={principal.variacao} pp={principal.variacaoPP} />}
          {serie && <Curva serie={serie} />}
        </div>
        {lado.map((k) => (
          <Bloco key={k.rotulo} k={k} />
        ))}
      </div>
      {baixo.length > 0 && (
        <div className="mosaico-baixo">
          {baixo.map((k) => (
            <Bloco key={k.rotulo} k={k} />
          ))}
        </div>
      )}
    </section>
  );
}
