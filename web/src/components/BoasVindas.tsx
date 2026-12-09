import { EstadoPasta, pastaSuportada } from '../pasta';

interface Props {
  pasta: EstadoPasta;
  ocupado: boolean;
  onConectar: () => void;
  onArquivos: (f: FileList | null) => void;
}

export default function BoasVindas({ pasta, ocupado, onConectar, onArquivos }: Props) {
  return (
    <section className="cartao boas-vindas">
      <h2>Bem-vindo ao Gestão de Marcas</h2>
      <p>
        O app lê as planilhas <code>geral.prop…</code>, <code>geral.pv…</code> e <code>geral.nf…</code> direto do seu computador. Os dados ficam
        guardados <b>só neste navegador</b>: nada é enviado para a internet.
      </p>
      {pastaSuportada ? (
        <>
          <ol>
            <li>
              Clique em <b>Conectar pasta de origem</b> e escolha a pasta <code>C:\Origem</code>.
            </li>
            <li>
              Quando o navegador perguntar, clique em <b>Ver arquivos</b> / <b>Permitir</b>.
            </li>
            <li>A primeira leitura leva cerca de 1 minuto. Depois, toda vez que você abrir o app, ele confere a pasta e atualiza o que mudou.</li>
          </ol>
          <button className="botao primario grande" onClick={onConectar} disabled={ocupado}>
            {pasta ? 'Conectar outra pasta' : 'Conectar pasta de origem'}
          </button>
        </>
      ) : (
        <p className="faixa erro">
          Este navegador não permite conectar uma pasta. Use o <b>Google Chrome</b> ou o <b>Microsoft Edge</b> para atualizar sozinho, ou escolha os arquivos
          manualmente abaixo.
        </p>
      )}
      <p className="sutil pequeno">
        Ou{' '}
        <label className="botao link">
          escolha os arquivos manualmente
          <input type="file" multiple accept=".xlsx,.xlsm,.xls,.csv" hidden onChange={(e) => onArquivos(e.target.files)} disabled={ocupado} />
        </label>
        .
      </p>
    </section>
  );
}
