import {dataMovimentacao, renderizarHistorico} from './historico-consulta.mjs?v=1';
import {ativarMascaraTelefone} from './telefone.mjs?v=2be3d5035235f04175e7e8f3965112cec6d5fa28';
import {criarClienteWeb,criarContratoRecuperacaoCidadao} from './cliente.mjs?v=chave-8-r25';
import {criarTransporteHomologacao} from './previa-chaves.mjs?v=r25';
import {criarSelecaoLocalizacao,montarMapaPrivado} from './localizacao.mjs?v=2be3d5035235f04175e7e8f3965112cec6d5fa28';
import {validarSelecaoArquivos,criarVisualizadorFotos,prepararAnexo} from './fotos.mjs?v=botoes-1';
const $=id=>document.getElementById(id);let ciclo=0,acesso=null,cadastro=null,pendentes=[],operacaoId=crypto.randomUUID(),ocupado=false,mapa=null,ponto=null;
const config=await fetch('./seguranca/configuracao-publica.json',{cache:'no-store',redirect:'error'}).then(r=>{if(!r.ok)throw Error('Configuração indisponível.');return r.json();});
ativarMascaraTelefone($('whatsapp'));
ativarMascaraTelefone($('whatsappRecuperacaoV2'));
const transporte=criarTransporteHomologacao();
const api=criarClienteWeb(config,async(...args)=>{const inicio=ciclo,r=await transporte(...args);if(inicio!==ciclo)throw Error('Tela encerrada. Informe novamente os dados.');return r;});
const acompanhamento=criarContratoRecuperacaoCidadao(api);
const avisar=(id,t)=>{const el=$(id);el.className='notice';el.style.display='block';el.textContent=t;};
const selecao=criarSelecaoLocalizacao();
const galeria=criarVisualizadorFotos($('rListaAnexosSeguros'),id=>{if(!acesso)throw Error('Consulte novamente.');return api.baixar({...acesso,arquivoId:id});});
const arquivosSelecionados=[];
const entrada=$('anexo');
const areaAnexos=entrada.parentElement;
const camera=document.createElement('input');
camera.type='file';
camera.accept='image/jpeg,image/png';
camera.setAttribute('capture','environment');
camera.id='fotoCamera';
const estadoSelecao=document.createElement('p');
estadoSelecao.setAttribute('role','status');
const listaSelecao=document.createElement('ul');
listaSelecao.style.textAlign='left';
listaSelecao.style.overflowWrap='anywhere';
areaAnexos.querySelector('.muted').textContent='Adicione até 20 arquivos JPEG, PNG ou PDF de até 10 MB cada.';
for(const [campo,rotulo] of [[entrada,'Escolher fotos ou PDFs'],[camera,'Tirar foto']]){
 const botao=document.createElement('button');
 botao.type='button';
 botao.textContent=rotulo;
 botao.onclick=()=>{if(!ocupado&&!pendentes.length)campo.click();};
 campo.hidden=true;
 areaAnexos.append(botao,campo);
 campo.addEventListener('change',()=>{
  const novos=Array.from(campo.files);
  campo.value='';
  if(ocupado||pendentes.length||!novos.length)return;
  try{
   validarSelecaoArquivos([...arquivosSelecionados,...novos]);
   arquivosSelecionados.push(...novos);
   mostrarSelecao();
  }catch(e){estadoSelecao.textContent=e.message+' A seleção anterior foi mantida.';}
 });
}
areaAnexos.append(estadoSelecao,listaSelecao);
function mostrarSelecao(){
 estadoSelecao.textContent=arquivosSelecionados.length+' de 20 arquivos selecionados.';
 listaSelecao.replaceChildren();
 arquivosSelecionados.forEach((arquivo,indice)=>{
  const item=document.createElement('li');
  const remover=document.createElement('button');
  remover.type='button';
  remover.textContent='Remover';
  remover.setAttribute('aria-label','Remover '+arquivo.name);
  remover.onclick=()=>{
   if(ocupado||pendentes.length)return;
   arquivosSelecionados.splice(indice,1);
   mostrarSelecao();
  };
  item.append(arquivo.name+' ',remover);
  listaSelecao.append(item);
 });
}
mostrarSelecao();
const local=document.createElement('section');local.className='card';local.innerHTML='<strong>Localização do problema (opcional)</strong><p class="muted">Autorize o GPS ou escolha o ponto no mapa. Você também pode enviar sem localização.</p><button type="button" id="usarGpsPrivado">Usar localização atual</button> <button type="button" id="mapaPrivado">Marcar no mapa</button> <button type="button" id="semLocalizacao">Remover ponto</button><p id="estadoLocal" role="status">Sem localização</p><div id="mapaEscolha" style="height:310px" hidden></div><button type="button" id="confirmarMapa" hidden>Confirmar ponto escolhido</button>';$('localidade').after(local);
const estado=()=>{const p=selecao.ler();$('estadoLocal').textContent=p?(p.localizacaoOrigem==='gps'?'GPS autorizado':'Ponto manual')+': '+p.latitude+', '+p.longitude:'Sem localização; o envio continua permitido.';};
$('usarGpsPrivado').onclick=()=>{if(!navigator.geolocation){avisar('mensagem','GPS indisponível; use o mapa ou envie sem localização.');return;}const token=selecao.iniciarGps();navigator.geolocation.getCurrentPosition(p=>{if(selecao.gps(token,p.coords))estado();},()=>{$('estadoLocal').textContent='Permissão negada ou GPS indisponível. Marque no mapa ou envie sem localização.';},{enableHighAccuracy:true,maximumAge:0,timeout:15000});};
$('mapaPrivado').onclick=()=>{mapa?.remover();$('mapaEscolha').hidden=false;$('confirmarMapa').hidden=false;$('confirmarMapa').disabled=true;try{mapa=montarMapaPrivado($('mapaEscolha'),selecao.ler(),(latitude,longitude)=>{selecao.cancelarGps();ponto={latitude,longitude};$('confirmarMapa').disabled=false;});}catch(e){$('estadoLocal').textContent=e.message;}};
$('confirmarMapa').onclick=()=>{if(!ponto)return;selecao.mapa(ponto.latitude,ponto.longitude);estado();mapa?.remover();mapa=null;ponto=null;$('mapaEscolha').hidden=true;$('confirmarMapa').hidden=true;};
$('semLocalizacao').onclick=()=>{selecao.limpar();ponto=null;mapa?.remover();mapa=null;$('mapaEscolha').hidden=true;$('confirmarMapa').hidden=true;estado();};
const recibo=document.createElement('div');recibo.className='card recibo-solicitacao';recibo.tabIndex=-1;recibo.setAttribute('aria-label','Solicitação registrada');recibo.hidden=true;recibo.innerHTML='<h2>Solicitação registrada</h2><strong id="protocoloEmitido"></strong><label for="chaveEmitida">Chave de acompanhamento</label><input id="chaveEmitida" readonly autocomplete="off"><p>Guarde o protocolo e a chave para consultar sua solicitação.</p><p id="estadoAnexosRecibo" role="status" class="notice"></p><button type="button" id="repetirAnexos" hidden>Reenviar anexos pendentes</button>';$('formSolicitacao').after(recibo);
adicionarCopia($('chaveEmitida'));
adicionarCopia($('novaChave'));
function adicionarCopia(campo){
 const botao=document.createElement('button');
 botao.type='button';
 botao.textContent='Copiar chave';
 const estado=document.createElement('span');
 estado.setAttribute('role','status');
 botao.onclick=async()=>{
  if(!campo.value)return;
  try{await navigator.clipboard.writeText(campo.value);estado.textContent='Chave copiada.';}
  catch{campo.focus();campo.select();estado.textContent='Use a opção Copiar do celular.';}
 };
 campo.after(botao,estado);
 addEventListener('pagehide',()=>{estado.textContent='';});
}
const progresso=document.createElement('progress');progresso.hidden=true;progresso.setAttribute('aria-label','Arquivos enviados');recibo.append(progresso);
const chaveOpcao=$('chavePersonalizar'),chavePessoal=$('chavePersonalizada'),chaveConfirmada=$('confirmarChavePersonalizada');
function mostrarCampo(campo,mostrar){const botao=$('olho-'+campo.id);campo.type=mostrar?'text':'password';botao.querySelector('span').textContent=mostrar?'Ocultar':'Mostrar';botao.setAttribute('aria-pressed',String(mostrar));const titulo=campo===chavePessoal?'chave':'confirmação da chave';botao.setAttribute('aria-label',(mostrar?'Ocultar ':'Mostrar ')+titulo);}
function atualizarChavePessoal(){const ativa=chaveOpcao.checked;$('camposChavePersonalizada').hidden=!ativa;$('dicaChaveAutomatica').hidden=ativa;for(const campo of [chavePessoal,chaveConfirmada]){campo.disabled=!ativa;campo.required=ativa;if(!ativa){campo.value='';mostrarCampo(campo,false);}}}
for(const campo of [chavePessoal,chaveConfirmada])$('olho-'+campo.id).onclick=()=>mostrarCampo(campo,campo.type==='password');
chaveOpcao.addEventListener('change',atualizarChavePessoal);
atualizarChavePessoal();
const formulario=$('formSolicitacao'), estadoChave=$('estadoChavePessoal');
let erroCampo=null;
function limparErroCampo(){if(erroCampo){erroCampo.remove();erroCampo=null;}}
function validarChave(){
 if(!chaveOpcao.checked)return null;
 const chave=chavePessoal.value;
 if(chave.length<8||chave.length>40||/[^!-~]/.test(chave))return [chavePessoal,'Use de 8 a 40 caracteres: letras sem acento, números e símbolos comuns, sem espaços.'];
 if(!/[A-Z]/.test(chave))return [chavePessoal,'Inclua pelo menos uma letra maiúscula.'];
 if(!/[a-z]/.test(chave))return [chavePessoal,'Inclua pelo menos uma letra minúscula.'];
 if(!/[0-9]/.test(chave))return [chavePessoal,'Inclua pelo menos um número.'];
 if(new Set(chave).size<6)return [chavePessoal,'Use pelo menos 6 caracteres diferentes entre si.'];
 if(!chaveConfirmada.value)return [chaveConfirmada,'Digite a chave novamente para confirmar.'];
 if(chave!==chaveConfirmada.value)return [chaveConfirmada,'As chaves digitadas não coincidem. Confira as letras maiúsculas e minúsculas.'];
 return null;
}
function atualizarEstadoChave(){
 const erro=validarChave();
 for(const campo of [chavePessoal,chaveConfirmada])campo.removeAttribute('aria-invalid');
 if(!chaveOpcao.checked||(!chavePessoal.value&&!chaveConfirmada.value)){estadoChave.hidden=true;estadoChave.className='';estadoChave.textContent='';return;}
 estadoChave.hidden=false;
 estadoChave.className=erro?'notice err':'notice ok';
 estadoChave.textContent=erro?erro[1]:'✓ Chave válida e confirmada.';
}
function erroEnvio(texto,campo){
 const aviso=$('mensagem');aviso.className='notice err';aviso.style.display='block';aviso.textContent=texto;
 limparErroCampo();
 if(campo){if(campo!==chavePessoal&&campo!==chaveConfirmada){erroCampo=document.createElement('p');erroCampo.className='notice err';erroCampo.setAttribute('role','alert');erroCampo.textContent=texto;campo.after(erroCampo);}campo.setAttribute('aria-invalid','true');campo.focus({preventScroll:true});campo.scrollIntoView({block:'center'});}
 else aviso.scrollIntoView({block:'center'});
}
function validarFormulario(){
 for(const [id,nome] of [['assunto','Título da solicitação'],['descricao','Descrição'],['nome','Nome completo'],['whatsapp','WhatsApp'],['localidade','Localidade']]){
  const campo=$(id);
  if(!campo.value.trim()||!campo.validity.valid){erroEnvio('Preencha corretamente: '+nome+'.',campo);return false;}
 }
 const erro=validarChave();
 if(erro){estadoChave.hidden=false;estadoChave.className='notice err';estadoChave.textContent=erro[1];erroEnvio(erro[1],erro[0]);return false;}
 return true;
}
formulario.noValidate=true;
for(const campo of [chavePessoal,chaveConfirmada])campo.addEventListener('input',atualizarEstadoChave);
chaveOpcao.addEventListener('change',atualizarEstadoChave);
for(const campo of formulario.querySelectorAll('input,textarea'))campo.addEventListener('input',()=>{campo.removeAttribute('aria-invalid');limparErroCampo();});
function dadosChave(){return chaveOpcao.checked?{chavePersonalizada:chavePessoal.value}:{};}
function finalizarFormulario(){
 $('formSolicitacao').reset();atualizarChavePessoal();atualizarEstadoChave();
 arquivosSelecionados.length=0;
 mostrarSelecao();
 selecao.limpar();
 operacaoId=crypto.randomUUID();
}
async function anexar(){
 if(!pendentes.length)return;
 progresso.hidden=false;progresso.max=pendentes.length;progresso.value=0;
 while(pendentes.length){
  const arquivo=pendentes[0];avisar('estadoAnexosRecibo','Preparando '+arquivo.name+'…');
  const anexo=await prepararAnexo(arquivo);
  avisar('estadoAnexosRecibo','Enviando arquivo '+(progresso.value+1)+' de '+progresso.max+'…');
  await api.anexar({protocolo:cadastro.protocolo,chave:cadastro.chaveInicial,...anexo});
  pendentes.shift();progresso.value++;
 }
 $('repetirAnexos').hidden=true;avisar('estadoAnexosRecibo','Todos os arquivos foram enviados.');
}
$('repetirAnexos').onclick=async()=>{if(ocupado)return;ocupado=true;try{await anexar();finalizarFormulario();}catch(e){avisar('estadoAnexosRecibo',e.message);}finally{ocupado=false;}};
$('formSolicitacao').onsubmit=async e=>{e.preventDefault();if(ocupado)return;if(pendentes.length&&cadastro){recibo.scrollIntoView({block:'start'});return;}if(!validarFormulario())return;limparErroCampo();avisar('mensagem','Enviando solicitação…');ocupado=true;$('botaoEnviar').disabled=true;try{const arquivos=validarSelecaoArquivos(arquivosSelecionados);const p=selecao.ler(),cat=document.querySelector('.cat.active')?.dataset.cat||'';cadastro=await api.cadastrar({operacaoId,...dadosChave(),p_nome:$('nome').value,p_whatsapp:$('whatsapp').value,p_localidade:$('localidade').value,p_assunto:(cat?cat+' — ':'')+$('assunto').value,p_descricao:$('descricao').value,...(p?{...p,localizacaoAutorizada:true}:{})});pendentes=arquivos;acesso={protocolo:cadastro.protocolo,chave:cadastro.chaveInicial};$('protocoloEmitido').textContent='Protocolo: '+acesso.protocolo;$('chaveEmitida').value=acesso.chave;recibo.hidden=false;$('estadoAnexosRecibo').style.display='none';$('repetirAnexos').hidden=true;progresso.hidden=true;recibo.focus({preventScroll:true});recibo.scrollIntoView({block:'start'});avisar('mensagem','Solicitação fictícia registrada nesta aba. Seu protocolo e sua chave de teste estão abaixo.');try{await anexar();}catch(e){$('repetirAnexos').hidden=false;avisar('estadoAnexosRecibo','Solicitação salva. '+pendentes.length+' arquivo(s) pendente(s). '+e.message+' Use Reenviar anexos pendentes.');}if(!pendentes.length)finalizarFormulario();}catch(e){erroEnvio(e.message||'Não foi possível enviar. Tente novamente.');}finally{ocupado=false;$('botaoEnviar').disabled=false;}};
function documento(f){const b=document.createElement('button');b.type='button';b.className='arquivo-acao';b.textContent='Baixar arquivo: '+f.nome;b.onclick=async()=>{b.disabled=true;try{if(!acesso)throw Error('Consulte novamente.');const r=await api.baixar({...acesso,arquivoId:f.id}),bytes=Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:r.mime})),a=document.createElement('a');a.href=url;a.download=r.nome;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){avisar('erroAnexoV2',e.message);}finally{b.disabled=false;}};$('rListaAnexosSeguros').append(b);}
window.estadoSaidaSolicitacaoV2=()=>({ocupado,rascunho:arquivosSelecionados.length>0||Boolean(selecao.ler())||$('chavePersonalizar').checked||!$('mapaEscolha').hidden});
window.limparResultadoConsultaV2=()=>{limparResultado();$('rAssunto').textContent='';$('rProtocolo').textContent='';$('rDescricao').textContent='';$('timeline').replaceChildren();$('rRespostas').replaceChildren();$('rListaAnexosSeguros').replaceChildren();};
function limparResultado(){
 acesso=null;
 $('resultado').classList.remove('show');
 $('detalhesConsulta').open=false;
 galeria.limpar();
 $('erroAnexoV2').style.display='none';
}
const campoChaveConsulta=$('chaveConsultaV2');
const mostrarChaveConsulta=$('mostrarChaveV2');
function exibirChaveConsulta(visivel){
 campoChaveConsulta.type=visivel?'text':'password';
 mostrarChaveConsulta.textContent=visivel?'Ocultar chave':'Mostrar chave';
}
mostrarChaveConsulta.onclick=()=>exibirChaveConsulta(campoChaveConsulta.type==='password');
async function consultar(event){
 event.preventDefault();
 limparResultado();
 $('erro').style.display='none';
 $('consultar').disabled=true;
 try{
  const d={protocolo:$('protocolo').value.trim(),chave:$('chaveConsultaV2').value.trim()};
  const r=await acompanhamento.consultar(d);
  if(!r.encontrado)throw Error('Protocolo ou chave inválidos.');
  acesso=d;
  $('rProtocolo').textContent=r.protocolo;
  $('rStatus').textContent=r.status;
  $('rAssunto').textContent=r.assunto;
  const abertura=dataMovimentacao(r.criadoEm);
  $('rAbertura').hidden=!abertura;
  $('rDataAbertura').textContent=abertura;
  $('rDataAbertura').dateTime=abertura?r.criadoEm:'';
  $('rDescricao').textContent=r.descricao||'';
  $('rDescricao').hidden=!r.descricao;
  $('historicoVazio').hidden=renderizarHistorico($('timeline'),r.historico)>0;
  const respostas=(r.respostas||[]).filter(x=>x.mensagem);
  $('rMensagens').hidden=!respostas.length;
  $('rRespostas').replaceChildren(...respostas.map(resposta=>{
   const card=document.createElement('article');
   card.className='mensagem-cidadao';
   const texto=document.createElement('p');
   texto.textContent=resposta.mensagem;
   card.append(texto);
   const data=dataMovimentacao(resposta.criadoEm);
   if(data){
    const hora=document.createElement('time');
    hora.dateTime=resposta.criadoEm;
    hora.textContent=data;
    card.append(hora);
   }
   return card;
  }));
  for(const f of r.anexos||[]){
   if(['image/png','image/jpeg'].includes(f.mime))galeria.adicionar(f);
   else documento(f);
  }
  $('rAnexosSeguros').hidden=!r.anexos?.length;
  if(!document.getElementById('acompanhar').classList.contains('active')){limparResultado();return;}
  $('resultado').classList.add('show');
  window.registrarResultadoConsultaV2?.();
  $('rAssunto').focus();
 }catch(e){
  avisar('erro',e.message);
 }finally{
  $('consultar').disabled=false;
  campoChaveConsulta.value='';
  exibirChaveConsulta(false);
 }
}
$('formConsultaV2').addEventListener('submit',consultar);
function mostrarRecuperacaoPeloLink(){
 if(location.hash==='#recuperacaoV2')$('recuperacaoV2').open=true;
}
addEventListener('hashchange',mostrarRecuperacaoPeloLink);
mostrarRecuperacaoPeloLink();
const pedirCodigo=$('enviarRecuperacaoV2');
const estadoPedido=$('estadoPedidoRecuperacao');
pedirCodigo.onclick=async()=>{
 if(pedirCodigo.disabled)return;
 const protocolo=$('protocolo').value.trim();
 const telefone=$('whatsappRecuperacaoV2').value.trim();
 if(!protocolo||!telefone){
  estadoPedido.textContent='Informe o protocolo acima e o WhatsApp com DDD.';
  $(protocolo?'whatsappRecuperacaoV2':'protocolo').focus();
  return;
 }
 pedirCodigo.disabled=true;
 pedirCodigo.textContent='Enviando pedido…';
 estadoPedido.textContent='';
 try{
  await api.solicitarNavegador({protocolo,telefone});
  pedirCodigo.textContent='Pedido enviado';
  estadoPedido.textContent='Se os dados estiverem corretos, a equipe vai analisar o pedido. Aguarde o código pelo WhatsApp.';
  setTimeout(()=>{
   pedirCodigo.disabled=false;
   pedirCodigo.textContent='Pedir código novamente';
  },60000);
 }catch(e){
  estadoPedido.textContent=e.message;
  pedirCodigo.disabled=false;
  pedirCodigo.textContent='Pedir código';
 }
};
$('validarTemporario').onclick=async()=>{try{const r=await api.validarNavegador($('codigoTemporario').value);if(r.reciboAusente)throw Error('Recibo indisponível neste navegador. Use o mesmo navegador em que pediu a recuperação.');if(r.validado!==true)throw Error('Código inválido, expirado ou já utilizado.');$('protocolo').value=r.protocolo;$('novaChave').value=r.novaChave;$('novaChaveBloco').hidden=false;avisar('erro','Guarde sua chave individual. Se existia uma chave anterior, ela foi invalidada.');}catch(e){avisar('erro',e.message);}finally{$('codigoTemporario').value='';}};
function limpar(){chaveOpcao.checked=false;atualizarChavePessoal();atualizarEstadoChave();exibirChaveConsulta(false);ciclo++;acesso=null;cadastro=null;pendentes=[];arquivosSelecionados.length=0;mostrarSelecao();recibo.hidden=true;limparResultado();$('novaChaveBloco').hidden=true;for(const id of ['chaveEmitida','novaChave','chaveConsultaV2','codigoTemporario'])$(id).value='';$('resultado').classList.remove('show');}
addEventListener('pagehide',limpar);addEventListener('pageshow',e=>{if(e.persisted)limpar();});
if('serviceWorker'in navigator)navigator.serviceWorker.register('./service-worker-privado.js?v=chave-12-1',{scope:'./',updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
for(const id of ['botaoEnviar','consultar'])$(id).disabled=false;
avisar('mensagem','Preencha sua solicitação. A localização é opcional.');
