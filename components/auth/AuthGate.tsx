"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";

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
        <div className="auth-gate__card">Loading...</div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="auth-gate">
        <form className="auth-gate__card" onSubmit={submit}>
          <div className="auth-gate__brand">AGENT TOWN</div>
          <h1>{mode === "login" ? "Sign in" : "Create account"}</h1>
          {mode === "register" ? (
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
            </label>
          ) : null}
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : undefined}
              required
            />
          </label>
          {error ? <div className="auth-gate__error" role="alert">{error}</div> : null}
          <button type="submit" disabled={submitting}>
            {submitting ? "Working..." : mode === "login" ? "Enter Town" : "Register"}
          </button>
          <button
            type="button"
            className="auth-gate__switch"
            onClick={() => {
              setError("");
              setMode(mode === "login" ? "register" : "login");
            }}
          >
            {mode === "login" ? "Create a new account" : "Already have an account"}
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="auth-app">
      <div className="auth-account-bar">
        <span>{user.name || user.email}</span>
        <button type="button" onClick={logout}>Logout</button>
      </div>
      {children}
    </div>
  );
}
