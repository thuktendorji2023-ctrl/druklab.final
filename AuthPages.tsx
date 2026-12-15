import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Minus,
  Shield,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { authGatewayUrl, supabase, supabaseReady } from '@/lib/supabase';
import { signInLocalWithPassword, signUpLocal } from '@/lib/localStore';
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  consumePostLoginRedirect,
  normalizeLoginError,
  recordFailedLoginAttempt,
  sanitizeRedirectPath,
  savePostLoginRedirect,
  validateEmail,
  validatePassword,
} from '@/lib/security';

const IS_FILE_PROTOCOL = typeof window !== 'undefined' && window.location.protocol === 'file:';
const RAW_BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const BASE = RAW_BASE === '.' ? '' : RAW_BASE;

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81Z" fill="#4285F4" />
      <path d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A12 12 0 0 0 12 24Z" fill="#34A853" />
      <path d="M5.27 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.29a12 12 0 0 0 0 10.76l3.98-3.1Z" fill="#FBBC05" />
      <path d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0 7.32 0 3.26 2.69 1.29 6.62l3.98 3.1C6.22 6.87 8.87 4.75 12 4.75Z" fill="#EA4335" />
    </svg>
  );
}

function AuthBrand() {
  return (
    <div className="auth-brand">
      <span className="brand-mark big">
        <Minus size={18} />
        <Minus size={18} />
      </span>
      <span>Druk Lab</span>
      <small>Projects &amp; Learning</small>
    </div>
  );
}

