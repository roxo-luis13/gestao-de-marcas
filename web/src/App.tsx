import { useEffect, useState } from 'react';
import { api, Tipo } from './api';
import Painel from './components/Painel';
import Importacoes from './components/Importacoes';
import { dataHora } from './formato';

type Aba = Tipo | 'importacoes';

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'propostas', rotulo: 'Propostas' },
  { id: 'pedidos', rotulo: 'Pedidos de Venda' },
  { id: 'notas', rotulo: 'Notas Fiscais' },
  { id: 'importacoes', rotulo: 'Importações' },
];

export default function App() {
  const [aba, setAba] = useState<Aba>(() => (localStorage.getItem('gm.aba') as Aba) || 'propostas');
  const [versao, setVersao] = useState(0); // muda após importar → recarrega as telas
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [ultima, setUltima] = useState<any>(null);

  useEffect(() => localStorage.setItem('gm.aba', aba), [aba]);
  useEffect(() => {
    api.importacoes().then((r) => setUltima(r.importacoes[0] ?? null)).catch(() => {});
  }, [versao]);

  async function importarAgora() {
    setImportando(true);
    setAviso(null);
    try {
      const r = await api.importar();
      if (r.emAndamento) setAviso({ texto: 'Já existe uma importação em andamento.' });
      else setAviso({ texto: r.resumo, erro: r.status !== 'ok' });
      setVersao((v) => v + 1);
    } catch (e: any) {
      setAviso({ texto: e.message, erro: true });
    } finally {
      setImportando(false);
    }
  }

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
          {ultima && (
            <span className="sutil" title={ultima.resumo}>
              Última importação: {dataHora(ultima.inicio)}
            </span>
          )}
          <button className="botao primario" onClick={importarAgora} disabled={importando}>
            {importando ? 'Importando…' : 'Importar agora'}
          </button>
        </div>
      </header>

      {aviso && (
        <div className={`faixa ${aviso.erro ? 'erro' : 'ok'}`} role="status">
          {aviso.texto}
          <button className="fechar" onClick={() => setAviso(null)} aria-label="Fechar">
            ×
          </button>
        </div>
      )}

      <main>
        {aba === 'importacoes' ? <Importacoes versao={versao} /> : <Painel key={aba} tipo={aba} versao={versao} />}
      </main>
    </div>
  );
}
