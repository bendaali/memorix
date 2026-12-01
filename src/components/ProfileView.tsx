import {
  Bell,
  ChevronRight,
  Globe,
  LogOut,
  Moon,
  Palette,
  Shield,
  Sun,
  User,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { isSoundEnabled, playPop, playTap, setSoundEnabled } from '../lib/sound';
import type { Subject, ThemeMode, UserProfile } from '../types/memorix';

interface ProfileViewProps {
  user: UserProfile;
  subjects: Subject[];
  offlineSimulated: boolean;
  onToggleOfflineSimulated: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onSubjectsRefresh: () => void;
  onSignOut: () => void;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const PALETTE = ['#38BDF8', '#F59E0B', '#F87171', '#4ADE80', '#A78BFA', '#EC4899'];

export function ProfileView({
  user,
  subjects,
  offlineSimulated,
  onToggleOfflineSimulated,
  onUserUpdated,
  onSubjectsRefresh,
  onSignOut,
}: ProfileViewProps) {
  const [section, setSection] = useState<'main' | 'reminders' | 'subjects' | 'privacy'>('main');
  const [saving, setSaving] = useState(false);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playPop();
  };

  const updatePrefs = async (patch: Partial<UserProfile>) => {
    setSaving(true);
    try {
      const res = await api.updatePreferences(patch);
      onUserUpdated(res.user);
    } catch {
      onUserUpdated({ ...user, ...patch });
    } finally {
      setSaving(false);
    }
  };

  if (section === 'reminders') {
    const toggleDay = (idx: number) => {
      const exists = user.reminders.days.includes(idx);
      const days = exists
        ? user.reminders.days.filter((d) => d !== idx)
        : [...user.reminders.days, idx].sort((a, b) => a - b);
      void updatePrefs({
        reminders: { ...user.reminders, days },
      });
    };

    return (
      <div className="max-w-lg mx-auto flex flex-col gap-5">
        <button
          type="button"
          onClick={() => setSection('main')}
          className="self-start min-h-[44px] px-4 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
        >
          ← Profil
        </button>

        <h1 className="text-2xl font-bold">Rappels de révision</h1>

        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Rappel quotidien</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Objectif discret, sans série ni pression
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void updatePrefs({
                reminders: {
                  ...user.reminders,
                  enabled: !user.reminders.enabled,
                },
              })
            }
            aria-label="Activer le rappel quotidien"
            className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center ${
              user.reminders.enabled
                ? 'bg-brand-violet justify-end'
                : 'bg-slate-300 dark:bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </button>
        </div>

        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between">
          <span className="text-sm font-semibold">Heure</span>
          <input
            type="time"
            value={user.reminders.time}
            onChange={(e) =>
              void updatePrefs({
                reminders: { ...user.reminders, time: e.target.value },
              })
            }
            className="min-h-[40px] px-3 rounded-xl bg-brand-violet text-white text-sm font-semibold tabular-nums"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Jours
          </span>
          <div className="grid grid-cols-7 gap-2">
            {WEEKDAYS.map((day, idx) => {
              const active = user.reminders.days.includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={`min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                    active
                      ? 'bg-brand-violet text-white'
                      : 'bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-violet-50 dark:bg-[#2E1065]/40 border border-brand-violet p-5 flex flex-col gap-2">
          <span className="text-[11px] font-semibold text-brand-violet dark:text-brand-lilac">
            Prochaine révision
          </span>
          <p className="text-base font-bold">
            Aujourd&apos;hui à {user.reminders.time}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Quiz ciblé de 5 questions sur vos notions faibles
          </p>
          <span className="self-start mt-1 px-3 py-1 rounded-full bg-slate-900/10 dark:bg-white/10 text-xs font-medium">
            ≈ 5 minutes
          </span>
        </div>
      </div>
    );
  }

  if (section === 'subjects') {
    return (
      <div className="max-w-lg mx-auto flex flex-col gap-5">
        <button
          type="button"
          onClick={() => setSection('main')}
          className="self-start min-h-[44px] px-4 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
        >
          ← Profil
        </button>

        <h1 className="text-2xl font-bold">Matières &amp; couleurs</h1>

        <div className="flex flex-col gap-3">
          {subjects.map((subj) => (
            <div
              key={subj.id}
              className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className="w-4 h-4 rounded-full shrink-0"
                  style={{ backgroundColor: subj.colorHex }}
                />
                <span className="text-sm font-semibold">{subj.name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Couleur ${hex}`}
                    onClick={() =>
                      void api
                        .updateSubject(subj.id, { colorHex: hex })
                        .then(() => onSubjectsRefresh())
                    }
                    className={`w-6 h-6 rounded-full border-2 ${
                      subj.colorHex === hex
                        ? 'border-white ring-2 ring-brand-violet'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'privacy') {
    return (
      <div className="max-w-lg mx-auto flex flex-col gap-5">
        <button
          type="button"
          onClick={() => setSection('main')}
          className="self-start min-h-[44px] px-4 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
        >
          ← Profil
        </button>
        <h1 className="text-2xl font-bold">Confidentialité &amp; données</h1>
        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            Vos documents PDF, captures OCR et notes vocales sont isolés par identifiant étudiant (<code className="text-xs">userId</code>) dans l&apos;index vectoriel et ne sont jamais partagés avec d&apos;autres comptes.
          </p>
          <p>
            L&apos;assistant IA répond uniquement à partir de vos propres passages indexés et vérifie chaque citation avant affichage.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto flex flex-col gap-6">
      <div className="rounded-3xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center gap-4">
        <div className="w-20 h-20 rounded-full bg-brand-violet text-white flex items-center justify-center shadow-lg shadow-brand-violet/25">
          <User className="w-9 h-9" />
        </div>
        <div>
          <h1 className="text-xl font-bold">{user.fullName}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {user.email} · {user.studyLevel}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 w-full pt-2">
          <div className="rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-lg font-bold tabular-nums">{user.coursesCount}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">cours</div>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-lg font-bold tabular-nums">{user.quizzesCount}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">quiz</div>
          </div>
          <div className="rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-lg font-bold tabular-nums text-brand-violet dark:text-brand-lilac">
              {user.globalMastery}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">maîtrise</div>
          </div>
        </div>
      </div>

      {/* Settings List */}
      <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => {
            playTap();
            setSection('subjects');
          }}
          className="w-full min-h-[56px] px-5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Palette className="w-4 h-4 text-brand-lilac" />
            <span>Matières &amp; couleurs</span>
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => {
            playTap();
            setSection('reminders');
          }}
          className="w-full min-h-[56px] px-5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Bell className="w-4 h-4 text-brand-lilac" />
            <span>Rappels de révision</span>
          </span>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <span>{user.reminders.enabled ? user.reminders.time : 'Désactivé'}</span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </span>
        </button>

        <div className="min-h-[56px] px-5 flex items-center justify-between">
          <span className="flex items-center gap-3 text-sm font-medium">
            <Globe className="w-4 h-4 text-brand-lilac" />
            <span>Langue</span>
          </span>
          <select
            value={user.language}
            disabled={saving}
            onChange={(e) =>
              void updatePrefs({ language: e.target.value as 'fr' | 'en' })
            }
            className="text-xs font-semibold bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl"
          >
            <option value="fr">Français</option>
            <option value="en">English</option>
          </select>
        </div>

        <div className="min-h-[56px] px-5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-3 text-sm font-medium">
            {user.themePreference === 'light' ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-brand-lilac" />
            )}
            <span>Apparence</span>
          </span>
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {(['dark', 'light', 'auto'] as ThemeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void updatePrefs({ themePreference: m })}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  user.themePreference === m
                    ? 'bg-brand-violet text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {m === 'dark' ? 'Sombre' : m === 'light' ? 'Clair' : 'Auto'}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-[56px] px-5 flex items-center justify-between">
          <span className="flex items-center gap-3 text-sm font-medium">
            {soundOn ? (
              <Volume2 className="w-4 h-4 text-emerald-500" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            <span>Effets sonores</span>
          </span>
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label="Activer ou désactiver les effets sonores"
            className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center ${
              soundOn
                ? 'bg-emerald-500 justify-end'
                : 'bg-slate-300 dark:bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </button>
        </div>

        <div className="min-h-[56px] px-5 flex items-center justify-between">
          <span className="flex items-center gap-3 text-sm font-medium">
            <WifiOff className="w-4 h-4 text-amber-500" />
            <span>Mode hors connexion (test cache)</span>
          </span>
          <button
            type="button"
            onClick={onToggleOfflineSimulated}
            aria-label="Basculer le mode hors connexion"
            className={`w-12 h-7 rounded-full transition-colors p-1 flex items-center ${
              offlineSimulated
                ? 'bg-amber-500 justify-end'
                : 'bg-slate-300 dark:bg-slate-700 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSection('privacy')}
          className="w-full min-h-[56px] px-5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Shield className="w-4 h-4 text-brand-lilac" />
            <span>Confidentialité &amp; données</span>
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      </div>

      <button
        type="button"
        onClick={onSignOut}
        className="min-h-[48px] w-full rounded-2xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-300 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Se déconnecter</span>
      </button>
    </div>
  );
}
