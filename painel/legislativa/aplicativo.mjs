const $ = id => document.getElementById(id);
let selecaoPdf, wordPreparado;
const androidNativo = navigator.userAgent.endsWith(' MandatoLegislativaAndroid/1');
let amostra, documentos = [], atual, ia = false, ocupado = false;
const proximos = { Revisado: 'Enviado à assessoria', Revisada: 'Enviado à assessoria', 'Enviado à assessoria': 'Aguardando PDF definitivo', 'Conferência concluída': 'Aguardando assinatura' };
const data = valor => new Date(valor).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const dia = valor => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(valor));
const url = acao => '/api/documentos/' + atual.id + '/' + acao;

async function api(rota, dados, cabecalhos = {}) {
  const arquivo = dados instanceof Blob;
  const opcoes = dados === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': arquivo ? 'application/pdf' : 'application/json', ...cabecalhos },
    body: arquivo ? dados : JSON.stringify(dados)
  };
  const resposta = await fetch(rota, { ...opcoes, redirect: 'error' });
  const resultado = await resposta.json();
  if (!resposta.ok) {
    const erro = new Error(resultado.erro);
    erro.status = resposta.status;
    throw erro;
  }
  return resultado;
}

function acao(fn) {
  return async evento => {
    evento?.preventDefault();
    if (ocupado) return;
    ocupado = true;
    $('mensagem').textContent = '';
    try { await fn(); }
    catch (e) {
      $('mensagem').textContent = e.message;
      if (e.status === 401 && amostra) {
        $('area').hidden = true;
        $('login').hidden = false;
      }
    } finally { ocupado = false; }
  };
}

function listar() {
  const busca = $('busca').value.trim().toLocaleLowerCase('pt-BR');
  const tipo = $('filtroTipo').value, dataFiltro = $('filtroData').value;
  $('documentos').replaceChildren();
  const itens = documentos.filter(doc => (!tipo || doc.tipo === tipo) && (!dataFiltro || dia(doc.criado) === dataFiltro) &&
    [doc.assunto, doc.solicitacao, doc.numero].some(x => x.toLocaleLowerCase('pt-BR').includes(busca)));
  for (const doc of itens.toReversed()) {
    const linha = document.createElement('li');
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.textContent = doc.tipo + ' · ' + doc.estado;
    botao.onclick = acao(() => { abrir(doc); $('edicao').scrollIntoView(); });
    linha.append(botao, document.createTextNode(' ' + doc.assunto + ' · ' + doc.solicitacao + (doc.numero ? ' · ' + doc.numero : '')));
    $('documentos').append(linha);
  }
  if (!itens.length) {
    const linha = document.createElement('li');
    linha.textContent = 'Nenhum documento encontrado.';
    $('documentos').append(linha);
  }
}

function previa() {
  $('previa').textContent = $('minuta').value;
}

function abrir(doc) {
  atual = doc;
  const editavel = ['Rascunho', 'Minuta gerada', 'Em revisão', 'Revisado', 'Revisada'].includes(doc.estado);
  $('edicao').hidden = false;
  $('titulo').textContent = doc.tipo;
  $('estado').textContent = doc.estado + ' · ' + doc.solicitacao;
  $('origemMinuta').hidden = !doc.revisoes[0]?.origem;
  $('origemMinuta').textContent = doc.revisoes[0]?.origem === 'ia'
    ? 'Minuta inicial gerada por IA local.' : 'Minuta inicial baseada em modelo textual, sem IA.';
  $('previaTipo').textContent = doc.tipo.toLocaleUpperCase('pt-BR');
  $('editor').hidden = !editavel;
  $('minuta').value = doc.revisoes.at(-1)?.texto ?? '';
  $('ajustes').value = '';
  $('ajustesCampo').hidden = $('melhorar').hidden = !ia;
  $('li').checked = false;
  $('revisar').disabled = true;
  previa();
  $('listaVersoes').replaceChildren();
  doc.revisoes.forEach((versao, i) => {
    const bloco = document.createElement('details'), resumo = document.createElement('summary'), texto = document.createElement('p');
    resumo.textContent = 'Versão ' + (i + 1) + ' · ' + data(versao.data) + (doc.aprovada === i + 1 ? ' · revisada' : '');
    texto.className = 'papel';
    texto.textContent = versao.texto;
    bloco.append(resumo, texto);
    $('listaVersoes').append(bloco);
  });
  $('versoes').hidden = !doc.revisoes.length;
  wordPreparado = null;
  $('compartilharWord').hidden = true;
  $('docx').hidden = !doc.aprovada || androidNativo;
  $('prepararWord').hidden = !doc.aprovada || androidNativo || !navigator.canShare;
  $('ajudaWord').hidden = !doc.aprovada || !androidNativo;
  $('arquivoAssinado').value = '';
  $('vinculoAssinado').hidden = doc.estado !== 'Aguardando assinatura';
  $('baixarAssinado').hidden = !doc.assinado;
  $('baixarAssinado').href = url('assinado');
  $('docx').href = url('docx');
  $('proximo').hidden = !proximos[doc.estado];
  $('proximo').textContent = ({
    'Enviado à assessoria': 'Registrar envio à assessoria',
    'Aguardando PDF definitivo': 'Marcar como aguardando PDF',
    'Aguardando assinatura': 'Marcar como aguardando assinatura'
  })[proximos[doc.estado]] ?? '';
  $('arquivar').hidden = doc.estado === 'Arquivado';
  $('arquivo').value = '';
  limparPreviaImportacao();
  $('importacao').hidden = doc.estado !== 'Aguardando PDF definitivo';
  $('conferencia').hidden = !doc.pdf;
  $('auditoria').open = false;
  $('eventos').replaceChildren();
  if (doc.pdf) mostrarPdf(doc);
}

