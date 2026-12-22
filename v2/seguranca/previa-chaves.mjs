// Exclusivo da prévia Render. Nenhuma rota de solicitações faz chamadas externas.
const alfabeto='23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
const chaveValida=k=>typeof k==='string'&&k.length>=8&&k.length<=40&&!/[^!-~]/.test(k)&&/[A-Z]/.test(k)&&/[a-z]/.test(k)&&/[0-9]/.test(k)&&new Set(k).size>=6;
function gerar(){let s='';while(s.length<12){for(const n of crypto.getRandomValues(new Uint8Array(32))){if(n<Math.floor(256/alfabeto.length)*alfabeto.length&&s.length<12)s+=alfabeto[n%alfabeto.length];}}return s;}
async function hash(k,p){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p+'\0'+k)))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export function criarTransporteHomologacao(){
 const registros=new Map(),operacoes=new Map();let sequencia=0;
 const responder=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 return async(url,opts)=>{
  if(typeof location==='undefined'||location.hostname!=='mandato-enquete-homologacao.onrender.com')return responder({erro:'Prévia exclusiva do Render.'},403);
  const rota=new URL(url).pathname.split('/api/v1/')[1];const d=JSON.parse(opts.body||'{}');
  if(rota==='solicitacoes/cadastrar'){
   if(Object.hasOwn(d,'chavePersonalizada')&&!chaveValida(d.chavePersonalizada))return responder({},400);
   const k=d.chavePersonalizada??gerar(),anterior=operacoes.get(d.operacaoId);
   if(anterior){if(d.chavePersonalizada&&await hash(k,anterior.protocolo)!==anterior.hash)return responder({},409);return responder({protocolo:anterior.protocolo,chaveInicial:anterior.chaveInicial,repetido:true});}
   const protocolo='HML-'+String(++sequencia).padStart(6,'0');const a={protocolo,chaveInicial:k,hash:await hash(k,protocolo),assunto:d.p_assunto,descricao:d.p_descricao,localidade:d.p_localidade,criadoEm:new Date().toISOString(),anexos:new Map(),tentativas:0,bloqueio:0};
   registros.set(protocolo,a);operacoes.set(d.operacaoId,a);return responder({protocolo,chaveInicial:k});
  }
  if(['solicitacoes/consultar','arquivos/anexar','arquivos/baixar'].includes(rota)){
   const a=registros.get(d.protocolo);
   if(a?.bloqueio>Date.now())return responder({},429);
   if(!a||await hash(String(d.chave||''),d.protocolo)!==a.hash){if(a&&++a.tentativas>=8){a.bloqueio=Date.now()+900000;a.tentativas=0;}return rota==='solicitacoes/consultar'?responder({encontrado:false}):responder({},403);}
   a.tentativas=0;
   if(rota==='solicitacoes/consultar')return responder({encontrado:true,protocolo:a.protocolo,assunto:a.assunto,descricao:a.descricao,localidade:a.localidade,status:'Recebida (teste)',criadoEm:a.criadoEm,atualizadoEm:a.criadoEm,historico:[],respostas:[],anexos:[...a.anexos.values()].map(({id,nome,mime})=>({id,nome,mime}))});
   if(rota==='arquivos/anexar'){const id=crypto.randomUUID();a.anexos.set(id,{id,nome:d.nome,mime:d.mime,base64:d.base64});return responder({id,nome:d.nome,mime:d.mime});}
   const arquivo=a.anexos.get(d.arquivoId);return arquivo?responder(arquivo):responder({},403);
  }
  return responder({erro:'Rota indisponível nesta prévia.'},403);
 };
}
