import { useState } from 'react';
import { criarConta, entrar, sair, Usuario } from '../auth';

interface Props {
  usuario: Usuario | null;
  onVerificar: () => void;
}

/** Entrar / criar conta. O login só é preciso para importar planilhas e para guardar o ToDo na nuvem. */
export default function Conta({ usuario, onVerificar }: Props) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ texto: string; erro?: boolean } | null>(null);

  async function rodar(fn: () => Promise<void>) {
    setOcupado(true);
    setMsg(null);
    try {
      await fn();
    } catch (e: any) {
      setMsg({ texto: e.message, erro: true });
    } finally {
      setOcupado(false);
    }
  }

  if (usuario) {
    return (
      <section className="cartao conta">
        <h3>Sua conta</h3>
        <p>
          Você entrou como <b>{usuario.email}</b>.{' '}
          {usuario.importador ? (
            <span className="status-imp ok">✓ liberado para importar</span>
          ) : (
            <span className="status-imp rodando">ainda não liberado para importar</span>
          )}
        </p>
        {!usuario.importador && (
          <p className="sutil">
            Para importar planilhas, peça para liberarem o seu usuário no banco. Depois clique em <b>Verificar de novo</b>. Enquanto isso, o seu ToDo já fica
            guardado na nuvem.
          </p>
        )}
        <div className="botoes">
          {!usuario.importador && (
            <button className="botao" onClick={onVerificar}>
              Verificar de novo
            </button>
          )}
          <button className="botao" onClick={() => rodar(sair)} disabled={ocupado}>
            Sair
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="cartao conta">
      <h3>Entrar</h3>
      <p className="sutil">
        Para <b>ver</b> os dados não precisa entrar. O login serve para <b>importar planilhas</b> (só usuários liberados) e para guardar o seu <b>ToDo</b> na
        nuvem.
      </p>
      <form
        className="conta-form"
        onSubmit={(e) => {
          e.preventDefault();
          rodar(() => entrar(email, senha));
        }}
      >
        <label>
          E-mail
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Senha
          <input type="password" autoComplete="current-password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <div className="botoes">
          <button className="botao primario" type="submit" disabled={ocupado}>
            Entrar
          </button>
          <button
            className="botao"
            type="button"
            disabled={ocupado || !email || senha.length < 6}
            title="Cria uma conta com este e-mail e esta senha"
            onClick={() =>
              rodar(async () => {
                const entrou = await criarConta(email, senha);
                setMsg({
                  texto: entrou
                    ? 'Conta criada, você já entrou.'
                    : 'Conta criada. Confirme pelo link que chegou no seu e-mail e depois clique em Entrar.',
                });
              })
            }
          >
            Criar conta
          </button>
        </div>
      </form>
      {msg && <p className={`faixa ${msg.erro ? 'erro' : 'ok'}`}>{msg.texto}</p>}
    </section>
  );
}
