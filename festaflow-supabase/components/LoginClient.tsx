"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { api, ApiError } from "@/components/ui";
import { validateLoginFields, type LoginFieldErrors } from "@/lib/login-validation";
import { getLoginErrorMessage } from "@/lib/login-errors";

const EYE_ICON = (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
);

const EYE_OFF_ICON = (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61" /><path d="m2 2 20 20" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" /></svg>
);

const INACTIVE_ACCOUNT_MESSAGE = "Sua conta esta desativada. Entre em contato com o administrador.";
const UNEXPECTED_ERROR_MESSAGE = "Nao foi possivel realizar o acesso. Tente novamente em instantes.";
const inputClass = (hasError: boolean) =>
  `mt-2 w-full rounded-xl border bg-slate-950 px-4 py-3 text-white outline-none focus:border-indigo-500 ${hasError ? "border-rose-500" : "border-slate-800"}`;

export default function LoginClient() {
  const router = useRouter();
  const supabase = createSupabaseBrowserClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  // Lands here with ?expired=1 whenever api() (components/ui.tsx) catches a
  // 401 from an authenticated request - reading window.location.search
  // directly (not next/navigation's useSearchParams) avoids requiring a
  // Suspense boundary for this one flag.
  const [formError, setFormError] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("expired") === "1"
      ? "Sua sessao expirou. Faca login novamente."
      : ""
  );
  const [loading, setLoading] = useState(false);

  function updateEmail(value: string) {
    setEmail(value);
    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
    if (formError) setFormError("");
  }

  function updatePassword(value: string) {
    setPassword(value);
    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
    if (formError) setFormError("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;

    const validation = validateLoginFields(email, password);
    if (validation) {
      setFieldErrors(validation);
      setFormError("");
      return;
    }
    setFieldErrors({});
    setFormError("");
    setLoading(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) {
      setLoading(false);
      setFormError(getLoginErrorMessage(signInError));
      return;
    }

    // signInWithPassword() only proves the credentials are a valid Supabase
    // Auth account - it knows nothing about this app's own Profile table
    // (deactivated accounts, see lib/authz.ts) or the installation-wide
    // financial lock. GET /api/me runs through requireAuth(), the same check
    // every other API route uses, so a disabled account is caught here
    // instead of silently reaching /app and failing piecemeal on the first
    // data fetch (see DevLoginClient.tsx for the same pattern).
    try {
      await api("/api/me");
    } catch (err) {
      // A 423 SYSTEM_ACCESS_BLOCKED already navigated the browser to
      // /blocked inside api() itself (see handleSystemBlocked in ui.tsx) -
      // that is an intentional "valid session, installation locked" state
      // (see app/blocked/page.tsx), so the session must NOT be signed out
      // here; BlockedScreenClient owns that decision.
      if (err instanceof ApiError && err.code === "SYSTEM_ACCESS_BLOCKED") return;

      await supabase.auth.signOut();
      setLoading(false);
      setFormError(err instanceof ApiError && err.code === "PROFILE_INACTIVE" ? INACTIVE_ACCOUNT_MESSAGE : UNEXPECTED_ERROR_MESSAGE);
      return;
    }

    router.push("/app");
    router.refresh();
  }

  async function resetPassword() {
    if (!email.trim()) return setFormError("Informe o email para recuperar a senha.");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/auth/callback?next=/app` });
    setFormError(error ? getLoginErrorMessage(error) : "Email de recuperacao enviado.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <h1 className="text-3xl font-black text-white">LeeveLimpeza</h1>
        <p className="mt-2 text-sm text-slate-500">Autenticacao via Supabase Auth e dados no PostgreSQL.</p>

        <label className="mt-8 block text-xs font-black uppercase tracking-wider text-slate-500">Email</label>
        <input
          type="text"
          autoComplete="email"
          value={email}
          onChange={(e) => updateEmail(e.target.value)}
          aria-invalid={Boolean(fieldErrors.email)}
          className={inputClass(Boolean(fieldErrors.email))}
        />
        {fieldErrors.email && <p className="mt-1.5 text-xs font-bold text-rose-400">{fieldErrors.email}</p>}

        <label className="mt-4 block text-xs font-black uppercase tracking-wider text-slate-500">Senha</label>
        <div className="relative mt-2">
          <input
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => updatePassword(e.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            className={`${inputClass(Boolean(fieldErrors.password))} mt-0 pr-12`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            aria-pressed={showPassword}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition hover:text-indigo-400"
          >
            {showPassword ? EYE_OFF_ICON : EYE_ICON}
          </button>
        </div>
        {fieldErrors.password && <p className="mt-1.5 text-xs font-bold text-rose-400">{fieldErrors.password}</p>}

        <button disabled={loading} className="mt-6 w-full rounded-xl bg-indigo-600 py-3 text-sm font-black uppercase text-white disabled:opacity-60">
          {loading ? "Processando..." : "Entrar"}
        </button>

        <div className="mt-4 flex justify-end text-xs font-bold">
          <button type="button" onClick={resetPassword} className="text-slate-500 hover:text-indigo-400">Recuperar senha</button>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-600">Acesso apenas para usuarios cadastrados por um administrador.</p>
        {formError && <p className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-slate-300">{formError}</p>}
      </form>
    </main>
  );
}
