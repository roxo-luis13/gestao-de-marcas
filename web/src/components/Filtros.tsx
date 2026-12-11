import { useEffect, useState } from 'react';
import { Filtro } from '../api';
import MultiSelect from './MultiSelect';
import { dataBR } from '../formato';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function presets(max: string, min: string) {
  const [y, m] = max.split('-').map(Number);
  const fimMes = (ano: number, mes: number) => iso(new Date(ano, mes, 0));
  const menos12 = new Date(y, m - 1 - 11, 1);
  return [
    { id: 'mes', rotulo: 'Este mês', de: `${y}-${pad(m)}-01`, ate: max },
    { id: 'mesant', rotulo: 'Mês anterior', de: iso(new Date(y, m - 2, 1)), ate: fimMes(y, m - 1) },
    { id: 'ano', rotulo: 'Este ano', de: `${y}-01-01`, ate: max },
    { id: '12m', rotulo: 'Últimos 12 meses', de: iso(menos12), ate: max },
    { id: 'anoant', rotulo: 'Ano anterior', de: `${y - 1}-01-01`, ate: `${y - 1}-12-31` },
    { id: 'tudo', rotulo: 'Tudo', de: min, ate: max },
  ];
}

interface Props {
  meta: any;
  opcoes: Record<string, { valor: string; n: number }[]> | null; // opções em cascata (período + demais filtros)
  filtro: Filtro;
  onChange: (f: Filtro) => void;
}

export default function Filtros({ meta, opcoes, filtro, onChange }: Props) {
  const [busca, setBusca] = useState(filtro.busca ?? '');
  const [maisFiltros, setMaisFiltros] = useState(false); // no celular os filtros ficam recolhidos
  useEffect(() => {
    const t = setTimeout(() => {
      if ((filtro.busca ?? '') !== busca) onChange({ ...filtro, busca });
    }, 400);
    return () => clearTimeout(t);
  }, [busca]);

  const ps = presets(meta.max, meta.min);
  const ativo = ps.find((p) => p.de === filtro.de && p.ate === filtro.ate)?.id;
  const qtdFiltros = Object.values(filtro.campos ?? {}).filter((v) => v.length).length + (filtro.busca ? 1 : 0);

  return (
    <section className={`filtros ${maisFiltros ? 'mostrar' : ''}`} aria-label="Filtros">
      <div className="linha-filtros">
        <div className="periodo">
          <div className="presets" role="group" aria-label="Período">
            {ps.map((p) => (
              <button key={p.id} className={`chip ${ativo === p.id ? 'ativo' : ''}`} onClick={() => onChange({ ...filtro, de: p.de, ate: p.ate })}>
                {p.rotulo}
              </button>
            ))}
          </div>
          <label className="data">
            De
            <input type="date" value={filtro.de ?? ''} min={meta.min} max={meta.max} onChange={(e) => onChange({ ...filtro, de: e.target.value || undefined })} />
          </label>
          <label className="data">
            Até
            <input type="date" value={filtro.ate ?? ''} min={meta.min} max={meta.max} onChange={(e) => onChange({ ...filtro, ate: e.target.value || undefined })} />
          </label>
        </div>
      </div>
      <button className="botao filtros-alternar" onClick={() => setMaisFiltros((m) => !m)} aria-expanded={maisFiltros}>
        {maisFiltros ? 'Esconder filtros ▴' : `Filtros${qtdFiltros ? ` (${qtdFiltros})` : ''} e busca ▾`}
      </button>
      <div className="linha-filtros filtros-campos">
        {meta.filtros.map((f: any) => (
          <MultiSelect
            key={f.campo}
            rotulo={f.rotulo}
            opcoes={opcoes?.[f.campo] ?? []}
            selecionados={filtro.campos?.[f.campo] ?? []}
            onChange={(vals) => onChange({ ...filtro, campos: { ...filtro.campos, [f.campo]: vals } })}
          />
        ))}
        <input className="busca" type="search" placeholder="Buscar nº, cliente, produto…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {qtdFiltros > 0 && (
          <button
            className="botao link"
            onClick={() => {
              setBusca('');
              onChange({ de: filtro.de, ate: filtro.ate, campos: {}, busca: '' });
            }}
          >
            Limpar filtros ({qtdFiltros})
          </button>
        )}
      </div>
      <div className="sutil pequeno filtros-nota">
        Dados de {dataBR(meta.min)} a {dataBR(meta.max)} · os filtros valem para todos os números, gráficos, insights, tabela e para as opções dos outros filtros · comparações contra o mesmo período do ano anterior
      </div>
    </section>
  );
}
