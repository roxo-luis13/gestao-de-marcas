# Gestão de Marcas

App para analisar **propostas**, **pedidos de venda** e **notas fiscais**, direto no navegador.

**Abrir o app:** <https://roxo-luis13.github.io/gestao-de-marcas/> (use o Google Chrome ou o Microsoft Edge)

## Como usar

1. Abra o link acima.
2. Clique em **Conectar pasta de origem** e escolha `C:\Origem`. Quando o navegador perguntar, permita o acesso
   (escolha **Permitir em todas as visitas** para ele atualizar sozinho).
3. A primeira leitura leva cerca de 30 segundos. Depois, **toda vez que você abrir o link**, o app confere a pasta
   e importa só o que mudou. Também dá para clicar em **Atualizar dados** a qualquer momento.

## Privacidade

O site só entrega as telas. As planilhas são lidas **no seu computador** e os dados ficam guardados no próprio
navegador (IndexedDB). Nada é enviado para o GitHub nem para qualquer servidor. Se você limpar os dados de
navegação, basta conectar a pasta de novo para reconstruir tudo.

A única exceção é a aba **Assistente IA** (veja abaixo), que só funciona se você configurar uma chave.

## Assistente IA

Na aba **Assistente IA** você pergunta em português sobre seus dados ("quais clientes pararam de comprar?",
"conversão por vendedor em 2026", "e no ano passado?") e uma IA responde. Dá para escolher entre **DeepSeek**
(padrão) e **Groq** na tela de configuração.

- **Responde só sobre os dados importados.** Perguntas fora disso são recusadas.
- **Acesso somente leitura:** a IA só consegue rodar consultas `SELECT` no banco do navegador. Cada consulta feita
  aparece na resposta para você conferir.
- **Lembra a conversa:** dá para fazer perguntas de continuação.
- **Histórico opcional:** as conversas ficam salvas neste navegador (dá para desligar, apagar ou exportar em `.md`).

Para usar, crie uma chave em <https://platform.deepseek.com> (*API Keys*; a DeepSeek cobra por uso, então adicione
saldo em *Top up*) ou em <https://console.groq.com>, e cole em **Configurar** dentro do app. A chave
fica só neste navegador; **nunca coloque a chave no código ou no GitHub**. Ao usar o assistente, **suas perguntas e
os resultados das consultas** são enviados para o provedor escolhido.

## Arquivos de origem

O tipo é reconhecido pelo começo do nome:

| Começa com | Vai para |
|---|---|
| `geral.prop` | Propostas |
| `geral.pv` | Pedidos de Venda |
| `geral.nf` | Notas Fiscais |

O resto do nome (ano, mês) não importa, então `geral.prop2027-01.xlsx` entra sozinho. Se a mesma proposta /
pedido / NF aparecer em mais de um arquivo, vale a versão do arquivo importado por último — nada fica duplicado.

## Por dentro

Tudo roda no navegador:

- `web/src/motor/` — "motor" que roda num Web Worker
  - `db.js` — SQLite em WebAssembly (sql.js), salvo no IndexedDB
  - `importacao.js` — leitura dos Excel (ExcelJS) e gravação sem duplicar
  - `tipos.js` — colunas, filtros e chaves de cada base
  - `consultas.js` — filtros, KPIs, séries e rankings
  - `insights.js` — insights automáticos
  - `ia.js` — descrição do banco e consultas somente leitura para o assistente
- `web/src/ia/` — assistente de IA (DeepSeek ou Groq, histórico, Markdown seguro)
- `web/src/pasta.ts` — acesso à pasta de origem (File System Access API)
- `web/src/components/` — telas em React + Recharts

A cada push no `main`, o GitHub Actions (`.github/workflows/pages.yml`) compila e publica no GitHub Pages.

Desenvolvimento: `npm install` e `npm run dev`.
