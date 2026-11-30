"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { login, register } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auth failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md panel rounded-lg p-4 sm:p-6">
      <h1 className="mb-1 text-xl font-semibold sm:text-2xl">
        {mode === "login" ? "Sign in" : "Create account"}
      </h1>
      <p className="mb-4 text-sm text-[var(--muted)]">
        Secure JWT auth for portfolio, alerts, and settings.
      </p>
      <form onSubmit={submit} className="space-y-3">
        {mode === "register" && (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            required
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          />
        )}
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          required
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (min 8)"
          required
          minLength={8}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
        />
        {error && <div className="text-sm text-[var(--danger)]">{error}</div>}
        <button
          disabled={loading}
          className="w-full rounded-md bg-[var(--accent)] py-2 font-medium text-black disabled:opacity-50"
        >
          {loading ? "Please wait…" : mode === "login" ? "Sign in" : "Register"}
        </button>
      </form>
      <button
        className="mt-4 text-sm text-[var(--muted)] hover:text-white"
        onClick={() => setMode(mode === "login" ? "register" : "login")}
      >
        {mode === "login" ? "Need an account? Register" : "Have an account? Sign in"}
      </button>
    </div>
  );
}
