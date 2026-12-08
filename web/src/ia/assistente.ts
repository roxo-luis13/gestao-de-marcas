// Assistente de IA: conversa com o Claude (API da Anthropic) direto do navegador.
// A IA só tem uma ferramenta: consultar o banco local com SQL somente leitura.
import Anthropic from '@anthropic-ai/sdk';
import { api } from '../api';

type Msg = Anthropic.Beta.BetaMessageParam;

export const MODELO = 'claude-opus-5-5';
// Preço do modelo (US$ por milhão de tokens) para estimar o custo de cada resposta
const PRECO = { entrada: 4, saida: 20, cacheLeitura: 0.2, cacheEscrita: 5 };
const MAX_CONSULTAS_POR_PERGUNTA = 15;

const CHAVE_LS = 'gm.ia.chave';
export const lerChave = () => localStorage.getItem(CHAVE_LS) ?? '';
export const gravarChave = (k: string) => (k ? localStorage.setItem(CHAVE_LS, k.trim()) : localStorage.removeItem(CHAVE_LS));

const FERRAMENTAS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'consultar_banco',
    description:
      'Executa UMA consulta SQL (SQLite) somente leitura no banco local com as propostas, pedidos de venda e notas fiscais da empresa. ' +
      'Aceita apenas SELECT ou WITH. Devolve no máximo 200 linhas: prefira agregar (SUM, COUNT, GROUP BY) e usar LIMIT. ' +
      'Use quantas consultas precisar para responder com números verificados.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        sql: { type: 'string', description: 'A consulta SELECT/WITH em SQLite.' },
        objetivo: { type: 'string', description: 'Em poucas palavras, o que esta consulta quer descobrir (mostrado ao usuário).' },
      },
      required: ['sql', 'objetivo'],
      additionalProperties: false,
    },
  },
];

function promptSistema(esquema: any): string {
  return `Você é o assistente de análise de vendas do app "Gestão de Marcas", de uma distribuidora e representante de marcas industriais (como FESTO).

SEU ESCOPO É RESTRITO: responda somente perguntas sobre os dados dos arquivos importados pelo usuário (propostas, pedidos de venda e notas fiscais) que estão no banco local, e sobre como interpretá-los para decisões comerciais. Se a pergunta não tiver relação com esses dados (assuntos gerais, programação, notícias, outras empresas etc.), recuse em uma frase gentil e diga o que você pode fazer. Não use conhecimento externo como se fosse dado da empresa.

COMO TRABALHAR
- Toda afirmação numérica deve vir de consultas feitas com a ferramenta consultar_banco nesta conversa. Nunca invente nem estime números sem dizer que é estimativa.
- Leia o contexto das mensagens anteriores: "e no ano passado?", "e desse cliente?" se referem ao que já foi falado.
- Se a pergunta for ambígua (período, base, critério), escolha a interpretação mais útil, diga qual foi em uma linha e responda; pergunte só se não der para responder.
- Se uma consulta der erro, corrija e tente de novo.
- Responda em português do Brasil, direto ao ponto: primeiro a resposta, depois os detalhes. Use tabelas Markdown curtas para listas e rankings. Valores em reais no formato R$ 1.234,56 (milhares como "R$ 1,2 mi" quando fizer sentido) e datas DD/MM/AAAA.
- Ao final, quando ajudar, diga em uma linha o critério usado (período, filtros, tabela).

REGRAS DOS DADOS
- Cada linha das tabelas é um ITEM de um documento; um documento tem vários itens. Para contar documentos use COUNT(DISTINCT numero) (em notas, a chave é bloco + numero). Valores somam a coluna total.
- Datas estão como texto AAAA-MM-DD na coluna data (emissão). Use strftime('%Y', data), BETWEEN etc.
- propostas.situacao: 'Pedido Vendas' = ganha (virou pedido); 'Perdida' e 'Excluída' = perdidas; as demais (Aguardando, Projeto, Provável...) = sem decisão. Conversão = valor ganho ÷ (ganho + perdido).
- propostas.margem é percentual por item; média ponderada = SUM(margem*total)/SUM(total).
- pedidos.status: 'Faturado' ou 'Aberto'.
- Custo estimado em pedidos e notas = custo_medio * qtde; margem bruta = 1 − custo ÷ total.
- notas.operacao (calculada pelo CFOP): 'Industrialização', 'Revenda', 'Serviço' ou 'Outros (remessas, amostras etc.)'. Faturamento comercial normalmente considera Industrialização + Revenda + Serviço.
- Texto vazio aparece como NULL. Compare nomes com LIKE e UPPER quando o usuário escrever só parte do nome.
- A coluna arquivo indica de qual Excel veio a linha.

BANCO (SQLite) — tabelas, colunas e valores mais comuns:
${JSON.stringify(esquema)}`;
}

export interface Uso {
  entrada: number;
  saida: number;
  cacheLeitura: number;
  cacheEscrita: number;
}

export const custoUsd = (u: Uso) =>
  (u.entrada * PRECO.entrada + u.saida * PRECO.saida + u.cacheLeitura * PRECO.cacheLeitura + u.cacheEscrita * PRECO.cacheEscrita) / 1e6;

export interface Eventos {
  texto: (delta: string) => void; // trecho da resposta sendo escrita
  consulta: (c: { objetivo: string; sql: string }) => void;
  resultado: (r: { ok: boolean; resumo: string }) => void;
}

