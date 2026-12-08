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

/** Townsfolk that idle on the title screen, same sheets the office uses. */
const TITLE_CAST = [
  { path: "/characters/Premade_Character_48x48_02.png", x: 4 },
  { path: "/characters/Premade_Character_48x48_03.png", x: 22 },
  { path: "/characters/Premade_Character_48x48_09.png", x: 46 },
  { path: "/characters/Premade_Character_48x48_04.png", x: 70 },
  { path: "/characters/Premade_Character_48x48_05.png", x: 88 },
];

/** Idle-down frames share cols 18-20 of row 1 on every 56-col sheet. */
function AuthCharacter({ path, x, delay }: { path: string; x: number; delay: number }) {
  return (
    <div
      className="auth-char"
      style={{
        left: `${x}%`,
        animationDelay: `${delay}s`,
        backgroundImage: `url(${path})`,
      }}
      aria-hidden="true"
    />
  );
}

export default function AuthGate({ user, onUserChange, children }: AuthGateProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (user === null) firstFieldRef.current?.focus();
  }, [user, mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const body = mode === "register" ? { email, password, name } : { email, password };
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { user?: SessionUser; error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed. Try again.");
        return;
      }
      onUserChange(data.user ?? null);
    } catch {
      setError("Could not reach the server. Is it running?");
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode() {
    setError("");
    setMode(mode === "login" ? "register" : "login");
  }

  async function logout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      onUserChange(null);
    }
  }

  if (user === undefined) {
    return (
      <main className="auth-gate" aria-busy="true">
        <div className="auth-stage" aria-hidden="true">
          <div className="auth-floor" />
          <AuthCharacter path="/characters/Premade_Character_48x48_09.png" x={46} delay={0} />
        </div>
        <div className="auth-card auth-card--loading">
          <span className="auth-loading">
            Waking the town<span className="pixel-cursor">_</span>
          </span>
        </div>
      </main>
    );
  }

  if (!user) {
    const isLogin = mode === "login";
    return (
      <main className="auth-gate">
        {/* Title-screen world: floor line + idling townsfolk */}
        <div className="auth-stage" aria-hidden="true">
          <div className="auth-floor" />
          {TITLE_CAST.map((cast, index) => (
            <AuthCharacter key={cast.path} path={cast.path} x={cast.x} delay={-index * 0.35} />
          ))}
        </div>

        <form
          key={`${mode}-${error}`}
          className={`auth-card${error ? " auth-card--shake" : ""}`}
          onSubmit={submit}
        >
          <header className="auth-brand">
            <span className="auth-logo">AGENT TOWN</span>
            <span className="auth-tagline">A pixel office where AI agents work</span>
          </header>

          <div className="auth-body">
            <h1 className="auth-title">{isLogin ? "Sign in" : "New resident"}</h1>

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
              {submitting ? "Working…" : isLogin ? "► Enter Town" : "► Move in"}
            </button>

            <button type="button" className="auth-switch" onClick={switchMode}>
              {isLogin ? "New here? Create an account" : "Already a resident? Sign in"}
            </button>
          </div>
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
