"use client";

import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
}

interface AuthGateProps {
  user: SessionUser | null | undefined;
  onUserChange: (user: SessionUser | null) => void;
  children: ReactNode;
}

export default function AuthGate({ user, onUserChange, children }: AuthGateProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  function switchMode() {
    setError("");
    setMode(mode === "login" ? "register" : "login");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to restore session");
        return (await res.json()) as { user: SessionUser | null };
      })
      .then((data) => {
        if (active) onUserChange(data.user);
      })
      .catch(() => {
        if (active) onUserChange(null);
      });
    return () => {
      active = false;
    };
  }, [onUserChange]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const body =
        mode === "register"
          ? { email, password, name }
          : { email, password };
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { user?: SessionUser; error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      onUserChange(data.user ?? null);
    } catch {
      setError("Could not reach the server");
    } finally {
      setSubmitting(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onUserChange(null);
  }

  if (user === undefined) {
    return (
      <main className="auth-gate" aria-busy="true">
        <div className="auth-card auth-card--loading">
          <span className="auth-brand__title">AGENT TOWN</span>
          <p className="auth-loading">
            Waking the town<span className="pixel-cursor">_</span>
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    const isLogin = mode === "login";
    return (
      <main className="auth-gate">
        <form className="auth-card" onSubmit={submit}>
          <header className="auth-brand">
            <span className="auth-brand__title">AGENT TOWN</span>
            <span className="auth-brand__subtitle">A pixel office where AI agents work</span>
          </header>

          <h1 className="auth-title">{isLogin ? "Sign in" : "Create account"}</h1>

          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="auth-fields">
            {!isLogin && (
              <label className="auth-field">
                <span className="auth-field__label">Name</span>
                <input
                  ref={firstFieldRef}
                  className="auth-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                />
              </label>
            )}
            <label className="auth-field">
              <span className="auth-field__label">Email</span>
              <input
                ref={isLogin ? firstFieldRef : undefined}
                className="auth-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
                placeholder="you@company.com"
              />
            </label>
            <label className="auth-field">
              <span className="auth-field__label">Password</span>
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isLogin ? "current-password" : "new-password"}
                minLength={isLogin ? undefined : 8}
                required
                placeholder={isLogin ? "" : "At least 8 characters"}
              />
            </label>
          </div>

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? "Working…" : isLogin ? "Enter Town" : "Create account"}
          </button>

          <button type="button" className="auth-switch" onClick={switchMode}>
            {isLogin ? "New here? Create an account" : "Already have an account? Sign in"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="auth-app">
      <div className="auth-account" title={user.email}>
        <span className="auth-account__dot" aria-hidden="true" />
        <span className="auth-account__name">{user.name || user.email}</span>
        <button type="button" className="auth-account__logout" onClick={logout}>
          Log out
        </button>
      </div>
      {children}
    </div>
  );
}
