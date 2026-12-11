import { useEffect, useRef, useState } from 'react';
import { api, Tipo } from './api';
import Painel from './components/Painel';
import Importacoes from './components/Importacoes';
import BoasVindas from './components/BoasVindas';
import Assistente from './components/Assistente';
import Todo from './components/Todo';
import { observarUsuario, atualizarUsuario, Usuario } from './auth';
import { atualizarDaPasta, conectarPasta, estadoPasta, EstadoPasta, importarArquivosEscolhidos, pastaSuportada } from './pasta';

type Aba = Tipo | 'todo';

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: 'propostas', rotulo: 'Propostas' },
  { id: 'pedidos', rotulo: 'Pedidos de Venda' },
  { id: 'notas', rotulo: 'Notas Fiscais' },
  { id: 'todo', rotulo: 'ToDo' },
];

export default function App() {
  const [aba, setAba] = useState<Aba>(() => {
    const salva = localStorage.getItem('gm.aba') as Aba;
    return ABAS.some((a) => a.id === salva) ? salva : 'propostas';
  });
  const [painelAberto, setPainelAberto] = useState(false); // "Atualizar dados" (importação, login, histórico)
  const [iaAberta, setIaAberta] = useState(false);
  const [iaMontada, setIaMontada] = useState(false); // o assistente fica montado depois de aberto: a conversa não se perde
  const [iaGrande, setIaGrande] = useState(false);
  const gaveta = useRef<HTMLDialogElement>(null);
  const [versao, setVersao] = useState(0); // muda após importar → recarrega as telas
  const [contagem, setContagem] = useState<{ configurado: boolean; propostas: number; pedidos: number; notas: number; atualizado?: string | null } | null>(
    null
  );
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [pasta, setPasta] = useState<EstadoPasta>(null);
  const [progresso, setProgresso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const inicializado = useRef(false);
  const conferiuPasta = useRef(false);

  useEffect(() => localStorage.setItem('gm.aba', aba), [aba]);

  async function recarregarContagem() {
    setContagem(await api.pronto());
  }

  async function atualizar(pedirPermissao: boolean, origem: string, forcar = false) {
    setProgresso('Verificando a pasta…');
    setAviso(null);
    try {
      const r: any = await atualizarDaPasta({ pedirPermissao, origem, forcar, progresso: setProgresso });
      setPasta(await estadoPasta());
      if (r.precisaPermissao) return;
      if (r.houveMudanca || r.status !== 'ok') {
        setAviso({ texto: r.resumo, erro: r.status !== 'ok' });
        await recarregarContagem();
        setVersao((v) => v + 1);
      } else if (pedirPermissao) {
        setAviso({ texto: 'Dados já estão em dia. Nenhuma alteração na pasta.' });
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') setAviso({ texto: e.message, erro: true });
    } finally {
      setProgresso(null);
    }
  }

  async function conectar() {
    try {
      setPasta(await conectarPasta());
      await atualizar(true, 'pasta conectada');
    } catch (e: any) {
      if (e?.name !== 'AbortError') setAviso({ texto: e.message, erro: true });
    }
  }

  async function escolherArquivos(files: FileList | null) {
    if (!files?.length) return;
    setProgresso('Lendo arquivos…');
    try {
      const r: any = await importarArquivosEscolhidos(files, setProgresso);
      setAviso({ texto: r.resumo, erro: r.status !== 'ok' });
      await recarregarContagem();
      setVersao((v) => v + 1);
    } catch (e: any) {
      setAviso({ texto: e.message, erro: true });
    } finally {
      setProgresso(null);
    }
  }

  async function recarregar() {
    setAviso(null);
    try {
      await recarregarContagem();
      setVersao((v) => v + 1);
    } catch (e: any) {
      setAviso({ texto: e.message, erro: true });
    }
  }

  // Login: quem entra (e está liberado) pode importar; o token vai para o worker
  useEffect(() => observarUsuario(setUsuario), []);

  // Ao abrir: conta os dados do banco na nuvem
  useEffect(() => {
    if (inicializado.current) return;
    inicializado.current = true;
    (async () => {
      setProgresso('Conectando ao banco…');
      try {
        await recarregarContagem();
        setPasta(pastaSuportada ? await estadoPasta() : null);
      } catch (e: any) {
        setAviso({ texto: `Erro ao carregar: ${e.message}`, erro: true });
      } finally {
        setProgresso(null);
      }
    })();
  }, []);

  // Importador logado com a pasta já autorizada: confere a pasta e envia o que mudou
  useEffect(() => {
    if (!usuario?.importador || !contagem || conferiuPasta.current) return;
    conferiuPasta.current = true;
    if (pasta?.permissao === 'granted') atualizar(false, 'ao abrir o app');
  }, [usuario, contagem, pasta]);

  const semDados = contagem && contagem.propostas + contagem.pedidos + contagem.notas === 0;

  function abrirPainel() {
    setPainelAberto(true);
  }
  useEffect(() => {
    const d = gaveta.current;
    if (!d) return;
    if (painelAberto && !d.open) d.showModal();
    if (!painelAberto && d.open) d.close();
  }, [painelAberto]);

  function abrirIa() {
    setIaMontada(true);
    setIaAberta(true);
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
          {progresso && (
            <span className="progresso" role="status">
              <span className="giro" aria-hidden /> {progresso}
            </span>
          )}
          <button className="botao link" onClick={abrirPainel} title={usuario ? usuario.email : 'Entrar para importar planilhas e usar o ToDo da equipe'}>
            {usuario ? usuario.email.split('@')[0] : 'Entrar'}
          </button>
          <button className="botao primario" onClick={abrirPainel}>
            Atualizar dados
          </button>
        </div>
      </header>

      {usuario?.importador && pasta && pasta.permissao !== 'granted' && !progresso && (
        <div className="faixa info" role="status">
          O navegador pede sua confirmação para ler a pasta <b>{pasta.nome}</b>.
          <button className="botao primario" onClick={() => atualizar(true, 'ao abrir o app')}>
            Permitir e atualizar
          </button>
          <span className="sutil pequeno">Dica: escolha “Permitir em todas as visitas” para atualizar sozinho ao abrir.</span>
        </div>
      )}

      {aviso && (
        <div className={`faixa ${aviso.erro ? 'erro' : 'ok'}`} role="status">
          {aviso.texto}
          <button className="fechar" onClick={() => setAviso(null)} aria-label="Fechar">
            ×
          </button>
        </div>
      )}

      <main>
        {aba === 'todo' ? (
          <Todo key={usuario ? `${usuario.id}-${usuario.importador}` : 'local'} usuario={usuario} />
        ) : !contagem ? (
          <div className="vazio">{aviso?.erro ? 'Não foi possível carregar os dados.' : 'Carregando…'}</div>
        ) : !contagem.configurado ? (
          <div className="vazio">Banco de dados não configurado neste site.</div>
        ) : semDados ? (
          <BoasVindas usuario={usuario} pasta={pasta} ocupado={!!progresso} onConectar={conectar} onArquivos={escolherArquivos} onEntrar={abrirPainel} />
        ) : (
          <Painel key={aba} tipo={aba} versao={versao} />
        )}
      </main>

      <dialog ref={gaveta} className="gaveta" onClose={() => setPainelAberto(false)} onClick={(e) => e.target === gaveta.current && setPainelAberto(false)}>
        <div className="gaveta-topo">
          <h2>Atualizar dados</h2>
          <button className="fechar" onClick={() => setPainelAberto(false)} aria-label="Fechar">
            ×
          </button>
        </div>
        {progresso && (
          <div className="faixa info" role="status">
            <span className="giro" aria-hidden /> {progresso}
          </div>
        )}
        {aviso && !progresso && <div className={`faixa ${aviso.erro ? 'erro' : 'ok'}`}>{aviso.texto}</div>}
        {painelAberto && (
          <Importacoes
            versao={versao}
            usuario={usuario}
            onVerificarUsuario={async () => setUsuario(await atualizarUsuario())}
            atualizado={contagem?.atualizado}
            onAtualizarAgora={() => atualizar(true, 'botão Atualizar')}
            onRecarregar={async () => {
              setProgresso('Buscando dados…');
              await recarregar();
              setProgresso(null);
              setAviso({ texto: 'Dados atualizados.' });
              setPainelAberto(false);
            }}
            pasta={pasta}
            ocupado={!!progresso}
            onConectar={conectar}
            onArquivos={escolherArquivos}
            onReimportar={() => atualizar(true, 'reimportação completa', true)}
            onApagado={async () => {
              await recarregarContagem();
              setVersao((v) => v + 1);
            }}
          />
        )}
      </dialog>

      {!iaAberta && (
        <button className="ia-flutuante" onClick={abrirIa} title="Pergunte sobre os dados">
          <span aria-hidden>✦</span> Assistente IA
        </button>
      )}
      {iaMontada && (
        <section className={`ia-popup ${iaAberta ? 'aberto' : ''} ${iaGrande ? 'grande' : ''}`} aria-label="Assistente IA" aria-hidden={!iaAberta}>
          <div className="ia-popup-topo">
            <b>✦ Assistente IA</b>
            <div>
              <button className="botao link" onClick={() => setIaGrande((g) => !g)} title={iaGrande ? 'Diminuir' : 'Aumentar'}>
                {iaGrande ? '⤡' : '⤢'}
              </button>
              <button className="fechar" onClick={() => setIaAberta(false)} aria-label="Fechar assistente">
                ×
              </button>
            </div>
          </div>
          <Assistente versao={versao} compacto />
        </section>
      )}
    </div>
  );
}
