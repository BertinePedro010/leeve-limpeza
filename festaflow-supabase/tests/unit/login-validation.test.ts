import { describe, it, expect } from "vitest";
import { validateLoginFields } from "@/lib/login-validation";

describe("validateLoginFields (lib/login-validation.ts)", () => {
  it("accepts a well-formed email and a non-empty password", () => {
    expect(validateLoginFields("user@example.com", "secret123")).toBeNull();
  });

  it("accepts an uppercase email unchanged - case is not a validation concern here", () => {
    expect(validateLoginFields("USER@EXAMPLE.COM", "secret123")).toBeNull();
  });

  it("flags both fields with the combined message when both are empty", () => {
    expect(validateLoginFields("", "")).toEqual({
      email: "Preencha seu e-mail e sua senha.",
      password: "Preencha seu e-mail e sua senha.",
    });
  });

  it("flags only email when password is filled but email is empty", () => {
    expect(validateLoginFields("", "secret123")).toEqual({ email: "Informe seu e-mail." });
  });

  it("flags only email when email is only whitespace", () => {
    expect(validateLoginFields("   ", "secret123")).toEqual({ email: "Informe seu e-mail." });
  });

  it("flags only password when email is filled but password is empty", () => {
    expect(validateLoginFields("user@example.com", "")).toEqual({ password: "Informe sua senha." });
  });

  it("flags leading/trailing spaces in the email before checking its format", () => {
    expect(validateLoginFields(" user@example.com", "secret123")).toEqual({ email: "Verifique os espacos no e-mail informado." });
    expect(validateLoginFields("user@example.com ", "secret123")).toEqual({ email: "Verifique os espacos no e-mail informado." });
  });

  it("flags a malformed email once it is already trimmed", () => {
    expect(validateLoginFields("not-an-email", "secret123")).toEqual({ email: "Digite um endereco de e-mail valido." });
    expect(validateLoginFields("user@nodot", "secret123")).toEqual({ email: "Digite um endereco de e-mail valido." });
    expect(validateLoginFields("@example.com", "secret123")).toEqual({ email: "Digite um endereco de e-mail valido." });
  });
});
