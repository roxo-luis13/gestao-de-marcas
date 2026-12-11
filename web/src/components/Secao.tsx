import { ReactNode, useState } from 'react';

// Bloco que abre e fecha. Fechado, o conteúdo nem é montado: nada é consultado no banco.
// A escolha (aberto/fechado) fica guardada neste navegador e vale para todas as abas.
export default function Secao({ id, titulo, dica, children, extra }: { id: string; titulo: string; dica?: string; children: ReactNode; extra?: ReactNode }) {
  const chave = `gm.secao.${id}`;
  const [aberta, setAberta] = useState(() => localStorage.getItem(chave) === '1');
  const alternar = () => {
    setAberta((a) => {
      localStorage.setItem(chave, a ? '0' : '1');
      return !a;
    });
  };
  return (
    <section className={`cartao secao ${aberta ? 'aberta' : 'fechada'}`}>
      <header className="secao-topo">
        <button className="secao-botao" onClick={alternar} aria-expanded={aberta}>
          <span className="secao-seta" aria-hidden>
            ▸
          </span>
          <h3>{titulo}</h3>
          {!aberta && <span className="sutil pequeno">clique para abrir</span>}
        </button>
        {aberta && extra}
      </header>
      {aberta && (
        <div className="secao-corpo">
          {dica && <p className="sutil pequeno">{dica}</p>}
          {children}
        </div>
      )}
    </section>
  );
}
