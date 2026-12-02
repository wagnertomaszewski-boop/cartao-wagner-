export function criarFluxoPasskey(auth) {
  function resultado({ data, error }) {
    if (error) throw error;
    return data;
  }

  return {
    async entrar() {
      const { session } = resultado(await auth.signInWithPasskey());
      if (!session?.access_token) throw new Error('O servidor não iniciou uma sessão.');
      return session;
    },

    async cadastrar({ access_token, refresh_token }) {
      if (!access_token || !refresh_token) throw new Error('Entre novamente para cadastrar a chave de acesso.');
      resultado(await auth.setSession({ access_token, refresh_token }));
      const { currentLevel } = resultado(await auth.mfa.getAuthenticatorAssuranceLevel());
      if (currentLevel !== 'aal2') throw new Error('Confirme o MFA antes de cadastrar a chave de acesso.');
      return resultado(await auth.registerPasskey());
    }
  };
}
