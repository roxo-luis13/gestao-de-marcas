import { EstadoPasta, pastaSuportada } from '../pasta';
import { Usuario } from '../auth';

interface Props {
  usuario: Usuario | null;
  pasta: EstadoPasta;
  ocupado: boolean;
  onConectar: () => void;
  onArquivos: (f: FileList | null) => void;
  onEntrar: () => void;
}

export default function BoasVindas({ usuario, pasta, ocupado, onConectar, onArquivos, onEntrar }: Props) {
  if (!usuario?.importador) {
    return (
      <section className="cartao boas-vindas">
        <h2>Ainda não há dados no banco</h2>
        <p>
          O banco na nuvem está conectado, mas vazio. Quem cuida das planilhas entra com o seu usuário e importa as planilhas de propostas,{' '}
          pedidos e notas (<code>periodo.mês.seção.ano</code>, seção <code>prop</code>, <code>pv</code> ou <code>nf</code>) pelo botão <b>Atualizar dados</b>, no topo.
        </p>
        <button className="botao primario" onClick={onEntrar}>
          Atualizar dados
        </button>
      </section>
    );
  }
  return (
    <section className="cartao boas-vindas">
      <h2>Vamos carregar os dados</h2>
      <p>
        O banco na nuvem está vazio. Escolha a pasta com as planilhas (<code>periodo.mês.seção.ano</code>, seção <code>prop</code>, <code>pv</code> ou <code>nf</code>): o app lê
        os arquivos neste computador e envia para o banco. Depois disso, todo mundo com o link vê os dados.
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
            <li>O primeiro envio leva alguns minutos. Depois, toda vez que você abrir o app (logado), ele confere a pasta e envia só o que mudou.</li>
          </ol>
          <button className="botao primario grande" onClick={onConectar} disabled={ocupado}>
            {pasta ? 'Conectar outra pasta' : 'Conectar pasta de origem'}
          </button>
        </>
      ) : (
        <p className="faixa erro">
          Este navegador não permite conectar uma pasta. Use o <b>Google Chrome</b> ou o <b>Microsoft Edge</b>, ou escolha os arquivos manualmente abaixo.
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
