// Definição de cada base: como reconhecer o arquivo, quais colunas ler do Excel,
// como gravar no banco e quais filtros oferecer na tela.
//
// header: nome da coluna no Excel (comparado sem acento, sem espaço e sem maiúsculas)
// tipo:   texto | numero | data

const limpa = (s) => (s == null ? '' : String(s).replace(/\s+/g, ' ').trim());

/** "LINHA FESTO" / "LINHAS PIAB" → "FESTO" / "PIAB" */
export const semPrefixoLinha = (s) => (s == null ? s : String(s).replace(/^\s*LINHAS?\s+/i, '').trim() || null);

/**
 * Operação da nota fiscal a partir do CFOP (os 3 últimos dígitos dizem a natureza;
 * o primeiro só indica dentro/fora do estado).
 */
export function operacaoCfop(cfop) {
  const c = String(cfop ?? '').replace(/\D/g, '');
  if (c.length !== 4) return null;
  const n = c.slice(1);
  if (['101', '103', '105', '109', '111', '113', '116', '118', '122', '123', '124', '125', '401', '402'].includes(n)) return 'Industrialização';
  if (['102', '104', '106', '108', '110', '112', '114', '115', '117', '119', '120', '403', '404', '405'].includes(n)) return 'Revenda';
  if (['933'].includes(n)) return 'Serviço';
  return 'Outros (remessas, amostras etc.)';
}

