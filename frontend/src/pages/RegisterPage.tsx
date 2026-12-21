import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useRegister } from "@/api/auth";
import { ApiError } from "@/api/client";
import { AuthLayout, FormError } from "./AuthLayout";

function describe(err: Error | null): string | null {
  if (!err) return null;
  if (err instanceof ApiError && err.code === "validation_error") {
    return "Check your details: a valid email and a password of at least 8 characters.";
  }
  return err.message;
}

export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setLocalError("Password must be at least 8 characters.");
      return;
    }
    setLocalError(null);
    register.mutate(
      { email, password, display_name: displayName },
      { onSuccess: () => navigate("/maps", { replace: true }) },
    );
  };

  return (
    <AuthLayout title="Create your account">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={localError ?? describe(register.error)} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Name</span>
          <input
            className="input"
            autoComplete="name"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </label>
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
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" className="btn-primary w-full" disabled={register.isPending}>
          {register.isPending ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
