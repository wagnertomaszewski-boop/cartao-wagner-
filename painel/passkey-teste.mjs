import { criarFluxoPasskey } from './passkey-candidata.mjs';

const el = id => document.getElementById(id);
const mensagem = texto => { el('estado').textContent = texto; };
const senha = el('senha');
const mfa = el('mfa');
let ocupado = false;

function aoAcionar(acao) {
  return async evento => {
    evento.preventDefault();
    if (ocupado) return;
    ocupado = true;
    try { await acao(); }
    catch (erro) {
      mensagem(erro?.code === 'passkey_disabled'
        ? 'Chaves de acesso estão desativadas no projeto de teste.'
        : 'Não foi possível concluir. Confira os dados ou tente novamente.');
    }
    finally { ocupado = false; }
  };
}

async function iniciar() {
  const resposta = await fetch('./passkey-teste-config.json', { cache: 'no-store' });
  if (!resposta.ok) throw new Error();
  const config = await resposta.json();
  const url = new URL(config.url);
  if (url.protocol !== 'https:' || url.hostname === 'pmmsdjozyyxkbuqlkfpb.supabase.co' ||
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url) ||
      !config.chavePublica?.startsWith('sb_publishable_')) throw new Error();
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.105.0/+esm');
  const { auth } = createClient(config.url, config.chavePublica, {
    auth: {
      experimental: { passkey: true },
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
  const fluxo = criarFluxoPasskey(auth);
  function valor({ data, error }) {
    if (error) throw error;
    return data;
  }
  function mostrarSessao(ativa) {
    senha.hidden = ativa;
    el('entrar').hidden = ativa;
    el('sair').hidden = !ativa;
    mfa.hidden = true;
    el('cadastrar').hidden = true;
  }

  el('entrar').onclick = aoAcionar(async () => {
    await fluxo.entrar();
    mostrarSessao(true);
    mensagem('Nova sessão iniciada com a chave de acesso.');
  });
  senha.onsubmit = aoAcionar(async () => {
    const email = senha.elements.email.value.trim();
    const password = senha.elements.senha.value;
    senha.elements.senha.value = '';
    valor(await auth.signInWithPassword({ email, password }));
    mostrarSessao(true);
    const { currentLevel } = valor(await auth.mfa.getAuthenticatorAssuranceLevel());
    if (currentLevel === 'aal2') {
      el('cadastrar').hidden = false;
      return;
    }
    const { totp } = valor(await auth.mfa.listFactors());
    const fator = totp.find(item => item.status === 'verified');
    if (!fator) {
      mensagem('A conta de teste precisa de um autenticador TOTP cadastrado.');
      return;
    }
    mfa.hidden = false;
    mfa.onsubmit = aoAcionar(async () => {
      const code = mfa.elements.codigo.value;
      mfa.reset();
      valor(await auth.mfa.challengeAndVerify({ factorId: fator.id, code }));
      mfa.hidden = true;
      el('cadastrar').hidden = false;
      mensagem('MFA confirmado.');
    });
  });
  el('cadastrar').onclick = aoAcionar(async () => {
    const { session } = valor(await auth.getSession());
    await fluxo.cadastrar(session ?? {});
    mensagem('Chave cadastrada. Encerre a sessão de teste e entre pela chave de acesso.');
  });
  el('sair').onclick = aoAcionar(async () => {
    valor(await auth.signOut({ scope: 'local' }));
    mostrarSessao(false);
    mensagem('Sessão de teste encerrada.');
  });
  el('entrar').disabled = !window.PublicKeyCredential;
  senha.querySelector('button').disabled = false;
}

iniciar().catch(() => mensagem('Configure o projeto Supabase isolado antes de iniciar o teste.'));
