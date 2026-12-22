import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useLogin } from "@/api/auth";
import { ApiError } from "@/api/client";
import { AuthLayout, FormError } from "./AuthLayout";

export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Two-step sign-in: the server asks for a code once the password is right.
  const [askCode, setAskCode] = useState(false);
  const [code, setCode] = useState("");

  const from = (location.state as { from?: string } | null)?.from ?? "/maps";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(
      { email, password, ...(askCode ? { code } : {}) },
      {
        onSuccess: () => navigate(from, { replace: true }),
        onError: (err) => {
          if (err instanceof ApiError && err.code === "code_required") {
            setAskCode(true);
            login.reset();
          }
          setCode("");
        },
      },
    );
  };

  if (askCode) {
    return (
      <AuthLayout title="Enter your code">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormError message={login.error?.message ?? null} />
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Code</span>
            <input
              className="input text-center text-lg tracking-widest"
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={20}
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-describedby="code-help"
            />
          </label>
          <p id="code-help" className="text-sm text-slate-500">
            Open your authenticator app for the 6-digit code, or use one of your recovery codes.
          </p>
          <button
            type="submit"
            className="btn-primary w-full"
            disabled={login.isPending || !code.trim()}
          >
            {login.isPending ? "Checking…" : "Sign in"}
          </button>
        </form>
        <button
          type="button"
          className="mt-6 block w-full text-center text-sm font-medium text-brand-600 hover:underline"
          onClick={() => {
            setAskCode(false);
            setCode("");
            setPassword("");
            login.reset();
          }}
        >
          Use another account
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Sign in to MindForge">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={login.error?.message ?? null} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Email</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Password</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" className="btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        No account?{" "}
        <Link to="/register" className="font-medium text-brand-600 hover:underline">
          Create one
        </Link>
      </p>
    </AuthLayout>
  );
}
