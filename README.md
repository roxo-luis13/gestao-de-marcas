# Gestão de Marcas

App para analisar **propostas**, **pedidos de venda** e **notas fiscais**. Os dados ficam num banco Postgres na
nuvem (**Supabase**, plano gratuito). O acesso exige **login**, e cada pessoa vê só o que o seu **nível de acesso**
permite.

**Abrir o app:** <https://roxo-luis13.github.io/gestao-de-marcas/> (para importar, use o Google Chrome ou o Microsoft Edge)

## Como usar

1. Abra o link e clique em **Criar conta** com o seu e-mail e uma senha (mínimo 8 caracteres). Se chegar um e-mail de
   confirmação, abra o link dele e depois clique em **Entrar**.
2. A conta fica **aguardando liberação**: um administrador escolhe o seu nível em **Atualizar dados → Acessos**. Até lá, não aparece
   nenhum dado.
3. Depois de liberado, você vê as abas do seu nível. Esqueceu a senha? Na tela de login, escreva o e-mail e clique em
   **Esqueci a senha**. Para trocar a senha: **Atualizar dados** (no topo) → **Sua conta** → **Trocar senha**.

**Quem atualiza os dados** (nível com a permissão *Atualizar dados*): clique em **Atualizar dados** → **Conectar pasta
de origem** e escolha `C:\Origem`. Quando o navegador perguntar, permita o acesso (escolha **Permitir em todas as
visitas** para ele atualizar sozinho). O app lê as planilhas **no seu computador** e envia para o banco só o que mudou;
depois disso, toda vez que você abrir o link, ele confere a pasta sozinho.

## Níveis de acesso

Em **Atualizar dados → Acessos** (só para quem tem a permissão *Administrar usuários e níveis*):

- **Usuários:** quem se cadastrou e está aguardando aparece em destaque. Escolha o nível, **bloqueie** (a pessoa
  deixa de ver tudo, mas o nível fica guardado), **tire o acesso** ou **exclua a conta**.
- **Níveis de acesso:** crie, altere e exclua níveis, marcando o que cada um pode ver e fazer. Vêm quatro prontos:

  | Nível | Pode |
  | --- | --- |
  | Administrador | tudo, inclusive usuários e níveis |
  | Gestor | ver e preencher Metas, ver Propostas, Pedidos e Notas, Visitas, ToDo, Assistente IA, atualizar dados, alterar situação, baixar Excel |
  | Vendedor | ver a sua Meta, Propostas e Pedidos, Visitas, ToDo, baixar Excel |
  | Visualizador | só ver Propostas, Pedidos e Notas |

- **Vendedor:** em cada usuário, escolha o nome dele como aparece nas notas fiscais. É isso que liga o login às metas
  dele na aba Meta.
- **Histórico:** toda mudança de acesso fica registrada (quem fez, quando e o quê).

O banco não deixa sobrar nenhum administrador a menos, nem que alguém exclua a própria conta.

## Segurança e privacidade

- **Sem login, o banco não devolve nenhum dado.** A proteção está no próprio banco (RLS do Postgres, migração `0007`):
  cada tabela confere o nível de quem pede. Esconder as abas na tela é só conforto; mesmo chamando a API direto, quem
  não tem a permissão não recebe nada.
- O site usa a chave **publishable** do Supabase, que é pública por natureza (vai dentro de qualquer site) e por isso
  está no código (`vite.config.js`). Sozinha, ela não dá acesso a nenhum dado.
- **Gravar** (importar, alterar situação, visitas, ToDo) passa por funções que conferem a permissão no banco.
- O Assistente IA manda os resultados das consultas para o provedor de IA escolhido; por isso ele tem uma permissão
  própria. As chaves de IA ficam só no navegador de quem usa.
- **Nunca** coloque no código a chave *secret* / *service_role* nem a senha do banco.

## Meta

É a primeira aba. O **realizado** é o faturamento das Notas Fiscais de **Revenda** e **Industrialização** (o filtro
**Operação** escolhe uma, a outra ou as duas). Cada meta é **mensal** e/ou **anual**, e pode ser:

- **geral** da empresa; **por marca** (fornecedor); **por vendedor**; **por marca e vendedor**.

