import { useEffect, useMemo, useRef, useState } from 'react';
import { numero } from '../formato';

interface Props {
  rotulo: string;
  opcoes: { valor: string; n: number }[];
  selecionados: string[];
  onChange: (v: string[]) => void;
}

const LIMITE = 300;

export default function MultiSelect({ rotulo, opcoes, selecionados, onChange }: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const filtradas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? opcoes.filter((o) => (o.valor || '(vazio)').toLowerCase().includes(b)) : opcoes;
  }, [busca, opcoes]);

  const sel = new Set(selecionados);
  const alternar = (v: string) => onChange(sel.has(v) ? selecionados.filter((x) => x !== v) : [...selecionados, v]);
  const resumo =
    selecionados.length === 0 ? 'Todos' : selecionados.length === 1 ? selecionados[0] || '(vazio)' : `${selecionados.length} selecionados`;

  return (
    <div className="multi" ref={ref}>
      <button className={`multi-botao ${selecionados.length ? 'com-valor' : ''}`} onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        <span className="multi-rotulo">{rotulo}</span>
        <span className="multi-resumo">{resumo}</span>
        <span aria-hidden>▾</span>
      </button>
      {aberto && (
        <div className="multi-menu">
          <input autoFocus type="search" placeholder={`Buscar ${rotulo.toLowerCase()}…`} value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="multi-acoes">
            <button className="botao link" onClick={() => onChange([...new Set([...selecionados, ...filtradas.slice(0, LIMITE).map((o) => o.valor)])])}>
              Marcar {busca ? 'encontrados' : 'todos'}
            </button>
            <button className="botao link" onClick={() => onChange([])}>
              Limpar
            </button>
          </div>
          <ul>
            {filtradas.slice(0, LIMITE).map((o) => (
              <li key={o.valor}>
                <label>
                  <input type="checkbox" checked={sel.has(o.valor)} onChange={() => alternar(o.valor)} />
                  <span className="multi-texto">{o.valor || <i>(vazio)</i>}</span>
                  <span className="sutil">{numero(o.n)}</span>
                </label>
              </li>
            ))}
            {filtradas.length > LIMITE && <li className="sutil pequeno">… mais {numero(filtradas.length - LIMITE)}. Refine a busca.</li>}
            {!filtradas.length && <li className="sutil pequeno">Nada encontrado.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
