const $ = id => document.getElementById(id);
let amostra, documentos = [], atual, ia = false, ocupado = false;
const proximos = { Revisado: 'Enviado à assessoria', 'Enviado à assessoria': 'Aguardando PDF definitivo' };
const data = valor => new Date(valor).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const dia = valor => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(valor));
const url = acao => '/api/documentos/' + atual.id + '/' + acao;

async function api(rota, dados) {
  const arquivo = dados instanceof Blob;
  const opcoes = dados === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': arquivo ? 'application/pdf' : 'application/json' },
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
  const editavel = ['Rascunho', 'Revisado'].includes(doc.estado);
  $('edicao').hidden = false;
  $('titulo').textContent = doc.tipo;
  $('estado').textContent = doc.estado + ' · ' + doc.solicitacao;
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
  $('docx').hidden = !doc.aprovada;
  $('docx').href = url('docx');
  $('proximo').hidden = !proximos[doc.estado];
  $('proximo').textContent = proximos[doc.estado] === 'Enviado à assessoria' ? 'Registrar envio à assessoria' : 'Marcar como aguardando PDF';
  $('arquivar').hidden = doc.estado === 'Arquivado';
  $('arquivo').value = '';
  $('importacao').hidden = doc.estado !== 'Aguardando PDF definitivo';
  $('conferencia').hidden = !doc.pdf;
  $('auditoria').open = false;
  $('eventos').replaceChildren();
  if (doc.pdf) mostrarPdf(doc);
}

function mostrarPdf(doc) {
  $('pdf').href = url('pdf');
  $('paginacao').textContent = doc.pdf.paginas + ' página(s)';
  $('paginas').replaceChildren();
  for (let i = 1; i <= doc.pdf.paginas; i++) {
    const imagem = document.createElement('img');
    imagem.src = url('pagina/' + i);
    imagem.alt = 'Página ' + i + ' do PDF definitivo';
    imagem.loading = 'lazy';
    $('paginas').append(imagem);
  }
  $('diferencas').replaceChildren();
  if (!doc.pdf.comparacao?.length) {
    $('diferencas').textContent = doc.pdf.comparacao ? 'Nenhuma diferença textual encontrada.' :
      'Comparação automática indisponível. Confira manualmente todo o PDF, inclusive se for digitalizado.';
  }
  for (const diff of doc.pdf.comparacao ?? []) {
    const bloco = document.createElement('p');
    for (const [tag, valor, prefixo] of [['del', diff.removido, 'Só na minuta'], ['ins', diff.adicionado, 'Só no PDF']]) {
      if (!valor) continue;
      const elemento = document.createElement(tag);
      elemento.textContent = prefixo + ' · ' + valor;
      bloco.append(elemento);
    }
    $('diferencas').append(bloco);
  }
  $('confirmacao').hidden = doc.pdf.confirmado || doc.estado !== 'Aguardando assinatura';
  $('conferi').checked = false;
  $('confirmar').disabled = true;
  $('numero').value = doc.numero;
  $('assinatura').textContent = doc.pdf.confirmado ?
    'Conferência registrada. Assinatura digital prevista para a próxima etapa.' : 'A conferência precisa ser registrada antes da etapa de assinatura.';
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
  $('instrucoes').disabled = !ia;
  $('modo').textContent = ia ? 'Geração com modelo local. Revise e confira os fatos.' :
    'Modo demonstração com texto de exemplo. Instruções livres exigem um modelo local.';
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
$('gerar').onclick = acao(async () => {
  const dados = { solicitacao: amostra.id, tipo: $('tipo').value, instrucoes: $('instrucoes').value };
  const { minuta } = await api('/api/minuta', dados);
  atualizar(await api('/api/documentos', { solicitacao: amostra.id, tipo: dados.tipo, minuta }));
  $('criacao').hidden = true;
  $('minuta').focus();
});
$('melhorar').onclick = acao(async () => {
  if (!$('ajustes').value.trim()) throw Error('Descreva a melhoria desejada.');
  const { minuta } = await api('/api/minuta', { solicitacao: atual.solicitacao, tipo: atual.tipo, instrucoes: $('ajustes').value, anterior: $('minuta').value });
  $('minuta').value = minuta;
  $('minuta').dispatchEvent(new Event('input'));
});
$('minuta').oninput = () => { $('li').checked = false; $('revisar').disabled = true; previa(); };
$('li').onchange = () => { $('revisar').disabled = !$('li').checked; };
$('conferi').onchange = () => { $('confirmar').disabled = !$('conferi').checked; };
const alterar = async (operacao, dados) => atualizar(await api(url(operacao), { revisao: atual.revisao, ...dados }));
$('salvar').onclick = acao(() => alterar('versao', { texto: $('minuta').value, revisado: false }));
$('revisar').onclick = acao(() => alterar('versao', { texto: $('minuta').value, revisado: $('li').checked }));
$('proximo').onclick = acao(() => alterar('estado', { estado: proximos[atual.estado] }));
$('arquivar').onclick = acao(async () => {
  if (confirm('Arquivar este documento?')) await alterar('estado', { estado: 'Arquivado' });
});
$('importar').onclick = acao(async () => {
  const arquivo = $('arquivo').files[0];
  if (!arquivo) throw Error('Selecione o PDF recebido.');
  if (arquivo.size > 5 * 1024 * 1024) throw Error('O limite do PDF é 5 MB.');
  atualizar(await api(url('pdf'), arquivo));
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