**Painel:** meta do mês (com o ritmo esperado até hoje e a projeção), acumulado do ano, meta do ano com quanto falta
por mês, gráfico mês a mês (meta, realizado e ano anterior) e as tabelas por marca, vendedor e marca × vendedor, no
mês, no acumulado ou no ano.

**Preencher metas** (Administrador e Gestor, permissão *Preencher metas*): escolha o tipo, digite a meta anual e use
**÷12** (partes iguais) ou **Sazonal** (pelo faturamento de cada mês do ano anterior), ou digite mês a mês. Apagar o
valor apaga a meta. Quando não há meta anual, vale a soma dos meses.

**Quem vê o quê:** Administrador e Gestor veem todas as metas. Os demais níveis com a permissão *Ver a aba Meta* veem a
meta geral e só as do vendedor ligado ao seu login (em **Acessos → Vendedor**); isso é garantido pelo banco, não só
pela tela.

## ToDo

A aba **ToDo** funciona como o Microsoft To Do (Meu dia, Importante, Planejado, listas, subtarefas, prazos,
repetição e retornos).

- **Mudar a ordem:** segure a alça ⋮⋮ à esquerda de uma tarefa ou subtarefa e arraste até o lugar desejado (funciona com o mouse e
  com o dedo; pelo teclado, setas ↑ e ↓ na alça). A lista passa para a ordem **Personalizada**, que fica gravada junto com as
  tarefas (no modo equipe, todos veem a mesma sequência). Em **Planejado**, que agrupa por prazo, e na busca não dá para arrastar.

- Quem tem a permissão **ToDo** compartilha **as mesmas tarefas**: o que um muda aparece
  para os outros na hora, sem recarregar. Cada tarefa é gravada separadamente, então duas pessoas mexendo em tarefas
  diferentes ao mesmo tempo não se atrapalham.
- Em cada tarefa dá para marcar **responsáveis** (qualquer usuário com a permissão ToDo). Quem é marcado recebe um aviso na hora e
  vê a tarefa na lista **Atribuídas a mim**. Os retornos mostram quem registrou.

## Filtros da tabela Registros

Logo abaixo do nome de cada coluna em **Registros** há um filtro que vale só para a tabela (e para o Excel exportado dela):

- colunas de texto (número da **Proposta**, do **Pedido**, da **NF**, cliente, produto…): digite parte do valor;
- colunas com poucos valores (**Operação**, situação, status, UF…): escolha na lista, que mostra quantos registros há de cada.

**Limpar filtros da tabela** desfaz todos de uma vez. No celular, os filtros ficam numa faixa acima dos cartões.

## Situação das propostas (editável)

A **Situação** vem da coluna `POSSIVEL` das planilhas `geral.prop…`, mas quem tem a permissão *Alterar situação* pode alterá-la no site:
clique na situação de uma linha em **Registros** ou no número da proposta nas listas dos **insights**. A janela
mostra a situação em vigor, o valor da planilha e o **histórico** completo da proposta.

- A alteração vale na hora para todos os números, gráficos, insights e para o Assistente IA.
- **Vale a mudança mais recente:** ao importar uma planilha nova, as alterações do site são mantidas. Se a planilha
  trouxer uma situação **nova** para uma proposta alterada no site (o sistema mudou depois), vale a da planilha.
- O histórico guarda tudo: alterações do site (quem, quando, observação), mudanças vindas da planilha e quando a
  planilha substituiu uma alteração do site. Nada é apagado.
- Escolher de novo o valor da planilha desfaz a alteração do site. Linhas alteradas aparecem com o selo **site**.

## Visitas

A aba **Visitas** registra as visitas a clientes (para quem tem a permissão **Visitas**; todos com ela veem as visitas de todos).

- **Nova visita:** a data vem preenchida com o dia de hoje (dá para mudar). Toque em **Gravar áudio da visita**, fale
  sobre a visita e toque em **Parar**. O texto aparece em *Transcrição* e a IA preenche **resumo, empresa, contato,
  assuntos, próximos passos e oportunidades**. Confira e **Salvar visita**.
  - Com chave do **Groq** configurada no Assistente IA, a transcrição é feita pelo Whisper do Groq (melhor qualidade).
  - Sem chave do Groq, usa o **ditado do próprio navegador** (Chrome/Android, Safari no iPhone).
  - O resumo usa a IA configurada no Assistente (DeepSeek ou Groq). Sem chave, dá para escrever à mão.
  - **O áudio não é guardado**, só o texto. Ao usar, o áudio vai para o Groq e o texto para o provedor de IA.
