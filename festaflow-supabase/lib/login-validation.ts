export interface LoginFieldErrors {
  email?: string;
  password?: string;
}

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Pure, client-side pre-check for the login form - every branch maps 1:1 to
// a row in the login error-message spec (empty fields, leading/trailing
// spaces in the email, malformed email). Supabase stays the single source
// of truth for whether the credentials are *correct*: this only catches
// malformed input before spending a network round-trip on it. Order matters
// - the "espacos" check runs on the raw (untrimmed) value, before the
// format check runs on the trimmed one, so a stray space is reported as a
// spacing issue rather than a confusing "invalid format".
export function validateLoginFields(rawEmail: string, password: string): LoginFieldErrors | null {
  const trimmedEmail = rawEmail.trim();
  const hasEmail = trimmedEmail.length > 0;
  const hasPassword = password.length > 0;

  if (!hasEmail && !hasPassword) {
    return { email: "Preencha seu e-mail e sua senha.", password: "Preencha seu e-mail e sua senha." };
  }
  if (!hasEmail) return { email: "Informe seu e-mail." };
  if (!hasPassword) return { password: "Informe sua senha." };
  if (rawEmail !== trimmedEmail) return { email: "Verifique os espacos no e-mail informado." };
  if (!EMAIL_FORMAT_REGEX.test(trimmedEmail)) return { email: "Digite um endereco de e-mail valido." };
  return null;
}