export interface Resultado {
  mensagens: Msg[]; // conversa completa (para continuar o contexto)
  uso: Uso;
  recusa?: string;
}

const hoje = () => new Date().toLocaleDateString('pt-BR');

/**
 * Envia a pergunta e roda o ciclo: a IA pede consultas → o app executa no banco local → devolve o resultado.
 * Termina quando a IA escreve a resposta final.
 */
export async function perguntar(historico: Msg[], pergunta: string, ev: Eventos, sinal: AbortSignal): Promise<Resultado> {
  const chave = lerChave();
  if (!chave) throw new Error('Configure sua chave da API da Anthropic primeiro.');
  const client = new Anthropic({ apiKey: chave, dangerouslyAllowBrowser: true });
  const esquema = await api.iaEsquema();
  const sistema: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: 'text', text: promptSistema(esquema), cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `Data de hoje: ${hoje()}.` },
  ];

  const mensagens: Msg[] = [...historico, { role: 'user', content: pergunta }];
  const uso: Uso = { entrada: 0, saida: 0, cacheLeitura: 0, cacheEscrita: 0 };
  let consultas = 0;
  let falhasStream = 0;

  while (true) {
    if (sinal.aborted) throw new DOMException('Interrompido', 'AbortError');
    const stream = client.beta.messages.stream(
      {
        model: MODELO,
        max_tokens: 64000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default', // se o modelo recusar por política, a API tenta outro modelo automaticamente
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        system: sistema,
        tools: FERRAMENTAS,
        messages: mensagens,
      },
      { signal: sinal }
    );
    stream.on('text', (d) => ev.texto(d));

    let msg: Anthropic.Beta.BetaMessage;
    try {
      msg = await stream.finalMessage();
      falhasStream = 0;
    } catch (e) {
      // Erros da API sobem; conexão caída ou entrada de ferramenta ilegível: tenta o turno de novo
      if (e instanceof Anthropic.APIError || sinal.aborted || falhasStream++ >= 2) throw e;
      continue;
    }

    const u = msg.usage;
    uso.entrada += u.input_tokens ?? 0;
    uso.saida += u.output_tokens ?? 0;
    uso.cacheLeitura += u.cache_read_input_tokens ?? 0;
    uso.cacheEscrita += u.cache_creation_input_tokens ?? 0;

    if (msg.stop_reason === 'refusal') {
      return { mensagens: [...historico], uso, recusa: 'A IA não pôde responder a esta pergunta.' };
    }
    if (msg.stop_reason === 'pause_turn') {
      mensagens.push({ role: 'assistant', content: msg.content });
      continue;
    }

    const usos = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    if (msg.stop_reason !== 'tool_use' || !usos.length) {
      if (msg.stop_reason === 'max_tokens') ev.texto('\n\n_(resposta cortada por ser longa demais)_');
      mensagens.push({ role: 'assistant', content: msg.content });
      return { mensagens, uso };
    }

    mensagens.push({ role: 'assistant', content: msg.content });
    const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const t of usos) {
      const entrada = t.input as { sql?: unknown; objetivo?: unknown };
      if (t.name !== 'consultar_banco' || typeof entrada?.sql !== 'string' || !entrada.sql.trim()) {
        resultados.push({ type: 'tool_result', tool_use_id: t.id, is_error: true, content: 'Entrada inválida: envie {sql, objetivo}.' });
        continue;
      }
      if (++consultas > MAX_CONSULTAS_POR_PERGUNTA) {
        resultados.push({
          type: 'tool_result',
          tool_use_id: t.id,
          is_error: true,
          content: 'Limite de consultas desta pergunta atingido. Responda com o que já tem e diga o que faltou.',
        });
        continue;
      }
      const objetivo = typeof entrada.objetivo === 'string' ? entrada.objetivo : 'Consultando o banco';
      ev.consulta({ objetivo, sql: entrada.sql });
      try {
        const r = await api.iaConsultar(entrada.sql);
        ev.resultado({ ok: true, resumo: `${r.quantidade}${r.truncado ? '+' : ''} linha(s)` });
        resultados.push({ type: 'tool_result', tool_use_id: t.id, content: JSON.stringify(r) });
      } catch (e: any) {
        ev.resultado({ ok: false, resumo: e.message });
        resultados.push({ type: 'tool_result', tool_use_id: t.id, is_error: true, content: `Erro: ${e.message}` });
      }
    }
    mensagens.push({ role: 'user', content: resultados });
  }
}

/** Mensagem de erro amigável. */
export function explicarErro(e: any): string {
  if (e?.name === 'AbortError' || e instanceof Anthropic.APIUserAbortError) return 'Resposta interrompida.';
  if (e instanceof Anthropic.AuthenticationError) return 'Chave da API inválida. Confira a chave em Configurar.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Sua chave não tem permissão para usar este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Limite de uso da API atingido. Aguarde um pouco e tente de novo.';
  if (e instanceof Anthropic.BadRequestError) {
    const m = String(e.message ?? '');
    if (/credit|balance/i.test(m)) return 'Sem créditos na conta da Anthropic. Adicione créditos em console.anthropic.com (Billing).';
    return `A API recusou o pedido: ${m}`;
  }
  if (e instanceof Anthropic.APIConnectionError) return 'Sem conexão com a API da Anthropic. Verifique a internet.';
  if (e instanceof Anthropic.APIError) return `Erro da API (${e.status}): ${e.message}`;
  return e?.message ?? String(e);
}
