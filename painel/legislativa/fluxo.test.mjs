import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iniciar } from './servidor.mjs';
import { amostra, comparar, tipos } from './modelo.mjs';

import { pdfFicticio } from './pdf-ficticio.mjs';

test('destaca alteração de prazo e ignora quebras de linha', () => {
  assert.deepEqual(comparar('prazo de\ncinco dias', 'prazo de dez dias'), [{ removido: 'cinco', adicionado: 'dez' }]);
  assert.deepEqual(comparar('dois\n  dias', 'dois dias'), []);
});

for (const visivel of [false, true]) {
  test('gera, revisa e vincula PDF com assinatura ' + (visivel ? 'visível' : 'invisível'), async t => {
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
    const modelo = await api('/api/minuta', { ...entrada, modo: 'modelo-textual' });
    const { minuta, origem } = await modelo.json();
    assert.equal(origem, 'modelo-textual');
    assert.equal((await api('/api/minuta', { ...entrada, modo: 'modelo-textual', instrucoes: 'Pergunte sobre o cronograma' })).status, 400);
    assert.match(minuta, /cronograma previsto/);
    assert.doesNotMatch(minuta, /artigo|n[º°]/i);
    let doc = await (await api('/api/documentos', { ...entrada, minuta, origem })).json();
    assert.equal(doc.revisoes[0].origem, 'modelo-textual');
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
    assert.equal((await api(rota + 'pdf-para-assinar')).status, 409);
    const previa = await (await api(rota + 'previa-pdf', original)).json();
    assert.equal(previa.numeroSugerido, '123/2026');
    assert.equal((await api(rota + 'pdf')).status, 404);
    assert.equal((await api(rota + 'pdf', original)).status, 409);
    assert.equal((await api(rota + 'pdf', Buffer.concat([original, Buffer.from('\n')]), { 'X-Intecapp-PDF': previa.token })).status, 409);
    resposta = await api(rota + 'pdf', original, { 'X-Intecapp-PDF': previa.token });
    assert.equal(resposta.status, 200);
    doc = await resposta.json();
    assert.equal(doc.pdf.paginas, 1);
    assert.equal(doc.solicitacao, amostra.id);
    assert.equal(doc.estado, 'PDF recebido');
    assert.ok(doc.pdf.comparacao.some(x => x.removido === 'cinco' && x.adicionado === 'dez'));
    assert.equal((await api(rota + 'pagina/1')).headers.get('content-type'), 'image/png');
    const download = await api(rota + 'pdf');
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), original);
    const autenticado = cookie;
    cookie = null;
    for (const acao of ['assinado', 'pdf', 'pagina/1', 'docx', 'auditoria']) assert.equal((await api(rota + acao)).status, 401);
    cookie = autenticado;
    await alterar('confirmar', { confirmado: false }, 409);
    await alterar('confirmar', { confirmado: true, numero: '123/2026' });
    assert.equal(doc.pdf.confirmado, true);
    assert.equal(doc.numero, '123/2026');
    assert.equal(doc.estado, 'Conferência concluída');
    await alterar('estado', { estado: 'Aguardando assinatura' });
    assert.deepEqual(Buffer.from(await (await api(rota + 'pdf-para-assinar')).arrayBuffer()), original);
    await alterar('estado', { estado: 'Assinado' }, 409);
    assert.equal((await api(rota + 'assinado')).status, 404);
    assert.equal((await api(rota + 'assinado', original)).status, 400);
    assert.equal((await api(rota + 'assinado', Buffer.concat([original, Buffer.from('assinatura falsa')]))).status, 400);
    const nomeFixture = visivel ? 'pdf-ficticio-assinado-visivel.b64' : 'pdf-ficticio-assinado.b64';
    const fixture = await readFile(new URL('./test-fixtures/' + nomeFixture, import.meta.url), 'ascii');
    const assinado = gunzipSync(Buffer.from(fixture, 'base64'));
    assert.equal((await api(rota + 'assinado', assinado, { 'Content-Type': 'application/x-pkcs12' })).status, 415);
    const corrompido = Buffer.from(assinado);
    const posicao = corrompido.indexOf(Buffer.from('/ByteRange'));
    assert.ok(posicao > original.length);
    corrompido[posicao + '/Byte'.length] = 88;
    assert.equal((await api(rota + 'assinado', corrompido)).status, 400);
    resposta = await api(rota + 'assinado', assinado);
    assert.equal(resposta.status, 201);
    doc = await resposta.json();
    assert.equal(doc.estado, 'Assinado');
    assert.equal(doc.solicitacao, amostra.id);
    assert.deepEqual(Buffer.from(await (await api(rota + 'pdf')).arrayBuffer()), original);
    assert.deepEqual(Buffer.from(await (await api(rota + 'assinado')).arrayBuffer()), assinado);
    assert.equal((await api(rota + 'assinado', assinado)).status, 409);
    await alterar('estado', { estado: 'Arquivado' });
    assert.deepEqual(Buffer.from(await (await api(rota + 'assinado')).arrayBuffer()), assinado);
    const trilha = await (await api(rota + 'auditoria')).json();
    assert.deepEqual(trilha.map(x => x.acao), ['criado', 'versao_salva', 'revisado', 'Enviado à assessoria',
      'Aguardando PDF definitivo', 'pdf_importado', 'pdf_conferido', 'Aguardando assinatura', 'pdf_assinado_vinculado', 'Arquivado']);
  });

}