function mostrarPdf(doc) {
  $('pdf').href = url('pdf');
  $('assinarAndroid').hidden = !doc.pdf.confirmado || doc.estado !== 'Aguardando assinatura' ||
    !androidNativo;
  $('assinarAndroid').href = url('pdf-para-assinar');
  $('paginacao').textContent = doc.pdf.paginas + ' página(s)';
  $('paginas').replaceChildren();
  for (let i = 1; i <= doc.pdf.paginas; i++) {
    const imagem = document.createElement('img');
    imagem.src = url('pagina/' + i);
    imagem.alt = 'Página ' + i + ' do PDF definitivo';
    imagem.loading = 'lazy';
    $('paginas').append(imagem);
  }
  mostrarDiferencas($('diferencas'), doc.pdf.comparacao);
  $('confirmacao').hidden = doc.pdf.confirmado || !['PDF recebido', 'Aguardando assinatura'].includes(doc.estado);
  $('conferi').checked = false;
  $('confirmar').disabled = true;
  $('numero').value = doc.numero || doc.pdf.numeroSugerido || '';
  $('assinatura').textContent = doc.pdf.confirmado ?
    (doc.assinado ? 'Cópia vinculada. Integridade criptográfica verificada.' : 'Conferência registrada.') : 'Registre a conferência antes da etapa de assinatura.';
}

function mostrarDiferencas(destino, comparacao) {
  destino.replaceChildren();
  if (!comparacao?.length) {
    destino.textContent = comparacao ? 'Nenhuma diferença textual encontrada.' :
      'Comparação automática indisponível. Confira manualmente todo o PDF, inclusive se for digitalizado.';
  }
  for (const diff of comparacao ?? []) {
    const bloco = document.createElement('p');
    for (const [tag, valor, prefixo] of [['del', diff.removido, 'Só na minuta'], ['ins', diff.adicionado, 'Só no PDF']]) {
      if (!valor) continue;
      const elemento = document.createElement(tag);
      elemento.textContent = prefixo + ' · ' + valor;
      bloco.append(elemento);
    }
    destino.append(bloco);
  }
}

function atualizar(doc) {
  const i = documentos.findIndex(existente => existente.id === doc.id);
  if (i < 0) documentos.push(doc);
  else documentos[i] = doc;
  abrir(doc);
  listar();
}

async function carregar() {
  ({ amostra, ia, documentos } = await api('/api/documentos'));
  $('login').hidden = true;
  $('area').hidden = false;
  $('assunto').textContent = amostra.assunto;
  $('descricao').textContent = amostra.descricao;
  $('origem').textContent = amostra.id + ' · ' + amostra.localidade;
  $('modo').textContent = ia ? 'Geração com modelo local. Revise e confira os fatos.' :
    'IA indisponível nesta homologação. O modelo textual não interpreta instruções livres.';
  listar();
  if (location.pathname === '/painel/solicitacoes/DEMO-001/legislativa') {
    $('solicitacao').open = true;
    $('criacao').hidden = false;
  }
}

