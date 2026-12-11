import { ReactNode, useEffect, useRef, useState } from 'react';
import { api, Tipo } from './api';
import Painel from './components/Painel';
import Importacoes from './components/Importacoes';
import BoasVindas from './components/BoasVindas';
import Assistente from './components/Assistente';
import Todo from './components/Todo';
import Visitas from './components/Visitas';
import Metas from './components/Metas';
import SituacaoProposta from './components/SituacaoProposta';
import { EditarSituacao } from './situacao';
import Acessos from './components/Acessos';
import { FormEntrar, FormTrocarSenha } from './components/Conta';
import { observarUsuario, atualizarUsuario, pode, sair, Permissao, Usuario } from './auth';
import { UsuarioAtual } from './permissoes';
import { escolherTema, Tema } from './tema';

function BotaoTema() {
  const [tema, setTema] = useState<Tema>(() => (document.documentElement.dataset.tema as Tema) || 'escuro');
  const outro: Tema = tema === 'escuro' ? 'claro' : 'escuro';
  return (
    <button
      className="botao-tema"
      onClick={() => {
        escolherTema(outro);
        setTema(outro);
      }}
      title={`Mudar para o tema ${outro}`}
      aria-label={`Mudar para o tema ${outro}`}
    >
      {tema === 'escuro' ? '☀' : '☾'}
    </button>
  );
}
import { atualizarDaPasta, conectarPasta, estadoPasta, EstadoPasta, importarArquivosEscolhidos, pastaSuportada } from './pasta';

type Aba = 'meta' | Tipo | 'todo' | 'visitas';

// cada aba aparece só para quem tem a permissão dela
const ABAS: { id: Aba; rotulo: string; permissao: Permissao }[] = [
  { id: 'meta', rotulo: 'Meta', permissao: 'meta' },
  { id: 'propostas', rotulo: 'Propostas', permissao: 'propostas' },
  { id: 'pedidos', rotulo: 'Pedidos de Venda', permissao: 'pedidos' },
  { id: 'notas', rotulo: 'Notas Fiscais', permissao: 'notas' },
  { id: 'visitas', rotulo: 'Visitas', permissao: 'visitas' },
  { id: 'todo', rotulo: 'ToDo', permissao: 'todo' },
];

/** Tela inteira com o logo, para o login e as esperas. */
function TelaEntrada({ titulo, children }: { titulo: string; children: ReactNode }) {
  const [logoOk, setLogoOk] = useState(true);
  return (
    <div className="tela-entrada">
      <section className="cartao conta entrada-cartao">
        <div className="entrada-marca">
          {logoOk && (
            <span className="logo-empresa">
              <img src="./logo.png" alt="WSA Automação Industrial" onError={() => setLogoOk(false)} />
            </span>
          )}
          <span className="marca-nome">Gestão de Marcas</span>
        </div>
        <h2>{titulo}</h2>
        {children}
      </section>
    </div>
  );
}

export default function App() {
  // undefined = ainda conferindo a sessão; null = ninguém entrou
  const [usuario, setUsuario] = useState<Usuario | null | undefined>(undefined);
  const [recuperacao, setRecuperacao] = useState(false); // chegou pelo link de "esqueci a senha"
  const [erroLogin, setErroLogin] = useState<string | null>(null);

  useEffect(
    () =>
      observarUsuario(
        (u, rec) => {
          setErroLogin(null);
          setUsuario(u);
          if (rec) setRecuperacao(true);
        },
        setErroLogin
      ),
    []
  );

  if (usuario === undefined)
    return (
      <TelaEntrada titulo={erroLogin ? 'Não foi possível conferir o seu acesso' : 'Carregando…'}>
        {erroLogin && (
          <>
            <p className="faixa erro">{erroLogin}</p>
            <button className="botao primario" onClick={() => location.reload()}>
              Tentar de novo
            </button>
          </>
        )}
      </TelaEntrada>
    );
  if (!usuario)
    return (
      <TelaEntrada titulo="Entrar">
        <p className="sutil">Os dados são da equipe. Entre com o seu e-mail e senha. Quem ainda não tem conta pode criar uma; um administrador libera o acesso.</p>
        <FormEntrar />
      </TelaEntrada>
    );
  if (recuperacao)
    return (
      <TelaEntrada titulo="Criar uma nova senha">
        <p className="sutil">Você entrou pelo link do e-mail como {usuario.email}. Escolha a nova senha.</p>
        <FormTrocarSenha onPronto={() => setTimeout(() => setRecuperacao(false), 1200)} />
        <div className="botoes">
          <button className="botao link" onClick={() => setRecuperacao(false)}>
            Agora não
          </button>
        </div>
      </TelaEntrada>
    );
  if (!ABAS.some((a) => pode(usuario, a.permissao)) && !pode(usuario, 'acessos'))
    return (
      <TelaEntrada titulo={usuario.nivel ? 'Acesso bloqueado' : 'Aguardando liberação'}>
        <p>
          Você entrou como <b>{usuario.email}</b>.
        </p>
        <p className="sutil">
          {usuario.nivel
            ? 'O seu acesso foi bloqueado por um administrador. Fale com ele se achar que é um engano.'
            : 'A sua conta foi criada, mas um administrador ainda precisa escolher o seu nível de acesso. Depois que ele liberar, clique em Verificar de novo.'}
        </p>
        <div className="botoes">
          <button className="botao primario" onClick={async () => setUsuario(await atualizarUsuario())}>
            Verificar de novo
          </button>
          <button className="botao" onClick={() => sair()}>
            Sair
          </button>
        </div>
      </TelaEntrada>
    );
  return <Aplicativo usuario={usuario} setUsuario={setUsuario} />;
}

