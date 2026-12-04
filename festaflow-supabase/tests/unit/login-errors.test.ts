import { describe, it, expect } from "vitest";
import { getLoginErrorMessage } from "@/lib/login-errors";

describe("getLoginErrorMessage (lib/login-errors.ts)", () => {
  it("maps wrong-password/unknown-email alike to one generic, non-enumerating message", () => {
    const message = getLoginErrorMessage({ name: "AuthApiError", status: 400, code: "invalid_credentials" });
    expect(message).toBe("E-mail ou senha incorretos. Confira seus dados e tente novamente.");
  });

  it("maps the client-side 'missing field' error to the same generic message as a defensive fallback", () => {
    const message = getLoginErrorMessage({ name: "AuthInvalidCredentialsError", status: 400 });
    expect(message).toBe("E-mail ou senha incorretos. Confira seus dados e tente novamente.");
  });

  it("maps email_not_confirmed to a confirmation-specific message", () => {
    const message = getLoginErrorMessage({ name: "AuthApiError", status: 400, code: "email_not_confirmed" });
    expect(message).toBe("Sua conta ainda precisa ser confirmada. Verifique as instrucoes de confirmacao.");
  });

  it("maps user_banned to the deactivated-account message", () => {
    const message = getLoginErrorMessage({ name: "AuthApiError", status: 400, code: "user_banned" });
    expect(message).toBe("Sua conta esta desativada. Entre em contato com o administrador.");
  });

  it("maps a real network failure (status 0, AuthRetryableFetchError) to the connection message", () => {
    const message = getLoginErrorMessage({ name: "AuthRetryableFetchError", status: 0 });
    expect(message).toBe("Nao foi possivel conectar ao servidor. Verifique sua internet e tente novamente.");
  });

  it("maps a 5xx Auth-service outage (also AuthRetryableFetchError) to the same connection message", () => {
    const message = getLoginErrorMessage({ name: "AuthRetryableFetchError", status: 503 });
    expect(message).toBe("Nao foi possivel conectar ao servidor. Verifique sua internet e tente novamente.");
  });

  it("maps any other unrecognized non-5xx error to the generic unexpected-error message", () => {
    // status 400 here, not 5xx: AuthUnknownError is only ever thrown by
    // auth-js for a non-5xx response whose body failed to parse as JSON (see
    // node_modules/@supabase/auth-js/src/lib/fetch.ts handleError) - a 5xx
    // status is always wrapped as AuthRetryableFetchError instead, before
    // AuthUnknownError would ever be constructed.
    const message = getLoginErrorMessage({ name: "AuthUnknownError", status: 400, code: "unexpected_failure" });
    expect(message).toBe("Nao foi possivel realizar o acesso. Tente novamente em instantes.");
  });

  it("falls back to the generic unexpected-error message for a bare/empty error object", () => {
    expect(getLoginErrorMessage({})).toBe("Nao foi possivel realizar o acesso. Tente novamente em instantes.");
  });
});
