import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Usuario } from '../auth';
import { baixarExcel, ColunaLista } from '../excel';
import { dataBR } from '../formato';
import { apagarVisita, CAMPOS_VISITA, FiltroVisitas, hojeISO, listarVisitas, salvarVisita, Visita } from '../visitas/dados';
import { ditar, Gravacao, gravarGroq, modoVoz } from '../visitas/voz';
import { provedorComChave, resumirVisita } from '../visitas/resumo';
import { nomeDeEmail } from '../todo/dados';

type Sub = 'nova' | 'historico' | 'relatorio';

const vazia = (): Visita => ({ data: hojeISO(), empresa: '', contato: '', resumo: '', assuntos: '', proximos_passos: '', oportunidades: '', transcricao: '' });
const nomeAutor = (v: Visita) => (v.autor_email ? nomeDeEmail(v.autor_email) : '—');

export default function Visitas({ usuario, onEntrar }: { usuario: Usuario | null; onEntrar: () => void }) {
  const [sub, setSub] = useState<Sub>(() => (localStorage.getItem('gm.visitas.sub') as Sub) || 'nova');
  const [editando, setEditando] = useState<Visita>(vazia);
  const [versao, setVersao] = useState(0); // muda ao salvar/apagar: recarrega histórico e relatório
  const [clientes, setClientes] = useState<string[]>([]);

  useEffect(() => localStorage.setItem('gm.visitas.sub', sub), [sub]);
  useEffect(() => {
    api.clientes().then(setClientes).catch(() => {});
  }, []);

  if (!usuario?.importador) {
    return (
      <section className="cartao boas-vindas">
        <h2>Visitas</h2>
        <p>
          As visitas ficam guardadas na nuvem e são compartilhadas com a equipe. Para registrar e consultar, entre com um usuário liberado pelo botão{' '}
          <b>{usuario ? 'Atualizar dados' : 'Entrar'}</b>, no topo.
        </p>
        <button className="botao primario" onClick={onEntrar}>
          {usuario ? 'Ver minha conta' : 'Entrar'}
        </button>
      </section>
    );
  }

  return (
    <div className="visitas">
      <datalist id="lista-clientes">
        {clientes.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <nav className="visitas-sub" role="tablist">
        {(
          [
            ['nova', editando.id ? 'Editar visita' : 'Nova visita'],
            ['historico', 'Histórico'],
            ['relatorio', 'Relatório'],
          ] as [Sub, string][]
        ).map(([id, rotulo]) => (
          <button key={id} role="tab" aria-selected={sub === id} className={`chip ${sub === id ? 'ativo' : ''}`} onClick={() => setSub(id)}>
            {rotulo}
          </button>
        ))}
      </nav>
      {sub === 'nova' && (
        <NovaVisita
          inicial={editando}
          usuario={usuario}
          onSalvo={() => {
            setEditando(vazia());
            setVersao((v) => v + 1);
            setSub('historico');
          }}
          onCancelar={() => setEditando(vazia())}
        />
      )}
      {sub === 'historico' && (
        <Historico
          versao={versao}
          onEditar={(v) => {
            setEditando(v);
            setSub('nova');
          }}
          onApagado={() => setVersao((x) => x + 1)}
        />
      )}
      {sub === 'relatorio' && <Relatorio versao={versao} />}
    </div>
  );
}

// ---------- nova visita / edição ----------

function NovaVisita({ inicial, usuario, onSalvo, onCancelar }: { inicial: Visita; usuario: Usuario; onSalvo: () => void; onCancelar: () => void }) {
  const [v, setV] = useState<Visita>(inicial);
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const gravacao = useRef<Gravacao | null>(null);
  const atual = useRef(v); // valor mais recente do formulário (o ditado escreve aos poucos)
  atual.current = v;
  const modo = modoVoz();
  const temIa = !!provedorComChave();

  useEffect(() => setV(inicial), [inicial]);
  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [gravando]);
  useEffect(() => () => gravacao.current?.cancelar(), []);

  const campo = (k: keyof Visita) => ({
    value: (v[k] as string) ?? '',
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value })),
  });

  async function resumir(texto: string) {
    if (!texto.trim() || !provedorComChave()) return;
    setStatus('Gerando o resumo…');
    try {
      const r = await resumirVisita(texto, atual.current.empresa);
      setV((x) => ({
        ...x,
        empresa: x.empresa?.trim() ? x.empresa : r.empresa ?? '',
        contato: r.contato || x.contato,
        resumo: r.resumo || x.resumo,
        assuntos: r.assuntos || x.assuntos,
        proximos_passos: r.proximos_passos || x.proximos_passos,
        oportunidades: r.oportunidades || x.oportunidades,
      }));
      setStatus('Resumo pronto. Confira e salve.');
    } catch (e: any) {
      setErro(e.message);
      setStatus(null);
    }
  }

  async function iniciar() {
    setErro(null);
    setSegundos(0);
    try {
      if (modo === 'groq') {
        gravacao.current = await gravarGroq();
        setStatus('Gravando… fale sobre a visita e toque em Parar.');
      } else if (modo === 'ditado') {
        gravacao.current = ditar(
          (trecho) => setV((x) => ({ ...x, transcricao: [x.transcricao, trecho].filter(Boolean).join(' ') })),
          (m) => {
            setErro(m);
            setGravando(false);
          }
        );
        setStatus('Ouvindo… o texto aparece abaixo enquanto você fala.');
      }
      setGravando(true);
    } catch (e: any) {
      setErro(e?.name === 'NotAllowedError' ? 'O navegador não deixou usar o microfone. Libere o microfone para este site.' : e.message);
    }
  }

  async function parar() {
    const g = gravacao.current;
    gravacao.current = null;
    setGravando(false);
    if (!g) return;
    try {
      if (modo === 'groq') setStatus('Transcrevendo o áudio…');
      const texto = await g.parar();
      await new Promise((ok) => setTimeout(ok, 50)); // deixa o último trecho do ditado entrar
      const anterior = atual.current.transcricao ?? '';
      const completo = modo === 'groq' ? [anterior, texto].filter(Boolean).join('\n\n') : anterior;
      setV((x) => ({ ...x, transcricao: completo }));
      if (!completo.trim()) {
        setStatus(null);
        setErro('Não foi possível entender o áudio. Tente de novo, mais perto do microfone.');
        return;
      }
      if (temIa) await resumir(completo);
      else setStatus('Transcrição pronta. Escreva o resumo ou configure uma chave de IA no Assistente para gerar sozinho.');
    } catch (e: any) {
      setErro(e.message);
      setStatus(null);
    }
  }

  async function salvar() {
    if (!v.empresa?.trim()) return setErro('Informe a empresa visitada.');
    setSalvando(true);
    setErro(null);
    try {
      await salvarVisita({ ...v, empresa: v.empresa.trim() }, usuario.email);
      onSalvo();
    } catch (e: any) {
      setErro(`Não foi possível salvar: ${e.message}`);
    } finally {
      setSalvando(false);
    }
  }

  const mm = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;

  return (
    <section className="cartao visita-form">
      <div className="visita-linha">
        <label>
          Data
          <input type="date" {...campo('data')} max={hojeISO()} />
        </label>
        <label className="cresce">
          Empresa
          <input type="text" list="lista-clientes" placeholder="Nome da empresa visitada" {...campo('empresa')} />
        </label>
      </div>

      <div className="visita-gravar">
        {modo ? (
          <>
            <button className={`gravar ${gravando ? 'ativo' : ''}`} onClick={gravando ? parar : iniciar} disabled={!!status && !gravando && /Transcrevendo|Gerando/.test(status)}>
              <span className="gravar-icone" aria-hidden>
                {gravando ? '■' : '●'}
              </span>
              {gravando ? `Parar (${mm})` : v.transcricao ? 'Gravar mais' : 'Gravar áudio da visita'}
            </button>
            <span className="sutil pequeno">
              {modo === 'groq'
                ? 'Transcrição pelo Whisper do Groq. O áudio não é guardado.'
                : 'Transcrição pelo ditado do navegador. Para mais qualidade, configure uma chave do Groq no Assistente IA (✦).'}
            </span>
          </>
        ) : (
          <span className="sutil">Este navegador não grava nem transcreve áudio. Digite a transcrição ou configure uma chave do Groq no Assistente IA (✦).</span>
        )}
      </div>
      {status && (
        <div className="faixa info" role="status">
          {/(Transcrevendo|Gerando)/.test(status) && <span className="giro" aria-hidden />} {status}
        </div>
      )}
      {erro && <div className="faixa erro">{erro}</div>}

      <label>
        Transcrição
        <textarea rows={5} placeholder="O texto do áudio aparece aqui (você também pode digitar ou corrigir)." {...campo('transcricao')} />
      </label>
      {temIa && v.transcricao?.trim() && !gravando && (
        <button className="botao" onClick={() => resumir(v.transcricao ?? '')} disabled={!!status && /Gerando/.test(status)}>
          ✦ {v.resumo ? 'Gerar o resumo de novo' : 'Gerar resumo'}
        </button>
      )}
      <label>
        Resumo
        <textarea rows={4} {...campo('resumo')} />
      </label>
      <div className="visita-grade">
        <label>
          Contato
          <input type="text" {...campo('contato')} />
        </label>
        <label>
          Assuntos
          <textarea rows={2} {...campo('assuntos')} />
        </label>
        <label>
          Próximos passos
          <textarea rows={2} {...campo('proximos_passos')} />
        </label>
        <label>
          Oportunidades
          <textarea rows={2} {...campo('oportunidades')} />
        </label>
      </div>
      <div className="visita-acoes">
        {v.id && (
          <button className="botao" onClick={onCancelar}>
            Cancelar edição
          </button>
        )}
        <button className="botao primario" onClick={salvar} disabled={salvando || gravando}>
          {salvando ? 'Salvando…' : v.id ? 'Salvar alterações' : 'Salvar visita'}
        </button>
      </div>
    </section>
  );
}

