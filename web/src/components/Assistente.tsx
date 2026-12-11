import { useEffect, useRef, useState } from 'react';
import { perguntar, explicarErro, lerChave, gravarChave, lerModelo, gravarModelo, listarModelos, lerProvedor, gravarProvedor, PROVEDORES, IdProvedor } from '../ia/assistente';
import { markdownParaHtml } from '../ia/markdown';
import {
  Conversa,
  Turno,
  listarConversas,
  gravarConversa,
  apagarConversa,
  apagarTodas,
  baixarMarkdown,
  salvarAtivo,
  definirSalvar,
} from '../ia/historico';

const SUGESTOES = [
  'Quais foram os 10 maiores clientes em faturamento este ano e como estão contra o ano passado?',
  'Qual a taxa de conversão das propostas por vendedor em 2026?',
  'Quais clientes compravam bem em 2025 e não compraram nada nos últimos 90 dias?',
  'Quanto temos em pedidos em aberto, por fornecedor?',
  'Quais os principais motivos de perda de propostas e quanto valem?',
  'Como evoluiu o faturamento mês a mês de FESTO nos últimos 12 meses?',
];

const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const dataCurta = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function Configuracao({ onFechar, podeFechar }: { onFechar: () => void; podeFechar: boolean }) {
  const [chave, setChave] = useState(lerChave());
  const [modelos, setModelos] = useState<string[] | null>(null);
  const [modelo, setModelo] = useState(lerModelo());
  const [estado, setEstado] = useState<{ texto: string; erro?: boolean } | null>(null);

  async function testarESalvar() {
    setEstado({ texto: 'Conferindo a chave…' });
    try {
      const lista = await listarModelos(chave.trim(), provedor);
      if (!lista.length) throw new Error('Nenhum modelo de texto disponível nesta conta.');
      gravarChave(chave);
      setModelos(lista);
      const m = lista.includes(modelo) ? modelo : lista[0];
      setModelo(m);
      gravarModelo(m);
      setEstado({ texto: 'Chave válida e salva. Você pode trocar o modelo abaixo.' });
    } catch (e) {
      setEstado({ texto: explicarErro(e), erro: true });
    }
  }

  const [provedor, setProvedor] = useState<IdProvedor>(lerProvedor());
  const cfg = PROVEDORES[provedor];
  useEffect(() => {
    setChave(lerChave(provedor));
    setModelo(lerModelo(provedor));
    setModelos(null);
    setEstado(null);
    if (lerChave(provedor)) listarModelos(lerChave(provedor), provedor).then(setModelos).catch(() => {});
  }, [provedor]);

  return (
    <section className="cartao ia-config">
      <h3>Configurar o assistente de IA</h3>
      <div className="presets ia-provedores" role="group" aria-label="Provedor de IA">
        {(Object.keys(PROVEDORES) as IdProvedor[]).map((id) => (
          <button
            key={id}
            className={`chip ${provedor === id ? 'ativo' : ''}`}
            onClick={() => {
              setProvedor(id);
              gravarProvedor(id);
            }}
          >
            {PROVEDORES[id].nome}
            {lerChave(id) ? ' ✓' : ''}
          </button>
        ))}
      </div>
      <p>
        O assistente vai usar os modelos do <b>{cfg.nome}</b>. Para funcionar, ele precisa de uma <b>chave da API</b> sua:
      </p>
      <ol>
        <li>
          Entre em <b>{cfg.console}</b> e abra <i>API Keys</i>
          {provedor === 'deepseek' ? <> (a DeepSeek cobra por uso: adicione saldo em <i>Top up</i>)</> : null}.
        </li>
        <li>
          Crie uma chave nova e copie (começa com <code>{cfg.prefixoChave}</code>).
        </li>
        <li>Cole aqui embaixo e clique em salvar.</li>
      </ol>
      <div className="ia-chave">
        <input type="password" placeholder={`${cfg.prefixoChave}...`} value={chave} onChange={(e) => setChave(e.target.value)} autoComplete="off" spellCheck={false} />
        <button className="botao primario" disabled={!chave.trim()} onClick={testarESalvar}>
          Salvar chave
        </button>
        {lerChave() && (
          <button
            className="botao"
            onClick={() => {
              gravarChave('');
              gravarModelo('');
              setChave('');
              setModelos(null);
              setEstado(null);
            }}
          >
            Remover chave
          </button>
        )}
        {(podeFechar || !!lerChave()) && (
          <button className="botao link" onClick={onFechar}>
            {estado && !estado.erro ? 'Começar a perguntar' : 'Fechar'}
          </button>
        )}
      </div>
      {estado && <div className={`faixa ${estado.erro ? 'erro' : 'ok'} ia-privacidade`}>{estado.texto}</div>}
      {modelos && (
        <label className="ia-modelo">
          Modelo
          <select
            value={modelo}
            onChange={(e) => {
              setModelo(e.target.value);
              gravarModelo(e.target.value);
            }}
          >
            {modelos.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <span className="sutil pequeno">O primeiro da lista é o recomendado. Se der erro de limite, experimente outro.</span>
        </label>
      )}
      <div className="faixa info ia-privacidade">
        <div>
          <b>Privacidade:</b> a chave fica guardada só neste navegador. Diferente do resto do app (que não envia nada para fora), ao usar o assistente <b>suas perguntas e
          os resultados das consultas</b> que a IA fizer no banco são enviados para o {cfg.nome} para gerar a resposta. Os arquivos Excel não são enviados inteiros, e a IA só
          consegue <b>ler</b> o banco (não altera nada).
        </div>
      </div>
    </section>
  );
}

function BlocoConsultas({ consultas, aberto }: { consultas: Turno['consultas']; aberto?: boolean }) {
  if (!consultas.length) return null;
  return (
    <details className="ia-consultas" open={aberto}>
      <summary>
        {consultas.length} consulta{consultas.length > 1 ? 's' : ''} no banco
      </summary>
      <ul>
        {consultas.map((q, i) => (
          <li key={i} className={q.ok === false ? 'erro' : ''}>
            <div>
              {q.objetivo} <span className="sutil">{q.resumo ?? '…'}</span>
            </div>
            <pre>{q.sql}</pre>
          </li>
        ))}
      </ul>
    </details>
  );
}

function RespostaTurno({ t, escrevendo }: { t: Turno; escrevendo?: boolean }) {
  return (
    <div className="ia-turno">
      <div className="ia-pergunta">{t.pergunta}</div>
      <div className="ia-resposta">
        <BlocoConsultas consultas={t.consultas} aberto={escrevendo && !t.resposta} />
        {t.resposta && <div className="ia-md" dangerouslySetInnerHTML={{ __html: markdownParaHtml(t.resposta) }} />}
        {escrevendo && !t.resposta && (
          <div className="sutil ia-pensando">
            <span className="giro" aria-hidden /> {t.consultas.length ? 'Analisando os dados…' : 'Pensando…'}
          </div>
        )}
        {t.erro && <div className="faixa erro">{t.erro}</div>}
        {!escrevendo && t.tokens != null && (
          <div className="sutil pequeno ia-custo">
            {t.modelo} · {t.tokens.toLocaleString('pt-BR')} tokens
          </div>
        )}
      </div>
    </div>
  );
}

export default function Assistente({ versao, compacto = false }: { versao: number; compacto?: boolean }) {
  const [verLateral, setVerLateral] = useState(false); // no popup, a lista de conversas abre por cima
  const [temChave, setTemChave] = useState(!!lerChave());
  const [config, setConfig] = useState(!lerChave());
  const [salvar, setSalvar] = useState(salvarAtivo());
  const [lista, setLista] = useState<Conversa[]>([]);
  const [atual, setAtual] = useState<Conversa | null>(null);
  const [emAndamento, setEmAndamento] = useState<Turno | null>(null);
  const [texto, setTexto] = useState('');
  const controle = useRef<AbortController | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  const recarregarLista = async () => setLista(await listarConversas());
  useEffect(() => {
    recarregarLista();
  }, [versao]);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [atual?.turnos.length, emAndamento?.resposta, emAndamento?.consultas.length]);

  async function enviar(pergunta: string) {
    pergunta = pergunta.trim();
    if (!pergunta || emAndamento) return;
    if (!lerChave()) return setConfig(true);
    setTexto('');
    const agora = new Date().toISOString();
    const conversa: Conversa = atual ?? { id: novoId(), titulo: pergunta.slice(0, 80), criada: agora, atualizada: agora, turnos: [], mensagens: [] };
    setAtual(conversa);
    const turno: Turno = { pergunta, resposta: '', consultas: [], quando: agora };
    setEmAndamento({ ...turno });
    const ctrl = new AbortController();
    controle.current = ctrl;
    const atualizar = () => setEmAndamento({ ...turno, consultas: [...turno.consultas] });

    let mensagens = conversa.mensagens;
    try {
      const r = await perguntar(
        conversa.mensagens,
        pergunta,
        {
          texto: (t) => {
            turno.resposta = t;
            atualizar();
          },
          consulta: (c) => {
            turno.consultas.push({ ...c });
            atualizar();
          },
          resultado: (res) => {
            const q = turno.consultas[turno.consultas.length - 1];
            if (q) Object.assign(q, res);
            atualizar();
          },
        },
        ctrl.signal
      );
      turno.tokens = r.uso.entrada + r.uso.saida;
      turno.modelo = r.modelo;
      mensagens = r.mensagens;
    } catch (e) {
      turno.erro = explicarErro(e);
      // a pergunta não entra no contexto: a conversa continua de onde estava
    }
    const nova: Conversa = { ...conversa, turnos: [...conversa.turnos, turno], mensagens, atualizada: new Date().toISOString() };
    setAtual(nova);
    setEmAndamento(null);
    controle.current = null;
    if (salvarAtivo()) {
      await gravarConversa(nova);
      recarregarLista();
    }
  }

  const exibidos = atual?.turnos ?? [];

  return (
    <div className={`ia ${compacto ? 'compacto' : ''} ${verLateral ? 'com-lateral' : ''}`}>
      <aside className="ia-lateral cartao">
        <button
          className="botao primario"
          disabled={!!emAndamento}
          onClick={() => {
            setAtual(null);
            setTexto('');
            setVerLateral(false);
          }}
        >
          + Nova conversa
        </button>
        <div className="ia-lista">
          {!salvar && <p className="sutil pequeno">O histórico está desligado: as conversas somem ao fechar a página.</p>}
          {salvar && !lista.length && <p className="sutil pequeno">As conversas salvas aparecem aqui.</p>}
          {lista.map((c) => (
            <div key={c.id} className={`ia-item ${atual?.id === c.id ? 'ativo' : ''}`}>
              <button className="ia-item-abrir" disabled={!!emAndamento} onClick={() => {
                  setAtual(c);
                  setVerLateral(false);
                }} title={c.titulo}>
                <span className="ia-item-titulo">{c.titulo}</span>
                <span className="sutil pequeno">{dataCurta(c.atualizada)}</span>
              </button>
              <button
                className="fechar"
                aria-label="Apagar conversa"
                title="Apagar conversa"
                onClick={async () => {
                  if (!confirm('Apagar esta conversa do histórico?')) return;
                  await apagarConversa(c.id);
                  if (atual?.id === c.id) setAtual(null);
                  recarregarLista();
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="ia-opcoes">
          <label className="pequeno">
            <input
              type="checkbox"
              checked={salvar}
              onChange={(e) => {
                definirSalvar(e.target.checked);
                setSalvar(e.target.checked);
              }}
            />{' '}
            Salvar histórico neste navegador
          </label>
          {!!lista.length && (
            <button
              className="botao link pequeno"
              onClick={async () => {
                if (!confirm('Apagar TODO o histórico de conversas?')) return;
                await apagarTodas();
                setAtual(null);
                recarregarLista();
              }}
            >
              Apagar todo o histórico
            </button>
          )}
          <button className="botao link pequeno" onClick={() => setConfig(true)}>
            {temChave ? 'Configurar chave da API' : 'Configurar IA'}
          </button>
        </div>
      </aside>

      <section className="ia-chat">
        {config ? (
          <Configuracao
            podeFechar={temChave}
            onFechar={() => {
              setTemChave(!!lerChave());
              setConfig(!lerChave());
            }}
          />
        ) : (
          <>
            <div className="ia-topo">
              {compacto && (
                <button className="botao" onClick={() => setVerLateral((v) => !v)} title="Conversas salvas e opções" aria-expanded={verLateral}>
                  ☰
                </button>
              )}
              <h3>{atual?.titulo ?? (compacto ? 'Nova conversa' : 'Assistente de IA')}</h3>
              {atual && atual.turnos.length > 0 && (
                <button className="botao" onClick={() => baixarMarkdown(atual)} disabled={!!emAndamento} title="Exportar conversa (.md)">
                  {compacto ? 'Exportar' : 'Exportar conversa (.md)'}
                </button>
              )}
            </div>
            <div className="ia-mensagens">
              {!exibidos.length && !emAndamento && (
                <div className="ia-vazio">
                  <p>
                    Pergunte o que quiser sobre suas <b>propostas</b>, <b>pedidos de venda</b> e <b>notas fiscais</b>. A IA consulta o banco de dados da empresa (somente
                    leitura), mostra as consultas que fez e lembra do que já foi conversado.
                  </p>
                  <div className="ia-sugestoes">
                    {SUGESTOES.map((s) => (
                      <button key={s} className="chip" onClick={() => enviar(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {exibidos.map((t, i) => (
                <RespostaTurno key={i} t={t} />
              ))}
              {emAndamento && <RespostaTurno t={emAndamento} escrevendo />}
              <div ref={fim} />
            </div>
            <form
              className="ia-entrada"
              onSubmit={(e) => {
                e.preventDefault();
                enviar(texto);
              }}
            >
              <textarea
                value={texto}
                rows={2}
                placeholder="Faça uma pergunta sobre os dados… (Enter envia, Shift+Enter quebra linha)"
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    enviar(texto);
                  }
                }}
              />
              {emAndamento ? (
                <button type="button" className="botao" onClick={() => controle.current?.abort()}>
                  Parar
                </button>
              ) : (
                <button type="submit" className="botao primario" disabled={!texto.trim()}>
                  Enviar
                </button>
              )}
            </form>
            <div className="sutil pequeno ia-rodape">
              A IA responde só sobre os dados importados e pode errar: confira os números importantes nas outras abas.
            </div>
          </>
        )}
      </section>
    </div>
  );
}
