// Assistente de IA: conversa com DeepSeek ou Groq direto do navegador (as duas APIs seguem o formato da OpenAI).
// A IA só tem uma ferramenta: consultar o banco na nuvem com SQL somente leitura.
import { api } from '../api';

const MAX_CONSULTAS_POR_PERGUNTA = 12;
const LIMITE_RESULTADO = 12000; // caracteres de cada resultado enviados à IA (limites de tokens dos planos)

export type IdProvedor = 'deepseek' | 'groq';
export const PROVEDORES: Record<IdProvedor, { nome: string; base: string; console: string; prefixoChave: string; preferidos: string[]; ocultar?: RegExp }> = {
  deepseek: {
    nome: 'DeepSeek',
    base: 'https://api.deepseek.com',
    console: 'platform.deepseek.com',
    prefixoChave: 'sk-',
    preferidos: ['deepseek-chat', 'deepseek-reasoner'],
  },
  groq: {
    nome: 'Groq',
    base: 'https://api.groq.com/openai/v1',
    console: 'console.groq.com',
    prefixoChave: 'gsk_',
    preferidos: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'moonshotai/kimi-k2-instruct', 'openai/gpt-oss-20b'],
    ocultar: /^allam/i,
  },
};

const PROVEDOR_LS = 'gm.ia.provedor';
export const lerProvedor = (): IdProvedor => (localStorage.getItem(PROVEDOR_LS) as IdProvedor) in PROVEDORES ? (localStorage.getItem(PROVEDOR_LS) as IdProvedor) : 'deepseek';
export const gravarProvedor = (p: IdProvedor) => localStorage.setItem(PROVEDOR_LS, p);
const gravar = (k: string, v: string) => (v ? localStorage.setItem(k, v.trim()) : localStorage.removeItem(k));
export const lerChave = (p = lerProvedor()) => localStorage.getItem(`gm.ia.chave-${p}`) ?? '';
export const gravarChave = (k: string, p = lerProvedor()) => gravar(`gm.ia.chave-${p}`, k);
export const lerModelo = (p = lerProvedor()) => localStorage.getItem(`gm.ia.modelo-${p}`) ?? '';
export const gravarModelo = (m: string, p = lerProvedor()) => gravar(`gm.ia.modelo-${p}`, m);
export const nomeProvedor = (p = lerProvedor()) => PROVEDORES[p].nome;

export type Msg = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

