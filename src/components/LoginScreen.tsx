import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { DEFAULT_BRANDS } from '../types/erp';

const SYSTEM_WORDMARK_LOGO = '/assets/aistudio/360_Logo_-_Black_Text__PNG__a57518a5_a57518a5.png';

interface LoginScreenProps {
  tursoConfigured: boolean;
  r2Configured: boolean;
  needsAdminSetup: boolean;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onClaimAdmin: (name: string, email: string, password: string) => Promise<void>;
  authError: string | null;
}

export function LoginScreen({
  tursoConfigured,
  r2Configured,
  needsAdminSetup,
  onEmailSignIn,
  onClaimAdmin,
  authError,
}: LoginScreenProps) {
  const [setupMode, setSetupMode] = useState(needsAdminSetup);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    try {
      if (setupMode && needsAdminSetup) {
        await onClaimAdmin(fullName.trim() || 'Administrator', email.trim(), password);
      } else {
        await onEmailSignIn(email.trim(), password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row">
      {/* Left Brand Column — Pure White with Corporate Red Accents */}
      <div className="lg:w-1/2 flex flex-col justify-between p-5 sm:p-10 lg:p-14 bg-white border-b lg:border-b-0 lg:border-r border-red-100 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-brand-600" aria-hidden="true" />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="h-14 w-56 sm:w-64 overflow-hidden inline-flex items-center justify-start">
            <img
              src={SYSTEM_WORDMARK_LOGO}
              alt="360 MANAGEMENT — Solutions Beyond Boundaries"
              className="w-full h-auto scale-[1.34] object-contain mix-blend-multiply"
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className={`px-2.5 py-1 rounded-md border ${
                tursoConfigured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-brand-700'
              }`}
            >
              {tursoConfigured ? 'Cloud Workspace Ready' : 'System Setup Required'}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border ${
                r2Configured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              {r2Configured ? 'Document Vault Ready' : 'Vault Standby'}
            </span>
          </div>
        </div>

        <div className="my-8 sm:my-12 max-w-lg space-y-5 sm:space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-600">
            <span className="w-2 h-2 rounded-full bg-brand-600" />
            <span>Enterprise Accounting &amp; Multi-Brand ERP</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
            QuickBooks-grade double-entry accounting &amp; service ERP for{' '}
            <span className="text-brand-600">360management</span>.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Manage client deliverables with stage tracking, client &amp; vendor advances, 100+
            manpower attendance &amp; EPF/ETF payroll, organized enterprise document storage, and
            audit-ready financial reports across all divisions.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-5 border-t border-red-100">
            {DEFAULT_BRANDS.map((b) => (
              <div
                key={b.name}
                className="p-3 rounded-xl bg-red-50/40 border border-red-100 space-y-0.5"
              >
                <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-600 shrink-0" />
                  <span>{b.name}</span>
                </div>
                <div className="text-xs text-slate-600">{b.subtitle}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <span>360management (PVT) Ltd · Colombo, Sri Lanka</span>
          <span className="font-mono font-semibold text-brand-700">Currency: LKR</span>
        </div>
      </div>

      {/* Right Sign-in Column — Clean Blush-White Surface + Pure White Form Card */}
      <div className="lg:w-1/2 flex items-center justify-center p-5 sm:p-10 lg:p-14 bg-gradient-to-br from-red-50/60 via-white to-red-50/30">
        <div className="w-full max-w-md bg-white border border-red-100 rounded-2xl shadow-lg shadow-red-950/5 p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5 border-b border-red-100 pb-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              {setupMode && needsAdminSetup ? (
                <>
                  <UserPlus className="w-5 h-5 text-brand-600" />
                  <span>Claim Administrator Account</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5 text-brand-600" />
                  <span>Sign in to ERP Workspace</span>
                </>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              {setupMode && needsAdminSetup
                ? 'First-run setup: create the root administrator account with full access.'
                : 'Sign in with your authorized corporate email and password to access your cloud ERP.'}
            </p>
          </div>

          {!tursoConfigured && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-brand-800 space-y-1.5 leading-relaxed">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-brand-600 shrink-0" />
                <span>Workspace Service Configuration Pending</span>
              </div>
              <p>
                System storage and authentication services are currently offline. Contact your system
                administrator to complete environment setup.
              </p>
            </div>
          )}

          {tursoConfigured && needsAdminSetup && (
            <div className="flex rounded-lg bg-red-50/70 p-1 border border-red-100 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSetupMode(true)}
                className={`flex-1 py-1.5 rounded-md cursor-pointer transition-colors ${
                  setupMode ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-brand-700'
                }`}
              >
                First-Run Admin Claim
              </button>
              <button
                type="button"
                onClick={() => setSetupMode(false)}
                className={`flex-1 py-1.5 rounded-md cursor-pointer transition-colors ${
                  !setupMode ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-brand-700'
                }`}
              >
                Existing User Sign In
              </button>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs font-medium text-brand-800"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {setupMode && needsAdminSetup && (
              <div>
                <label htmlFor="loginFullName" className="block text-xs font-semibold text-slate-700 mb-1">
                  Administrator Full Name
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                  <input
                    id="loginFullName"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Yasas Dananjaya"
                    className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="loginEmail" className="block text-xs font-semibold text-slate-700 mb-1">
                Corporate Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="loginEmail"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@360management.lk"
                  className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                />
              </div>
            </div>

            <div>
              <label htmlFor="loginPassword" className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <input
                  id="loginPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={setupMode && needsAdminSetup ? 6 : 1}
                  autoComplete={setupMode && needsAdminSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={setupMode && needsAdminSetup ? 'Minimum 6 characters' : 'Enter password'}
                  className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-9 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-brand-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !tursoConfigured}
              className="w-full flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 px-4 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Authenticating...'
                  : setupMode && needsAdminSetup
                  ? 'Create Admin & Launch Cloud ERP'
                  : 'Sign In to Cloud ERP'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex items-start gap-3 text-xs text-slate-500">
            <Building2 className="w-4 h-4 text-brand-500 shrink-0 mt-0.5" />
            <p>
              Protected by encrypted enterprise cloud backend authentication &amp; automatic idle
              session security.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
