import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { mesCurto, moeda, moedaCurta, pct } from '../formato';

const COR_ATUAL = 'var(--serie-1)';
const COR_ANTERIOR = 'var(--serie-ref)';

function Dica({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const v = d.valorAnterior ? d.valor / d.valorAnterior - 1 : null;
  return (
    <div className="dica-grafico">
      <b>{mesCurto(label)}</b>
      <div>
        <span className="ponto" style={{ background: COR_ATUAL }} /> Período: {moeda(d.valor)}
      </div>
      <div>
        <span className="ponto" style={{ background: COR_ANTERIOR }} /> Ano anterior: {moeda(d.valorAnterior)}
      </div>
      {v != null && <div className="sutil">Variação: {v >= 0 ? '+' : ''}{pct(v)}</div>}
      <div className="sutil">{d.documentos} documentos</div>
      <div className="sutil pequeno">Clique numa barra para ver os documentos</div>
    </div>
  );
}

export default function GraficoMensal({ dados, onMes }: { dados: any[]; onMes?: (mes: string, anterior: boolean) => void }) {
  if (!dados.length) return <p className="sutil">Sem dados no período.</p>;
  return (
    <div className="grafico" style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--grade)" />
          <XAxis dataKey="mes" tickFormatter={mesCurto} tick={{ fill: 'var(--texto-2)', fontSize: 12 }} axisLine={{ stroke: 'var(--borda)' }} tickLine={false} />
          <YAxis tickFormatter={(v) => moedaCurta(v)} tick={{ fill: 'var(--texto-2)', fontSize: 12 }} axisLine={false} tickLine={false} width={80} />
          <Tooltip content={<Dica />} cursor={{ fill: 'var(--hover)' }} />
          <Legend verticalAlign="top" align="right" height={28} iconType="square" formatter={(v) => <span style={{ color: 'var(--texto-1)' }}>{v}</span>} />
          <Bar
            dataKey="valorAnterior"
            name="Mesmo mês do ano anterior"
            fill={COR_ANTERIOR}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            cursor={onMes ? 'pointer' : undefined}
            onClick={(d: any) => onMes && d?.payload?.valorAnterior && onMes(d.payload.mes, true)}
          />
          <Bar
            dataKey="valor"
            name="Período selecionado"
            fill={COR_ATUAL}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            cursor={onMes ? 'pointer' : undefined}
            onClick={(d: any) => onMes && d?.payload?.mes && onMes(d.payload.mes, false)}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
