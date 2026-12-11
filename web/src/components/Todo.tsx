import { useEffect, useMemo, useRef, useState } from 'react';
import {
  aplicarEvento,
  assinarEquipe,
  carregar,
  carregarEquipe,
  carregarMembros,
  Membro,
  sincronizarEquipe,
  dataAmigavel,
  EstadoTodo,
  hoje,
  LISTA_PADRAO,
  novaTarefa,
  novoId,
  NOMES_REPETIR,
  posicaoDe,
  proximoPrazo,
  Repetir,
  salvar,
  somarDias,
  Tarefa,
} from '../todo/dados';
import { mover, useArrastar } from '../todo/arrastar';

type Ordem = 'manual' | 'criacao' | 'importancia' | 'prazo' | 'alfabetica';
const NOMES_ORDEM: Record<Ordem, string> = { manual: 'Personalizada', criacao: 'Mais recentes', importancia: 'Importância', prazo: 'Prazo', alfabetica: 'Ordem alfabética' };
const INTELIGENTES = [
  { id: 'meudia', nome: 'Meu dia', icone: '☀' },
  { id: 'importante', nome: 'Importante', icone: '★' },
  { id: 'planejado', nome: 'Planejado', icone: '▦' },
  { id: 'minhas', nome: 'Atribuídas a mim', icone: '👤', soEquipe: true },
];

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function ordenar(lista: Tarefa[], ordem: Ordem) {
  const r = [...lista];
  if (ordem === 'alfabetica') r.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  else if (ordem === 'prazo') r.sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || b.criadaEm.localeCompare(a.criadaEm));
  else if (ordem === 'importancia') r.sort((a, b) => Number(b.importante) - Number(a.importante) || b.criadaEm.localeCompare(a.criadaEm));
  else if (ordem === 'manual') r.sort((a, b) => posicaoDe(a) - posicaoDe(b));
  else r.sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
  return r;
}

