import { useState } from 'react';
import { criarConta, entrar, recuperarSenha, sair, trocarSenha, Usuario } from '../auth';

type Msg = { texto: string; erro?: boolean } | null;

function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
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
  return { ocupado, msg, setMsg, rodar };
}

/** Formulário de entrar / criar conta / esqueci a senha (usado na tela de login). */
export function FormEntrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const { ocupado, msg, setMsg, rodar } = useAcao();

  return (
    <>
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
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <div className="botoes">
          <button className="botao primario" type="submit" disabled={ocupado}>
            Entrar
          </button>
          <button
            className="botao"
            type="button"
            disabled={ocupado}
            title="Cria uma conta com este e-mail e esta senha (mínimo 8 caracteres)"
            onClick={() => {
              if (!email || senha.length < 8) return setMsg({ texto: 'Para criar a conta, escreva o e-mail e uma senha com pelo menos 8 caracteres.', erro: true });
              rodar(async () => {
                const entrou = await criarConta(email, senha);
                setMsg({
                  texto: entrou
                    ? 'Conta criada. Agora um administrador precisa liberar o seu acesso.'
                    : 'Conta criada. Confirme pelo link que chegou no seu e-mail e depois clique em Entrar. Um administrador ainda precisa liberar o seu acesso.',
                });
              });
            }}
          >
            Criar conta
          </button>
          <button
            className="botao link"
            type="button"
            disabled={ocupado}
            onClick={() =>
              email
                ? rodar(async () => {
                    await recuperarSenha(email);
                    setMsg({ texto: 'Se este e-mail tiver conta, chega nele um link para criar uma nova senha.' });
                  })
                : setMsg({ texto: 'Escreva o seu e-mail acima e clique de novo em “Esqueci a senha”.', erro: true })
            }
          >
            Esqueci a senha
          </button>
        </div>
      </form>
      {msg && <p className={`faixa ${msg.erro ? 'erro' : 'ok'}`}>{msg.texto}</p>}
    </>
  );
}

/** Trocar a senha de quem já entrou (também usado depois do link de "esqueci a senha"). */
export function FormTrocarSenha({ onPronto }: { onPronto?: () => void }) {
  const [nova, setNova] = useState('');
  const [repete, setRepete] = useState('');
  const { ocupado, msg, setMsg, rodar } = useAcao();
  return (
    <form
      className="conta-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (nova !== repete) return setMsg({ texto: 'As duas senhas não são iguais.', erro: true });
        rodar(async () => {
          await trocarSenha(nova);
          setNova('');
          setRepete('');
          setMsg({ texto: 'Senha alterada.' });
          onPronto?.();
        });
      }}
    >
      <label>
        Nova senha (mínimo 8 caracteres)
        <input type="password" autoComplete="new-password" required minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} />
      </label>
      <label>
        Repita a nova senha
        <input type="password" autoComplete="new-password" required minLength={8} value={repete} onChange={(e) => setRepete(e.target.value)} />
      </label>
      <div className="botoes">
        <button className="botao primario" type="submit" disabled={ocupado}>
          Trocar senha
        </button>
      </div>
      {msg && <p className={`faixa ${msg.erro ? 'erro' : 'ok'}`}>{msg.texto}</p>}
    </form>
  );
}

interface Props {
  usuario: Usuario | null;
  onVerificar: () => void;
}

/** Cartão "Sua conta" (no painel lateral). */
export default function Conta({ usuario, onVerificar }: Props) {
  const [trocando, setTrocando] = useState(false);
  const { ocupado, rodar } = useAcao();
  if (!usuario) return null;
  return (
    <section className="cartao conta">
      <h3>Sua conta</h3>
      <p>
        Você entrou como <b>{usuario.email}</b>. Nível de acesso: <b>{usuario.nivel ?? 'nenhum'}</b>
        {usuario.nivel && !usuario.ativo ? ' (bloqueado)' : ''}.
      </p>
      <div className="botoes">
        <button className="botao" onClick={onVerificar}>
          Verificar meu acesso de novo
        </button>
        <button className="botao" onClick={() => setTrocando((t) => !t)}>
          {trocando ? 'Cancelar' : 'Trocar senha'}
        </button>
        <button className="botao" onClick={() => rodar(sair)} disabled={ocupado}>
          Sair
        </button>
      </div>
      {trocando && <FormTrocarSenha />}
    </section>
  );
}
