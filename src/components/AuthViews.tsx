import { ArrowLeft, GraduationCap, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, setStoredToken } from '../lib/api';
import type { StudyLevel, UserProfile } from '../types/memorix';

export function SplashView() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#181038] text-white px-6">
      <div className="w-24 h-24 rounded-full bg-brand-violet flex items-center justify-center shadow-2xl shadow-brand-violet/40 mb-6">
        <GraduationCap className="w-12 h-12 text-white" />
      </div>
      <h1 className="text-3xl font-bold tracking-tight mb-2">Memorix</h1>
      <p className="text-sm text-violet-200/80 text-center max-w-xs mb-8">
        Votre assistant d&apos;apprentissage intelligent
      </p>
      <div className="w-40 h-1.5 rounded-full bg-white/15 overflow-hidden">
        <div className="w-1/2 h-full rounded-full bg-brand-lilac animate-[pulse_1.4s_ease-in-out_infinite]" />
      </div>
    </div>
  );
}

interface AuthViewProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('etudiant@supcom.tn');
  const [password, setPassword] = useState('memorix2026');
  const [studyLevel, setStudyLevel] = useState<StudyLevel>('Master');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ fullName, email, password, studyLevel });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-night-canvas text-slate-900 dark:text-slate-50 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xl shadow-slate-950/10">
        {mode === 'login' ? (
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 rounded-full bg-brand-violet text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-medium text-brand-violet dark:text-brand-lilac">
                Memorix
              </span>
              <h1 className="text-2xl font-bold tracking-tight">Bon retour !</h1>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              aria-label="Retour à la connexion"
              className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Créer un compte</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Centralisez vos cours en 30 secondes
              </p>
            </div>
          </div>
        )}

        {mode === 'login' && (
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
            Connectez-vous pour retrouver vos cours, fiches et quiz adaptés.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {mode === 'register' && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Nom complet
              </span>
              <input
                type="text"
                required
                placeholder="Prénom Nom"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[48px] px-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-brand-violet"
              />
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Email universitaire
            </span>
            <input
              type="email"
              required
              placeholder="etudiant@supcom.tn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[48px] px-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-brand-violet"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Mot de passe
            </span>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 4}
              placeholder="8 caractères minimum"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-[48px] px-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-brand-violet"
            />
          </label>

          {mode === 'register' && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Niveau d&apos;études
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['Licence', 'Master', 'Alternance'] as StudyLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setStudyLevel(lvl)}
                    className={`min-h-[44px] rounded-2xl text-xs font-semibold border transition-colors ${
                      studyLevel === lvl
                        ? 'bg-brand-violet text-white border-brand-violet'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-lilac'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 min-h-[48px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            <Lock className="w-4 h-4" />
            <span>
              {loading
                ? 'Vérification...'
                : mode === 'login'
                  ? 'Se connecter'
                  : 'Créer mon compte'}
            </span>
          </button>
        </form>

        {mode === 'login' ? (
          <div className="mt-6 flex flex-col gap-3 items-center text-center">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className="text-sm text-slate-600 dark:text-slate-400 hover:text-brand-violet dark:hover:text-brand-lilac transition-colors"
            >
              Pas encore de compte ?{' '}
              <span className="font-semibold text-brand-violet dark:text-brand-lilac">
                S&apos;inscrire
              </span>
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-500">
              Compte démo prérempli : etudiant@supcom.tn / memorix2026
            </p>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Vos cours restent privés et sécurisés</span>
          </div>
        )}
      </div>
    </div>
  );
}
