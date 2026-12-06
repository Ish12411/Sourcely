"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient, isAuthConfigured } from "@/lib/supabase/client";

type Mode = "signin" | "signup";

/**
 * Turn Supabase auth errors into something a student can act on. The raw
 * strings are written for developers and several of them are actively
 * misleading in a UI ("Invalid login credentials" for a typo'd email).
 */
function humanise(message: string, mode: Mode): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) {
    return "That email and password don't match an account.";
  }
  if (m.includes("already registered") || m.includes("already been registered")) {
    return "There's already an account with that email. Switch to signing in.";
  }
  if (m.includes("password should be at least")) {
    return "Passwords need to be at least 6 characters.";
  }
  if (m.includes("banned")) {
    // Set from the /admin reports queue, for breaking the rules in a group thread.
    return "This account has been suspended for breaking Sourcely's rules. If you think that's a mistake, email ishrao1204@hotmail.com.";
  }
  if (m.includes("rate limit") || m.includes("over_email_send_rate_limit")) {
    return "Too many sign-ups in the last hour. Wait a while and try again.";
  }
  if (m.includes("email not confirmed")) {
    return "That account still needs confirming. Check your inbox for the confirmation link.";
  }
  return message || (mode === "signup" ? "Couldn't create that account." : "Couldn't sign in.");
}

