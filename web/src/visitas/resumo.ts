// Resumo da visita com a mesma IA configurada no Assistente (DeepSeek ou Groq, chave do próprio usuário).
import { chamarApi, IdProvedor, lerChave, lerModelo, lerProvedor, PROVEDORES } from '../ia/assistente';

export interface ResumoVisita {
  empresa?: string;
  contato?: string;
  resumo?: string;
  assuntos?: string;
  proximos_passos?: string;
  oportunidades?: string;
}

/** Provedor com chave: o escolhido no Assistente; se ele não tiver chave, o outro. */
export function provedorComChave(): IdProvedor | null {
  const p = lerProvedor();
  if (lerChave(p)) return p;
  const outro = (Object.keys(PROVEDORES) as IdProvedor[]).find((x) => x !== p && lerChave(x));
  return outro ?? null;
}

export async function resumirVisita(transcricao: string, empresaInformada: string): Promise<ResumoVisita> {
  const p = provedorComChave();
  if (!p) throw new Error('Configure uma chave de IA no Assistente IA (botão ✦) para gerar o resumo.');
  const modelo = lerModelo(p) || PROVEDORES[p].preferidos[0];
  const sistema = `Você organiza anotações de visitas comerciais de uma distribuidora de produtos industriais (automação, pneumática, marcas como FESTO).
Recebe a transcrição de um áudio gravado pelo vendedor depois da visita e devolve SOMENTE um JSON com as chaves:
"empresa": nome da empresa visitada (se não for dito, repita a empresa informada; se nada, ""),
"contato": pessoas com quem falou e cargo, se ditos ("" se não),
"resumo": 3 a 6 frases objetivas sobre a visita,
"assuntos": tópicos tratados, separados por "; ",
"proximos_passos": ações combinadas com prazo e responsável quando ditos, separadas por "; " ("" se não houver),
"oportunidades": produtos, marcas, quantidades ou valores de negócio citados ("" se não houver).
Escreva em português do Brasil. Não invente nada que não esteja na transcrição.`;
  const r = await chamarApi(
    '/chat/completions',
    lerChave(p),
    {
      model: modelo,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sistema },
        { role: 'user', content: `Empresa informada: ${empresaInformada || '(não informada)'}\n\nTranscrição:\n${transcricao}` },
      ],
    },
    undefined,
    p
  );
  const texto: string = r?.choices?.[0]?.message?.content ?? '';
  try {
    const j = JSON.parse(texto.replace(/^```(json)?|```$/g, '').trim());
    const s = (v: any) => (Array.isArray(v) ? v.join('; ') : typeof v === 'string' ? v.trim() : '');
    return { empresa: s(j.empresa), contato: s(j.contato), resumo: s(j.resumo), assuntos: s(j.assuntos), proximos_passos: s(j.proximos_passos), oportunidades: s(j.oportunidades) };
  } catch {
    return { resumo: texto.trim() };
  }
}
