// Arrastar para mudar a ordem de uma lista (tarefas ou subtarefas). Funciona com mouse e com o dedo:
// a pessoa segura a alça ⋮⋮ e solta no lugar desejado. Pelo teclado, setas ↑ e ↓ na alça.
import { useRef, useState } from 'react';
import type React from 'react';

interface Arrasto {
  de: number;
  para: number;
  dy: number;
}

export function useArrastar(aoMover: (de: number, para: number) => void) {
  // a função mais recente (o componente pode recriá-la a cada render)
  const mover = useRef(aoMover);
  mover.current = aoMover;
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const inicio = useRef<{ y: number; meios: number[] } | null>(null);

  const alca = (i: number, total: number) => ({
    className: 'todo-alca',
    role: 'button',
    tabIndex: 0,
    title: 'Arraste para mudar a ordem',
    'aria-label': 'Mudar a ordem (setas para cima e para baixo)',
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const li = e.currentTarget.closest('li');
      const irmaos = li?.parentElement ? [...li.parentElement.children].filter((x) => x.tagName === 'LI') : [];
      inicio.current = { y: e.clientY, meios: irmaos.map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }) };
      e.currentTarget.setPointerCapture(e.pointerId);
      setArrasto({ de: i, para: i, dy: 0 });
    },
    onPointerMove: (e: React.PointerEvent) => {
      const c = inicio.current;
      if (!c || !arrasto) return;
      const dy = e.clientY - c.y;
      const centro = c.meios[arrasto.de] + dy;
      // posição final = quantos dos outros itens ficam acima do centro do item arrastado
      const para = c.meios.filter((m, j) => j !== arrasto.de && m < centro).length;
      setArrasto({ ...arrasto, para, dy });
    },
    onPointerUp: () => {
      if (arrasto && arrasto.para !== arrasto.de) mover.current(arrasto.de, arrasto.para);
      inicio.current = null;
      setArrasto(null);
    },
    onPointerCancel: () => {
      inicio.current = null;
      setArrasto(null);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowUp' && i > 0) mover.current(i, i - 1);
      else if (e.key === 'ArrowDown' && i < total - 1) mover.current(i, i + 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    },
    children: '⋮⋮',
  });

  /** Classe e estilo do item i enquanto alguém arrasta. */
  const visual = (i: number): { className: string; style?: React.CSSProperties } => {
    if (!arrasto) return { className: '' };
    if (i === arrasto.de) return { className: 'arrastando', style: { transform: `translateY(${arrasto.dy}px)` } };
    if (arrasto.para !== arrasto.de && i === arrasto.para) return { className: arrasto.para < arrasto.de ? 'solta-acima' : 'solta-abaixo' };
    return { className: '' };
  };

  return { alca, visual };
}

/** Devolve a lista com o item da posição "de" levado para a posição "para". */
export function mover<T>(lista: T[], de: number, para: number): T[] {
  const r = [...lista];
  const [x] = r.splice(de, 1);
  r.splice(para, 0, x);
  return r;
}
