import {
  BookOpen,
  Home,
  Loader2,
  MessageSquare,
  Moon,
  PieChart,
  Plus,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AssistantView } from './components/AssistantView';
import { AuthView, SplashView } from './components/AuthViews';
import { CaptureModal } from './components/CaptureModal';
import { CoursesView } from './components/CoursesView';
import { DashboardView } from './components/DashboardView';
import { ProfileView } from './components/ProfileView';
import { ProgressionView } from './components/ProgressionView';
import { QuizRunnerView } from './components/QuizRunnerView';
import {
  api,
  getStoredToken,
  loadOfflineCache,
  setStoredToken,
} from './lib/api';
import type {
  DashboardPayload,
  ProgressionPayload,
  QuizSession,
  UserProfile,
} from './types/memorix';

type ActiveTab = 'accueil' | 'cours' | 'assistant' | 'progression' | 'profil';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [progression, setProgression] = useState<ProgressionPayload | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('accueil');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [assistantCourseId, setAssistantCourseId] = useState<string | null>(null);
  const [assistantPrefill, setAssistantPrefill] = useState<string | null>(null);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureDefaultCourseId, setCaptureDefaultCourseId] = useState<string | null>(null);

  const [activeQuiz, setActiveQuiz] = useState<QuizSession | null>(null);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  const [browserOffline, setBrowserOffline] = useState(!navigator.onLine);
  const [offlineSimulated, setOfflineSimulated] = useState(false);
  const isOffline = browserOffline || offlineSimulated;

  // Apply light / dark theme class cleanly on <html>
  useEffect(() => {
    const mode = user?.themePreference || 'dark';
    const root = document.documentElement;
    if (mode === 'light') {
      root.classList.remove('dark');
    } else if (mode === 'dark') {
      root.classList.add('dark');
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.classList.toggle('dark', prefersDark);
    }
  }, [user?.themePreference]);

  useEffect(() => {
    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshData = useCallback(async () => {
    if (isOffline) {
      const cache = loadOfflineCache();
      if (cache.dashboard) setDashboard(cache.dashboard);
      if (cache.progression) setProgression(cache.progression);
      return;
    }
    const [dashRes, progRes] = await Promise.all([
      api.dashboard(),
      api.progression(),
    ]);
    setDashboard(dashRes);
    setProgression(progRes);
    setUser(dashRes.user);
  }, [isOffline]);

  // Initial JWT Session Check (Splash)
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      const timer = setTimeout(() => setBooting(false), 450);
      return () => clearTimeout(timer);
    }

    void (async () => {
      try {
        const me = await api.me();
        setUser(me.user);
        await refreshData();
      } catch {
        const cache = loadOfflineCache();
        if (!navigator.onLine && cache.dashboard) {
          setDashboard(cache.dashboard);
          setProgression(cache.progression || null);
          setUser(cache.dashboard.user);
        } else {
          setStoredToken(null);
          setUser(null);
        }
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshData]);

  const handleAuthenticated = async (authedUser: UserProfile) => {
    setUser(authedUser);
    await refreshData();
  };

  const handleStartQuiz = async (
    courseId: string,
    weakNotions: string[] = [],
    count = 5
  ) => {
    setQuizError(null);
    if (isOffline) {
      const cached = loadOfflineCache().cachedQuizzes || [];
      const match = cached.find((q) => q.courseId === courseId) || cached[0];
      if (match) {
        setActiveQuiz({ ...match, scoreObtained: null, corrections: [] });
        return;
      }
      setQuizError('Aucun quiz en cache pour le mode hors connexion.');
      return;
    }

    setGeneratingQuiz(true);
    try {
      const res = await api.generateQuiz({ courseId, weakNotions, count });
      setActiveQuiz(res.quiz);
    } catch (err) {
      setQuizError((err as Error).message);
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleOpenCourseById = (courseId: string) => {
    const subj = dashboard?.subjects.find((s) =>
      s.courses.some((c) => c.id === courseId)
    );
    if (subj) {
      setSelectedSubjectId(subj.id);
    }
    setSelectedCourseId(courseId);
    setActiveTab('cours');
  };

  const handleQuickThemeToggle = () => {
    if (!user) return;
    const next = user.themePreference === 'dark' ? 'light' : 'dark';
    setUser({ ...user, themePreference: next });
    if (!isOffline) {
      void api.updatePreferences({ themePreference: next }).catch(() => {});
    }
  };

  const handleSignOut = () => {
    setStoredToken(null);
    setUser(null);
    setDashboard(null);
    setProgression(null);
    setActiveQuiz(null);
    setActiveTab('accueil');
  };

  if (booting) {
    return <SplashView />;
  }

  if (!user || !dashboard) {
    return <AuthView onAuthenticated={(u) => void handleAuthenticated(u)} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-night-canvas text-slate-900 dark:text-slate-50 flex flex-col">
      {/* Offline Banner */}
      {isOffline && (
        <div
          role="status"
          className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Hors connexion · consultation seule (quiz en cache disponibles)</span>
        </div>
      )}

      {/* Desktop Top Navigation Contract (3-Zone) */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-night-surface/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => {
              setActiveQuiz(null);
              setActiveTab('accueil');
            }}
            className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-slate-900 dark:text-white"
          >
            Memorix
          </button>

          {/* Zone 2: Desktop Nav Links */}
          <nav
            aria-label="Navigation principale"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {(
              [
                { id: 'accueil', label: 'Accueil' },
                { id: 'cours', label: 'Cours' },
                { id: 'assistant', label: 'Assistant IA' },
                { id: 'progression', label: 'Progression' },
                { id: 'profil', label: 'Profil' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveQuiz(null);
                  setActiveTab(item.id);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === item.id
                    ? 'text-brand-violet dark:text-brand-lilac font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action + Mobile Avatar */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleQuickThemeToggle}
              aria-label="Changer de thème"
              className="w-10 h-10 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-brand-lilac transition-colors"
            >
              {user.themePreference === 'light' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              disabled={isOffline}
              onClick={() => {
                setCaptureDefaultCourseId(selectedCourseId);
                setCaptureOpen(true);
              }}
              className="hidden lg:inline-flex min-h-[40px] px-4 py-2 rounded-xl bg-brand-violet hover:bg-brand-violet-hover text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Importer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveQuiz(null);
                setActiveTab('profil');
              }}
              aria-label="Profil et paramètres"
              className="lg:hidden w-10 h-10 rounded-full bg-brand-violet text-white flex items-center justify-center"
            >
              <User className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 pb-28 lg:pb-10">
        {quizError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-4 py-3 text-xs text-red-700 dark:text-red-200 flex items-center justify-between"
          >
            <span>{quizError}</span>
            <button
              type="button"
              onClick={() => setQuizError(null)}
              className="font-semibold underline ml-4"
            >
              Fermer
            </button>
          </div>
        )}

        {generatingQuiz ? (
          <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-brand-violet dark:text-brand-lilac" />
            <p className="text-sm font-semibold">
              Génération du quiz adaptatif depuis vos cours…
            </p>
          </div>
        ) : activeQuiz ? (
          <QuizRunnerView
            quiz={activeQuiz}
            offline={isOffline}
            onClose={() => setActiveQuiz(null)}
            onCompleted={() => void refreshData()}
            onViewRecommendations={() => {
              setActiveQuiz(null);
              setActiveTab('progression');
            }}
          />
        ) : activeTab === 'accueil' ? (
          <DashboardView
            data={dashboard}
            offline={isOffline}
            onOpenSubject={(sid) => {
              setSelectedSubjectId(sid);
              const s = dashboard.subjects.find((x) => x.id === sid);
              setSelectedCourseId(s?.courses[0]?.id || null);
              setActiveTab('cours');
            }}
            onOpenCapture={() => {
              setCaptureDefaultCourseId(null);
              setCaptureOpen(true);
            }}
            onStartTargetedQuiz={(cid) => void handleStartQuiz(cid, [], 5)}
            onOpenProgression={() => setActiveTab('progression')}
          />
        ) : activeTab === 'cours' ? (
          <CoursesView
            subjects={dashboard.subjects}
            selectedSubjectId={selectedSubjectId}
            selectedCourseId={selectedCourseId}
            offline={isOffline}
            masteryNodes={progression?.graphNodes || []}
            onSelectSubject={(sid) => {
              setSelectedSubjectId(sid);
              const s = dashboard.subjects.find((x) => x.id === sid);
              setSelectedCourseId(s?.courses[0]?.id || null);
            }}
            onSelectCourse={(cid) => setSelectedCourseId(cid)}
            onOpenCapture={(cid) => {
              setCaptureDefaultCourseId(cid || null);
              setCaptureOpen(true);
            }}
            onStartQuiz={(cid, weak, count) => void handleStartQuiz(cid, weak, count)}
            onAskAssistant={(cid, prefill) => {
              setAssistantCourseId(cid);
              setAssistantPrefill(prefill || null);
              setActiveTab('assistant');
            }}
            onSubjectsRefresh={() => void refreshData()}
          />
        ) : activeTab === 'assistant' ? (
          <AssistantView
            subjects={dashboard.subjects}
            initialCourseId={assistantCourseId}
            initialPrompt={assistantPrefill}
            offline={isOffline}
            onOpenCourse={handleOpenCourseById}
          />
        ) : activeTab === 'progression' && progression ? (
          <ProgressionView
            data={progression}
            onStartTargetedQuiz={(cid, weak) => void handleStartQuiz(cid, weak, 5)}
            onOpenCourse={handleOpenCourseById}
          />
        ) : (
          <ProfileView
            user={user}
            subjects={dashboard.subjects}
            offlineSimulated={offlineSimulated}
            onToggleOfflineSimulated={() => setOfflineSimulated((v) => !v)}
            onUserUpdated={(updated) => setUser(updated)}
            onSubjectsRefresh={() => void refreshData()}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Mobile Floating Pill Bottom Navigation Bar with Central + Button */}
      {!activeQuiz && (
        <nav
          aria-label="Navigation mobile"
          className="lg:hidden fixed bottom-3 inset-x-4 max-w-md mx-auto z-30 h-14 rounded-full bg-white/95 dark:bg-night-card/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 px-3 shadow-xl shadow-slate-950/20"
        >
          <div className="grid grid-cols-5 items-center h-full">
            <button
              type="button"
              onClick={() => setActiveTab('accueil')}
              aria-label="Accueil"
              className={`min-h-[44px] flex items-center justify-center ${
                activeTab === 'accueil'
                  ? 'text-brand-violet dark:text-brand-lilac'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Home className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('cours')}
              aria-label="Cours"
              className={`min-h-[44px] flex items-center justify-center ${
                activeTab === 'cours'
                  ? 'text-brand-violet dark:text-brand-lilac'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <BookOpen className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-center">
              <button
                type="button"
                disabled={isOffline}
                onClick={() => {
                  setCaptureDefaultCourseId(selectedCourseId);
                  setCaptureOpen(true);
                }}
                aria-label="Importer un cours"
                className="w-14 h-14 -mt-5 rounded-full bg-brand-violet hover:bg-brand-violet-hover text-white flex items-center justify-center shadow-lg shadow-brand-violet/35 disabled:opacity-40 transition-transform active:scale-95"
              >
                <Plus className="w-7 h-7" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('assistant')}
              aria-label="Assistant IA"
              className={`min-h-[44px] flex items-center justify-center ${
                activeTab === 'assistant'
                  ? 'text-brand-violet dark:text-brand-lilac'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('progression')}
              aria-label="Progression"
              className={`min-h-[44px] flex items-center justify-center ${
                activeTab === 'progression'
                  ? 'text-brand-violet dark:text-brand-lilac'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <PieChart className="w-5 h-5" />
            </button>
          </div>
        </nav>
      )}

      {/* Multimodal Capture Modal */}
      {captureOpen && (
        <CaptureModal
          subjects={dashboard.subjects}
          defaultCourseId={captureDefaultCourseId}
          onClose={() => setCaptureOpen(false)}
          onIngestionComplete={() => void refreshData()}
          onNavigateToAssistant={(cid) => {
            setCaptureOpen(false);
            setAssistantCourseId(cid);
            setActiveTab('assistant');
          }}
          onNavigateToCourse={(cid) => {
            setCaptureOpen(false);
            handleOpenCourseById(cid);
          }}
        />
      )}
    </div>
  );
}
