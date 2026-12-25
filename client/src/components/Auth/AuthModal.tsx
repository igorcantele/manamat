import React, { useEffect, useRef, useState } from 'react';
import { X, User, Lock, Sparkles, AlertCircle, Cloud } from 'lucide-react';
import type { AuthConfig, AuthUser } from '@shared/types';
import {
  loginAccount,
  loginWithGoogle,
  registerAccount,
} from '../../services/authClient';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

interface AuthModalProps {
  authConfig: AuthConfig;
  fullPage?: boolean;
  pendingRoomCode?: string;
  notice?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  authConfig,
  fullPage = false,
  pendingRoomCode,
  notice,
  onAuthenticated,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  // Dynamically load Google Identity Services button when GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    const clientId = authConfig.googleClientId;
    if (!clientId) return;

    let cancelled = false;
    const renderGoogleBtn = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return;
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response.credential) return;
          setBusy(true);
          setError(null);
          try {
            const user = await loginWithGoogle(response.credential);
            onAuthenticated(user);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed.');
          } finally {
            setBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'rectangular',
        text: mode === 'register' ? 'signup_with' : 'signin_with',
        width: 340,
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleBtn();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src="https://accounts.google.com/gsi/client"]'
      );
      if (existingScript) {
        existingScript.addEventListener('load', renderGoogleBtn);
      } else {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = renderGoogleBtn;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [authConfig.googleClientId, mode, onAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const user =
        mode === 'register'
          ? await registerAccount(username.trim(), password, displayName.trim() || undefined)
          : await loginAccount(username.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const cardContent = (
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md rounded-2xl border border-slate-700/90 bg-slate-950/95 p-6 shadow-2xl"
    >
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20">
            {fullPage ? <Sparkles className="h-5 w-5" /> : <Cloud className="h-4 w-4" />}
          </div>
          <div>
            <h1 className="font-display text-lg font-bold tracking-wide text-amber-300 leading-none">
              ManaMat
            </h1>
            <p className="mt-1 text-[11px] text-slate-400">
              Sign in to build decks, scan cards & join tables
            </p>
          </div>
        </div>
        {!fullPage && onClose && (
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {pendingRoomCode && (
        <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Sign in or create an account to join room{' '}
          <strong className="font-mono text-amber-300">{pendingRoomCode}</strong>.
        </div>
      )}

      {notice && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/35 p-2.5 text-xs text-amber-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{notice}</span>
        </div>
      )}

        {/* Mode Switcher */}
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 font-bold transition ${
              mode === 'login'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-lg py-2 font-bold transition ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 p-2.5 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-300">Username</label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                required
                autoComplete="username"
                minLength={3}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. planeswalker42"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Table Display Name (optional)
              </label>
              <input
                type="text"
                maxLength={30}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Name shown to opponents at the table"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="password"
                required
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={6}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-slate-100 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block font-medium text-slate-300">Confirm Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-3 pl-9 text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {busy
              ? 'Please wait...'
              : mode === 'register'
                ? 'Create Account & Sync Decks'
                : 'Sign In & Load My Decks'}
          </button>
        </form>

        {/* Google Sign-In (only rendered when GOOGLE_CLIENT_ID is configured) */}
        {authConfig.googleClientId && (
          <>
            <div className="my-4 flex items-center gap-3 text-[11px] text-slate-500">
              <div className="h-px flex-1 bg-slate-800" />
              <span>OR</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>
            <div className="flex justify-center">
              <div ref={googleBtnRef} />
            </div>
          </>
        )}

        <p className="mt-4 text-center text-[10px] text-slate-500">
          Your decks, friends, and match history are saved to your account.
        </p>
      </div>
  );

  if (fullPage) {
    return (
      <div className="playmat-surface flex min-h-[100dvh] w-full flex-col items-center justify-center p-4">
        {cardContent}
      </div>
    );
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      {cardContent}
    </div>
  );
};
