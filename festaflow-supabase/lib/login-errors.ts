// Duck-typed on purpose: accepts any Supabase AuthError-shaped object
// (name/code/status) without importing @supabase/supabase-js here, so this
// stays a plain, framework-free function that is trivial to unit test.
export interface LoginAuthErrorLike {
  name?: string;
  code?: string;
  status?: number;
}

const INVALID_CREDENTIALS_MESSAGE = "E-mail ou senha incorretos. Confira seus dados e tente novamente.";
const CONNECTION_ERROR_MESSAGE = "Nao foi possivel conectar ao servidor. Verifique sua internet e tente novamente.";
const UNEXPECTED_ERROR_MESSAGE = "Nao foi possivel realizar o acesso. Tente novamente em instantes.";

// Maps a supabase.auth.signInWithPassword() error to a user-facing PT-BR
// message. Deliberately collapses "wrong password" and "no account with
// this email" into the same generic invalid-credentials message: Supabase's
// own error response (code "invalid_credentials") does not distinguish
// them, and inventing a distinction client-side would let an attacker
// enumerate which emails have an account.
export function getLoginErrorMessage(error: LoginAuthErrorLike): string {
  // @supabase/auth-js wraps both true network failures (status 0, fetch
  // never got a response) and 5xx Auth-service outages as this one error
  // name (see node_modules/@supabase/auth-js/src/lib/fetch.ts handleError) -
  // from the client's point of view both are "couldn't reach the server".
  if (error.name === "AuthRetryableFetchError") return CONNECTION_ERROR_MESSAGE;

  switch (error.code) {
    case "email_not_confirmed":
      return "Sua conta ainda precisa ser confirmada. Verifique as instrucoes de confirmacao.";
    case "user_banned":
      return "Sua conta esta desativada. Entre em contato com o administrador.";
    case "email_address_invalid":
      return "Digite um endereco de e-mail valido.";
    case "over_request_rate_limit":
      return "Muitas tentativas em sequencia. Aguarde um instante e tente novamente.";
    case "invalid_credentials":
      return INVALID_CREDENTIALS_MESSAGE;
    default:
      break;
  }

  // Thrown client-side by auth-js itself (no code attached) when a required
  // field is missing - defensive only, validateLoginFields() already blocks
  // this before signInWithPassword() is ever called.
  if (error.name === "AuthInvalidCredentialsError") return INVALID_CREDENTIALS_MESSAGE;

  if (typeof error.status === "number" && error.status >= 500) return CONNECTION_ERROR_MESSAGE;

  return UNEXPECTED_ERROR_MESSAGE;
}
