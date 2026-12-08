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
- `web/src/pasta.ts` — acesso à pasta de origem (File System Access API)
- `web/src/components/` — telas em React + Recharts

A cada push no `main`, o GitHub Actions (`.github/workflows/pages.yml`) compila e publica no GitHub Pages.

Desenvolvimento: `npm install` e `npm run dev`.
