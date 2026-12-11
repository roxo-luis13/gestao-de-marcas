// Áudio da visita → texto.
// 1) Com chave do Groq (configurada no Assistente IA): grava o áudio e transcreve com o Whisper do Groq.
// 2) Sem chave: usa o ditado do próprio navegador, que vai escrevendo enquanto a pessoa fala.
// O áudio nunca é guardado: só o texto.
import { lerChave } from '../ia/assistente';

export const temChaveGroq = () => !!lerChave('groq');
const Reconhecimento: any = (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
export const temDitado = () => !!Reconhecimento;
export const podeGravar = () => !!(navigator.mediaDevices?.getUserMedia && (globalThis as any).MediaRecorder);

export type ModoVoz = 'groq' | 'ditado' | null;
export const modoVoz = (): ModoVoz => (temChaveGroq() && podeGravar() ? 'groq' : temDitado() ? 'ditado' : null);

export interface Gravacao {
  parar: () => Promise<string>; // devolve o texto (Groq) ou '' (ditado já entregou o texto aos poucos)
  cancelar: () => void;
}

/** Grava com o microfone e, ao parar, envia ao Whisper do Groq. */
export async function gravarGroq(): Promise<Gravacao> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const tipos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  const mimeType = tipos.find((t) => (MediaRecorder as any).isTypeSupported?.(t));
  const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
  const partes: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
  rec.start(1000);
  const soltar = () => stream.getTracks().forEach((t) => t.stop());
  return {
    cancelar: () => {
      rec.onstop = null;
      if (rec.state !== 'inactive') rec.stop();
      soltar();
    },
    parar: () =>
      new Promise<string>((ok, falha) => {
        rec.onstop = async () => {
          soltar();
          try {
            const tipo = rec.mimeType || mimeType || 'audio/webm';
            ok(await transcreverGroq(new Blob(partes, { type: tipo })));
          } catch (e) {
            falha(e);
          }
        };
        rec.stop();
      }),
  };
}

export async function transcreverGroq(audio: Blob): Promise<string> {
  if (audio.size > 24 * 1024 * 1024) throw new Error('Áudio grande demais para transcrever (limite de 25 MB, cerca de 1 hora). Grave em partes.');
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  const corpo = new FormData();
  corpo.append('file', audio, `visita.${ext}`);
  corpo.append('model', 'whisper-large-v3-turbo');
  corpo.append('language', 'pt');
  corpo.append('response_format', 'json');
  let r: Response;
  try {
    r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${lerChave('groq')}` }, body: corpo });
  } catch {
    throw new Error('Sem conexão com o Groq para transcrever. Verifique a internet.');
  }
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Groq não transcreveu: ${json?.error?.message ?? r.statusText}`);
  return (json?.text ?? '').trim();
}

/** Ditado do navegador: chama aoFalar com cada trecho já reconhecido. */
export function ditar(aoFalar: (trecho: string) => void, aoErro: (m: string) => void): Gravacao {
  const r = new Reconhecimento();
  r.lang = 'pt-BR';
  r.continuous = true;
  r.interimResults = false;
  let ativo = true;
  r.onresult = (e: any) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) aoFalar(e.results[i][0].transcript.trim());
  };
  r.onerror = (e: any) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    ativo = false;
    aoErro(e.error === 'not-allowed' ? 'O navegador não deixou usar o microfone. Libere o microfone para este site.' : `O ditado parou (${e.error}).`);
  };
  // alguns celulares param o ditado depois de um silêncio: volta a ouvir enquanto não clicar em Parar
  r.onend = () => {
    if (ativo) {
      try {
        r.start();
      } catch {}
    }
  };
  r.start();
  return {
    parar: async () => {
      ativo = false;
      r.stop();
      await new Promise((ok) => setTimeout(ok, 600)); // espera o último trecho
      return '';
    },
    cancelar: () => {
      ativo = false;
      r.abort();
    },
  };
}
