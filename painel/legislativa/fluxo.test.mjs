import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iniciar } from './servidor.mjs';
import { amostra, comparar, tipos } from './modelo.mjs';

function pdfFicticio() {
  const stream = 'BT /F1 12 Tf 20 95 Td (Pedido 123/2026 - prazo de dez dias) Tj ET';
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 350 140] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objetos.map((objeto, i) => {
    const inicio = pdf.length;
    pdf += (i + 1) + ' 0 obj\n' + objeto + '\nendobj\n';
    return String(inicio).padStart(10, '0') + ' 00000 n \n';
  });
  return Buffer.from(pdf + 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('') +
    'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + pdf.length + '\n%%EOF\n');
}

test('destaca alteração de prazo e ignora quebras de linha', () => {
  assert.deepEqual(comparar('prazo de\ncinco dias', 'prazo de dez dias'), [{ removido: 'cinco', adicionado: 'dez' }]);
  assert.deepEqual(comparar('dois\n  dias', 'dois dias'), []);
});

test('gera, revisa, exporta Word, importa PDF, compara, confirma e mantém trilha', async t => {
  const diretorio = await mkdtemp(join(tmpdir(), 'teste-intecapp-'));
  const { server, url, senha } = await iniciar({ diretorio });
  t.after(async () => { await new Promise(ok => server.close(ok)); await rm(diretorio, { recursive: true }); });
  let cookie;
  const api = (rota, dados, opcoes = {}) => fetch(url + rota, {
    method: dados === undefined ? 'GET' : 'POST',
    headers: {
      ...(dados === undefined ? {} : { Origin: url, 'Content-Type': Buffer.isBuffer(dados) ? 'application/pdf' : 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...opcoes
    },
    body: dados === undefined || Buffer.isBuffer(dados) ? dados : JSON.stringify(dados)
  });
  const entrada = { solicitacao: amostra.id, tipo: tipos[1] };
  assert.equal((await api('/api/documentos')).status, 401);
  assert.equal((await api('/api/entrar', { senha }, { Origin: 'https://exemplo.invalid' })).status, 403);
  assert.equal((await api('/api/entrar', { senha: 'errado' })).status, 401);
  assert.equal((await fetch(url + '/api/entrar', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify({ senha })
  })).status, 403);
  const login = await fetch(url + '/api/entrar', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ senha })
  });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal((await api('/api/minuta', { ...entrada, solicitacao: '2026-000046' })).status, 400);
  assert.equal((await api('/api/minuta', { ...entrada, instrucoes: 'Mude o prazo' })).status, 503);
  const { minuta } = await (await api('/api/minuta', entrada)).json();
  assert.match(minuta, /cronograma previsto/);
  assert.doesNotMatch(minuta, /artigo|n[º°]/i);
  let doc = await (await api('/api/documentos', { ...entrada, minuta })).json();
  const rota = '/api/documentos/' + doc.id + '/';
  const alterar = async (acao, dados, status = 200) => {
    const resposta = await api(rota + acao, { revisao: doc.revisao, ...dados });
    assert.equal(resposta.status, status);
    if (status === 200) doc = await resposta.json();
  };
  assert.equal((await api(rota + 'docx')).status, 405);
  assert.equal((await api(rota + 'pdf', pdfFicticio())).status, 415);
  await alterar('estado', { estado: 'Enviado à assessoria' }, 409);
  await alterar('versao', { texto: 'Pedido — prazo de cinco dias', revisado: false });
  await alterar('versao', { texto: 'Pedido — prazo de cinco dias', revisado: true });
  await alterar('versao', { texto: 'Versão antiga', revisao: 1 }, 409);
  let resposta = await api(rota + 'docx');
  assert.equal(resposta.status, 200);
  assert.match(resposta.headers.get('content-type'), /wordprocessingml/);
  assert.equal(Buffer.from(await resposta.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  await alterar('estado', { estado: 'Enviado à assessoria' });
  await alterar('estado', { estado: 'Aguardando PDF definitivo' });
  assert.equal((await api(rota + 'pdf', Buffer.from('não é pdf'))).status, 415);
  assert.equal((await api(rota + 'pdf', Buffer.from('%PDF-1.4\ntruncado'))).status, 400);
  const original = pdfFicticio();
  resposta = await api(rota + 'pdf', original);
  assert.equal(resposta.status, 200);
  doc = await resposta.json();
  assert.equal(doc.pdf.paginas, 1);
  assert.equal(doc.solicitacao, amostra.id);
  assert.equal(doc.estado, 'Aguardando assinatura');
  assert.ok(doc.pdf.comparacao.some(x => x.removido === 'cinco' && x.adicionado === 'dez'));
  assert.equal((await api(rota + 'pagina/1')).headers.get('content-type'), 'image/png');
  const download = await api(rota + 'pdf');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), original);
  const autenticado = cookie;
  cookie = null;
  for (const acao of ['pdf', 'pagina/1', 'docx', 'auditoria']) assert.equal((await api(rota + acao)).status, 401);
  cookie = autenticado;
  await alterar('confirmar', { confirmado: false }, 409);
  await alterar('confirmar', { confirmado: true, numero: '123/2026' });
  assert.equal(doc.pdf.confirmado, true);
  assert.equal(doc.numero, '123/2026');
  await alterar('estado', { estado: 'Assinado' }, 409);
  await alterar('estado', { estado: 'Arquivado' });
  const trilha = await (await api(rota + 'auditoria')).json();
  assert.deepEqual(trilha.map(x => x.acao), ['criado', 'versao_salva', 'revisado', 'Enviado à assessoria',
    'Aguardando PDF definitivo', 'pdf_importado', 'pdf_conferido', 'Arquivado']);
});
