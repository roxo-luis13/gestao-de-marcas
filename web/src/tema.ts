// Tema claro/escuro. Sem escolha salva, segue o tema do aparelho (Windows, celular).
export type Tema = 'claro' | 'escuro';
const CHAVE = 'gm.tema';

export function temaSalvo(): Tema | null {
  const t = localStorage.getItem(CHAVE);
  return t === 'claro' || t === 'escuro' ? t : null;
}

export function temaDoAparelho(): Tema {
  return matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro';
}

export function aplicarTema(t: Tema) {
  document.documentElement.dataset.tema = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'claro' ? '#eef0f4' : '#0d0f13');
}

export function escolherTema(t: Tema) {
  localStorage.setItem(CHAVE, t);
  aplicarTema(t);
}

/** Chamado antes de desenhar a tela (evita piscar no tema errado). */
export function iniciarTema() {
  aplicarTema(temaSalvo() ?? temaDoAparelho());
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (!temaSalvo()) aplicarTema(temaDoAparelho());
  });
}
