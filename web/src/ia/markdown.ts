// Converte a resposta da IA (Markdown) em HTML seguro: sem HTML embutido, sem links nem imagens externas.
import { Marked } from 'marked';

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const md = new Marked({ gfm: true, breaks: true, async: false });
md.use({
  renderer: {
    html(token) {
      return escapar(token.text);
    },
    link(token) {
      return this.parser.parseInline(token.tokens);
    },
    image(token) {
      return escapar(token.text || '');
    },
  },
});

export const markdownParaHtml = (texto: string) => md.parse(texto) as string;
