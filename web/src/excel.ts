// Gera um arquivo Excel (.xlsx) a partir de uma lista de insight, no próprio navegador.
// O ExcelJS só é baixado na primeira vez que alguém exporta.

export interface ColunaLista { nome: string; tipo: 'texto' | 'moeda' | 'pct' | 'pp' | 'data' | 'int' }
export interface ListaInsight { colunas: ColunaLista[]; linhas: any[][]; total?: number }

const FORMATOS: Record<string, string> = {
  moeda: '"R$" #,##0.00;[Red]-"R$" #,##0.00',
  pct: '0.0%',
  pp: '+0.0" p.p.";[Red]-0.0" p.p."',
  data: 'dd/mm/yyyy',
  int: '#,##0',
};

const nomeArquivo = (titulo: string) =>
  `${titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^[\d-]+|-$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'insight'}-${new Date().toISOString().slice(0, 10)}.xlsx`;

export async function baixarExcel(titulo: string, texto: string, lista: ListaInsight, contexto: string[] = [], rotulo = 'Insight') {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Gestão de Marcas';
  wb.created = new Date();

  const ws = wb.addWorksheet('Lista', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = lista.colunas.map((c) => ({ header: c.nome, key: c.nome, style: FORMATOS[c.tipo] ? { numFmt: FORMATOS[c.tipo] } : {} }));
  for (const l of lista.linhas) {
    ws.addRow(lista.colunas.map((c, i) => (c.tipo === 'data' && l[i] ? new Date(`${l[i]}T12:00:00Z`) : l[i] ?? null)));
  }
  const cab = ws.getRow(1);
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
  cab.alignment = { vertical: 'middle', wrapText: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: lista.colunas.length } };
  lista.colunas.forEach((c, i) => {
    const maior = Math.max(c.nome.length, ...lista.linhas.slice(0, 500).map((l) => String(l[i] ?? '').length));
    ws.getColumn(i + 1).width = c.tipo === 'texto' ? Math.min(Math.max(maior + 2, 10), 60) : Math.max(c.nome.length + 2, 14);
  });

  const info = wb.addWorksheet('Sobre');
  info.columns = [{ width: 18 }, { width: 100 }];
  const linhasInfo: [string, string][] = [
    [rotulo, titulo],
    ['Descrição', texto],
    ...contexto.map((c): [string, string] => ['Filtros', c]),
    ['Linhas', lista.total && lista.total > lista.linhas.length ? `${lista.linhas.length} (de ${lista.total}; a lista foi limitada)` : String(lista.linhas.length)],
    ['Gerado em', new Date().toLocaleString('pt-BR')],
  ];
  for (const l of linhasInfo) info.addRow(l).getCell(2).alignment = { wrapText: true, vertical: 'top' };
  info.getColumn(1).font = { bold: true };

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo(titulo);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
