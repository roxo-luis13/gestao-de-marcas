import { useEffect, useState } from 'react';
import { PERMISSOES, Usuario } from '../auth';
import { dataHora } from '../formato';
import { api } from '../api';
import {
  definirAcesso,
  definirVendedor,
  excluirNivel,
  excluirUsuario,
  listarNiveis,
  listarRegistro,
  listarUsuarios,
  Nivel,
  Registro,
  removerAcesso,
  salvarNivel,
  UsuarioAdmin,
} from '../acessos';

type Sub = 'usuarios' | 'niveis' | 'registro';

/** Aba "Acessos": só aparece para quem tem a permissão "acessos" (o banco também confere). */
export default function Acessos({ usuario, onMeuAcessoMudou }: { usuario: Usuario; onMeuAcessoMudou: () => void }) {
  const [sub, setSub] = useState<Sub>(() => (localStorage.getItem('gm.acessos.sub') as Sub) || 'usuarios');
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[] | null>(null);
  const [niveis, setNiveis] = useState<Nivel[]>([]);
  const [registro, setRegistro] = useState<Registro[] | null>(null);
  const [versao, setVersao] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => localStorage.setItem('gm.acessos.sub', sub), [sub]);
  useEffect(() => {
    setErro(null);
    Promise.all([listarUsuarios(), listarNiveis(), listarRegistro()])
      .then(([u, n, r]) => {
        setUsuarios(u);
        setNiveis(n);
        setRegistro(r);
      })
      .catch((e) => setErro(e.message));
  }, [versao]);

  async function rodar(fn: () => Promise<unknown>, afetaEu = false) {
    setOcupado(true);
    setErro(null);
    try {
      await fn();
      if (afetaEu) onMeuAcessoMudou();
    } catch (e: any) {
      setErro(e.message);
    } finally {
      setOcupado(false);
      setVersao((v) => v + 1);
    }
  }

  const pendentes = usuarios?.filter((u) => !u.nivel_id).length ?? 0;

  return (
    <div className="visitas acessos">
      <nav className="visitas-sub" role="tablist">
        {(
          [
            ['usuarios', `Usuários${pendentes ? ` (${pendentes} aguardando)` : ''}`],
            ['niveis', 'Níveis de acesso'],
            ['registro', 'Histórico'],
          ] as [Sub, string][]
        ).map(([id, rotulo]) => (
          <button key={id} role="tab" aria-selected={sub === id} className={`chip ${sub === id ? 'ativo' : ''}`} onClick={() => setSub(id)}>
            {rotulo}
          </button>
        ))}
      </nav>
      {erro && (
        <div className="faixa erro" role="alert">
          {erro}
          <button className="fechar" onClick={() => setErro(null)} aria-label="Fechar">
            ×
          </button>
        </div>
      )}
      {sub === 'usuarios' && <Usuarios lista={usuarios} niveis={niveis} eu={usuario.id} ocupado={ocupado} rodar={rodar} />}
      {sub === 'niveis' && <Niveis niveis={niveis} usuarios={usuarios ?? []} eu={usuario.id} ocupado={ocupado} rodar={rodar} />}
      {sub === 'registro' && <Historico lista={registro} />}
    </div>
  );
}

type Rodar = (fn: () => Promise<unknown>, afetaEu?: boolean) => void;

