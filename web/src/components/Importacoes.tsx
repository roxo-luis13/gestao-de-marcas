import { Fragment, useEffect, useState } from 'react';
import { api } from '../api';
import { dataHora, numero } from '../formato';
import { EstadoPasta, pastaSuportada } from '../pasta';
import { Usuario } from '../auth';
import Conta from './Conta';

const TIPO_NOME: Record<string, string> = { propostas: 'Propostas', pedidos: 'Pedidos', notas: 'Notas fiscais' };

interface Props {
  versao: number;
  usuario: Usuario | null;
  onVerificarUsuario: () => void;
  atualizado?: string | null;
  onAtualizarAgora: () => void;
  onRecarregar: () => void;
  pasta: EstadoPasta;
  ocupado: boolean;
  onConectar: () => void;
  onArquivos: (f: FileList | null) => void;
  onReimportar: () => void;
  onApagado: () => void;
}

export default function Importacoes({ versao, usuario, onVerificarUsuario, atualizado, onAtualizarAgora, onRecarregar, pasta, ocupado, onConectar, onArquivos, onReimportar, onApagado }: Props) {
  const [d, setD] = useState<any>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    setErroLista(null);
    api
      .importacoes()
      .then(setD)
      .catch((e) => setErroLista(e.message));
  }, [versao]);

  const acoes = (
    <section className="cartao atualizar-agora">
      {usuario?.importador && pasta ? (
        <>
          <button className="botao primario grande" onClick={onAtualizarAgora} disabled={ocupado}>
            Atualizar agora
          </button>
          <p className="sutil">
            Confere a pasta <code>{pasta.nome}</code> neste computador e envia para o banco só o que mudou.
          </p>
        </>
      ) : usuario?.importador && pastaSuportada ? (
        <>
          <button className="botao primario grande" onClick={onConectar} disabled={ocupado}>
            Conectar pasta de origem
          </button>
          <p className="sutil">
            Escolha a pasta <code>C:\Origem</code>. Depois disso, o app confere a pasta sozinho toda vez que você abrir (logado).
          </p>
        </>
      ) : (
        <>
          <button className="botao primario grande" onClick={onRecarregar} disabled={ocupado}>
            Buscar dados mais recentes
          </button>
          <p className="sutil">
            Os dados são enviados por quem cuida das planilhas.{atualizado ? ` Última atualização do banco: ${dataHora(atualizado)}.` : ''}
          </p>
        </>
      )}
    </section>
  );

  // o login aparece mesmo se a lista de arquivos ainda não carregou (ou falhou)
  if (!d)
    return (
      <div className="painel">
        {acoes}
        <Conta usuario={usuario} onVerificar={onVerificarUsuario} />
        <div className={erroLista ? 'faixa erro' : 'vazio'}>{erroLista ?? 'Carregando…'}</div>
      </div>
    );

  return (
    <div className="painel">
      {acoes}
      <Conta usuario={usuario} onVerificar={onVerificarUsuario} />

      <section className="cartao">
        <h3>Como funciona</h3>
        <p>
          Os dados ficam num <b>banco na nuvem</b>: qualquer pessoa com o link vê a mesma versão, em qualquer computador. Quem cuida das planilhas entra com
          o seu usuário e importa a pasta de origem (<code>C:\Origem</code>) por aqui mesmo.
        </p>
        <p>
          Arquivos no formato <code>periodo.mês.seção.ano</code> (seção <code>prop</code>, <code>pv</code> ou <code>nf</code>) ou que começam com{' '}
          <code>geral.prop</code>, <code>geral.pv</code> e <code>geral.nf</code> vão para Propostas, Pedidos e Notas Fiscais. Só arquivos novos ou
          alterados são enviados, em ordem de ano e mês. Se uma proposta, pedido ou NF aparecer em mais de um arquivo, vale o mais recente: nada fica
          duplicado.
        </p>
        {usuario?.importador ? (
          <>
            <p>
              {pasta ? (
                <>
                  Pasta conectada neste computador: <code>{pasta.nome}</code>. Toda vez que você abre o app (logado), ele confere a pasta e envia o que mudou.
                </>
              ) : (
                'Nenhuma pasta conectada neste computador.'
              )}
            </p>
            <div className="botoes">
              {pastaSuportada && (
                <button className="botao" onClick={onConectar} disabled={ocupado}>
                  {pasta ? 'Trocar pasta' : 'Conectar pasta de origem'}
                </button>
              )}
              <label className={`botao ${ocupado ? 'desabilitado' : ''}`}>
                Escolher arquivos manualmente…
                <input type="file" multiple accept=".xlsx,.xlsm,.xls,.csv" hidden disabled={ocupado} onChange={(e) => onArquivos(e.target.files)} />
              </label>
              {pasta && (
                <button className="botao" onClick={onReimportar} disabled={ocupado} title="Envia todos os arquivos de novo, mesmo sem alteração">
                  Reimportar tudo
                </button>
              )}
              <button
                className="botao perigo"
                disabled={ocupado}
                onClick={async () => {
                  if (!confirm('Apagar TODOS os dados do banco na nuvem, para todo mundo? (as planilhas no computador não são afetadas)')) return;
                  try {
                    await api.apagar();
                  } catch (e: any) {
                    alert(e.message);
                  }
                  onApagado();
                }}
              >
                Apagar dados do banco
              </button>
            </div>
          </>
        ) : (
          <p className="sutil">Para importar, entre acima com um usuário liberado.</p>
        )}
      </section>

      <section className="cartao">
        <h3>Arquivos no banco</h3>
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr>
                <th>Arquivo</th>
                <th>Base</th>
                <th className="num">Linhas</th>
                <th>Modificado em</th>
                <th>Importado em</th>
              </tr>
            </thead>
            <tbody>
              {d.arquivos.map((a: any) => (
                <tr key={a.nome}>
                  <td>{a.nome}</td>
                  <td>{TIPO_NOME[a.tipo] ?? a.tipo}</td>
                  <td className="num">{numero(a.linhas)}</td>
                  <td>{dataHora(a.modificado_em)}</td>
                  <td>{dataHora(a.importado_em)}</td>
                </tr>
              ))}
              {!d.arquivos.length && (
                <tr>
                  <td colSpan={5} className="sutil">
                    Nenhum arquivo importado ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cartao">
        <h3>Histórico de importações</h3>
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr>
                <th>Início</th>
                <th>Origem</th>
                <th>Status</th>
                <th>Resumo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.importacoes.map((i: any) => (
                <Fragment key={i.id}>
                  <tr>
                    <td>{dataHora(i.inicio)}</td>
                    <td>{i.origem}</td>
                    <td>
                      <span className={`status-imp ${i.status === 'ok' ? 'ok' : i.status === 'rodando' ? 'rodando' : 'erro'}`}>
                        {i.status === 'ok' ? '✓ ok' : i.status === 'rodando' ? '… rodando' : `✕ ${i.status}`}
                      </span>
                    </td>
                    <td>{i.resumo}</td>
                    <td>
                      {i.detalhes?.length > 0 && (
                        <button className="botao link" onClick={() => setAberta(aberta === i.id ? null : i.id)}>
                          {aberta === i.id ? 'Ocultar' : 'Detalhes'}
                        </button>
                      )}
                    </td>
                  </tr>
                  {aberta === i.id && (
                    <tr className="detalhe">
                      <td colSpan={5}>
                        <ul>
                          {i.detalhes.map((x: any, k: number) => (
                            <li key={k}>
                              <b>{x.arquivo ?? 'Geral'}</b>: {x.situacao}
                              {x.linhas != null && ` · ${numero(x.linhas)} linhas`}
                              {x.substituidas ? ` · ${numero(x.substituidas)} linhas substituídas de outros arquivos` : ''}
                              {x.mensagem && ` · ${x.mensagem}`}
                              {x.aviso && <span className="sutil"> · {x.aviso}</span>}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