export function AuthPage({
  initialMode,
  redirectTo,
  notice,
  onClearNotice,
  onNavigate,
}: {
  initialMode: 'login' | 'signup';
  redirectTo?: string | null;
  notice?: string | null;
  onClearNotice?: () => void;
  onNavigate: (path: string) => void;
}) {
  const { user, refreshLocalAuth } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setFieldErrors({});
    setFormError(null);
    setSuccess(null);
  }, [initialMode]);

  useEffect(() => {
    if (user) {
      const target = consumePostLoginRedirect(redirectTo);
      onClearNotice?.();
      onNavigate(target);
    }
  }, [user, redirectTo, onClearNotice, onNavigate]);

  const validateFields = (): boolean => {
    const nextErrors: { email?: string; password?: string; confirmPassword?: string } = {};
    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;

    const passErr = validatePassword(password, mode);
    if (passErr) nextErrors.password = passErr;

    if (mode === 'signup' && password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleLogin = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const rate = checkLoginRateLimit(normalizedEmail);
    if (!rate.allowed) {
      setFormError(
        `Too many login attempts. Please wait ${Math.ceil(rate.retryAfterSeconds / 60)} minute(s) and try again.`,
      );
      return;
    }

    setLoading(true);
    try {
      if (!supabaseReady) {
        const res = await signInLocalWithPassword(normalizedEmail, password);
        if (!res.ok) {
          setFormError(res.error ?? 'Invalid email or password.');
          return;
        }
        refreshLocalAuth?.();
        return;
      }

      if (authGatewayUrl) {
        const resp = await fetch(`${authGatewayUrl.replace(/\/$/, '')}/login`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password }),
        });
        const payload = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          recordFailedLoginAttempt(normalizedEmail);
          setFormError(typeof payload.error === 'string' ? payload.error : 'Invalid email or password.');
          return;
        }
        if (payload.session?.access_token && payload.session?.refresh_token) {
          await supabase.auth.setSession({
            access_token: payload.session.access_token,
            refresh_token: payload.session.refresh_token,
          });
        }
        clearLoginRateLimit(normalizedEmail);
        return;
      }

      const { error: authError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (authError) {
        const nextRate = recordFailedLoginAttempt(normalizedEmail);
        if (nextRate.locked) {
          setFormError('Too many login attempts. Please wait 15 minutes and try again.');
        } else {
          setFormError(normalizeLoginError(authError.message));
        }
        return;
      }

      clearLoginRateLimit(normalizedEmail);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim() || normalizedEmail.split('@')[0];

    setLoading(true);
    try {
      if (!supabaseReady) {
        const res = await signUpLocal(normalizedEmail, password, cleanName);
        if (!res.ok) {
          setFormError(res.error ?? 'Unable to create account with those details.');
          return;
        }
        refreshLocalAuth?.();
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { display_name: cleanName },
          emailRedirectTo: IS_FILE_PROTOCOL
            ? undefined
            : `${window.location.origin}${BASE}/login`,
        },
      });

      if (signUpError) {
        // Non-enumerating error message
        setFormError('Unable to complete sign up with those details. Please check your input or log in.');
        return;
      }

      if (data.session) {
        return;
      }

      // Supabase returns user with identities=[] when email is already registered (obfuscated)
      // or requires email verification — always show a generic non-enumerating confirmation.
      setSuccess(
        'If this email is eligible, your account has been created. Please check your email to confirm before logging in.',
      );
    } finally {
      setLoading(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);
    if (!validateFields()) return;
    if (mode === 'login') {
      await handleLogin();
    } else {
      await handleSignup();
    }
  };

  const googleSignIn = async () => {
    setFormError(null);
    if (IS_FILE_PROTOCOL) {
      setFormError(
        'Continue with Google cannot redirect back to a file:// page. Run "npm run dev" and open http://localhost:5173 (or deploy over HTTPS) with Supabase Google OAuth enabled.',
      );
      return;
    }
    if (!supabaseReady) {
      setFormError(
        'Continue with Google requires Supabase credentials in .env (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). Use email and password below in local preview mode.',
      );
      return;
    }
    if (redirectTo) {
      savePostLoginRedirect(sanitizeRedirectPath(redirectTo));
    }
    setLoading(true);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${BASE}/login` },
    });
    if (oauthError) {
      setLoading(false);
      setFormError('Unable to start Google sign-in. Please try again.');
    }
  };

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setFieldErrors({});
    setFormError(null);
    setSuccess(null);
    const suffix = redirectTo ? `?redirect=${encodeURIComponent(sanitizeRedirectPath(redirectTo))}` : '';
    onNavigate((next === 'login' ? '/login' : '/signup') + suffix);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <AuthBrand />
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          {mode === 'login' ? 'WELCOME BACK' : 'CREATE ACCOUNT'}
        </p>
        <h1>{mode === 'login' ? 'Log in' : 'Create your account'}</h1>
        <p className="lead">
          {mode === 'login'
            ? 'Access your personal workspace, communities, and Public projects and learning.'
            : 'Create an account to document your projects and learning — Private by default, Community or Public when you choose.'}
        </p>

        {notice && (
          <div className="auth-notice" role="status">
            <AlertCircle size={16} />
            <span>{notice}</span>
          </div>
        )}

        <button
          className="google-button"
          type="button"
          onClick={googleSignIn}
          disabled={loading}
        >
          <GoogleIcon />
          Continue with Google
        </button>

        <div className="auth-divider">
          <span>or</span>
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode === 'signup' && (
            <label>
              <span>Display name</span>
              <input
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
            </label>
          )}

          <label>
            <span>Email</span>
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={Boolean(fieldErrors.email)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="you@example.com"
            />
            {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
          </label>

          <label>
            <span className="label-row">
              <span>Password</span>
              {mode === 'login' && (
                <button
                  type="button"
                  className="forgot-link"
                  onClick={() => onNavigate('/forgot-password')}
                >
                  Forgot password?
                </button>
              )}
            </span>
            <div className="password-field">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                aria-invalid={Boolean(fieldErrors.password)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
          </label>

          {mode === 'signup' && (
            <label>
              <span>Confirm password</span>
              <div className="password-field">
                <input
                  required
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((p) => ({ ...p, confirmPassword: undefined }));
                    }
                  }}
                  placeholder="Re-enter your password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <span className="field-error">{fieldErrors.confirmPassword}</span>
              )}
            </label>
          )}

          {formError && (
            <p className="form-error" role="alert">
              <AlertCircle size={15} /> {formError}
            </p>
          )}
          {success && (
            <p className="form-success" role="status">
              <Check size={15} /> {success}
            </p>
          )}

          <button className="dark-button" type="submit" disabled={loading}>
            {loading && <Loader2 size={16} className="spin" />}
            {loading
              ? mode === 'login'
                ? 'Logging in...'
                : 'Creating account...'
              : mode === 'login'
                ? 'Log in'
                : 'Create account'}
          </button>

          {!supabaseReady && (
            <div className="local-mode-hint">
              <Shield size={14} />
              <span>
                Local preview mode active (Supabase <code>.env</code> not configured). Passwords are hashed locally with PBKDF2.
              </span>
            </div>
          )}
        </form>

        <div className="auth-switch">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
          <button type="button" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </div>

        <button type="button" className="back-link auth-back" onClick={() => onNavigate('/')}>
          <ArrowLeft size={16} /> Back to home
        </button>
      </div>
    </div>
  );
}

export function ForgotPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }
    setEmailError(null);
    setLoading(true);
    try {
      if (supabaseReady) {
        await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}${BASE}/reset-password`,
        });
      }
      // Always show identical generic confirmation to prevent email enumeration
      setSubmitted(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <AuthBrand />
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          ACCOUNT RECOVERY
        </p>
        <h1>Forgot password?</h1>
        <p className="lead">
          Enter your email address and we&apos;ll send you instructions to reset your password.
        </p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label>
            <span>Email</span>
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              aria-invalid={Boolean(emailError)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              placeholder="you@example.com"
            />
            {emailError && <span className="field-error">{emailError}</span>}
          </label>

          {submitted && (
            <p className="form-success" role="status">
              <Check size={15} /> If an account exists for that email, we&apos;ve sent password reset instructions.
            </p>
          )}

          <button className="dark-button" type="submit" disabled={loading}>
            {loading && <Loader2 size={16} className="spin" />}
            {loading ? 'Sending...' : 'Send reset link'}
          </button>
        </form>

        <button type="button" className="back-link auth-back" onClick={() => onNavigate('/login')}>
          <ArrowLeft size={16} /> Back to log in
        </button>
      </div>
    </div>
  );
}

export function ResetPasswordPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const passErr = validatePassword(password, 'signup');
    if (passErr) {
      setError(passErr);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!supabaseReady) {
      setError('Password reset requires Supabase to be configured.');
      return;
    }
    setLoading(true);
    const { error: updateErr } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateErr) {
      setError('Your reset link may have expired. Please request a new one.');
      return;
    }
    setSuccess(true);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <AuthBrand />
        <p className="eyebrow">
          <span className="eyebrow-dot" />
          UPDATE PASSWORD
        </p>
        <h1>Set a new password</h1>
        <p className="lead">Choose a strong password of at least 8 characters.</p>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label>
            <span>New password</span>
            <div className="password-field">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>

          <label>
            <span>Confirm new password</span>
            <input
              required
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
            />
          </label>

          {error && (
            <p className="form-error" role="alert">
              <AlertCircle size={15} /> {error}
            </p>
          )}
          {success && (
            <p className="form-success" role="status">
              <Check size={15} /> Password updated! You can now continue.
            </p>
          )}

          {success ? (
            <button type="button" className="dark-button" onClick={() => onNavigate('/')}>
              Continue to Druk Lab
            </button>
          ) : (
            <button className="dark-button" type="submit" disabled={loading}>
              {loading && <Loader2 size={16} className="spin" />}
              {loading ? 'Updating...' : 'Update password'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