function Aplicativo({ usuario, setUsuario }: { usuario: Usuario; setUsuario: (u: Usuario | null) => void }) {
  const abas = ABAS.filter((a) => pode(usuario, a.permissao));
  // a aba Meta é a principal: o app sempre abre nela; sem acesso a ela, volta à última aba usada
  const [abaEscolhida, setAba] = useState<Aba>(() => (pode(usuario, 'meta') ? 'meta' : (localStorage.getItem('gm.aba') as Aba)));
  const aba: Aba = abas.some((a) => a.id === abaEscolhida) ? abaEscolhida : abas[0]?.id;
  const [painelAberto, setPainelAberto] = useState(false); // "Atualizar dados" (importação, login, histórico)
  const [parteGaveta, setParteGaveta] = useState<'dados' | 'acessos'>('dados'); // "Acessos" fica dentro de "Atualizar dados" (só administrador)
  const [iaAberta, setIaAberta] = useState(false);
  const [iaMontada, setIaMontada] = useState(false); // o assistente fica montado depois de aberto: a conversa não se perde
  const [iaGrande, setIaGrande] = useState(false);
  const gaveta = useRef<HTMLDialogElement>(null);
  const [versao, setVersao] = useState(0); // muda após importar → recarrega as telas
  const [contagem, setContagem] = useState<{ configurado: boolean; propostas: number; pedidos: number; notas: number; atualizado?: string | null } | null>(
    null
  );
  const [propostaAberta, setPropostaAberta] = useState<string | null>(null); // alterar situação
  const [logoOk, setLogoOk] = useState(true); // web/public/logo.png; sem o arquivo, volta ao ícone simples
  const [pasta, setPasta] = useState<EstadoPasta>(null);
  const [progresso, setProgresso] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const conferiuPasta = useRef(false);

  useEffect(() => localStorage.setItem('gm.aba', aba), [aba]);

  // Os dados mudaram: limpa o que o motor guardou e recarrega as telas
  function novaVersao() {
    api.limparCache();
    setVersao((v) => v + 1);
  }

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
        novaVersao();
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
      novaVersao();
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
      novaVersao();
    } catch (e: any) {
      setAviso({ texto: e.message, erro: true });
    }
  }

  // Ao entrar (ou quando o nível muda): conta os dados que esta pessoa pode ver
  const chaveAcesso = `${usuario.id}|${usuario.permissoes.join(',')}`;
  useEffect(() => {
    (async () => {
      setProgresso('Conectando ao banco…');
      try {
        await recarregarContagem();
        novaVersao();
        setPasta(pastaSuportada ? await estadoPasta() : null);
      } catch (e: any) {
        setAviso({ texto: `Erro ao carregar: ${e.message}`, erro: true });
      } finally {
        setProgresso(null);
      }
    })();
  }, [chaveAcesso]);

  // Importador logado com a pasta já autorizada: confere a pasta e envia o que mudou
  useEffect(() => {
    if (!usuario.importador || !contagem || conferiuPasta.current) return;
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
    // no celular, o botão "voltar" do aparelho fecha o assistente em vez de sair do site
    history.pushState({ ia: true }, '');
  }
  function fecharIa() {
    if (history.state?.ia) history.back();
    else setIaAberta(false);
  }
  useEffect(() => {
    const voltar = () => setIaAberta(false);
    window.addEventListener('popstate', voltar);
    return () => window.removeEventListener('popstate', voltar);
  }, []);
  useEffect(() => {
    if (!iaAberta) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && fecharIa();
    window.addEventListener('keydown', tecla);
    document.body.classList.add('ia-aberta');
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.classList.remove('ia-aberta');
    };
  }, [iaAberta]);

  return (
    <UsuarioAtual.Provider value={usuario}>
    <EditarSituacao.Provider value={pode(usuario, 'editar_situacao') ? setPropostaAberta : null}>
    <div className="app">
      <header className="topo">
        <div className="marca">
          {logoOk ? (
            <span className="logo-empresa">
              <img src="./logo.png" alt="WSA Automação Industrial" onError={() => setLogoOk(false)} />
            </span>
          ) : (
            <span className="logo" aria-hidden>
              ▮
            </span>
          )}
          <span className="marca-nome">Gestão de Marcas</span>
        </div>
        <nav className="abas" role="tablist">
          {abas.map((a) => (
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
          <BotaoTema />
          <button className="botao link" onClick={abrirPainel} title={`${usuario.email} · ${usuario.nivel}`}>
            {usuario.email.split('@')[0]}
          </button>
          <button className="botao primario" onClick={abrirPainel}>
            Atualizar<span className="so-desktop"> dados</span>
          </button>
        </div>
      </header>

      {usuario.importador && pasta && pasta.permissao !== 'granted' && !progresso && (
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
        {!abas.length ? (
          <div className="vazio">Use o botão Atualizar dados → Acessos para liberar os usuários.</div>
        ) : aba === 'meta' ? (
          <Metas key={chaveAcesso} />
        ) : aba === 'visitas' ? (
          <Visitas usuario={usuario} />
        ) : aba === 'todo' ? (
          <Todo key={chaveAcesso} usuario={usuario} />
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

      <dialog ref={gaveta} className={`gaveta ${parteGaveta === 'acessos' && pode(usuario, 'acessos') ? 'larga' : ''}`} onClose={() => setPainelAberto(false)} onClick={(e) => e.target === gaveta.current && setPainelAberto(false)}>
        <div className="gaveta-topo">
          <h2>Atualizar dados</h2>
          <button className="fechar" onClick={() => setPainelAberto(false)} aria-label="Fechar">
            ×
          </button>
        </div>
        {pode(usuario, 'acessos') && (
          <nav className="abas gaveta-partes" role="tablist">
            <button role="tab" aria-selected={parteGaveta === 'dados'} className={parteGaveta === 'dados' ? 'ativa' : ''} onClick={() => setParteGaveta('dados')}>
              Dados
            </button>
            <button role="tab" aria-selected={parteGaveta === 'acessos'} className={parteGaveta === 'acessos' ? 'ativa' : ''} onClick={() => setParteGaveta('acessos')}>
              Acessos
            </button>
          </nav>
        )}
        {painelAberto && parteGaveta === 'acessos' && pode(usuario, 'acessos') && (
          <Acessos usuario={usuario} onMeuAcessoMudou={async () => setUsuario(await atualizarUsuario())} />
        )}
        {progresso && (
          <div className="faixa info" role="status">
            <span className="giro" aria-hidden /> {progresso}
          </div>
        )}
        {aviso && !progresso && <div className={`faixa ${aviso.erro ? 'erro' : 'ok'}`}>{aviso.texto}</div>}
        {painelAberto && (parteGaveta === 'dados' || !pode(usuario, 'acessos')) && (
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
              novaVersao();
            }}
          />
        )}
      </dialog>

      {!iaAberta && pode(usuario, 'ia') && (
        <button className="ia-flutuante" onClick={abrirIa} title="Pergunte sobre os dados" aria-label="Assistente IA">
          <span aria-hidden>✦</span> <span className="ia-rotulo">Assistente IA</span>
        </button>
      )}
      {iaMontada && pode(usuario, 'ia') && (
        <section className={`ia-popup ${iaAberta ? 'aberto' : ''} ${iaGrande ? 'grande' : ''}`} aria-label="Assistente IA" aria-hidden={!iaAberta}>
          <div className="ia-popup-topo">
            <b>✦ Assistente IA</b>
            <div>
              <button className="botao link ia-aumentar" onClick={() => setIaGrande((g) => !g)} title={iaGrande ? 'Diminuir' : 'Aumentar'}>
                {iaGrande ? '⤡' : '⤢'}
              </button>
              <button className="fechar ia-fechar" onClick={fecharIa} aria-label="Fechar assistente">
                ×
              </button>
            </div>
          </div>
          <Assistente versao={versao} compacto />
        </section>
      )}
      {propostaAberta && <SituacaoProposta numero={propostaAberta} onFechar={() => setPropostaAberta(null)} onAlterado={novaVersao} />}
    </div>
    </EditarSituacao.Provider>
    </UsuarioAtual.Provider>
  );
}