class ErroApi extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function chamarApi(caminho: string, chave: string, corpo?: any, sinal?: AbortSignal, provedor = lerProvedor()) {
  const nome = PROVEDORES[provedor].nome;
  let r: Response;
  try {
    r = await fetch(PROVEDORES[provedor].base + caminho, {
      method: corpo ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${chave}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: sinal,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ErroApi(0, `Sem conexão com o ${nome}. Verifique a internet.`);
  }
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new ErroApi(r.status, json?.error?.message ?? r.statusText);
  return json;
}

/** Modelos de texto disponíveis na conta (ignora áudio e moderação). */
export async function listarModelos(chave = lerChave(), provedor = lerProvedor()): Promise<string[]> {
  const cfg = PROVEDORES[provedor];
  const r = await chamarApi('/models', chave, undefined, undefined, provedor);
  const ids: string[] = (r?.data ?? []).filter((m: any) => m.active !== false).map((m: any) => m.id);
  const texto = ids.filter((id) => !/whisper|tts|guard|playai|orpheus|distil|prompt-guard|compound/i.test(id) && !cfg.ocultar?.test(id));
  const PREFERIDOS = cfg.preferidos;
  return texto.sort((a, b) => {
    const pa = PREFERIDOS.indexOf(a), pb = PREFERIDOS.indexOf(b);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || a.localeCompare(b);
  });
}

const FERRAMENTAS = [
  {
    type: 'function',
    function: {
      name: 'consultar_banco',
      description:
        'Executa UMA consulta SQL (PostgreSQL) somente leitura no banco da empresa com as propostas, pedidos de venda e notas fiscais. ' +
        'Aceita apenas SELECT ou WITH. Devolve no máximo 200 linhas: prefira agregar (SUM, COUNT, GROUP BY) e usar LIMIT.',
      parameters: {
        type: 'object',
        properties: {
          sql: { type: 'string', description: 'A consulta SELECT/WITH em PostgreSQL.' },
          objetivo: { type: 'string', description: 'Em poucas palavras, o que a consulta quer descobrir (mostrado ao usuário).' },
        },
        required: ['sql', 'objetivo'],
      },
    },
  },
];

// Descrição compacta do banco (os planos têm limite de tokens por minuto)
function descreverBanco(esquema: any): string {
  return esquema.tabelas
    .map((t: any) => {
      const cab = `TABELA ${t.tabela} (${t.titulo}): ${t.linhas} linhas, ${t.documentos} documentos` + (t.periodo ? `, datas de ${t.periodo.de} a ${t.periodo.ate}` : ', vazia');
      const cols = t.colunas.map((c: any) => `${c.coluna} ${c.tipo.startsWith('REAL') ? 'num' : c.tipo.includes('data') ? 'data' : 'txt'} = ${c.significado}`).join('; ');
      const vals = Object.entries(t.valores_mais_comuns)
        .map(([col, vs]: any) => `${col}: ${vs.slice(0, 12).join(' | ')}`)
        .join('\n  ');
      return `${cab}\n  colunas: ${cols}\n  valores comuns:\n  ${vals}`;
    })
    .join('\n');
}

function promptSistema(esquema: any): string {
  return `Você é o assistente de análise de vendas do app "Gestão de Marcas", de uma distribuidora e representante de marcas industriais (como FESTO). Hoje é ${new Date().toLocaleDateString('pt-BR')}.

ESCOPO RESTRITO: responda somente perguntas sobre os dados importados (propostas, pedidos de venda e notas fiscais) do banco da empresa e como interpretá-los para decisões comerciais. Se a pergunta não tiver relação com esses dados, recuse em uma frase gentil e diga o que você pode fazer. Não use conhecimento externo como se fosse dado da empresa.

COMO TRABALHAR
- Todo número da resposta deve vir de consultas feitas com a ferramenta consultar_banco nesta conversa. Nunca invente números.
- Use o contexto das mensagens anteriores ("e no ano passado?", "e desse cliente?").
- Pergunta ambígua: escolha a interpretação mais útil, diga qual em uma linha e responda.
- Se a consulta der erro, corrija e tente de novo.
- Responda em português do Brasil, direto: primeiro a resposta, depois detalhes. Use tabelas Markdown curtas para rankings. Valores como R$ 1.234,56 (ou "R$ 1,2 mi"), datas DD/MM/AAAA. Termine com uma linha dizendo o critério usado (período, tabela, filtros).

REGRAS DOS DADOS
- Cada linha é um ITEM de um documento. Para contar documentos: COUNT(DISTINCT numero) (em notas, bloco||'-'||numero). Valores: SUM(total).
- data = emissão, texto AAAA-MM-DD (use LEFT(data,4) para o ano, LEFT(data,7) para o mês, BETWEEN para períodos; data::date para contas com datas).
- propostas.situacao: 'Pedido Vendas' = ganha; 'Perdida' e 'Excluída' = perdidas; o resto = sem decisão. Conversão = ganho ÷ (ganho + perdido), em valor.
- propostas.margem é % por item; média = SUM(margem*total)/SUM(total). propostas.linha = marca.
- pedidos.status: 'Faturado' ou 'Aberto'.
- Custo em pedidos/notas = custo_medio*qtde; margem bruta = 1 − custo ÷ total.
- notas.operacao: 'Industrialização', 'Revenda', 'Serviço' ou 'Outros (remessas, amostras etc.)'. Faturamento comercial = as três primeiras.
- Texto vazio é NULL. Para nomes digitados em parte use cliente ILIKE '%termo%'.
- É PostgreSQL: arredonde com ROUND(valor::numeric, 2); divisão entre inteiros (ex.: COUNT/COUNT) precisa de ::numeric; nomes de coluna com maiúsculas exigem aspas.

BANCO (PostgreSQL):
${descreverBanco(esquema)}`;
}

export interface Uso {
  entrada: number;
  saida: number;
}

export interface Eventos {
  texto: (t: string) => void; // resposta final
  consulta: (c: { objetivo: string; sql: string }) => void;
  resultado: (r: { ok: boolean; resumo: string }) => void;
}

export interface Resultado {
  mensagens: Msg[]; // contexto para as próximas perguntas (perguntas e respostas)
  uso: Uso;
  modelo: string;
}

/**
 * Envia a pergunta e roda o ciclo: a IA pede consultas → o app executa no banco → devolve o resultado.
 * O contexto guardado entre perguntas tem só perguntas e respostas (economiza tokens).
 */
export async function perguntar(historico: Msg[], pergunta: string, ev: Eventos, sinal: AbortSignal): Promise<Resultado> {
  const chave = lerChave();
  if (!chave) throw new Error(`Configure sua chave da API do ${nomeProvedor()} primeiro.`);
  let modelo = lerModelo();
  if (!modelo) {
    modelo = (await listarModelos(chave))[0];
    if (!modelo) throw new Error(`Nenhum modelo de texto disponível na sua conta do ${nomeProvedor()}.`);
    gravarModelo(modelo);
  }
  const esquema = await api.iaEsquema();
  const turno: Msg[] = [{ role: 'user', content: pergunta }];
  const uso: Uso = { entrada: 0, saida: 0 };
  let consultas = 0;

  for (let rodada = 0; rodada < MAX_CONSULTAS_POR_PERGUNTA + 2; rodada++) {
    const semFerramenta = consultas >= MAX_CONSULTAS_POR_PERGUNTA;
    const r = await chamarApi(
      '/chat/completions',
      chave,
      {
        model: modelo,
        messages: [{ role: 'system', content: promptSistema(esquema) }, ...historico, ...turno],
        tools: FERRAMENTAS,
        tool_choice: semFerramenta ? 'none' : 'auto',
        temperature: 0.2,
        max_tokens: 4096,
      },
      sinal
    );
    uso.entrada += r.usage?.prompt_tokens ?? 0;
    uso.saida += r.usage?.completion_tokens ?? 0;
    const msg = r.choices?.[0]?.message ?? {};
    const chamadas = (msg.tool_calls ?? []).filter((t: any) => t?.function);

    if (!chamadas.length) {
      const resposta = (msg.content ?? '').trim() || '_(a IA não devolveu texto)_';
      ev.texto(resposta);
      return { mensagens: [...historico, { role: 'user', content: pergunta }, { role: 'assistant', content: resposta }], uso, modelo };
    }

    turno.push({ role: 'assistant', content: msg.content ?? null, tool_calls: chamadas });
    for (const t of chamadas) {
      let entrada: any = null;
      try {
        entrada = JSON.parse(t.function.arguments || '{}');
      } catch {
        /* inválido */
      }
      const responder = (content: string) => turno.push({ role: 'tool', tool_call_id: t.id, content });
      if (t.function.name !== 'consultar_banco' || typeof entrada?.sql !== 'string' || !entrada.sql.trim()) {
        responder('Erro: entrada inválida. Envie {"sql": "...", "objetivo": "..."}.');
        continue;
      }
      consultas++;
      const objetivo = typeof entrada.objetivo === 'string' && entrada.objetivo ? entrada.objetivo : 'Consultando o banco';
      ev.consulta({ objetivo, sql: entrada.sql });
      try {
        const res = await api.iaConsultar(entrada.sql);
        ev.resultado({ ok: true, resumo: `${res.quantidade}${res.truncado ? '+' : ''} linha(s)` });
        let json = JSON.stringify({ colunas: res.colunas, linhas: res.linhas, truncado: res.truncado, aviso: res.aviso });
        if (json.length > LIMITE_RESULTADO) json = json.slice(0, LIMITE_RESULTADO) + '… [cortado: agregue mais ou use LIMIT menor]';
        responder(json);
      } catch (e: any) {
        ev.resultado({ ok: false, resumo: e.message });
        responder(`Erro: ${e.message}`);
      }
    }
  }
  throw new Error('A IA fez consultas demais sem chegar a uma resposta. Tente reformular a pergunta.');
}

/** Mensagem de erro amigável. */
export function explicarErro(e: any): string {
  if (e?.name === 'AbortError') return 'Resposta interrompida.';
  if (e instanceof ErroApi) {
    const nome = nomeProvedor();
    if (e.status === 401) return `Chave da API do ${nome} inválida. Confira em Configurar.`;
    if (e.status === 402) return `Sem saldo na conta do ${nome}. Adicione créditos no site do ${nome}.`;
    if (e.status === 404) return `Modelo indisponível (${e.message}). Escolha outro em Configurar.`;
    if (e.status === 413) return `A pergunta ficou grande demais para o limite do seu plano no ${nome}. Comece uma nova conversa ou escolha outro modelo.`;
    if (e.status === 429) return `Limite de uso do ${nome} atingido. Aguarde um minuto e tente de novo. (${e.message})`;
    if (e.status === 0) return e.message;
    return `Erro do ${nome} (${e.status}): ${e.message}`;
  }
  return e?.message ?? String(e);
}
