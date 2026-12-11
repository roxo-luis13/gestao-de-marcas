import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { dataBR, moeda } from '../formato';
import { alterarSituacao, carregarProposta, historicoSituacao, Mudanca, Proposta } from '../situacao';
import { nomeDeEmail } from '../todo/dados';

const ORIGEM: Record<Mudanca['origem'], string> = {
  site: 'Alterada no site',
  planilha: 'Mudou na planilha',
  planilha_substituiu: 'Planilha substituiu a alteração do site',
};
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export default function SituacaoProposta({ numero, onFechar, onAlterado }: { numero: string; onFechar: () => void; onAlterado: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [p, setP] = useState<Proposta | null | undefined>(undefined);
  const [hist, setHist] = useState<Mudanca[] | null>(null);
  const [opcoes, setOpcoes] = useState<string[]>([]);
  const [nova, setNova] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    try {
      const [prop, h] = await Promise.all([carregarProposta(numero), historicoSituacao(numero)]);
      setP(prop);
      setHist(h);
      setNova(prop?.situacao ?? '');
    } catch (e: any) {
      setErro(e.message);
    }
  }

  useEffect(() => {
    ref.current?.showModal();
    carregar();
    api.situacoes().then(setOpcoes).catch(() => {});
  }, [numero]);

  async function salvar() {
    if (!nova || (nova === p?.situacao && !obs.trim())) return;
    setSalvando(true);
    setErro(null);
    try {
      await alterarSituacao(numero, nova, obs);
      setObs('');
      await carregar();
      onAlterado();
    } catch (e: any) {
      setErro(`Não foi possível alterar: ${e.message}`);
    } finally {
      setSalvando(false);
    }
  }

  const alterada = p && p.situacao !== p.situacaoPlanilha;

  return (
    <dialog ref={ref} className="detalhe-insight situacao-dialogo" onClose={onFechar} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="detalhe-conteudo">
        <header className="detalhe-cabecalho">
          <div>
            <h3>Proposta {numero}</h3>
            {p && (
              <p className="sutil">
                {[p.cliente, p.vendedor, p.data && dataBR(p.data), moeda(p.valor)].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <button className="botao link fechar" onClick={() => ref.current?.close()} aria-label="Fechar">
            ✕
          </button>
        </header>

        {erro && <div className="faixa erro">{erro}</div>}
        {p === undefined && !erro && <p className="sutil">Carregando…</p>}
        {p === null && <p>Proposta não encontrada.</p>}
        {p && (
          <>
            <div className="situacao-atual">
              <div>
                <span className="sutil pequeno">Situação em vigor</span>
                <b>{p.situacao ?? '—'}</b>
                {alterada && <span className="selo-alterada">alterada no site</span>}
              </div>
              <div>
                <span className="sutil pequeno">Na planilha</span>
                <span>{p.situacaoPlanilha ?? '—'}</span>
              </div>
            </div>
            <div className="situacao-form">
              <label>
                Nova situação
                <select value={nova} onChange={(e) => setNova(e.target.value)}>
                  {[...new Set([...(p.situacao ? [p.situacao] : []), ...opcoes])].map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cresce">
                Observação (opcional)
                <input type="text" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: cliente desistiu por prazo" />
              </label>
              <button className="botao primario" onClick={salvar} disabled={salvando || !nova || (nova === p.situacao && !obs.trim())}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
            <p className="sutil pequeno">
              A alteração vale para todos e fica no histórico. Se uma planilha nova trouxer outra situação para esta proposta, vale a da planilha (também
              registrado no histórico). Voltar para o valor da planilha desfaz a alteração.
            </p>

            <h4>Histórico</h4>
            {!hist ? (
              <p className="sutil">Carregando…</p>
            ) : !hist.length ? (
              <p className="sutil">Nenhuma mudança registrada desde que o histórico começou (11/12/2026).</p>
            ) : (
              <ul className="situacao-historico">
                {hist.map((h) => (
                  <li key={h.id}>
                    <div>
                      {h.de === h.para ? (
                        <>
                          Observação em <b>{h.para ?? '—'}</b>
                        </>
                      ) : (
                        <>
                          <b>{h.de ?? '—'}</b> → <b>{h.para ?? '—'}</b>
                        </>
                      )}
                    </div>
                    <div className="sutil pequeno">
                      {ORIGEM[h.origem]} · {quando(h.em)}
                      {h.autor_email ? ` · ${nomeDeEmail(h.autor_email)}` : ''}
                    </div>
                    {h.obs && <div className="pequeno">{h.obs}</div>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