// ---------- histórico ----------

function Filtros({ f, onChange }: { f: FiltroVisitas; onChange: (f: FiltroVisitas) => void }) {
  const [texto, setTexto] = useState(f.texto ?? '');
  const [empresa, setEmpresa] = useState(f.empresa ?? '');
  useEffect(() => {
    const t = setTimeout(() => (texto !== (f.texto ?? '') || empresa !== (f.empresa ?? '')) && onChange({ ...f, texto, empresa }), 400);
    return () => clearTimeout(t);
  }, [texto, empresa]);
  return (
    <div className="visita-linha visita-filtros">
      <label>
        De
        <input type="date" value={f.de ?? ''} onChange={(e) => onChange({ ...f, de: e.target.value || undefined })} />
      </label>
      <label>
        Até
        <input type="date" value={f.ate ?? ''} onChange={(e) => onChange({ ...f, ate: e.target.value || undefined })} />
      </label>
      <label className="cresce">
        Empresa
        <input type="search" list="lista-clientes" value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Todas" />
      </label>
      <label className="cresce">
        Buscar no texto
        <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Palavra no resumo, assuntos, transcrição…" />
      </label>
    </div>
  );
}

function useVisitas(f: FiltroVisitas, versao: number) {
  const [lista, setLista] = useState<Visita[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let cancelado = false;
    listarVisitas(f)
      .then((l) => !cancelado && (setLista(l), setErro(null)))
      .catch((e) => !cancelado && setErro(e.message));
    return () => {
      cancelado = true;
    };
  }, [JSON.stringify(f), versao]);
  return { lista, erro };
}

