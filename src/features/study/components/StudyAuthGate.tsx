"use client";

import React, { useState } from "react";
import type { AuthUser } from "@/domain/study/types";
import { AlertTriangleIcon, ArrowRightIcon, StudyIcon } from "@/features/atlas/components/BrandIcons";

interface StudyAuthGateProps {
  onAuthenticated: (user: AuthUser) => void;
  title?: string;
  subtitle?: string;
}

export function StudyAuthGate({
  onAuthenticated,
  title = "Sign in to your private study space",
  subtitle = "Your uploaded lecture PDFs, summaries, and question banks are private to your account.",
}: StudyAuthGateProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [aiDisclosureAccepted, setAiDisclosureAccepted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { email, displayName, password, aiDisclosureAccepted }
          : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Authentication failed. Please check your details.");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("Network error while connecting to the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ar-auth-card" data-testid="study-auth-gate">
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <span className="ar-module-icon" aria-hidden="true">
          <StudyIcon size={20} />
        </span>
        <div>
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>{title}</h2>
          <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--color-text-secondary)" }}>
            {subtitle}
          </p>
        </div>
      </div>

      <div className="ar-auth-tabs" role="tablist" aria-label="Account mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={`ar-auth-tab ${mode === "login" ? "is-active" : ""}`}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          data-testid="auth-tab-login"
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          className={`ar-auth-tab ${mode === "register" ? "is-active" : ""}`}
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          data-testid="auth-tab-register"
        >
          Create account
        </button>
      </div>

      <form className="ar-form-stack" onSubmit={handleSubmit}>
        {mode === "register" && (
          <label className="ar-config-field">
            <span className="ar-config-label">Full name</span>
            <input
              type="text"
              className="ar-input"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Maria Santos"
              data-testid="auth-name-input"
            />
          </label>
        )}

        <label className="ar-config-field">
          <span className="ar-config-label">Email address</span>
          <input
            type="email"
            className="ar-input"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@vetcollege.edu"
            data-testid="auth-email-input"
          />
        </label>

        <label className="ar-config-field">
          <span className="ar-config-label">Password</span>
          <input
            type="password"
            className="ar-input"
            required
            minLength={mode === "register" ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === "register" ? "At least 8 characters" : "Enter your password"
            }
            data-testid="auth-password-input"
          />
        </label>

        {mode === "register" && (
          <label className="ar-checkbox-row">
            <input
              type="checkbox"
              checked={aiDisclosureAccepted}
              onChange={(e) => setAiDisclosureAccepted(e.target.checked)}
              required
              data-testid="auth-disclosure-checkbox"
            />
            <span>
              I understand that when I generate AI summaries or new questions, relevant excerpts
              from my selected PDFs are sent securely to Google Gemini API. My PDFs remain private
              to my account and can be deleted at any time.
            </span>
          </label>
        )}

        {error && (
          <div className="ar-config-warning" role="alert" data-testid="auth-error">
            <AlertTriangleIcon size={16} />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="ar-btn ar-btn-primary"
          disabled={submitting}
          data-testid="auth-submit-btn"
        >
          <span>
            {submitting
              ? "Please wait..."
              : mode === "register"
                ? "Create study account"
                : "Sign in"}
          </span>
          <ArrowRightIcon size={15} />
        </button>
      </form>

      <p style={{ margin: 0, fontSize: "12px", color: "var(--color-text-secondary)" }}>
        The built-in 2D and 3D canine anatomy atlas remains freely accessible without signing in.
      </p>
    </div>
  );
}
