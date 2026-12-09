import { useEffect, useState } from 'react';
import { api, Tipo } from './api';
import Painel from './components/Painel';
import Importacoes from './components/Importacoes';
import Assistente from './components/Assistente';
import SemDados from './components/SemDados';
import { dataHora } from './formato';

type Aba = Tipo | 'importacoes' | 'ia';

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'propostas', rotulo: 'Propostas' },
  { id: 'pedidos', rotulo: 'Pedidos de Venda' },
  { id: 'notas', rotulo: 'Notas Fiscais' },
  { id: 'ia', rotulo: 'Assistente IA' },
  { id: 'importacoes', rotulo: 'Importações' },
];

type Estado = Awaited<ReturnType<typeof api.pronto>>;

export default function App() {
  const [aba, setAba] = useState<Aba>(() => (localStorage.getItem('gm.aba') as Aba) || 'propostas');
  const [versao, setVersao] = useState(0); // muda ao clicar em Recarregar → as telas buscam de novo
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => localStorage.setItem('gm.aba', aba), [aba]);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      setEstado(await api.pronto());
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  const semDados = estado && estado.configurado && estado.propostas + estado.pedidos + estado.notas === 0;

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">
          <span className="logo" aria-hidden>
            ▮
          </span>
          Gestão de Marcas
        </div>
        <nav className="abas" role="tablist">
          {ABAS.map((a) => (
            <button key={a.id} role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativa' : ''} onClick={() => setAba(a.id)}>
              {a.rotulo}
            </button>
          ))}
        </nav>
        <div className="acoes-topo">
          {carregando ? (
            <span className="progresso" role="status">
              <span className="giro" aria-hidden /> Conectando ao banco…
            </span>
          ) : estado?.atualizado ? (
            <span className="sutil">Dados atualizados em {dataHora(estado.atualizado)}</span>
          ) : null}
          <button
            className="botao"
            disabled={carregando}
            title="Busca de novo os dados na nuvem"
            onClick={async () => {
              await carregar();
              setVersao((v) => v + 1);
            }}
          >
            Recarregar
          </button>
        </div>
      </header>

      {erro && (
        <div className="faixa erro" role="status">
          {erro}
          <button className="botao" onClick={carregar}>
            Tentar de novo
          </button>
        </div>
      )}

      <main>
        {!estado ? (
          erro ? null : <div className="vazio">Conectando ao banco de dados na nuvem…</div>
        ) : !estado.configurado ? (
          <section className="cartao boas-vindas">
            <h2>Banco de dados não configurado</h2>
            <p>
              Este site foi publicado sem a conexão com o banco. Cadastre os segredos <code>SUPABASE_URL</code> e <code>SUPABASE_PUBLISHABLE_KEY</code> no GitHub (Settings →
              Secrets and variables → Actions) e publique de novo.
            </p>
          </section>
        ) : aba === 'importacoes' ? (
          <Importacoes versao={versao} />
        ) : semDados ? (
          <SemDados />
        ) : aba === 'ia' ? (
          <Assistente versao={versao} />
        ) : (
          <Painel key={aba} tipo={aba} versao={versao} />
        )}
      </main>
    </div>
  );
}