test('homologação restringe origem e exige sessão para abrir dados fictícios', async t => {
  const diretorio = await mkdtemp(join(tmpdir(), 'teste-intecapp-hml-'));
  await assert.rejects(iniciar({ diretorio, origemHospedada: 'https://hml.example', codigoHospedado: 'fraco' }));
  const origem = 'https://hml.example';
  const codigo = 'a'.repeat(48);
  const { server } = await iniciar({ diretorio, origemHospedada: origem, codigoHospedado: codigo });
  t.after(async () => { await new Promise(ok => server.close(ok)); await rm(diretorio, { recursive: true, force: true }); });
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  const chamar = (rota, { metodo = 'GET', headers = {}, dados } = {}) => new Promise((ok, falha) => {
    const req = request(endpoint + rota, { method: metodo, headers: { Host: 'hml.example', ...headers } }, async res => {
      try {
        const partes = [];
        for await (const parte of res) partes.push(parte);
        ok({ status: res.statusCode, headers: res.headers, corpo: Buffer.concat(partes) });
      } catch (e) { falha(e); }
    });
    req.on('error', falha);
    req.end(dados);
  });
  assert.equal((await fetch(endpoint + '/saude')).status, 200);
  assert.equal((await chamar('/painel/')).status, 200);
  assert.equal((await chamar('/api/pdf-exemplo')).status, 401);
  assert.equal((await chamar('/api/documentos')).status, 401);
  const login = await chamar('/api/entrar', {
    metodo: 'POST', headers: { Origin: origem, 'Content-Type': 'application/json' }, dados: JSON.stringify({ senha: codigo })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers['set-cookie'][0];
  assert.ok(cookie.includes('HttpOnly; SameSite=Strict; Path=/; Secure'));
  const resposta = await chamar('/api/pdf-exemplo', { headers: { Cookie: cookie.split(';')[0] } });
  assert.deepEqual(resposta.corpo, pdfFicticio());
});

test('envia a demanda fictícia e a instrução ao provedor de IA e identifica a origem', async t => {
  const diretorio = await mkdtemp(join(tmpdir(), 'teste-minuta-ia-'));
  const { server, url, senha } = await iniciar({ diretorio, modeloLocal: 'modelo-teste' });
  t.after(async () => { await new Promise(ok => server.close(ok)); await rm(diretorio, { recursive: true }); });
  const fetchOriginal = globalThis.fetch;
  const instrucoes = 'Pergunte pelo cronograma e pelos serviços executados.';
  let prompts = [];
  t.mock.method(globalThis, 'fetch', async (destino, opcoes) => {
    if (destino !== 'http://127.0.0.1:11434/api/chat') return fetchOriginal(destino, opcoes);
    const corpo = JSON.parse(opcoes.body);
    prompts = corpo.messages;
    return Response.json({ message: { content: 'Solicito informações sobre o cronograma e os serviços executados, se houver.' } });
  });
  const headers = { Origin: url, 'Content-Type': 'application/json' };
  const login = await fetch(url + '/api/entrar', { method: 'POST', headers, body: JSON.stringify({ senha }) });
  const resposta = await fetch(url + '/api/minuta', {
    method: 'POST',
    headers: { ...headers, Cookie: login.headers.get('set-cookie').split(';')[0] },
    body: JSON.stringify({ solicitacao: amostra.id, tipo: tipos[1], modo: 'ia', instrucoes })
  });
  assert.equal(resposta.status, 200);
  assert.equal((await resposta.json()).origem, 'ia');
  const entrada = JSON.parse(prompts[1].content);
  assert.deepEqual(entrada.demandaFicticia, amostra);
  assert.equal(entrada.instrucoes, instrucoes);
  assert.match(prompts[0].content, /nunca fatos adicionais/);
});