function Usuarios({ lista, niveis, eu, ocupado, rodar }: { lista: UsuarioAdmin[] | null; niveis: Nivel[]; eu: string; ocupado: boolean; rodar: Rodar }) {
  const [busca, setBusca] = useState('');
  // nomes de vendedor que aparecem nas notas fiscais (para ligar cada login ao seu vendedor na aba Meta)
  const [vendedores, setVendedores] = useState<string[]>([]);
  useEffect(() => {
    api
      .opcoes('notas', {})
      .then((o) => setVendedores((o.vendedor ?? []).map((x) => x.valor).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'))))
      .catch(() => {});
  }, []);
  if (!lista) return <div className="vazio">Carregando…</div>;
  const b = busca.trim().toLowerCase();
  const filtrada = b ? lista.filter((u) => u.email.toLowerCase().includes(b) || (u.nivel ?? 'aguardando').toLowerCase().includes(b)) : lista;
  return (
    <section className="cartao">
      <h3>Usuários</h3>
      <p className="sutil">
        Quem cria uma conta fica <b>aguardando</b> e não vê nada até você escolher um nível. <b>Bloquear</b> mantém o nível guardado, mas a pessoa deixa
        de ver tudo. <b>Excluir conta</b> apaga o login (a pessoa pode se cadastrar de novo e volta a ficar aguardando).
        Em <b>Vendedor</b>, escolha o nome da pessoa nas planilhas: na aba Meta, quem não edita metas vê só a meta geral e a desse vendedor.
      </p>
      <datalist id="vendedores-notas">
        {vendedores.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <input type="search" placeholder="Buscar por e-mail ou nível…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="tabela-rolagem">
        <table className="tabela-acessos">
          <thead>
            <tr>
              <th>E-mail</th>
              <th>Nível</th>
              <th>Vendedor</th>
              <th>Situação</th>
              <th>Último acesso</th>
              <th>Criada em</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtrada.map((u) => {
              const souEu = u.id === eu;
              return (
                <tr key={u.id} className={!u.nivel_id ? 'pendente' : ''}>
                  <td>
                    {u.email}
                    {souEu && <span className="selo-alterada">você</span>}
                    {!u.confirmado && <div className="sutil pequeno">e-mail não confirmado</div>}
                  </td>
                  <td>
                    <select
                      value={u.nivel_id ?? ''}
                      disabled={ocupado}
                      aria-label={`Nível de ${u.email}`}
                      onChange={(e) => e.target.value && rodar(() => definirAcesso(u.id, e.target.value, u.ativo ?? true), souEu)}
                    >
                      {!u.nivel_id && <option value="">— escolha —</option>}
                      {niveis.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.nome}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {u.nivel_id ? (
                      <input
                        className="campo-vendedor"
                        list="vendedores-notas"
                        defaultValue={u.vendedor ?? ''}
                        placeholder="— nenhum —"
                        disabled={ocupado}
                        aria-label={`Vendedor de ${u.email}`}
                        onBlur={(e) => e.target.value.trim() !== (u.vendedor ?? '') && rodar(() => definirVendedor(u.id, e.target.value.trim()), souEu)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                      />
                    ) : (
                      <span className="sutil">—</span>
                    )}
                  </td>
                  <td>
                    {!u.nivel_id ? (
                      <span className="status-imp rodando">aguardando</span>
                    ) : u.ativo ? (
                      <span className="status-imp ok">ativo</span>
                    ) : (
                      <span className="status-imp erro">bloqueado</span>
                    )}
                  </td>
                  <td className="pequeno">{u.ultimo_acesso ? dataHora(u.ultimo_acesso) : '—'}</td>
                  <td className="pequeno">{dataHora(u.criado_em)}</td>
                  <td>
                    <div className="acoes-linha">
                    {u.nivel_id && (
                      <button className="botao link" disabled={ocupado} onClick={() => rodar(() => definirAcesso(u.id, u.nivel_id!, !u.ativo), souEu)}>
                        {u.ativo ? 'Bloquear' : 'Ativar'}
                      </button>
                    )}
                    {u.nivel_id && (
                      <button
                        className="botao link"
                        disabled={ocupado}
                        title="Volta a ficar aguardando, sem ver nada"
                        onClick={() => confirm(`Tirar o acesso de ${u.email}?`) && rodar(() => removerAcesso(u.id), souEu)}
                      >
                        Tirar acesso
                      </button>
                    )}
                    {!souEu && (
                      <button
                        className="botao link perigo"
                        disabled={ocupado}
                        onClick={() => confirm(`Excluir a conta de ${u.email}? Não dá para desfazer.`) && rodar(() => excluirUsuario(u.id))}
                      >
                        Excluir conta
                      </button>
                    )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type Edicao = { id: string | null; nome: string; descricao: string; permissoes: string[] };

function Niveis({ niveis, usuarios, eu, ocupado, rodar }: { niveis: Nivel[]; usuarios: UsuarioAdmin[]; eu: string; ocupado: boolean; rodar: Rodar }) {
  const [ed, setEd] = useState<Edicao | null>(null);
  const meuNivel = usuarios.find((u) => u.id === eu)?.nivel_id;
  const emUso = (id: string) => usuarios.filter((u) => u.nivel_id === id).length;

  return (
    <section className="cartao">
      <h3>Níveis de acesso</h3>
      <p className="sutil">Cada nível é uma lista do que a pessoa pode ver e fazer. Mudanças valem na próxima vez que a pessoa abrir o site.</p>
      <ul className="visitas-lista">
        {niveis.map((n) => (
          <li key={n.id}>
            <div className="nivel-linha">
              <div>
                <b>{n.nome}</b> <span className="sutil pequeno">· {emUso(n.id)} usuário(s)</span>
                {n.descricao && <div className="sutil pequeno">{n.descricao}</div>}
                <div className="pequeno">{n.permissoes.map((p) => PERMISSOES.find((x) => x.id === p)?.rotulo ?? p).join(' · ') || 'nenhuma permissão'}</div>
              </div>
              <div className="acoes-linha">
                <button className="botao link" disabled={ocupado} onClick={() => setEd({ id: n.id, nome: n.nome, descricao: n.descricao ?? '', permissoes: [...n.permissoes] })}>
                  Alterar
                </button>
                <button
                  className="botao link perigo"
                  disabled={ocupado || emUso(n.id) > 0}
                  title={emUso(n.id) > 0 ? 'Mude o nível dos usuários antes de excluir' : ''}
                  onClick={() => confirm(`Excluir o nível ${n.nome}?`) && rodar(() => excluirNivel(n.id))}
                >
                  Excluir
                </button>
              </div>
            </div>
            {ed?.id === n.id && <FormNivel ed={ed} setEd={setEd} ocupado={ocupado} onSalvar={() => rodar(() => salvarNivel(ed).then(() => setEd(null)), n.id === meuNivel)} />}
          </li>
        ))}
      </ul>
      {ed && !ed.id ? (
        <FormNivel ed={ed} setEd={setEd} ocupado={ocupado} onSalvar={() => rodar(() => salvarNivel(ed).then(() => setEd(null)))} />
      ) : (
        <div className="botoes">
          <button className="botao primario" disabled={ocupado} onClick={() => setEd({ id: null, nome: '', descricao: '', permissoes: [] })}>
            Novo nível
          </button>
        </div>
      )}
    </section>
  );
}

function FormNivel({ ed, setEd, ocupado, onSalvar }: { ed: Edicao; setEd: (e: Edicao | null) => void; ocupado: boolean; onSalvar: () => void }) {
  const alternar = (p: string) =>
    setEd({ ...ed, permissoes: ed.permissoes.includes(p) ? ed.permissoes.filter((x) => x !== p) : [...ed.permissoes, p] });
  return (
    <form
      className="form-nivel"
      onSubmit={(e) => {
        e.preventDefault();
        onSalvar();
      }}
    >
      <label>
        Nome
        <input type="text" required value={ed.nome} onChange={(e) => setEd({ ...ed, nome: e.target.value })} />
      </label>
      <label>
        Descrição
        <input type="text" value={ed.descricao} onChange={(e) => setEd({ ...ed, descricao: e.target.value })} />
      </label>
      <fieldset>
        <legend>Pode</legend>
        {PERMISSOES.map((p) => (
          <label key={p.id} className="marcar">
            <input type="checkbox" checked={ed.permissoes.includes(p.id)} onChange={() => alternar(p.id)} /> {p.rotulo}
          </label>
        ))}
      </fieldset>
      <div className="botoes">
        <button className="botao primario" type="submit" disabled={ocupado}>
          Salvar nível
        </button>
        <button className="botao" type="button" onClick={() => setEd(null)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Historico({ lista }: { lista: Registro[] | null }) {
  if (!lista) return <div className="vazio">Carregando…</div>;
  return (
    <section className="cartao">
      <h3>Histórico de acessos</h3>
      <p className="sutil">Toda mudança de nível, bloqueio, exclusão e alteração de nível fica registrada aqui (últimas 200).</p>
      {!lista.length ? (
        <div className="vazio">Nenhuma mudança ainda.</div>
      ) : (
        <ul className="visitas-lista">
          {lista.map((r) => (
            <li key={r.id}>
              <span className="pequeno sutil">{dataHora(r.em)}</span> · <b>{r.acao}</b> {r.detalhe && <>— {r.detalhe}</>}
              <div className="sutil pequeno">por {r.quem ?? '—'}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