function Historico({ versao, onEditar, onApagado }: { versao: number; onEditar: (v: Visita) => void; onApagado: () => void }) {
  const [f, setF] = useState<FiltroVisitas>({});
  const [aberta, setAberta] = useState<string | null>(null);
  const { lista, erro } = useVisitas(f, versao);

  async function apagar(v: Visita) {
    if (!v.id || !confirm(`Apagar a visita a ${v.empresa} de ${dataBR(v.data)}?`)) return;
    try {
      await apagarVisita(v.id);
      onApagado();
    } catch (e: any) {
      alert(`Não foi possível apagar: ${e.message}`);
    }
  }

  return (
    <section className="cartao">
      <Filtros f={f} onChange={setF} />
      {erro && <div className="faixa erro">Erro: {erro}</div>}
      {!lista ? (
        <p className="sutil">Carregando…</p>
      ) : !lista.length ? (
        <p className="sutil">Nenhuma visita encontrada.</p>
      ) : (
        <ul className="visitas-lista">
          {lista.map((v) => (
            <li key={v.id} className={aberta === v.id ? 'aberta' : ''}>
              <button className="visita-cabeca" onClick={() => setAberta(aberta === v.id ? null : v.id!)} aria-expanded={aberta === v.id}>
                <span className="visita-data">{dataBR(v.data)}</span>
                <span className="visita-empresa">{v.empresa || '(sem empresa)'}</span>
                <span className="sutil pequeno">{nomeAutor(v)}</span>
              </button>
              {aberta !== v.id ? (
                v.resumo && <p className="visita-previa sutil">{v.resumo}</p>
              ) : (
                <div className="visita-detalhe">
                  {CAMPOS_VISITA.filter((c) => !['data', 'empresa', 'autor_email'].includes(c.campo) && v[c.campo]).map((c) => (
                    <div key={c.campo}>
                      <b>{c.rotulo}</b>
                      <p>{v[c.campo] as string}</p>
                    </div>
                  ))}
                  <div className="visita-acoes">
                    <button className="botao link perigo" onClick={() => apagar(v)}>
                      Apagar
                    </button>
                    <button className="botao" onClick={() => onEditar(v)}>
                      Editar
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {lista && lista.length >= 500 && <p className="sutil pequeno">Mostrando as 500 mais recentes. Use os filtros para achar visitas mais antigas.</p>}
    </section>
  );
}

// ---------- relatório ----------

const PADRAO_REL = ['data', 'empresa', 'autor_email', 'resumo', 'proximos_passos'];

function Relatorio({ versao }: { versao: number }) {
  const [f, setF] = useState<FiltroVisitas>({});
  const [cols, setCols] = useState<string[]>(() => JSON.parse(localStorage.getItem('gm.visitas.colunas') || 'null') ?? PADRAO_REL);
  const [baixando, setBaixando] = useState(false);
  const { lista, erro } = useVisitas(f, versao);
  useEffect(() => localStorage.setItem('gm.visitas.colunas', JSON.stringify(cols)), [cols]);

  const escolhidas = useMemo(() => CAMPOS_VISITA.filter((c) => cols.includes(c.campo)), [cols]);
  const valor = (v: Visita, c: (typeof CAMPOS_VISITA)[number]) => (c.campo === 'autor_email' ? nomeAutor(v) : ((v[c.campo] as string) ?? ''));

  async function exportar() {
    if (!lista?.length || !escolhidas.length) return;
    setBaixando(true);
    try {
      const colunas: ColunaLista[] = escolhidas.map((c) => ({ nome: c.rotulo, tipo: c.tipo }));
      const contexto = [
        f.de || f.ate ? `Período: ${f.de ? dataBR(f.de) : 'início'} a ${f.ate ? dataBR(f.ate) : 'hoje'}` : 'Período: todas as visitas',
        ...(f.empresa ? [`Empresa: ${f.empresa}`] : []),
        ...(f.texto ? [`Busca: ${f.texto}`] : []),
      ];
      await baixarExcel('Relatório de visitas', `${lista.length} visita(s)`, { colunas, linhas: lista.map((v) => escolhidas.map((c) => valor(v, c) || null)) }, contexto, 'Relatório');
    } finally {
      setBaixando(false);
    }
  }

  return (
    <section className="cartao">
      <Filtros f={f} onChange={setF} />
      <div className="visita-colunas">
        <b>Colunas do relatório</b>
        <div className="presets">
          {CAMPOS_VISITA.map((c) => (
            <button
              key={c.campo}
              className={`chip ${cols.includes(c.campo) ? 'ativo' : ''}`}
              aria-pressed={cols.includes(c.campo)}
              onClick={() => setCols((x) => (x.includes(c.campo) ? x.filter((y) => y !== c.campo) : [...x, c.campo]))}
            >
              {cols.includes(c.campo) ? '✓ ' : ''}
              {c.rotulo}
            </button>
          ))}
        </div>
      </div>
      {erro && <div className="faixa erro">Erro: {erro}</div>}
      <div className="tabela-topo">
        <span className="sutil">{lista ? `${lista.length} visita(s)` : 'Carregando…'}</span>
        <button className="botao primario" onClick={exportar} disabled={!lista?.length || !escolhidas.length || baixando}>
          {baixando ? 'Gerando…' : 'Exportar para Excel'}
        </button>
      </div>
      {lista && lista.length > 0 && escolhidas.length > 0 && (
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr>
                {escolhidas.map((c) => (
                  <th key={c.campo}>{c.rotulo}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lista.slice(0, 100).map((v) => (
                <tr key={v.id}>
                  {escolhidas.map((c) => (
                    <td key={c.campo} className="visita-celula">
                      {c.tipo === 'data' ? dataBR(v.data) : valor(v, c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista && lista.length > 100 && <p className="sutil pequeno">Prévia das 100 primeiras; o Excel leva todas.</p>}
    </section>
  );
}
