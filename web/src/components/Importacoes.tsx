import { Fragment, useEffect, useState } from 'react';
import { api } from '../api';
import { dataHora, numero } from '../formato';
import { EstadoPasta, esquecerPasta, pastaSuportada } from '../pasta';

const TIPO_NOME: Record<string, string> = { propostas: 'Propostas', pedidos: 'Pedidos', notas: 'Notas fiscais' };

interface Props {
  versao: number;
  pasta: EstadoPasta;
  ocupado: boolean;
  onConectar: () => void;
  onArquivos: (f: FileList | null) => void;
  onReimportar: () => void;
  onApagado: () => void;
}

export default function Importacoes({ versao, pasta, ocupado, onConectar, onArquivos, onReimportar, onApagado }: Props) {
  const [d, setD] = useState<any>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  useEffect(() => {
    api.importacoes().then(setD).catch(() => {});
  }, [versao]);

  if (!d) return <div className="vazio">Carregando…</div>;

  return (
    <div className="painel">
      <section className="cartao">
        <h3>Como funciona</h3>
        <p>
          {pasta ? (
            <>
              Pasta conectada: <code>{pasta.nome}</code>.{' '}
            </>
          ) : (
            'Nenhuma pasta conectada. '
          )}
          Arquivos que começam com <code>geral.prop</code>, <code>geral.pv</code> e <code>geral.nf</code> vão para Propostas, Pedidos e Notas Fiscais. Só
          arquivos novos ou alterados são lidos. Se uma proposta, pedido ou NF aparecer em mais de um arquivo, vale o importado por último: nada fica
          duplicado.
        </p>
        <p>
          Toda vez que você abre o app, ele confere a pasta e importa o que mudou. Os dados ficam guardados <b>só neste navegador, neste computador</b>. Se
          você limpar os dados de navegação, basta conectar a pasta de novo para reconstruir tudo.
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
            <button className="botao" onClick={onReimportar} disabled={ocupado} title="Lê todos os arquivos de novo, mesmo sem alteração">
              Reimportar tudo
            </button>
          )}
          <button
            className="botao perigo"
            disabled={ocupado}
            onClick={async () => {
              if (!confirm('Apagar todos os dados guardados neste navegador? (as planilhas na pasta não são afetadas)')) return;
              await api.apagar();
              await esquecerPasta();
              location.reload();
              onApagado();
            }}
          >
            Apagar dados do navegador
          </button>
        </div>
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
