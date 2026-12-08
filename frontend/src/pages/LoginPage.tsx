import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, FlaskConical, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { authApi, ApiError } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { DemoAccount } from '../types';

export function LoginPage() {
  const { login, user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('doctor@livercare.demo');
  const [password, setPassword] = useState('LiverCare@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    authApi
      .demoAccounts()
      .then((res) => {
        if (res.enabled) setDemoAccounts(res.accounts);
      })
      .catch(() => {
        /* ignore */
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      addToast('Signed in to LiverCare AI', 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to sign in.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 px-4 py-10 flex items-center justify-center">
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Clinical Brand & Sign-in */}
        <Card className="lg:col-span-6 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">LiverCare AI</h1>
              <p className="text-xs font-medium text-blue-700">
                Multi-Agent Clinical Intelligence &amp; Hospital Workflow Platform
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950 flex items-start gap-2">
            <FlaskConical className="h-4 w-4 shrink-0 text-sky-700 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Synthetic Demo Mode:</strong> Authorised sandbox using fictional liver hospital
              records. Clinical decisions remain under qualified physician supervision.
            </span>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                Hospital Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {errorMsg}
              </div>
            )}

            <Button type="submit" className="w-full" loading={submitting}>
              <Lock className="h-4 w-4" aria-hidden="true" />
              Sign In Securely
            </Button>
          </form>
        </Card>

        {/* Right RBAC Demo Role Selector */}
        <Card className="lg:col-span-6 p-6 sm:p-8 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Role-Based Access Test Accounts (Synthetic)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Select a hospital role to inspect least-privilege permissions &amp; de-identification.
              </p>
            </div>
            <UserCheck className="h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 flex-1 overflow-y-auto">
            {demoAccounts.map((acc) => {
              const selected = email === acc.email;
              return (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('LiverCare@2026');
                    setErrorMsg('');
                  }}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-blue-600 bg-blue-50/80 shadow-2xs'
                      : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900">{acc.role_display_name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600 truncate">{acc.full_name}</p>
                  <p className="mt-1 font-mono-clinical text-[11px] text-blue-700 truncate">
                    {acc.email}
                  </p>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[11px] text-slate-500">
            Default demo password pre-filled on role selection. Researchers are automatically restricted
            to de-identified consented subjects (<span className="font-mono-clinical">DEID-*</span>).
          </p>
        </Card>
      </div>
    </div>
  );
}