export const TIPOS = {
  propostas: {
    tabela: 'propostas',
    titulo: 'Propostas',
    prefixo: /^\s*geral[\s._-]*prop/i, // geral.prop…, geral prop…, geral_prop…
    // Uma proposta (NUMERO, ex.: 121060298/1) pode aparecer em mais de um arquivo:
    // o arquivo importado por último substitui as linhas daquela proposta.
    chaveDocumento: ['numero'],
    colunas: [
      { col: 'numero', header: 'NUMERO', tipo: 'texto', rotulo: 'Proposta' },
      { col: 'data', header: 'DATAEM', tipo: 'data', rotulo: 'Emissão' },
      { col: 'data_conclusao', header: 'DATACO', tipo: 'data', rotulo: 'Conclusão' },
      { col: 'cliente', header: 'EMPRESA', tipo: 'texto', rotulo: 'Cliente' },
      { col: 'situacao', header: 'POSSIVEL', tipo: 'texto', rotulo: 'Situação' },
      { col: 'linha', header: 'GRUPO', tipo: 'texto', rotulo: 'Marca' },
      { col: 'nome_linha', header: 'NOME', tipo: 'texto', rotulo: 'Marca / ICMS' },
      { col: 'caracteristica', header: 'CARACTE', tipo: 'texto', rotulo: 'Característica' },
      { col: 'vendedor', header: 'VENDEDOR', tipo: 'texto', rotulo: 'Vendedor' },
      { col: 'vendedor_aux', header: 'VENDAUX', tipo: 'texto', rotulo: 'Vendedor aux.' },
      { col: 'item', header: 'ITEM', tipo: 'numero', rotulo: 'Item' },
      { col: 'produto', header: 'PRODUTO', tipo: 'texto', rotulo: 'Produto' },
      { col: 'unidade', header: 'UNIDADE', tipo: 'texto', rotulo: 'Un.' },
      { col: 'qtde', header: 'QTDE', tipo: 'numero', rotulo: 'Qtde' },
      { col: 'unitario', header: 'UNITARIO', tipo: 'numero', rotulo: 'Unitário' },
      { col: 'total', header: 'TOTAL', tipo: 'numero', rotulo: 'Total' },
      { col: 'margem', header: 'MARGEM', tipo: 'numero', rotulo: 'Margem %' },
      { col: 'custo_liq', header: 'CUSTOLIQ', tipo: 'numero', rotulo: 'Custo líq.' },
      { col: 'venda_liq', header: 'VENDALIQ', tipo: 'numero', rotulo: 'Venda líq.' },
      { col: 'icms_fa', header: 'ICMSFA', tipo: 'numero', rotulo: 'ICMS FA' },
      { col: 'icms', header: 'ICMS', tipo: 'numero', rotulo: 'ICMS' },
      { col: 'ipi', header: 'IPI', tipo: 'numero', rotulo: 'IPI' },
      { col: 'motivo', header: 'MOTIVO', tipo: 'texto', rotulo: 'Motivo' },
      { col: 'obs_motivo', header: 'OBSMOTIVO', tipo: 'texto', rotulo: 'Obs. motivo' },
      { col: 'pcm', header: 'PCM', tipo: 'texto', rotulo: 'PCM' },
    ],
    transformar: (r) => {
      r.linha = semPrefixoLinha(r.linha);
      r.nome_linha = semPrefixoLinha(r.nome_linha);
    },
    derivadas: [
      // Código do cliente no fornecedor que vem no fim do nome (ex.: "SABO WS22108743")
      {
        col: 'cod_cliente_fornecedor',
        rotulo: 'Cód. cliente no fornecedor',
        calc: (r) => {
          const m = limpa(r.cliente).match(/\b([A-Z]{2}\d{6,}|\d{8})$/);
          return m ? m[1] : null;
        },
      },
    ],
    filtros: [
      { campo: 'situacao', rotulo: 'Situação' },
      { campo: 'linha', rotulo: 'Marca' },
      { campo: 'vendedor', rotulo: 'Vendedor' },
      { campo: 'vendedor_aux', rotulo: 'Vendedor aux.' },
      { campo: 'caracteristica', rotulo: 'Característica' },
      { campo: 'cliente', rotulo: 'Cliente' },
      { campo: 'motivo', rotulo: 'Motivo' },
    ],
    busca: ['numero', 'cliente', 'produto', 'pcm', 'obs_motivo'],
    tabelaColunas: ['data', 'numero', 'cliente', 'situacao', 'linha', 'vendedor', 'produto', 'qtde', 'total', 'margem', 'motivo'],
  },

  pedidos: {
    tabela: 'pedidos',
    titulo: 'Pedidos de Venda',
    prefixo: /^\s*geral[\s._-]*pv/i, // geral.pv…, geral pv…, geral_pv…
    chaveDocumento: ['numero'],
    colunas: [
      { col: 'numero', header: 'NUMERO', tipo: 'texto', rotulo: 'Pedido' },
      { col: 'data', header: 'Data Emissão', tipo: 'data', rotulo: 'Emissão' },
      { col: 'status', header: 'STATUS', tipo: 'texto', rotulo: 'Status' },
      { col: 'caracteristica', header: 'Caracteristica', tipo: 'texto', rotulo: 'Característica' },
      { col: 'modalidade', header: 'Modalidade Prop.', tipo: 'texto', rotulo: 'Modalidade' },
      { col: 'vendedor', header: 'Vendedor Externo', tipo: 'texto', rotulo: 'Vendedor' },
      { col: 'cnpj', header: 'Cliente CNPJ', tipo: 'texto', rotulo: 'CNPJ' },
      { col: 'cliente', header: 'Cliente Razão Social', tipo: 'texto', rotulo: 'Cliente' },
      { col: 'cod_cliente', header: 'CODIGO', tipo: 'texto', rotulo: 'Cód. cliente' },
      { col: 'cidade', header: 'CIDADE', tipo: 'texto', rotulo: 'Cidade' },
      { col: 'uf', header: 'UF', tipo: 'texto', rotulo: 'UF' },
      { col: 'fornecedor', header: 'Fornecedor Razão Social', tipo: 'texto', rotulo: 'Fornecedor' },
      { col: 'produto', header: 'Produto', tipo: 'texto', rotulo: 'Produto' },
      { col: 'cod_equivalencia', header: 'Código Equivalência', tipo: 'texto', rotulo: 'Cód. equivalência' },
      { col: 'descricao', header: 'Descrição do Produto', tipo: 'texto', rotulo: 'Descrição' },
      { col: 'qtde', header: 'QTDE', tipo: 'numero', rotulo: 'Qtde' },
      { col: 'custo_medio', header: 'Custo Médio', tipo: 'numero', rotulo: 'Custo médio' },
      { col: 'unitario', header: 'Valor Unitário (R$)', tipo: 'numero', rotulo: 'Unitário' },
      { col: 'total', header: 'Valor Total (R$)', tipo: 'numero', rotulo: 'Total' },
    ],
    transformar: (r) => {
      const s = limpa(r.status).toUpperCase();
      r.status = s === 'F' ? 'Faturado' : s === 'A' ? 'Aberto' : r.status;
    },
    derivadas: [],
    filtros: [
      { campo: 'status', rotulo: 'Status' },
      { campo: 'fornecedor', rotulo: 'Fornecedor' },
      { campo: 'vendedor', rotulo: 'Vendedor' },
      { campo: 'caracteristica', rotulo: 'Característica' },
      { campo: 'modalidade', rotulo: 'Modalidade' },
      { campo: 'cliente', rotulo: 'Cliente' },
      { campo: 'uf', rotulo: 'UF' },
      { campo: 'cidade', rotulo: 'Cidade' },
    ],
    busca: ['numero', 'cliente', 'cnpj', 'produto', 'descricao'],
    tabelaColunas: ['data', 'numero', 'status', 'cliente', 'cidade', 'fornecedor', 'vendedor', 'descricao', 'qtde', 'unitario', 'total'],
  },

  notas: {
    tabela: 'notas',
    titulo: 'Notas Fiscais',
    prefixo: /^\s*geral[\s._-]*nf/i, // geral.nf…, geral nf…, geral_nf…
    chaveDocumento: ['bloco', 'numero'],
    colunas: [
      { col: 'numero', header: 'NF-e', tipo: 'texto', rotulo: 'NF' },
      { col: 'data', header: 'Data Emissão', tipo: 'data', rotulo: 'Emissão' },
      { col: 'status', header: 'STATUS', tipo: 'texto', rotulo: 'Status' },
      { col: 'bloco', header: 'BLOCO', tipo: 'texto', rotulo: 'Bloco' },
      { col: 'tipo_fat', header: 'TIPO_FAT', tipo: 'texto', rotulo: 'Tipo fat.' },
      { col: 'tipo_nota', header: 'TIPO_NOTA', tipo: 'texto', rotulo: 'Tipo nota' },
      { col: 'cfop', header: 'CFOP', tipo: 'texto', rotulo: 'CFOP' },
      { col: 'cnpj', header: 'Cliente CNPJ', tipo: 'texto', rotulo: 'CNPJ' },
      { col: 'cliente', header: 'Cliente Razão Social', tipo: 'texto', rotulo: 'Cliente' },
      { col: 'cod_cliente', header: 'CODIGO', tipo: 'texto', rotulo: 'Cód. cliente' },
      { col: 'cod_cliente_fornecedor', header: 'COD CLIENTE NO FORNECEDOR', tipo: 'texto', rotulo: 'Cód. cliente no fornecedor' },
      { col: 'cidade', header: 'CIDADE', tipo: 'texto', rotulo: 'Cidade' },
      { col: 'uf', header: 'UF', tipo: 'texto', rotulo: 'UF' },
      { col: 'fornecedor', header: 'Fornecedor Razão Social', tipo: 'texto', rotulo: 'Fornecedor' },
      { col: 'produto', header: 'PRODUTO', tipo: 'texto', rotulo: 'Produto' },
      { col: 'cod_equivalencia', header: 'Código Equivalência', tipo: 'texto', rotulo: 'Cód. equivalência' },
      { col: 'descricao', header: 'DESCRICAO', tipo: 'texto', rotulo: 'Descrição' },
      { col: 'unidade', header: 'Unidade Medida', tipo: 'texto', rotulo: 'Un.' },
      { col: 'qtde', header: 'QTDE', tipo: 'numero', rotulo: 'Qtde' },
      { col: 'unitario', header: 'Valor Unitário (R$)', tipo: 'numero', rotulo: 'Unitário' },
      { col: 'total', header: 'Valor Total (R$)', tipo: 'numero', rotulo: 'Total' },
      { col: 'frete', header: 'FRETE', tipo: 'numero', rotulo: 'Frete' },
      { col: 'vendedor', header: 'VENDEDOR', tipo: 'texto', rotulo: 'Vendedor' },
      { col: 'custo_medio', header: 'Custo Medio', tipo: 'numero', rotulo: 'Custo médio' },
    ],
    derivadas: [{ col: 'operacao', rotulo: 'Operação', calc: (r) => operacaoCfop(r.cfop) }],
    filtros: [
      { campo: 'operacao', rotulo: 'Operação' },
      { campo: 'fornecedor', rotulo: 'Fornecedor' },
      { campo: 'vendedor', rotulo: 'Vendedor' },
      { campo: 'cliente', rotulo: 'Cliente' },
      { campo: 'uf', rotulo: 'UF' },
      { campo: 'cidade', rotulo: 'Cidade' },
      { campo: 'cfop', rotulo: 'CFOP' },
      { campo: 'bloco', rotulo: 'Bloco' },
      { campo: 'status', rotulo: 'Status' },
    ],
    busca: ['numero', 'cliente', 'cnpj', 'produto', 'descricao'],
    tabelaColunas: ['data', 'numero', 'operacao', 'cliente', 'cidade', 'uf', 'fornecedor', 'vendedor', 'descricao', 'qtde', 'unitario', 'total'],
  },
};

export function tipoDoArquivo(nome) {
  for (const [id, t] of Object.entries(TIPOS)) if (t.prefixo.test(nome)) return id;
  return null;
}

export function todasColunas(tipo) {
  const t = TIPOS[tipo];
  return [...t.colunas, ...t.derivadas.map((d) => ({ col: d.col, tipo: 'texto', rotulo: d.rotulo }))];
}

export function rotuloColuna(tipo, col) {
  return todasColunas(tipo).find((c) => c.col === col)?.rotulo ?? col;
}

export { limpa };
