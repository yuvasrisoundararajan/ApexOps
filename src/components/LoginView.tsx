import { useState, type FormEvent } from 'react';
import { Factory, Lock, ShieldCheck, ArrowRight } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AuthUser, UserRole } from '../types.ts';

interface LoginViewProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('manager@apexops.in');
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickRole(role: UserRole) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/switch-role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err?.message || 'Quick demo sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-xl overflow-hidden border border-slate-800 shadow-2xl">
        {/* Left Enterprise Context Panel */}
        <div className="lg:col-span-5 bg-slate-900 text-slate-100 p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <Factory className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-display text-lg font-bold tracking-tight text-white">ApexOps</div>
                <div className="text-xs text-slate-400">Smart Factory Operations</div>
              </div>
            </div>

            <h1 className="font-display text-2xl font-semibold text-white leading-snug mb-3 text-balance">
              Apex Auto-Components Pvt. Ltd.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              Centralized factory operations platform for Coimbatore plant inventory, automatic low-stock detection, OEM customer CRM, shift attendance, and supplier tracking.
            </p>

            <div className="space-y-3 pt-4 border-t border-slate-800 text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Industry</span>
                <span className="font-medium text-white">Automotive Components</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Location</span>
                <span className="font-medium text-white">Coimbatore, Tamil Nadu</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Data Mode</span>
                <span className="font-medium text-amber-300">SQLite Prototype · Demo Seed</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Role-based access control enforced on API routes</span>
          </div>
        </div>

        {/* Right Sign-in & Demo Role Panel */}
        <div className="lg:col-span-7 p-8 lg:p-10 bg-white">
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-1">
            Sign in to Factory Workspace
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            Enter demo credentials or select a role below to launch the operations console.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Username or Email
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="manager@apexops.in"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="password123"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  required
                />
                <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-7 pt-6 border-t border-slate-200">
            <div className="text-xs font-medium text-slate-700 mb-3">
              Quick Hackathon Demo Access (Password: <span className="font-mono text-slate-900">password123</span>)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickRole('Manager')}
                className="px-3 py-2.5 text-left border border-blue-200 bg-blue-50/70 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-blue-900">Manager</div>
                <div className="text-[11px] text-blue-700 font-mono truncate">manager@apexops.in</div>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickRole('Administrator')}
                className="px-3 py-2.5 text-left border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900">Administrator</div>
                <div className="text-[11px] text-slate-600 font-mono truncate">admin@apexops.in</div>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickRole('Staff')}
                className="px-3 py-2.5 text-left border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900">Staff</div>
                <div className="text-[11px] text-slate-600 font-mono truncate">staff@apexops.in</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
