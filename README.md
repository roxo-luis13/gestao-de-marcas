# Gestão de Marcas

App local (roda no seu PC com Windows) para analisar **propostas**, **pedidos de venda** e **notas fiscais**.
Os dados ficam num banco SQLite dentro da pasta do app (`dados/gestao.db`) — nada vai para a internet.

## Instalação (uma vez)

1. Instale o **Node.js LTS** em <https://nodejs.org> (avançar, avançar, concluir).
2. Baixe esta pasta do GitHub (botão **Code → Download ZIP** e descompacte, ou `git clone`).
   Sugestão: `C:\GestaoMarcas`.
3. Dê dois cliques em **`Iniciar.bat`**. Na primeira vez ele instala o que precisa (1–2 minutos)
   e abre o app no navegador em <http://localhost:3000>.
4. Clique em **Importar agora** para carregar os arquivos de `C:\Origem`.
5. Dê dois cliques em **`Instalar-Agendamento.bat`** para a importação rodar sozinha
   **de segunda a sexta às 10h00** (se o PC estiver desligado, roda assim que ligar).

## Uso no dia a dia

| Arquivo | Para quê |
|---|---|
| `Iniciar.bat` | Abre o app. Feche a janela preta para encerrar. |
| `Importar.bat` | Importa na hora, sem abrir o app (é o que o agendamento chama). |
| `Instalar-Agendamento.bat` / `Remover-Agendamento.bat` | Liga/desliga a importação automática das 10h. |
| `Atualizar.bat` | Pega a versão nova do app e recompila as telas. |

## Arquivos de origem

O app lê a pasta configurada em `config.json` (padrão `C:\Origem`). O tipo é reconhecido pelo começo do nome:

| Começa com | Vai para |
|---|---|
| `geral.prop` | Propostas |
| `geral.pv` | Pedidos de Venda |
| `geral.nf` | Notas Fiscais |

O resto do nome (ano, mês) não importa, então `geral.prop2027-01.xlsx` entra sozinho.
Só arquivos novos ou alterados são lidos. Se a mesma proposta / pedido / NF aparecer em mais de um arquivo,
vale a versão do arquivo importado por último — nada fica duplicado.

Para trocar a pasta, crie `config.local.json` ao lado do `config.json`:

```json
{ "pastaOrigem": "D:\\OutraPasta" }
```

## Backup

Basta copiar a pasta `dados`. Se ela estiver dentro do OneDrive/Google Drive, o backup é automático.

## Por dentro

- `server/` — Node.js + Express + SQLite embutido do Node (`node:sqlite`) + leitura de Excel (ExcelJS)
  - `tipos.js` — colunas, filtros e chaves de cada base
  - `importar.js` — leitura da pasta e gravação no banco
  - `consultas.js` — filtros, KPIs, séries e rankings
  - `insights.js` — insights automáticos
- `web/` — telas em React + Recharts (Vite)

Desenvolvimento: `npm install`, `npm start` (API na porta 3000) e `npm run dev` (telas com recarga automática).