- **Histórico:** busca por período, empresa ou qualquer palavra do texto; toque numa visita para ver tudo, editar ou apagar.
- **Relatório:** escolha as colunas (data, empresa, contato, quem registrou, resumo, assuntos, próximos passos,
  oportunidades, transcrição), filtre e **Exporte para Excel**.

## Assistente IA

No botão **Assistente IA** (canto inferior direito, em qualquer tela) você pergunta em português sobre os dados ("quais clientes pararam de comprar?",
"conversão por vendedor em 2026", "e no ano passado?"). Dá para escolher entre **DeepSeek** (padrão) e **Groq**.

- **Responde só sobre os dados do banco.** Perguntas fora disso são recusadas.
- **Somente leitura:** a IA só roda `SELECT`, com a chave pública do Supabase (que o próprio banco impede de
  alterar qualquer coisa, com limite de 30 s por consulta). Cada consulta aparece na resposta para conferência.
- **Lembra a conversa** e tem **histórico opcional** salvo no navegador.

A chave da IA é de cada pessoa: crie em <https://platform.deepseek.com> (cobrado por uso) ou
<https://console.groq.com> e cole em **Configurar**. Ela fica só no navegador; **nunca coloque a chave no código ou
no GitHub**. Ao usar o assistente, as perguntas e os resultados das consultas vão para o provedor escolhido.

## Arquivos de origem

O nome segue o formato `periodo.mês.seção.ano` (ex.: `geral.03.nf.2026.xlsx`). A **seção** diz o tipo:

| Seção | Vai para |
|---|---|
| `prop` | Propostas |
| `pv` | Pedidos de Venda |
| `nf` | Notas Fiscais |

O mês pode ser número (`03`) ou nome (`mar`, `março`). Os nomes antigos, que começam com `geral.prop`, `geral.pv` ou
`geral.nf` (ex.: `geral.prop2027-01.xlsx`), continuam aceitos. Precisa ser `.xlsx` (arquivos `.xls` antigos devem ser
salvos de novo como `.xlsx`). Os arquivos são importados em ordem de ano e mês (os de nome antigo primeiro); se a mesma
proposta / pedido / NF aparecer em mais de um arquivo, vale a do arquivo mais recente, sem duplicar.

## Custos

Tudo foi pensado para o **plano gratuito** do Supabase (500 MB de banco) e do GitHub Pages. No plano Free não há
cobrança automática. Projetos sem nenhum acesso por 7 dias são pausados e podem ser reativados no painel sem custo.
Não mude o plano no painel do Supabase sem querer pagar.

## Por dentro

- `migrations/` — esquema do banco (SQL): `0001` tabelas e leitura pública; `0002` login, importação e ToDo pessoal; `0003` ToDo da equipe (tempo real); `0004` lista de membros para atribuir tarefas; `0005` visitas; `0006` situação editável com histórico; `0007` login obrigatório e níveis de acesso
- `web/src/motor/` — roda num Web Worker no navegador
  - `db.js` — consultas ao Supabase (funções `consultar` / `consultar_lote`, somente leitura)
  - `importacao.js` — leitura dos Excel (ExcelJS) e envio para o banco sem duplicar (funções `imp_*`)
  - `tipos.js` — colunas, filtros e chaves de cada base
  - `consultas.js`, `insights.js` — filtros, KPIs, séries, rankings e insights
  - `ia.js` — descrição do banco e validação das consultas do assistente
- `web/src/auth.ts` — login (Supabase Auth)
- `web/src/pasta.ts` — acesso à pasta de origem (File System Access API)
- `web/src/ia/` — assistente de IA
- `web/src/todo/`, `web/src/components/Todo.tsx` — ToDo
- `web/src/components/` — telas em React + Recharts

A cada push no `main`, o GitHub Actions (`.github/workflows/pages.yml`) compila e publica no GitHub Pages.

Desenvolvimento: `npm install` e `npm run dev`.
