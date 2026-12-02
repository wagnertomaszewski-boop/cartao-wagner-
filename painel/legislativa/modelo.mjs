export const tipos = ['Pedido de Providência', 'Pedido de Informação', 'Ofício'];

export const amostra = Object.freeze({
  id: 'DEMO-001',
  assunto: 'Manutenção da iluminação pública',
  localidade: 'Vila Exemplo',
  descricao: 'Foi relatado que a luminária da praça está apagada à noite.'
});

export function sugestaoLocal(tipo) {
  const { assunto, localidade, descricao } = amostra;
  const pedido = {
    'Pedido de Providência': 'Solicito ao Poder Executivo Municipal que verifique a luminária e avalie as providências necessárias para restabelecer a iluminação.',
    'Pedido de Informação': 'Solicito ao Poder Executivo Municipal que informe se houve vistoria, quais serviços já foram executados, se houver, e qual o cronograma previsto de atendimento.',
    'Ofício': 'Encaminho o relato para avaliação e solicito retorno sobre eventuais medidas e a previsão de atendimento.'
  }[tipo];
  return ['Prezado(a) Senhor(a),', assunto + ' — ' + localidade + '.', descricao, pedido, 'Atenciosamente,', 'Wagner Tomaszewski\nVereador'].join('\n\n');
}

export const estados = ['Rascunho', 'Revisado', 'Enviado à assessoria', 'Aguardando PDF definitivo', 'Aguardando assinatura', 'Assinado', 'Arquivado'];

export function palavras(texto) {
  return texto.normalize('NFKC').match(/[\p{L}\p{N}]+|[^\s]/gu) ?? [];
}

// Agrupa alterações consecutivas. A comparação ignora apenas espaços e quebras de linha.
export function comparar(minuta, pdf) {
  const a = palavras(minuta), b = palavras(pdf);
  if (a.length > 2500 || b.length > 2500) throw new Error('Texto extenso demais para comparação automática.');
  const lcs = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? 1 + lcs[i + 1][j + 1] : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const mudancas = [];
  let i = 0, j = 0, bloco = null;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
      bloco = null;
      continue;
    }
    if (!bloco) {
      bloco = { removido: [], adicionado: [] };
      mudancas.push(bloco);
    }
    if (i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])) bloco.removido.push(a[i++]);
    else bloco.adicionado.push(b[j++]);
  }
  return mudancas.map(({ removido, adicionado }) => ({ removido: removido.join(' '), adicionado: adicionado.join(' ') }));
}