export default function LoginForm({
  next,
  initialError,
  deleted,
}: {
  next: string;
  initialError: string | null;
  deleted: boolean;
}) {
  const router = useRouter();

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [busy, setBusy] = useState<null | "email">(null);
  // A ?error=... in the address is shown, rather than dropped silently.
  const [error, setError] = useState<string | null>(initialError);
  // After an in-app account deletion the dialog lands here with ?deleted=1;
  // saying so plainly confirms the deletion actually went through.
  const [notice, setNotice] = useState<string | null>(
    deleted ? "Your account and all its threads have been deleted." : null
  );

  const configured = isAuthConfigured();


  async function withEmail(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    setBusy("email");

    try {
      const supabase = createClient();

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          // A record of the 13+ confirmation, kept with the account.
          options: {
            data: { age_13_plus_confirmed_at: new Date().toISOString(), terms_accepted_at: new Date().toISOString() },
          },
        });
        if (error) throw error;
        // With email confirmation switched off, signUp returns a live session
        // and we go straight in. With it on, there is no session yet.
        if (!data.session) {
          setNotice("Check your email for a confirmation link, then sign in.");
          setMode("signin");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }

      // refresh() so the server re-renders with the new session cookie before
      // navigating; push() alone can land on a page that still thinks nobody
      // is signed in.
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(humanise(err instanceof Error ? err.message : String(err), mode));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        // max(): 24px normally, but never less than the notch in landscape.
        padding: "max(24px, var(--safe-top)) max(24px, var(--safe-right)) max(24px, var(--safe-bottom)) max(24px, var(--safe-left))",
        background: "var(--color-paper)",
      }}
    >
      <div style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ marginBottom: 30 }}>
          <div style={{ font: "400 1.75rem/1 var(--font-display)", letterSpacing: "-0.02em" }}>
            Sourcely
            <sup
              style={{
                font: "500 0.6875rem/1 var(--font-mono)",
                color: "var(--color-mark)",
                verticalAlign: "super",
              }}
            >
              1
            </sup>
          </div>
          <p
            style={{
              margin: "12px 0 0",
              font: "400 0.9375rem/1.6 var(--font-serif)",
              color: "var(--body-secondary)",
              maxWidth: "34ch",
            }}
          >
            {mode === "signin"
              ? "Sign in to reach your threads and the ones shared with you."
              : "Create an account to keep your threads and share them."}
          </p>
        </div>

        {!configured && (
          <div
            style={{
              padding: "12px 14px",
              marginBottom: 20,
              background: "var(--mark-tint)",
              borderLeft: "1px solid var(--color-mark)",
              font: "400 0.8125rem/1.6 var(--font-sans)",
              color: "var(--color-ink-prose)",
            }}
          >
            Sign-in is not configured yet. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then restart the server.
          </div>
        )}


        <form onSubmit={withEmail} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "block" }}>
            <span className="section-label" style={{ display: "block", marginBottom: 6 }}>
              Email
            </span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!configured || busy !== null}
              style={fieldStyle}
            />
          </label>

          <label style={{ display: "block" }}>
            <span className="section-label" style={{ display: "block", marginBottom: 6 }}>
              Password
            </span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!configured || busy !== null}
              style={fieldStyle}
            />
            {mode === "signup" && (
              <span
                className="mono-meta"
                style={{ display: "block", marginTop: 6, color: "var(--meta-dim)" }}
              >
                at least 6 characters
              </span>
            )}
          </label>

          {error && (
            <p
              role="alert"
              style={{
                margin: 0,
                padding: "10px 12px",
                background: "var(--mark-tint)",
                borderLeft: "1px solid var(--color-mark)",
                font: "400 0.8125rem/1.6 var(--font-sans)",
                color: "var(--color-ink-prose)",
              }}
            >
              {error}
            </p>
          )}

          {notice && (
            <p
              role="status"
              style={{
                margin: 0,
                padding: "10px 12px",
                background: "var(--color-paper-sunk)",
                font: "400 0.8125rem/1.6 var(--font-sans)",
                color: "var(--color-ink-prose)",
              }}
            >
              {notice}
            </p>
          )}

          {/* The privacy policy says Sourcely isn't for children under 13, and
              the App Store age rating is 13+; sign-up says so and asks for a
              tick rather than leaving it in the small print. */}
          {mode === "signup" && (
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                font: "400 0.8125rem/1.5 var(--font-sans)",
                color: "var(--body-secondary)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                required
                checked={ageConfirmed}
                onChange={(e) => setAgeConfirmed(e.target.checked)}
                disabled={!configured || busy !== null}
                style={{ flex: "none", width: 18, height: 18, marginTop: 1, accentColor: "var(--color-ink)" }}
              />
              <span>
                I&apos;m 13 or older, and I agree to the{" "}
                <a href="/terms" style={{ color: "var(--color-ink)" }}>
                  terms
                </a>{" "}
                and{" "}
                <a href="/privacy" style={{ color: "var(--color-ink)" }}>
                  privacy policy
                </a>
                .
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={!configured || busy !== null || (mode === "signup" && !ageConfirmed)}
            className="btn-primary"
            style={{ width: "100%", padding: "11px 15px" }}
          >
            <span key={`${mode}-${busy === "email"}`} className="label-swap">
              {busy === "email"
                ? mode === "signup"
                  ? "Creating account…"
                  : "Signing in…"
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}
            </span>
          </button>
        </form>

        <p style={{ margin: "18px 0 0", font: "400 0.8125rem/1.6 var(--font-sans)", color: "var(--meta)" }}>
          {mode === "signin" ? "No account yet? " : "Already have an account? "}
          <button
            type="button"
            className="ink-action"
            style={{ font: "500 0.8125rem/1 var(--font-sans)" }}
            onClick={() => {
              setMode(mode === "signin" ? "signup" : "signin");
              setError(null);
              setNotice(null);
            }}
          >
            {mode === "signin" ? "Create one" : "Back to sign in"}
          </button>
        </p>

        <p style={{ margin: "28px 0 0", font: "400 var(--step-label)/1.5 var(--font-sans)", color: "var(--meta)" }}>
          <a href="/privacy" className="ink-action" style={{ fontSize: "inherit" }}>
            Privacy
          </a>
          {" · "}
          <a href="/terms" className="ink-action" style={{ fontSize: "inherit" }}>
            Terms
          </a>
          {" — what's stored, who handles it, and how to delete it."}
        </p>
      </div>
    </main>
  );
}

const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  background: "var(--color-paper-raised)",
  border: "1px solid var(--control-border)",
  borderRadius: "var(--radius-control)",
  font: "400 0.9375rem/1.4 var(--font-sans)",
  color: "var(--color-ink)",
};
