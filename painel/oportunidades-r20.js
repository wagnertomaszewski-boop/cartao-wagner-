(()=>{'use strict';
const root=document.getElementById('gestaoVagasR20');if(!root)return;
const HOMOLOGACAO=true; // Não ativar integração real sem migração e testes autorizados.
const ADMIN='ca5c30ec-828e-4c95-a0b9-a415bb9b3643';
const estados={pendente:'Aguardando análise',correcao:'Aguardando correção',aprovada:'Aprovada',rejeitada:'Rejeitada',retirada:'Retirada'};
const areas=['Comércio','Agricultura','Serviços','Indústria','Educação','Saúde','Estágio e aprendizagem','Outras'];
const tipos=['Efetivo','Temporário','Estágio','Jovem aprendiz','Outro'];
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const html=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,fn,cls='')=>{const b=html('button',text,cls);b.type='button';b.addEventListener('click',fn);return b};
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const safeEmail=v=>/^[^\s@,;]+@[^\s@,;]+\.[A-Za-z]{2,}$/.test(v)&&!/[?#&\r\n]/.test(v);
let rows=[],audit=[],filter='pendente',started=false,busy=false,screenId=0;
let nextId=100;
const css=html('style');css.textContent=
 '#gestaoVagasR20{color:#193955}#gestaoVagasR20 .gv-banner{background:#e6f1fb;border-left:4px solid #1766a0;padding:13px;border-radius:10px;font-size:14px;line-height:1.5;margin-bottom:14px}'+
 '#gestaoVagasR20 .gv-demo{background:#fff6db;border-color:#ba7b12}#gestaoVagasR20 .gv-actions{display:flex;gap:9px;flex-wrap:wrap;margin:10px 0}'+
 '#gestaoVagasR20 button{font:inherit;font-weight:750;padding:11px 13px;min-height:44px;border:1px solid #c5d9e8;background:#edf5fb;color:#145381;border-radius:10px;cursor:pointer}'+
 '#gestaoVagasR20 button.gv-main{background:#075e9d;color:white;border-color:#075e9d}#gestaoVagasR20 button.gv-ok{background:#09664d;color:#fff;border-color:#09664d}#gestaoVagasR20 button.gv-no{background:#fff1ee;color:#932c24;border-color:#e8bcb6}#gestaoVagasR20 button[aria-pressed=true]{background:#123e65;color:white}'+
 '#gestaoVagasR20 .gv-card{border:1px solid #d3e3ee;border-radius:15px;background:#fff;padding:15px;margin:12px 0;overflow-wrap:anywhere}#gestaoVagasR20 .gv-card h3{font-size:19px;margin:7px 0}#gestaoVagasR20 p{font-size:14px;line-height:1.5;margin:6px 0;white-space:pre-wrap}'+
 '#gestaoVagasR20 .gv-badge{display:inline-block;background:#e4eff9;color:#1c517a;border-radius:100px;padding:5px 9px;font-size:12px;font-weight:800}#gestaoVagasR20 form{display:grid;gap:10px;margin:12px 0}#gestaoVagasR20 label{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:700}'+
 '#gestaoVagasR20 input:not([type=checkbox]),#gestaoVagasR20 select,#gestaoVagasR20 textarea{padding:10px;border:1px solid #bed2e2;border-radius:9px;min-height:44px;width:100%;box-sizing:border-box;font:inherit;background:#fff;color:#173954}#gestaoVagasR20 .gv-check{flex-direction:row;align-items:flex-start;gap:9px}#gestaoVagasR20 .gv-check input{width:18px;height:18px;flex:0 0 18px}#gestaoVagasR20 .gv-err{color:#a33122}#gestaoVagasR20 :focus-visible{outline:3px solid #b98100;outline-offset:3px}';
document.head.append(css);
let shell=html('div');root.append(shell);
function demoRows(){return [{id:1,empresa:'Empresa demonstrativa (fictícia)',cnpj:'Não informado',cargo:'Atendente de comércio',municipio:'Cristal/RS',area:'Comércio',tipo:'Efetivo',modalidade:'Presencial',requisitos:'Atendimento ao público e organização do ambiente.',prazo:'2099-12-31',link:'https://example.com',email:'rh@example.com',origem:'Demonstração — não enviar mensagens',status:'pendente',verificada:false,motivo:'',atualizada_em:new Date().toISOString()}]}
async function auth(){
 const token=window.mandatoTokenMfaNativo?.()||(await obterSessaoValida())?.access_token;
 if(!token)throw Error('Entre novamente e confirme o MFA no painel.');
 const c=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
 if(c.sub!==ADMIN||c.aal!=='aal2'||c.exp*1000<=Date.now())throw Error('Confirme o MFA para gerenciar vagas.');
 return token;
}
async function req(path,method='GET',body){
 const token=await auth(),r=await fetch(SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 if(!r.ok)throw Error('Não foi possível concluir a operação. Verifique o MFA e a conexão.');
 return r.json();
}
async function load(){if(HOMOLOGACAO){if(!started){rows=demoRows();audit=[];}return}
 rows=await req('mandato_vagas_r20?select=*&order=atualizada_em.desc&limit=500');audit=await req('mandato_vagas_auditoria_r20?select=*&order=criado_em.desc&limit=200')}
function msg(s,err=false){const n=shell.querySelector('[data-msg]');if(n){n.textContent=s;n.className=err?'gv-err':''}}
function field(form,label,name,type='text',opts=[],required=true,max=160){const l=html('label',label);let i=html(type==='textarea'?'textarea':type==='select'?'select':'input');i.name=name;if(type!=='select'&&type!=='textarea')i.type=type;if(type==='select'){i.add(new Option('Selecione',''));opts.forEach(v=>i.add(new Option(v,v)))}else if(type!=='date')i.maxLength=max;i.required=required;l.append(i);form.append(l);return i}
function formNew(existing=null){
 const form=html('form');form.append(html('h3',existing?'Corrigir dados da vaga':'Registrar vaga recebida por e-mail'));
 field(form,'Empresa','empresa','text',[],true,120);field(form,'CNPJ (quando aplicável)','cnpj','text',[],false,24);
 field(form,'Cargo','cargo','text',[],true,100);field(form,'Modalidade de trabalho','modalidade','select',['Presencial','Híbrido','Remoto']);field(form,'Município/UF da vaga ou da empresa (se remoto)','municipio','text',[],true,80);
 field(form,'Área','area','select',areas);field(form,'Tipo de contratação','tipo','select',tipos);
 field(form,'Descrição e requisitos','requisitos','textarea',[],true,1000);const d=field(form,'Prazo de candidatura','prazo','date');d.min=today();
 field(form,'Link HTTPS de candidatura','link','url',[],false,400);field(form,'E-mail público da empresa','email','email',[],false,160);
 field(form,'Origem / remetente para conferência (privado)','origem','text',[],true,240);
 if(existing)for(const x of form.elements){if(x.name&&existing[x.name]!=null)x.value=existing[x.name]}
 form.append(html('p','O registro fica pendente. Nenhuma vaga aparece publicamente antes de ser conferida e aprovada.'));
 const b=html('button','Salvar para análise','gv-main');b.type='submit';form.append(b);
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;
 const v=Object.fromEntries(new FormData(form));for(const k in v)v[k]=v[k].trim();
 if(!v.empresa||!v.cargo||!v.municipio||!v.requisitos||!v.origem||v.prazo<today()){msg('Preencha os dados obrigatórios e o prazo válido.',true);return}
 if((!v.link&&!v.email)||(v.link&&!safeUrl(v.link))||(v.email&&!safeEmail(v.email))){msg('Informe um link HTTPS válido ou e-mail autorizado pela empresa.',true);return}
 if(v.cnpj){const digits=v.cnpj.replace(/\D/g,'');if(digits.length!==14){msg('Informe um CNPJ com 14 algarismos ou deixe em branco.',true);return}v.cnpj=digits}
 const payload={...v,status:'pendente',verificada:false,motivo:''};
 await change(existing,payload);});
 return form;
}
async function change(row,payload){
 if(busy)return;busy=true;
 try{
  if(HOMOLOGACAO){const item={...row,...payload,id:row?.id??nextId++,atualizada_em:new Date().toISOString()};
   rows=[item,...rows.filter(x=>x.id!==item.id)];audit.unshift({vaga_id:item.id,anterior:row?.status||null,novo:item.status,motivo:item.motivo,criado_em:item.atualizada_em});}
  else{const result=await req('mandato_vagas_r20'+(row?'?id=eq.'+row.id+'&atualizada_em=eq.'+encodeURIComponent(row.atualizada_em):''),row?'PATCH':'POST',payload);if(!Array.isArray(result)||result.length!==1)throw Error('A vaga foi alterada em outra sessão. Atualize a lista.');await load()}
  render();msg(HOMOLOGACAO?'Simulação salva apenas nesta tela. Nada foi publicado.':'Operação confirmada pelo servidor.');
 }catch(e){msg(e.message,true)}finally{busy=false}
}
function card(v){
 const c=html('article',undefined,'gv-card');const expired=v.prazo<today();
 c.append(html('span',expired&&v.status==='aprovada'?'Expirada':estados[v.status]||v.status,'gv-badge'),html('h3',v.cargo),html('p',v.empresa+' · '+v.municipio),html('p',v.area+' · '+v.modalidade+' · '+v.tipo+' · Prazo: '+v.prazo.split('-').reverse().join('/')),html('p',v.requisitos),html('p','CNPJ: '+(v.cnpj||'Não informado')),html('p','Origem privada: '+v.origem),html('p','Link: '+(v.link||'Não informado')),html('p','E-mail: '+(v.email||'Não informado')));
 if(v.motivo)c.append(html('p','Motivo da última decisão: '+v.motivo));
 const actions=html('div',undefined,'gv-actions');
 if(['pendente','correcao'].includes(v.status)){
  const l=html('label',undefined,'gv-check'),check=html('input');check.type='checkbox';
  l.append(check,html('span','Conferi a empresa, a autenticidade, os requisitos, o prazo e os canais de candidatura.'));c.append(l);
  actions.append(btn('Aprovar',()=>{if(!check.checked){msg('Confirme a conferência antes de aprovar.',true);return}if(expired){msg('O prazo já expirou.',true);return}if(confirm(HOMOLOGACAO?'Simular aprovação desta vaga fictícia?':'Publicar esta vaga conferida no aplicativo?'))change(v,{status:'aprovada',verificada:true,motivo:''})},'gv-ok'),btn('Solicitar correção',()=>decide(v,'correcao')),btn('Rejeitar',()=>decide(v,'rejeitada'),'gv-no'),btn('Editar dados',()=>{const old=c.querySelector('form');if(old)old.remove();else c.append(formNew(v))}));
 }else if(v.status==='aprovada'){actions.append(btn('Retirar do aplicativo',()=>decide(v,'retirada'),'gv-no'))}
 c.append(actions);
 return c;
}
function decide(v,status){const motivo=prompt('Informe o motivo de '+estados[status].toLowerCase()+':');if(!motivo?.trim())return;change(v,{status,verificada:false,motivo:motivo.trim().slice(0,500)})}
function render(){
 shell.replaceChildren();
 shell.append(html('div',HOMOLOGACAO?'HOMOLOGAÇÃO · Simulação com dados fictícios. Nenhuma ação grava no banco ou publica no aplicativo.':'Receba por e-mail, registre para análise e aprove somente após conferir os dados.','gv-banner'+(HOMOLOGACAO?' gv-demo':'')));
 const info=html('p');info.dataset.msg='';info.setAttribute('role','status');shell.append(info);
 const stats=html('p',rows.filter(r=>r.status==='pendente').length+' pendente(s) · '+rows.filter(r=>r.status==='aprovada'&&r.prazo>=today()).length+' aprovada(s) vigente(s)');shell.append(stats);
 const actions=html('div',undefined,'gv-actions');actions.append(btn('+ Registrar vaga',()=>{const old=shell.querySelector('[data-new]');if(old){old.remove();return}const f=formNew();f.dataset.new='';actions.after(f);f.scrollIntoView({block:'start'})},'gv-main'));shell.append(actions);
 const filters=html('div',undefined,'gv-actions');for(const [k,t] of Object.entries({pendente:'Pendentes',correcao:'Correções',aprovada:'Aprovadas',rejeitada:'Rejeitadas',retirada:'Retiradas',todos:'Todas'})){const b=btn(t,()=>{filter=k;render()});b.setAttribute('aria-pressed',String(filter===k));filters.append(b)}shell.append(filters);
 const list=rows.filter(v=>filter==='todos'||v.status===filter);if(!list.length)shell.append(html('p','Nenhuma vaga neste filtro.'));else list.forEach(v=>shell.append(card(v)));
 const details=html('details');details.append(html('summary','Histórico de decisões'));if(!audit.length)details.append(html('p','Nenhuma decisão registrada.'));audit.forEach(x=>details.append(html('p','#'+x.vaga_id+' · '+(x.anterior?estados[x.anterior]+' → ':'')+estados[x.novo]+(x.motivo?' · '+x.motivo:'')+' · '+new Date(x.criado_em).toLocaleString('pt-BR'))));shell.append(details);
}
window.gestaoVagasR20={abrir:async()=>{const id=++screenId;try{await load();if(id!==screenId)return;started=true;render()}catch(e){shell.replaceChildren(html('div',e.message,'gv-banner gv-demo'));}}};
if(document.getElementById('viewOportunidades')?.classList.contains('ativa'))window.gestaoVagasR20.abrir();
})();