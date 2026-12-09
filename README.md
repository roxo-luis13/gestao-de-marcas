# Gestão de Marcas

App para analisar **propostas**, **pedidos de venda** e **notas fiscais**. Os dados ficam num banco Postgres na
nuvem (**Supabase**, plano gratuito), então qualquer pessoa com o link vê a mesma versão, sem instalar nada.

**Abrir o app:** <https://roxo-luis13.github.io/gestao-de-marcas/>

## Como funciona

- **Quem só consulta:** abre o link. Nada para baixar.
- **Quem atualiza os dados** (quem tem as planilhas): roda a importação no próprio computador. Ela lê
  `C:\Origem` e envia para o banco só o que mudou. Depois é só clicar em **Recarregar** no app.

O site usa a chave **publishable** do Supabase, que só consegue **ler**: no banco, o papel `anon` não tem permissão
de gravar, as tabelas têm RLS com uma única regra (`SELECT`) e as consultas rodam em funções somente leitura. A
importação usa a senha do banco, que fica só no `.env` do computador de quem importa.

> **Atenção:** quem tiver o link consegue **ler** os dados (não alterar nem apagar). Não divulgue o link fora da
> equipe.

## Configuração (uma vez só, no computador de quem importa)

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo e do [Git](https://git-scm.com). No PowerShell, se
aparecer "running scripts is disabled", use `npm.cmd` no lugar de `npm`.

1. Baixe o projeto e instale as dependências:
   ```bash
   git clone https://github.com/roxo-luis13/gestao-de-marcas.git
   cd gestao-de-marcas
   npm install
   ```
2. Copie `.env.example` para `.env` e preencha:
   - `DATABASE_URL`: Supabase → **Connect** → *Connection string* → **Session pooler**, trocando
     `[YOUR-PASSWORD]` pela senha do banco.
   - `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`: Supabase → **Project Settings → API Keys** (chave
     `sb_publishable_...`; **nunca** a *secret* / *service_role*).

   O `.env` está no `.gitignore` e **nunca** deve ir para o GitHub.
3. Crie as tabelas: `npm run migrar`.
4. Importe as planilhas: dê dois cliques em `importar.bat` ou rode `npm run importar -- "C:\Origem"`.
   Para reenviar tudo, mesmo o que não mudou, acrescente `--tudo`.
5. No GitHub: **Settings → Secrets and variables → Actions → New repository secret**, crie `SUPABASE_URL` e
   `SUPABASE_PUBLISHABLE_KEY` com os mesmos valores do `.env`. Depois rode de novo o workflow **Publicar no GitHub
   Pages** (aba *Actions*). O build se recusa a publicar com a chave secreta.

Para atualizar os dados depois disso: coloque os arquivos novos em `C:\Origem`, rode `importar.bat` e clique em
**Recarregar** no app.

## Opcional (futuro): importação automática pelo Google Drive

Hoje a importação é feita no computador (acima). Já existe pronto, mas **desligado**, um caminho para importar
direto de uma pasta do Google Drive pelo GitHub (workflow **Importar do Google Drive**). Por enquanto ele só roda
pelo botão **Run workflow** da aba *Actions*; para rodar sozinho de hora em hora, descomente o `schedule` em
`.github/workflows/importar-drive.yml`. Para usar:

1. **Conta de serviço no Google Cloud** (gratuita, uma vez só):
   1. Em <https://console.cloud.google.com>, crie um projeto (ex.: `gestao-de-marcas`). Não é preciso ativar
      faturamento.
   2. Em **APIs e serviços → Biblioteca**, ative a **Google Drive API**.
   3. Em **IAM e administrador → Contas de serviço**, crie uma conta (ex.: `importador`), sem papéis.
   4. Na conta criada, aba **Chaves → Adicionar chave → Criar nova chave → JSON**. Um arquivo `.json` é baixado.
      Guarde-o bem: é uma senha. **Nunca** o coloque no repositório.
2. **Compartilhe a pasta do Drive** com o e-mail da conta de serviço (algo como
   `importador@SEU-PROJETO.iam.gserviceaccount.com`), como **Leitor**.
3. **Segredos no GitHub** (Settings → Secrets and variables → Actions):
   - `DATABASE_URL`: a mesma do `.env` (Session pooler)
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: o conteúdo inteiro do arquivo `.json`
   - `DRIVE_PASTA`: o link da pasta do Drive

O registro de cada execução fica visível publicamente na aba *Actions*; o script mostra só nomes de arquivos e
contagens. O GitHub pausa execuções agendadas em repositórios sem nenhuma atividade por 60 dias; se isso acontecer,
basta reativar o workflow na aba *Actions*.

Também dá para importar do Drive pelo computador: com `GOOGLE_SERVICE_ACCOUNT_JSON` e `DRIVE_PASTA` no `.env`,
rode `npm run importar:drive`.

## Arquivos de origem

O tipo é reconhecido pelo começo do nome:

| Começa com | Vai para |
|---|---|
| `geral.prop` | Propostas |
| `geral.pv` | Pedidos de Venda |
| `geral.nf` | Notas Fiscais |

O resto do nome (ano, mês) não importa, então `geral.prop2027-01.xlsx` entra sozinho. Precisa ser `.xlsx`
(arquivos `.xls` antigos devem ser salvos de novo como `.xlsx`). Se a mesma proposta / pedido / NF aparecer em mais
de um arquivo, vale a versão do arquivo importado por último, sem duplicar.

## Assistente IA

Na aba **Assistente IA** você pergunta em português sobre os dados ("quais clientes pararam de comprar?",
"conversão por vendedor em 2026", "e no ano passado?"). Dá para escolher entre **DeepSeek** (padrão) e **Groq**.

- **Responde só sobre os dados do banco.** Perguntas fora disso são recusadas.
- **Somente leitura:** a IA só roda `SELECT`, com a chave pública do Supabase (que o próprio banco impede de
  alterar qualquer coisa, com limite de 30 s por consulta). Cada consulta aparece na resposta para conferência.
- **Lembra a conversa** e tem **histórico opcional** salvo no navegador.

A chave da IA é de cada pessoa: crie em <https://platform.deepseek.com> (cobrado por uso) ou
<https://console.groq.com> e cole em **Configurar**. Ela fica só no navegador; **nunca coloque a chave no código ou
no GitHub**. Ao usar o assistente, as perguntas e os resultados das consultas vão para o provedor escolhido.

## Custos

Tudo foi pensado para o **plano gratuito** do Supabase (500 MB de banco; os dados de exemplo ocupam ~115 MB) e do
GitHub Pages. No plano Free não há cobrança automática. Projetos sem nenhum acesso por 7 dias são pausados e podem ser
reativados no painel sem custo. Não mude o plano no painel do Supabase sem querer pagar.

## Por dentro

- `migrations/` — esquema do banco (SQL), aplicado por `npm run migrar`
- `scripts/` — `migrar.mjs`, `importar.mjs` (leitura dos Excel e gravação sem duplicar), `fontes.mjs` (pasta local
  ou Google Drive) e `banco.mjs` (conexão)
- `web/src/motor/` — roda num Web Worker no navegador
  - `db.js` — consultas ao Supabase (funções `consultar` / `consultar_lote`, somente leitura)
  - `planilha.js` / `tipos.js` — leitura dos Excel, colunas, filtros e chaves de cada base
  - `consultas.js`, `insights.js` — filtros, KPIs, séries, rankings e insights
  - `ia.js` — descrição do banco e validação das consultas do assistente
- `web/src/ia/` — assistente de IA
- `web/src/components/` — telas em React + Recharts

A cada push no `main`, o GitHub Actions (`.github/workflows/pages.yml`) compila e publica no GitHub Pages, usando o
segredos `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. O workflow `importar-drive.yml` (desligado por
enquanto) importa do Google Drive.

Desenvolvimento: com o `.env` preenchido, `npm run dev`.