export default function Todo({ usuario }: { usuario?: { id: string; email: string; permissoes?: string[] } | null }) {
  const usuarioId = usuario?.id ?? null;
  // equipe: usuários liberados compartilham as mesmas tarefas; pessoal: só a pessoa vê; local: sem login
  const modo = !usuario ? 'local' : usuario.permissoes?.includes('todo') ? 'equipe' : 'pessoal';
  const base = useRef<EstadoTodo | null>(null); // última versão já combinada com a nuvem (modo equipe)
  const [estado, setEstado] = useState<EstadoTodo | null>(null);
  const [visao, setVisao] = useState<string>(() => localStorage.getItem('gm.todo.visao') || 'meudia');
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [ordens, setOrdens] = useState<Record<string, Ordem>>(() => JSON.parse(localStorage.getItem('gm.todo.ordens') || '{}'));
  const [verConcluidas, setVerConcluidas] = useState(true);
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [membros, setMembros] = useState<Membro[]>([]);
  const [novidade, setNovidade] = useState<{ texto: string; id: string } | null>(null);
  const eu = usuarioId;
  const inteligentes = INTELIGENTES.filter((i) => !i.soEquipe || modo === 'equipe');
  const carregado = useRef(false);
  const dia = hoje();
  const moverTarefa = useRef<(de: number, para: number) => void>(() => {});
  const arrastoTarefas = useArrastar((de, para) => moverTarefa.current(de, para));

  useEffect(() => {
    (modo === 'equipe' ? carregarEquipe(usuarioId!) : carregar(usuarioId))
      .then((e) => {
        base.current = e;
        setEstado(e);
        carregado.current = true;
      })
      .catch((e) => setErro(`Não foi possível abrir as tarefas: ${e.message}`));
  }, []);

  // equipe: quem pode ser marcado nas tarefas
  useEffect(() => {
    if (modo === 'equipe') carregarMembros().then(setMembros).catch(() => {});
  }, []);
  const nomeMembro = (id?: string) => membros.find((m) => m.id === id)?.nome ?? 'Alguém';

  // equipe: alterações feitas pelos outros aparecem na hora
  useEffect(() => {
    if (modo !== 'equipe') return;
    return assinarEquipe(
      (ev) => {
        // alguém marcou você numa tarefa: avisa
        if (ev.tipo === 'gravado' && ev.item.tipo === 'tarefa' && eu && ev.item.dados.responsaveis?.includes(eu)) {
          const antes = base.current?.tarefas.find((t) => t.id === ev.item.id);
          if (!antes?.responsaveis?.includes(eu)) setNovidade({ texto: `${ev.item.dados.atribuidaPor ?? ''}|${ev.item.dados.titulo}`, id: ev.item.id });
        }
        if (base.current) base.current = aplicarEvento(base.current, ev);
        setEstado((e) => (e ? aplicarEvento(e, ev) : e));
      },
      () =>
        carregarEquipe(usuarioId!)
          .then((e) => {
            base.current = e;
            setEstado(e);
          })
          .catch(() => {})
    );
  }, []);

  // grava logo depois de cada alteração (na nuvem se a pessoa entrou; senão, no navegador)
  useEffect(() => {
    if (!estado || !carregado.current) return;
    const t = setTimeout(() => {
      if (modo === 'equipe') {
        const antes = base.current;
        base.current = estado;
        sincronizarEquipe(antes, estado)
          .then(() => setErro(null))
          .catch((e) => {
            base.current = antes; // tenta de novo na próxima alteração
            setErro(`Não foi possível salvar: ${e.message}`);
          });
      } else salvar(estado, usuarioId).catch((e) => setErro(`Não foi possível salvar: ${e.message}`));
    }, 250);
    return () => clearTimeout(t);
  }, [estado]);

  useEffect(() => localStorage.setItem('gm.todo.visao', visao), [visao]);
  useEffect(() => localStorage.setItem('gm.todo.ordens', JSON.stringify(ordens)), [ordens]);

  const mudar = (fn: (e: EstadoTodo) => EstadoTodo) => setEstado((e) => (e ? fn(e) : e));
  const mudarTarefa = (id: string, fn: (t: Tarefa) => Tarefa) => mudar((e) => ({ ...e, tarefas: e.tarefas.map((t) => (t.id === id ? fn(t) : t)) }));

  const concluir = (t: Tarefa) =>
    mudar((e) => {
      const feita = !t.concluida;
      const tarefas = e.tarefas.map((x) => (x.id === t.id ? { ...x, concluida: feita, concluidaEm: feita ? new Date().toISOString() : undefined } : x));
      // tarefa que se repete: ao concluir, cria a próxima
      if (feita && t.repetir && t.prazo) {
        tarefas.unshift({
          ...t,
          id: novoId(),
          concluida: false,
          concluidaEm: undefined,
          prazo: proximoPrazo(t.prazo, t.repetir),
          meuDia: undefined,
          posicao: undefined,
          etapas: t.etapas.map((s) => ({ ...s, id: novoId(), concluida: false })),
          retornos: [],
          criadaEm: new Date().toISOString(),
        });
      }
      return { ...e, tarefas };
    });

  const listaNome = useMemo(() => new Map((estado?.listas ?? []).map((l) => [l.id, l.nome])), [estado?.listas]);

  // lista apagada (ou de outro backup): volta para "Meu dia"
  useEffect(() => {
    if (estado && !inteligentes.some((i) => i.id === visao) && !estado.listas.some((l) => l.id === visao)) setVisao('meudia');
  }, [estado, visao]);

  if (erro && !estado) return <div className="vazio erro">{erro}</div>;
  if (!estado) return <div className="vazio">Carregando tarefas…</div>;

  const pendentes = (f: (t: Tarefa) => boolean) => estado.tarefas.filter((t) => !t.concluida && f(t)).length;
  const filtro: (t: Tarefa) => boolean = busca.trim()
    ? (t) => {
        const q = busca.trim().toLowerCase();
        return [t.titulo, t.notas, ...t.etapas.map((s) => s.titulo), ...t.retornos.map((r) => r.texto)].some((x) => x.toLowerCase().includes(q));
      }
    : visao === 'minhas'
      ? (t) => !!eu && !!t.responsaveis?.includes(eu)
      : visao === 'meudia'
      ? (t) => t.meuDia === dia
      : visao === 'importante'
        ? (t) => t.importante
        : visao === 'planejado'
          ? (t) => !!t.prazo
          : (t) => t.listaId === visao;

  const titulo = busca.trim() ? `Busca: “${busca.trim()}”` : inteligentes.find((i) => i.id === visao)?.nome ?? listaNome.get(visao) ?? '';
  const ordem: Ordem = ordens[visao] ?? (visao === 'planejado' ? 'prazo' : 'manual');
  const doVisao = estado.tarefas.filter(filtro);
  const abertas = ordenar(doVisao.filter((t) => !t.concluida), ordem);
  const feitas = doVisao.filter((t) => t.concluida).sort((a, b) => (b.concluidaEm ?? '').localeCompare(a.concluidaEm ?? ''));
  const atual = estado.tarefas.find((t) => t.id === selecionada) ?? null;
  const mostrarLista = busca.trim() || inteligentes.some((i) => i.id === visao);

  // "Planejado": agrupado por prazo
  const grupos: { nome: string; itens: Tarefa[] }[] =
    visao === 'planejado' && !busca.trim()
      ? [
          { nome: 'Atrasadas', itens: abertas.filter((t) => t.prazo! < dia) },
          { nome: 'Hoje', itens: abertas.filter((t) => t.prazo === dia) },
          { nome: 'Amanhã', itens: abertas.filter((t) => t.prazo === somarDias(dia, 1)) },
          { nome: 'Próximos 7 dias', itens: abertas.filter((t) => t.prazo! > somarDias(dia, 1) && t.prazo! <= somarDias(dia, 7)) },
          { nome: 'Mais tarde', itens: abertas.filter((t) => t.prazo! > somarDias(dia, 7)) },
        ].filter((g) => g.itens.length)
      : [{ nome: '', itens: abertas }];

  // arrastar muda a ordem das tarefas abertas (não vale para "Planejado", que agrupa por prazo, nem para a busca)
  const podeArrastar = !busca.trim() && visao !== 'planejado' && abertas.length > 1;
  moverTarefa.current = (de, para) => {
    const nova = mover(abertas, de, para);
    // reaproveita as posições das tarefas visíveis, só em outra sequência: as das outras listas não mudam
    let vals = abertas.map(posicaoDe).sort((a, b) => a - b);
    if (new Set(vals).size !== vals.length) vals = vals.map((_, i) => vals[0] + i);
    const pos = new Map(nova.map((t, i) => [t.id, vals[i]]));
    mudar((e) => ({
      ...e,
      tarefas: e.tarefas.map((t) => (pos.has(t.id) && posicaoDe(t) !== pos.get(t.id) ? { ...t, posicao: pos.get(t.id) } : t)),
    }));
    if (ordem !== 'manual') setOrdens({ ...ordens, [visao]: 'manual' });
  };

  const adicionar = () => {
    const tituloNovo = nova.trim();
    if (!tituloNovo) return;
    const extra: Partial<Tarefa> =
      visao === 'minhas' && eu ? { responsaveis: [eu] } : visao === 'meudia' ? { meuDia: dia } : visao === 'importante' ? { importante: true } : visao === 'planejado' ? { prazo: dia } : {};
    const listaId = listaNome.has(visao) ? visao : LISTA_PADRAO;
    mudar((e) => ({ ...e, tarefas: [novaTarefa(tituloNovo, listaId, extra), ...e.tarefas] }));
    setNova('');
  };

  const novaLista = () => {
    const nome = prompt('Nome da nova lista:')?.trim();
    if (!nome) return;
    const id = novoId();
    mudar((e) => ({ ...e, listas: [...e.listas, { id, nome }] }));
    setVisao(id);
    setBusca('');
  };
  const renomearLista = () => {
    const nome = prompt('Novo nome da lista:', listaNome.get(visao))?.trim();
    if (nome) mudar((e) => ({ ...e, listas: e.listas.map((l) => (l.id === visao ? { ...l, nome } : l)) }));
  };
  const apagarLista = () => {
    const n = estado.tarefas.filter((t) => t.listaId === visao).length;
    if (!confirm(`Apagar a lista "${listaNome.get(visao)}"${n ? ` e as ${n} tarefas dela` : ''}?`)) return;
    mudar((e) => ({ ...e, listas: e.listas.filter((l) => l.id !== visao), tarefas: e.tarefas.filter((t) => t.listaId !== visao) }));
    setVisao('meudia');
  };

  const exportar = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarefas-${dia}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const importar = async (arquivo?: File) => {
    if (!arquivo) return;
    try {
      const e = JSON.parse(await arquivo.text()) as EstadoTodo;
      if (!Array.isArray(e.listas) || !Array.isArray(e.tarefas)) throw new Error('arquivo não é um backup de tarefas');
      if (!confirm(`Substituir as tarefas atuais${modo === 'equipe' ? ' (de toda a equipe)' : ''} pelas do backup (${e.tarefas.length} tarefas)?`)) return;
      if (!e.listas.some((l) => l.id === LISTA_PADRAO)) e.listas.unshift({ id: LISTA_PADRAO, nome: 'Tarefas' });
      setEstado({ ...e, versao: 1 });
      setSelecionada(null);
    } catch (err: any) {
      setErro(`Não foi possível ler o backup: ${err.message}`);
    }
  };

  const linha = (t: Tarefa, i = -1) => {
    const feitasEtapas = t.etapas.filter((s) => s.concluida).length;
    const info = [
      mostrarLista && t.listaId !== LISTA_PADRAO ? listaNome.get(t.listaId) : null,
      t.meuDia === dia && visao !== 'meudia' ? '☀ Meu dia' : null,
      t.etapas.length ? `${feitasEtapas} de ${t.etapas.length}` : null,
    ].filter(Boolean);
    const atrasada = !t.concluida && t.prazo && t.prazo < dia;
    const v = i >= 0 ? arrastoTarefas.visual(i) : { className: '' };
    return (
      <li key={t.id} className={`todo-item ${t.concluida ? 'feita' : ''} ${selecionada === t.id ? 'selecionada' : ''} ${v.className}`} style={v.style} onClick={() => setSelecionada(t.id)}>
        {i >= 0 && <span {...arrastoTarefas.alca(i, abertas.length)} />}
        <button
          className="todo-check"
          aria-label={t.concluida ? 'Marcar como não concluída' : 'Concluir'}
          onClick={(e) => {
            e.stopPropagation();
            concluir(t);
          }}
        >
          {t.concluida ? '✓' : ''}
        </button>
        <div className="todo-texto">
          <div className="todo-titulo">{t.titulo}</div>
          {(info.length > 0 || t.prazo || t.notas || t.retornos.length > 0) && (
            <div className="todo-info">
              {info.map((x, i) => (
                <span key={i}>{x}</span>
              ))}
              {t.prazo && (
                <span className={atrasada ? 'atrasada' : t.prazo === dia ? 'hoje' : ''}>
                  {atrasada ? 'Atrasada · ' : ''}
                  {dataAmigavel(t.prazo)}
                  {t.repetir ? ' ↻' : ''}
                </span>
              )}
              {t.notas && <span title="Tem anotações">✎ nota</span>}
              {t.retornos.length > 0 && <span>{t.retornos.length} retorno{t.retornos.length > 1 ? 's' : ''}</span>}
            </div>
          )}
        </div>
        {modo === 'equipe' && !!t.responsaveis?.length && (
          <div className="todo-avatares">
            {t.responsaveis.map((id) => {
              const m = membros.find((x) => x.id === id);
              return m ? (
                <span key={id} className={`todo-avatar ${id === eu ? 'eu' : ''}`} title={m.nome}>
                  {m.iniciais}
                </span>
              ) : null;
            })}
          </div>
        )}
        <button
          className={`todo-estrela ${t.importante ? 'ativa' : ''}`}
          aria-label={t.importante ? 'Tirar de importante' : 'Marcar como importante'}
          onClick={(e) => {
            e.stopPropagation();
            mudarTarefa(t.id, (x) => ({ ...x, importante: !x.importante }));
          }}
        >
          {t.importante ? '★' : '☆'}
        </button>
      </li>
    );
  };

  return (
    <div className={`todo ${atual ? 'com-detalhe' : ''}`}>
      <aside className="todo-lateral cartao">
        <input type="search" className="todo-busca" placeholder="Buscar tarefas…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <nav>
          {inteligentes.map((i) => (
            <button
              key={i.id}
              className={!busca && visao === i.id ? 'ativa' : ''}
              onClick={() => {
                setVisao(i.id);
                setBusca('');
              }}
            >
              <span className="todo-icone">{i.icone}</span>
              {i.nome}
              <span className="todo-contagem">
                {pendentes(
                  i.id === 'minhas'
                    ? (t) => !!eu && !!t.responsaveis?.includes(eu)
                    : i.id === 'meudia'
                      ? (t) => t.meuDia === dia
                      : i.id === 'importante'
                        ? (t) => t.importante
                        : (t) => !!t.prazo
                ) || ''}
              </span>
            </button>
          ))}
          <hr />
          {estado.listas.map((l) => (
            <button
              key={l.id}
              className={!busca && visao === l.id ? 'ativa' : ''}
              onClick={() => {
                setVisao(l.id);
                setBusca('');
              }}
            >
              <span className="todo-icone">≡</span>
              {l.nome}
              <span className="todo-contagem">{pendentes((t) => t.listaId === l.id) || ''}</span>
            </button>
          ))}
          <button className="todo-nova-lista" onClick={novaLista}>
            <span className="todo-icone">+</span>Nova lista
          </button>
        </nav>
        <div className="todo-backup">
          <button className="botao link" onClick={exportar} title="Baixa um arquivo com todas as tarefas">
            Fazer backup
          </button>
          <label className="botao link" title="Restaura as tarefas de um arquivo de backup">
            Restaurar
            <input type="file" accept=".json,application/json" hidden onChange={(e) => importar(e.target.files?.[0])} />
          </label>
        </div>
        <p className="todo-onde sutil pequeno">
          {modo === 'equipe' ? (
            <>Compartilhado com a equipe: todos os usuários liberados veem e editam as mesmas tarefas, na hora.</>
          ) : usuario ? (
            <>Salvo na nuvem ({usuario.email}), só você vê. Para compartilhar com a equipe, peça a um administrador um nível com o ToDo.</>
          ) : (
            <>Salvo só neste navegador. Clique em <b>Entrar</b>, no topo, para guardar na nuvem.</>
          )}
        </p>
      </aside>

      <section className="todo-centro cartao">
        <header className="todo-cabecalho">
          <div>
            <h2>{titulo}</h2>
            {visao === 'meudia' && !busca && (
              <p className="sutil">{(() => { const d = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return d[0].toUpperCase() + d.slice(1); })()}</p>
            )}
          </div>
          <div className="todo-acoes">
            {listaNome.has(visao) && !busca && (
              <>
                <button className="botao link" onClick={renomearLista}>
                  Renomear
                </button>
                {visao !== LISTA_PADRAO && (
                  <button className="botao link perigo" onClick={apagarLista}>
                    Apagar lista
                  </button>
                )}
              </>
            )}
            <label className="sutil pequeno">
              Ordenar:{' '}
              <select value={ordem} onChange={(e) => setOrdens({ ...ordens, [visao]: e.target.value as Ordem })}>
                {Object.entries(NOMES_ORDEM).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>
        {erro && <div className="faixa erro">{erro}</div>}
        {novidade && (
          <div className="faixa info todo-novidade" role="status">
            <span>
              <b>{nomeMembro(novidade.texto.split('|')[0])}</b> marcou você na tarefa <b>{novidade.texto.split('|').slice(1).join('|')}</b>
            </span>
            <button
              className="botao"
              onClick={() => {
                setBusca('');
                setVisao('minhas');
                setSelecionada(novidade.id);
                setNovidade(null);
              }}
            >
              Ver
            </button>
            <button className="fechar" aria-label="Fechar" onClick={() => setNovidade(null)}>
              ×
            </button>
          </div>
        )}
        {!busca && (
          <div className="todo-adicionar">
            <span className="todo-icone">+</span>
            <input
              placeholder="Adicionar uma tarefa (Enter para salvar)"
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && adicionar()}
            />
            {nova.trim() && (
              <button className="botao primario" onClick={adicionar}>
                Adicionar
              </button>
            )}
          </div>
        )}
        <div className="todo-lista">
          {!abertas.length && !feitas.length && (
            <p className="sutil todo-vazio">
              {busca ? 'Nenhuma tarefa encontrada.' : visao === 'meudia' ? 'Nada em Meu dia. Adicione tarefas aqui ou pelo detalhe de qualquer tarefa.' : 'Nenhuma tarefa ainda.'}
            </p>
          )}
          {grupos.map((g) => (
            <div key={g.nome}>
              {g.nome && <h4 className={`todo-grupo ${g.nome === 'Atrasadas' ? 'atrasada' : ''}`}>{g.nome}</h4>}
              <ul>
                {g.itens.map((t, i) => linha(t, podeArrastar ? i : -1))}
              </ul>
            </div>
          ))}
          {feitas.length > 0 && (
            <div>
              <button className="todo-grupo botao-grupo" onClick={() => setVerConcluidas(!verConcluidas)}>
                {verConcluidas ? '▾' : '▸'} Concluídas ({feitas.length})
              </button>
              {verConcluidas && (
                <ul>
                  {feitas.map((t) => linha(t))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {atual && (
        <Detalhe
          key={atual.id}
          t={atual}
          listas={estado.listas}
          membros={modo === 'equipe' ? membros : []}
          eu={eu}
          onMudar={(fn) => mudarTarefa(atual.id, fn)}
          onConcluir={() => concluir(atual)}
          onApagar={() => {
            if (!confirm(`Apagar a tarefa "${atual.titulo}"?`)) return;
            mudar((e) => ({ ...e, tarefas: e.tarefas.filter((t) => t.id !== atual.id) }));
            setSelecionada(null);
          }}
          onFechar={() => setSelecionada(null)}
        />
      )}
    </div>
  );
}

function Detalhe({
  t,
  listas,
  membros,
  eu,
  onMudar,
  onConcluir,
  onApagar,
  onFechar,
}: {
  t: Tarefa;
  listas: { id: string; nome: string }[];
  membros: Membro[];
  eu: string | null;
  onMudar: (fn: (t: Tarefa) => Tarefa) => void;
  onConcluir: () => void;
  onApagar: () => void;
  onFechar: () => void;
}) {
  const [etapa, setEtapa] = useState('');
  const [retorno, setRetorno] = useState('');
  const dia = hoje();
  const arrastoEtapas = useArrastar((de, para) => onMudar((x) => ({ ...x, etapas: mover(x.etapas, de, para) })));

  const addEtapa = () => {
    const titulo = etapa.trim();
    if (!titulo) return;
    onMudar((x) => ({ ...x, etapas: [...x.etapas, { id: novoId(), titulo, concluida: false }] }));
    setEtapa('');
  };
  const addRetorno = () => {
    const texto = retorno.trim();
    if (!texto) return;
    onMudar((x) => ({ ...x, retornos: [{ id: novoId(), texto, em: new Date().toISOString(), por: eu ?? undefined }, ...x.retornos] }));
    setRetorno('');
  };

  return (
    <aside className="todo-detalhe cartao" aria-label="Detalhes da tarefa">
      <div className="todo-detalhe-topo">
        <button className={`todo-check ${t.concluida ? 'marcado' : ''}`} onClick={onConcluir} aria-label="Concluir">
          {t.concluida ? '✓' : ''}
        </button>
        <textarea
          className={`todo-detalhe-titulo ${t.concluida ? 'feita' : ''}`}
          value={t.titulo}
          rows={2}
          onChange={(e) => onMudar((x) => ({ ...x, titulo: e.target.value }))}
          onBlur={(e) => !e.target.value.trim() && onMudar((x) => ({ ...x, titulo: 'Sem título' }))}
        />
        <button className={`todo-estrela ${t.importante ? 'ativa' : ''}`} onClick={() => onMudar((x) => ({ ...x, importante: !x.importante }))} aria-label="Importante">
          {t.importante ? '★' : '☆'}
        </button>
      </div>

      <div className="todo-bloco">
        <h4>Subtarefas</h4>
        <ul className="todo-etapas">
          {t.etapas.map((s, i) => {
            const v = arrastoEtapas.visual(i);
            return (
            <li key={s.id} className={`${s.concluida ? 'feita' : ''} ${v.className}`} style={v.style}>
              {t.etapas.length > 1 && <span {...arrastoEtapas.alca(i, t.etapas.length)} />}
              <button
                className={`todo-check pequeno ${s.concluida ? 'marcado' : ''}`}
                onClick={() => onMudar((x) => ({ ...x, etapas: x.etapas.map((y) => (y.id === s.id ? { ...y, concluida: !y.concluida } : y)) }))}
                aria-label="Concluir subtarefa"
              >
                {s.concluida ? '✓' : ''}
              </button>
              <input value={s.titulo} onChange={(e) => onMudar((x) => ({ ...x, etapas: x.etapas.map((y) => (y.id === s.id ? { ...y, titulo: e.target.value } : y)) }))} />
              <button className="botao link" onClick={() => onMudar((x) => ({ ...x, etapas: x.etapas.filter((y) => y.id !== s.id) }))} aria-label="Remover subtarefa">
                ✕
              </button>
            </li>
            );
          })}
        </ul>
        <div className="todo-linha-add">
          <span className="todo-icone">+</span>
          <input placeholder="Adicionar subtarefa" value={etapa} onChange={(e) => setEtapa(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addEtapa()} />
        </div>
      </div>

      {membros.length > 0 && (
        <div className="todo-bloco">
          <h4>Responsáveis</h4>
          <div className="todo-responsaveis">
            {membros.map((m) => {
              const marcado = !!t.responsaveis?.includes(m.id);
              return (
                <button
                  key={m.id}
                  className={`todo-pessoa ${marcado ? 'ativa' : ''}`}
                  title={m.email}
                  aria-pressed={marcado}
                  onClick={() =>
                    onMudar((x) => {
                      const atuais = x.responsaveis ?? [];
                      const responsaveis = marcado ? atuais.filter((id) => id !== m.id) : [...atuais, m.id];
                      return { ...x, responsaveis, atribuidaPor: !marcado && m.id !== eu ? (eu ?? undefined) : x.atribuidaPor };
                    })
                  }
                >
                  <span className="todo-avatar">{m.iniciais}</span>
                  {m.nome}
                  {m.id === eu ? ' (você)' : ''}
                </button>
              );
            })}
          </div>
          {t.atribuidaPor && t.responsaveis?.length ? <p className="sutil pequeno">Marcado por {membros.find((m) => m.id === t.atribuidaPor)?.nome ?? 'ex-membro'}</p> : null}
        </div>
      )}

      <div className="todo-bloco">
        <button className={`todo-opcao ${t.meuDia === dia ? 'ativa' : ''}`} onClick={() => onMudar((x) => ({ ...x, meuDia: x.meuDia === dia ? undefined : dia }))}>
          ☀ {t.meuDia === dia ? 'Está em Meu dia (clique para tirar)' : 'Adicionar a Meu dia'}
        </button>
      </div>

      <div className="todo-bloco">
        <h4>Prazo</h4>
        <div className="todo-prazo">
          <input type="date" value={t.prazo ?? ''} onChange={(e) => onMudar((x) => ({ ...x, prazo: e.target.value || undefined }))} />
          <button className="botao" onClick={() => onMudar((x) => ({ ...x, prazo: dia }))}>
            Hoje
          </button>
          <button className="botao" onClick={() => onMudar((x) => ({ ...x, prazo: somarDias(dia, 1) }))}>
            Amanhã
          </button>
          <button className="botao" onClick={() => onMudar((x) => ({ ...x, prazo: somarDias(dia, 7) }))}>
            +7 dias
          </button>
          {t.prazo && (
            <button className="botao link" onClick={() => onMudar((x) => ({ ...x, prazo: undefined }))}>
              Remover
            </button>
          )}
        </div>
        {t.prazo && !t.concluida && t.prazo < dia && <p className="todo-alerta">Atrasada desde {/^[A-Z]/.test(dataAmigavel(t.prazo)) ? dataAmigavel(t.prazo).toLowerCase() : dataAmigavel(t.prazo)}</p>}
        <label className="todo-campo">
          Repetir
          <select value={t.repetir} onChange={(e) => onMudar((x) => ({ ...x, repetir: e.target.value as Repetir, prazo: x.prazo ?? (e.target.value ? dia : x.prazo) }))}>
            {Object.entries(NOMES_REPETIR).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {t.repetir && <p className="sutil pequeno">Ao concluir, a próxima tarefa é criada automaticamente.</p>}
        <label className="todo-campo">
          Lista
          <select value={t.listaId} onChange={(e) => onMudar((x) => ({ ...x, listaId: e.target.value }))}>
            {listas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="todo-bloco">
        <h4>Notas</h4>
        <textarea className="todo-notas" placeholder="Anotações, contatos, links…" value={t.notas} rows={4} onChange={(e) => onMudar((x) => ({ ...x, notas: e.target.value }))} />
      </div>

      <div className="todo-bloco">
        <h4>Retornos</h4>
        <p className="sutil pequeno">Registre o que foi feito, respostas de clientes e próximos passos. Cada retorno fica com data e hora.</p>
        <textarea
          className="todo-notas"
          placeholder="Ex.: liguei para o cliente, vai responder na sexta"
          rows={2}
          value={retorno}
          onChange={(e) => setRetorno(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && addRetorno()}
        />
        <button className="botao" onClick={addRetorno} disabled={!retorno.trim()}>
          Registrar retorno
        </button>
        {t.retornos.length > 0 && (
          <ul className="todo-retornos">
            {t.retornos.map((r) => (
              <li key={r.id}>
                <div className="sutil pequeno">
                  {dataHora(r.em)}
                  {r.por && membros.length > 0 && ` · ${membros.find((m) => m.id === r.por)?.nome ?? 'ex-membro'}`}
                  <button
                    className="botao link"
                    onClick={() => confirm('Apagar este retorno?') && onMudar((x) => ({ ...x, retornos: x.retornos.filter((y) => y.id !== r.id) }))}
                    aria-label="Apagar retorno"
                  >
                    ✕
                  </button>
                </div>
                <div className="todo-retorno-texto">{r.texto}</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="todo-detalhe-rodape">
        <span className="sutil pequeno">
          Criada em {dataHora(t.criadaEm)}
          {t.concluidaEm ? ` · concluída em ${dataHora(t.concluidaEm)}` : ''}
        </span>
        <div>
          <button className="botao link perigo" onClick={onApagar}>
            Apagar
          </button>
          <button className="botao" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </footer>
    </aside>
  );
}
