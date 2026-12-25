import {useEffect, useState, type FormEvent} from 'react';
import {motion} from 'framer-motion';
import {AlertCircle, ArrowLeft, Eye, EyeOff} from 'lucide-react';
import {APPLE_EASE, tapSpringProps} from './AppleMotion';
import {StoraLogo} from './StoraLogo';
import {ThemeToggle} from './ThemeToggle';
import {validateAuthCredentials} from '../utils/storeLogic';
import {storageAdapter} from '../services/storageAdapter';
import {fetchSupabaseStatus, logServerAuthEvent} from '../services/supabaseClient';
import type {PlanId, SellerWorkspaceData, UserAccount} from '../types';

interface AuthViewProps {
  initialMode: 'login' | 'signup';
  preferredPlan: PlanId;
  onBack: () => void;
  onAuthenticated: (
    user: UserAccount,
    workspace: SellerWorkspaceData,
    isNewSignup: boolean
  ) => void;
}

export function AuthView({
  initialMode,
  preferredPlan,
  onBack,
  onAuthenticated,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supabaseReady, setSupabaseReady] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchSupabaseStatus().then((ready) => {
      if (active) setSupabaseReady(ready);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateAuthCredentials({
      mode,
      fullName,
      email,
      password,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const result = await storageAdapter.signUp({
          fullName,
          email,
          password,
          preferredPlan,
        });
        void logServerAuthEvent({
          action: 'signup',
          userId: result.user.id,
          email: result.user.email,
          fullName: result.user.fullName,
          planId: preferredPlan,
        });
        onAuthenticated(result.user, result.workspace, true);
      } else {
        const result = await storageAdapter.signIn({email, password});
        void logServerAuthEvent({
          action: 'login',
          userId: result.user.id,
          email: result.user.email,
          fullName: result.user.fullName,
        });
        onAuthenticated(result.user, result.workspace, false);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] flex flex-col px-4 py-6 sm:py-12 pt-safe pb-safe transition-colors">
      <div className="max-w-md w-full mx-auto mb-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#424245] dark:text-[#d4d4d8] hover:text-[#1d1d1f] dark:hover:text-white min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <ThemeToggle />
      </div>

      <div className="flex-1 flex flex-col items-center justify-center">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2.5 mb-7"
        >
          <StoraLogo size={38} />
          <span className="font-semibold text-xl tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            Stora
          </span>
        </button>

        <motion.div
          initial={{opacity: 0, y: 18, scale: 0.97}}
          animate={{opacity: 1, y: 0, scale: 1}}
          transition={{duration: 0.45, ease: APPLE_EASE}}
          className="w-full max-w-md bg-white dark:bg-[#18181b] rounded-3xl p-7 sm:p-8 border border-black/[0.06] dark:border-white/[0.08] shadow-[0_12px_40px_rgba(0,0,0,0.05)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        >
          <h1 className="text-2xl font-semibold text-center text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
            {mode === 'signup' ? 'Create your Stora account' : 'Welcome back'}
          </h1>
          <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] text-center mb-6">
            {mode === 'signup'
              ? 'Launch your DM-ready storefront in minutes.'
              : 'Sign in to manage your catalog, analytics, and store.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-2xl bg-[#ff3b30]/10 dark:bg-[#ff3b30]/20 text-[#d70015] dark:text-[#ff6961] text-xs leading-relaxed flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] border border-transparent focus:border-[#0071e3] focus:bg-white dark:focus:bg-[#1f1f23] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none text-sm transition-colors"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] border border-transparent focus:border-[#0071e3] focus:bg-white dark:focus:bg-[#1f1f23] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none text-sm transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full min-h-[46px] pl-4 pr-11 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] border border-transparent focus:border-[#0071e3] focus:bg-white dark:focus:bg-[#1f1f23] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] outline-none text-sm transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <motion.button
              type="submit"
              disabled={submitting}
              {...(submitting ? {} : tapSpringProps)}
              className="w-full min-h-[48px] py-3 rounded-full bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 text-white font-medium text-sm transition-colors shadow-sm mt-2"
            >
              {submitting
                ? mode === 'signup'
                  ? 'Creating account…'
                  : 'Signing in…'
                : mode === 'signup'
                  ? 'Create Account'
                  : 'Sign In'}
            </motion.button>
          </form>

          <p className="text-xs text-center text-[#6e6e73] dark:text-[#a1a1aa] mt-6">
            {mode === 'signup' ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signup' ? 'login' : 'signup');
                setError(null);
              }}
              className="text-[#0071e3] font-medium hover:underline"
            >
              {mode === 'signup' ? 'Sign in' : 'Create one'}
            </button>
          </p>
        </motion.div>

        <p className="text-xs text-[#86868b] dark:text-[#a1a1aa] text-center max-w-sm mt-5 leading-relaxed">
          {supabaseReady
            ? 'Authentication activity is tracked securely on Supabase.'
            : 'Accounts are stored securely on this device until Supabase secrets are connected.'}
        </p>
      </div>
    </div>
  );
}
