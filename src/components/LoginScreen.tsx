import {
  AlertCircle,
  Loader2,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  onExploreDemo?: () => void;
}

export function LoginScreen({ onExploreDemo }: LoginScreenProps) {
  const {
    status,
    error,
    isSigningIn,
    isSigningOut,
    signInWithGoogle,
    signOut,
    retryProfileSync,
  } = useAuth();

  const isCheckingSession = status === 'initializing';
  const isSyncingProfile = status === 'syncing_profile';
  const isBlocked = status === 'blocked';
  const isConfigError = status === 'config_error';
  const isBusy = isSigningIn || isSigningOut || isCheckingSession || isSyncingProfile;

  const alertToneClasses = isConfigError
    ? 'border-amber-200 bg-amber-50 text-amber-950'
    : 'border-rose-200 bg-rose-50 text-rose-900';

  const alertIconClasses = isConfigError ? 'text-amber-600' : 'text-rose-600';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
      <main className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col items-start">
          <BrandLogo variant="full" theme="light" size="lg" />
          <h1 className="mt-6 font-display text-xl font-semibold tracking-tight text-slate-900">
            SupportDesk Lite
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Support ticket portal to track, submit, and manage technical support
            requests.
          </p>
        </div>

        {(isCheckingSession || isSyncingProfile) && (
          <div
            aria-busy="true"
            aria-live="polite"
            className="mt-6 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-700"
          >
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-blue-600"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium text-slate-900">
                {isCheckingSession
                  ? 'Verifying your session...'
                  : 'Setting up your account...'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {isCheckingSession
                  ? 'Please wait while we restore your session.'
                  : 'Validating your account permissions with the server.'}
              </p>
            </div>
          </div>
        )}

        {error && !isCheckingSession && !isSyncingProfile && (
          <div
            role="alert"
            className={`mt-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${alertToneClasses}`}
          >
            <AlertCircle
              className={`mt-0.5 h-5 w-5 shrink-0 ${alertIconClasses}`}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <p className="font-medium">
                {isConfigError
                  ? 'Authentication unavailable'
                  : isBlocked
                    ? 'Access blocked'
                    : 'Unable to sign in'}
              </p>
              <p className="text-xs leading-relaxed opacity-95">
                {error.message}
              </p>
              {error.code && (
                <p className="font-mono text-[11px] opacity-75">
                  Code: {error.code}
                </p>
              )}
            </div>
          </div>
        )}

        {!isCheckingSession && !isSyncingProfile && (
          <div className="mt-6 space-y-3">
            {isBlocked ? (
              <>
                {error?.canRetrySync && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void retryProfileSync()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Try again</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void signOut()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSigningOut
                      ? 'Signing out...'
                      : 'Sign out and use another account'}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isConfigError || isBusy}
                onClick={() => void signInWithGoogle()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 active:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                {isSigningIn ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>Sign in with Google</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {onExploreDemo && (
          <div className="mt-5 border-t border-slate-100 pt-5">
            <button
              type="button"
              disabled={isSigningIn || isSigningOut}
              onClick={onExploreDemo}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Play className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              <span>Explore Live Demo</span>
            </button>
            <p className="mt-2 text-center text-xs text-slate-500">
              Try an interactive sandbox with fictional data. No Google sign-in
              required.
            </p>
          </div>
        )}

        <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
          Access is restricted to authenticated SupportDesk Lite accounts.
        </div>
      </main>
    </div>
  );
}