$('login').onsubmit = acao(async () => {
  await api('/api/entrar', { senha: $('senha').value });
  $('senha').value = '';
  await carregar();
});
$('abrir').onclick = () => {
  history.replaceState(null, '', '/painel/solicitacoes/' + encodeURIComponent(amostra.id) + '/legislativa');
  $('criacao').hidden = false;
  $('tipo').focus();
};
async function gerarMinuta(modo) {
  const dados = { solicitacao: amostra.id, tipo: $('tipo').value, modo };
  if (modo === 'ia') dados.instrucoes = $('instrucoes').value;
  const { minuta, origem } = await api('/api/minuta', dados);
  atualizar(await api('/api/documentos', { solicitacao: amostra.id, tipo: dados.tipo, minuta, origem }));
  $('criacao').hidden = true;
  $('minuta').focus();
}
$('gerar').onclick = acao(() => gerarMinuta('ia'));
$('modeloTextual').onclick = acao(() => gerarMinuta('modelo-textual'));
$('melhorar').onclick = acao(async () => {
  if (!$('ajustes').value.trim()) throw Error('Descreva a melhoria desejada.');
  const anterior = $('minuta').value;
  const { minuta } = await api('/api/minuta', { solicitacao: atual.solicitacao, tipo: atual.tipo, instrucoes: $('ajustes').value, anterior });
  if ($('minuta').value !== anterior) throw Error('A minuta foi editada durante a geração. Suas alterações foram mantidas.');
  if (anterior !== atual.revisoes.at(-1)?.texto) await alterar('versao', { texto: anterior, revisado: false });
  $('minuta').value = minuta;
  $('minuta').dispatchEvent(new Event('input'));
});
$('minuta').oninput = () => {
  $('li').checked = false;
  $('revisar').disabled = true;
  wordPreparado = null;
  for (const id of ['docx', 'prepararWord', 'compartilharWord', 'ajudaWord', 'proximo']) $(id).hidden = true;
  previa();
};
$('li').onchange = () => { $('revisar').disabled = !$('li').checked; };
$('conferi').onchange = () => { $('confirmar').disabled = !$('conferi').checked; };
const alterar = async (operacao, dados) => atualizar(await api(url(operacao), { revisao: atual.revisao, ...dados }));
$('salvar').onclick = acao(() => alterar('versao', { texto: $('minuta').value, revisado: false }));
$('revisar').onclick = acao(() => alterar('versao', { texto: $('minuta').value, revisado: $('li').checked }));
$('proximo').onclick = acao(() => alterar('estado', { estado: proximos[atual.estado] }));
$('arquivar').onclick = acao(async () => {
  if (confirm('Arquivar este documento?')) await alterar('estado', { estado: 'Arquivado' });
});
$('prepararWord').onclick = acao(async () => {
  const resposta = await fetch(url('docx'), { redirect: 'error' });
  if (!resposta.ok) throw Error('Não foi possível abrir o Word revisado.');
  const blob = await resposta.blob();
  const arquivo = new File([blob], 'minuta-legislativa.docx', { type: blob.type });
  if (!navigator.canShare({ files: [arquivo] })) {
    throw Error('Baixe o Word e compartilhe pelo gerenciador de arquivos.');
  }
  wordPreparado = arquivo;
  $('compartilharWord').hidden = false;
  $('compartilharWord').focus();
});
$('compartilharWord').onclick = acao(async () => {
  if (!wordPreparado) return;
  try { await navigator.share({ files: [wordPreparado] }); }
  catch (e) { if (e.name !== 'AbortError') throw e; }
});
$('vincularAssinado').onclick = acao(async () => {
  const arquivo = $('arquivoAssinado').files[0];
  if (!arquivo || !/\.pdf$/i.test(arquivo.name)) throw Error('Selecione o PDF assinado salvo no aparelho.');
  atualizar(await api(url('assinado'), arquivo));
});
$('importar').onclick = acao(async () => {
  const arquivo = $('arquivo').files[0];
  if (!arquivo) throw Error('Selecione o PDF recebido.');
  if (arquivo.size > 5 * 1024 * 1024) throw Error('O limite do PDF é 5 MB.');
  const previa = await api(url('previa-pdf'), arquivo);
  if ($('arquivo').files[0] !== arquivo) return;
  selecaoPdf = { arquivo, id: atual.id, revisao: atual.revisao, token: previa.token };
  $('resultadoImportacao').textContent = previa.paginas + ' página(s)' +
    (previa.numeroSugerido ? ' · Número sugerido: ' + previa.numeroSugerido : '');
  mostrarDiferencas($('diferencasImportacao'), previa.comparacao);
  $('previaImportacao').hidden = false;
});

function limparPreviaImportacao() {
  selecaoPdf = null;
  $('previaImportacao').hidden = true;
  $('resultadoImportacao').textContent = '';
  $('diferencasImportacao').replaceChildren();
}
$('arquivo').onchange = limparPreviaImportacao;
$('cancelarImportacao').onclick = () => {
  $('arquivo').value = '';
  limparPreviaImportacao();
};
$('confirmarImportacao').onclick = acao(async () => {
  const previa = selecaoPdf;
  if (!previa || previa.id !== atual.id || previa.revisao !== atual.revisao) throw Error('Compare novamente o PDF.');
  atualizar(await api(url('pdf'), previa.arquivo, { 'X-Intecapp-PDF': previa.token }));
});
$('confirmar').onclick = acao(() => alterar('confirmar', { confirmado: $('conferi').checked, numero: $('numero').value }));
$('auditoria').ontoggle = async () => {
  if (!$('auditoria').open) return;
  const id = atual.id;
  try {
    const eventos = await api(url('auditoria'));
    if (atual.id !== id) return;
    $('eventos').replaceChildren(...eventos.map(evento => {
      const linha = document.createElement('li');
      linha.textContent = data(evento.data) + ' · ' + evento.acao.replaceAll('_', ' ') + ' · ' + evento.ator;
      return linha;
    }));
  } catch (e) { $('mensagem').textContent = e.message; }
};
for (const id of ['busca', 'filtroTipo', 'filtroData']) $(id).addEventListener('input', listar);
carregar().catch(e => { if (e.status !== 401) $('mensagem').textContent = e.message; });
