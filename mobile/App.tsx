import { StatusBar } from 'expo-status-bar';
import {
  BookOpen,
  Home,
  MessageSquare,
  Moon,
  PieChart,
  Plus,
  Sun,
  User,
  WifiOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AssistantView } from './src/components/AssistantView';
import { AuthView, SplashView } from './src/components/AuthViews';
import { CaptureModal } from './src/components/CaptureModal';
import { CoursesView } from './src/components/CoursesView';
import { DashboardView } from './src/components/DashboardView';
import { AnimatedPage } from './src/components/Effects';
import { ProfileView } from './src/components/ProfileView';
import { ProgressionView } from './src/components/ProgressionView';
import { QuizRunnerView } from './src/components/QuizRunnerView';
import {
  api,
  getStoredToken,
  loadOfflineCache,
  setStoredToken,
} from './src/lib/api';
import {
  initSoundPreference,
  playPop,
  playTap,
  playWhoosh,
} from './src/lib/sound';
import { useAppTheme } from './src/theme';
import type {
  DashboardPayload,
  ProgressionPayload,
  QuizSession,
  UserProfile,
} from './src/types/memorix';

type ActiveTab = 'accueil' | 'cours' | 'assistant' | 'progression' | 'profil';

const TAB_ORDER: ActiveTab[] = [
  'accueil',
  'cours',
  'assistant',
  'progression',
  'profil',
];

function MemorixShell() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [progression, setProgression] = useState<ProgressionPayload | null>(
    null
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('accueil');
  const [navDirection, setNavDirection] = useState<1 | -1>(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    null
  );
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [assistantCourseId, setAssistantCourseId] = useState<string | null>(
    null
  );
  const [assistantPrefill, setAssistantPrefill] = useState<string | null>(null);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureDefaultCourseId, setCaptureDefaultCourseId] = useState<
    string | null
  >(null);

  const [activeQuiz, setActiveQuiz] = useState<QuizSession | null>(null);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  const [offlineSimulated, setOfflineSimulated] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const isOffline = offlineSimulated;

  const theme = useAppTheme(user?.themePreference || 'dark');

  useEffect(() => {
    void initSoundPreference();
  }, []);

  const navigateTab = useCallback(
    (next: ActiveTab, withSound = true) => {
      if (next !== activeTab) {
        const curIdx = TAB_ORDER.indexOf(activeTab);
        const nextIdx = TAB_ORDER.indexOf(next);
        setNavDirection(nextIdx >= curIdx ? 1 : -1);
        if (withSound) playTap();
      }
      setActiveQuiz(null);
      setActiveTab(next);
    },
    [activeTab]
  );

  const refreshData = useCallback(async () => {
    if (isOffline) {
      const cache = await loadOfflineCache();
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
    let mounted = true;
    void (async () => {
      const token = await getStoredToken();
      if (!token) {
        setTimeout(() => {
          if (mounted) setBooting(false);
        }, 450);
        return;
      }

      try {
        const me = await api.me();
        if (!mounted) return;
        setUser(me.user);
        await refreshData();
      } catch {
        const cache = await loadOfflineCache();
        if (mounted && cache.dashboard) {
          setDashboard(cache.dashboard);
          setProgression(cache.progression || null);
          setUser(cache.dashboard.user);
          setOfflineSimulated(true);
        } else if (mounted) {
          await setStoredToken(null);
          setUser(null);
        }
      } finally {
        if (mounted) setBooting(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [refreshData]);

  const handleAuthenticated = async (authedUser: UserProfile) => {
    setUser(authedUser);
    await refreshData();
  };

  const handlePullRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } catch {
      // keep existing state on transient error
    } finally {
      setRefreshing(false);
    }
  };

  const handleStartQuiz = async (
    courseId: string,
    weakNotions: string[] = [],
    count = 5
  ) => {
    setQuizError(null);
    if (isOffline) {
      const cache = await loadOfflineCache();
      const cached = cache.cachedQuizzes || [];
      const match = cached.find((q) => q.courseId === courseId) || cached[0];
      if (match) {
        playWhoosh();
        setActiveQuiz({ ...match, scoreObtained: null, corrections: [] });
        return;
      }
      setQuizError('Aucun quiz en cache pour le mode hors connexion.');
      return;
    }

    playPop();
    setGeneratingQuiz(true);
    try {
      const res = await api.generateQuiz({ courseId, weakNotions, count });
      playWhoosh();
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
    navigateTab('cours');
  };

  const handleQuickThemeToggle = () => {
    if (!user) return;
    playTap();
    const next = user.themePreference === 'dark' ? 'light' : 'dark';
    setUser({ ...user, themePreference: next });
    if (!isOffline) {
      void api.updatePreferences({ themePreference: next }).catch(() => {});
    }
  };

  const handleSignOut = () => {
    playTap();
    void setStoredToken(null);
    setUser(null);
    setDashboard(null);
    setProgression(null);
    setActiveQuiz(null);
    setActiveTab('accueil');
    setOfflineSimulated(false);
  };

  if (booting) {
    return (
      <>
        <StatusBar style="light" />
        <SplashView />
      </>
    );
  }

  if (!user || !dashboard) {
    return (
      <>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <AuthView
          theme={theme}
          onAuthenticated={(u) => void handleAuthenticated(u)}
        />
      </>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: theme.canvas }]}
    >
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />

      {/* Offline Banner */}
      {isOffline && (
        <View style={styles.offlineBanner}>
          <WifiOff size={15} color="#020617" />
          <Text style={styles.offlineBannerText}>
            Hors connexion · consultation seule (quiz en cache disponibles)
          </Text>
        </View>
      )}

      {/* Top Navigation Bar */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable onPress={() => navigateTab('accueil')}>
          <Text style={[styles.brandTitle, { color: theme.text }]}>
            Memorix
          </Text>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            onPress={handleQuickThemeToggle}
            accessibilityLabel="Changer de thème"
            style={[
              styles.headerCircleBtn,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            {user.themePreference === 'light' ? (
              <Moon size={16} color={theme.textSecondary} />
            ) : (
              <Sun size={16} color={theme.textSecondary} />
            )}
          </Pressable>

          <Pressable
            onPress={() => navigateTab('profil')}
            accessibilityLabel="Profil et paramètres"
            style={[
              styles.profileCircleBtn,
              { backgroundColor: theme.brandViolet },
            ]}
          >
            <User size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Scrollable Main Content */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.mainScroll,
          { paddingBottom: activeQuiz ? 32 : 110 },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handlePullRefresh()}
            tintColor={theme.brandLilac}
          />
        }
      >
        {quizError && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: theme.redBg, borderColor: theme.redBorder },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.redText }]}>
              {quizError}
            </Text>
            <Pressable onPress={() => setQuizError(null)}>
              <Text style={[styles.errorClose, { color: theme.redText }]}>
                Fermer
              </Text>
            </Pressable>
          </View>
        )}

        <AnimatedPage
          pageKey={
            generatingQuiz
              ? 'quiz-loading'
              : activeQuiz
                ? `quiz-${activeQuiz.id}`
                : `tab-${activeTab}`
          }
          direction={navDirection}
        >
          {generatingQuiz ? (
            <View style={styles.generatingWrap}>
              <ActivityIndicator size="large" color={theme.brandAccentText} />
              <Text style={[styles.generatingText, { color: theme.text }]}>
                Préparation de votre quiz adaptatif…
              </Text>
            </View>
          ) : activeQuiz ? (
            <QuizRunnerView
              quiz={activeQuiz}
              theme={theme}
              offline={isOffline}
              onClose={() => {
                playWhoosh();
                setActiveQuiz(null);
              }}
              onCompleted={() => void refreshData()}
              onViewRecommendations={() => {
                setActiveQuiz(null);
                navigateTab('progression');
              }}
            />
          ) : activeTab === 'accueil' ? (
            <DashboardView
              data={dashboard}
              theme={theme}
              offline={isOffline}
              onOpenSubject={(sid) => {
                setSelectedSubjectId(sid);
                const s = dashboard.subjects.find((x) => x.id === sid);
                setSelectedCourseId(s?.courses[0]?.id || null);
                navigateTab('cours');
              }}
              onOpenCapture={() => {
                playPop();
                setCaptureDefaultCourseId(null);
                setCaptureOpen(true);
              }}
              onStartTargetedQuiz={(cid) => void handleStartQuiz(cid, [], 5)}
              onOpenProgression={() => navigateTab('progression')}
            />
          ) : activeTab === 'cours' ? (
            <CoursesView
              subjects={dashboard.subjects}
              selectedSubjectId={selectedSubjectId}
              selectedCourseId={selectedCourseId}
              theme={theme}
              offline={isOffline}
              masteryNodes={progression?.graphNodes || []}
              onSelectSubject={(sid) => {
                playTap();
                setSelectedSubjectId(sid);
                const s = dashboard.subjects.find((x) => x.id === sid);
                setSelectedCourseId(s?.courses[0]?.id || null);
              }}
              onSelectCourse={(cid) => {
                playTap();
                setSelectedCourseId(cid);
              }}
              onOpenCapture={(cid) => {
                playPop();
                setCaptureDefaultCourseId(cid || null);
                setCaptureOpen(true);
              }}
              onStartQuiz={(cid, weak, count) =>
                void handleStartQuiz(cid, weak, count)
              }
              onAskAssistant={(cid, prefill) => {
                setAssistantCourseId(cid);
                setAssistantPrefill(prefill || null);
                navigateTab('assistant');
              }}
              onSubjectsRefresh={() => void refreshData()}
            />
          ) : activeTab === 'assistant' ? (
            <AssistantView
              subjects={dashboard.subjects}
              initialCourseId={assistantCourseId}
              initialPrompt={assistantPrefill}
              theme={theme}
              offline={isOffline}
              onOpenCourse={handleOpenCourseById}
            />
          ) : activeTab === 'progression' && progression ? (
            <ProgressionView
              data={progression}
              theme={theme}
              onStartTargetedQuiz={(cid, weak) =>
                void handleStartQuiz(cid, weak, 5)
              }
              onOpenCourse={handleOpenCourseById}
            />
          ) : (
            <ProfileView
              user={user}
              subjects={dashboard.subjects}
              theme={theme}
              offlineSimulated={offlineSimulated}
              onToggleOfflineSimulated={() => {
                playTap();
                setOfflineSimulated((v) => !v);
              }}
              onUserUpdated={(updated) => setUser(updated)}
              onSubjectsRefresh={() => void refreshData()}
              onSignOut={handleSignOut}
            />
          )}
        </AnimatedPage>
      </ScrollView>

      {/* Floating Pill Bottom Navigation Bar with Central + FAB */}
      {!activeQuiz && (
        <View pointerEvents="box-none" style={styles.bottomNavOuter}>
          <View
            style={[
              styles.bottomNavPill,
              { backgroundColor: theme.navBg, borderColor: theme.border },
            ]}
          >
            <Pressable
              onPress={() => navigateTab('accueil')}
              accessibilityLabel="Accueil"
              style={styles.navItem}
            >
              <Home
                size={21}
                color={
                  activeTab === 'accueil'
                    ? theme.brandAccentText
                    : theme.textMuted
                }
              />
              {activeTab === 'accueil' && (
                <View
                  style={[
                    styles.navDot,
                    { backgroundColor: theme.brandAccentText },
                  ]}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => navigateTab('cours')}
              accessibilityLabel="Cours"
              style={styles.navItem}
            >
              <BookOpen
                size={21}
                color={
                  activeTab === 'cours'
                    ? theme.brandAccentText
                    : theme.textMuted
                }
              />
              {activeTab === 'cours' && (
                <View
                  style={[
                    styles.navDot,
                    { backgroundColor: theme.brandAccentText },
                  ]}
                />
              )}
            </Pressable>

            <View style={styles.fabSlot}>
              <Pressable
                disabled={isOffline}
                onPress={() => {
                  playPop();
                  setCaptureDefaultCourseId(selectedCourseId);
                  setCaptureOpen(true);
                }}
                accessibilityLabel="Importer un cours"
                style={({ pressed }) => [
                  styles.fabBtn,
                  {
                    backgroundColor: theme.brandViolet,
                    opacity: isOffline ? 0.4 : pressed ? 0.9 : 1,
                    transform: [{ scale: pressed ? 0.9 : 1 }],
                  },
                ]}
              >
                <Plus size={28} color="#FFFFFF" />
              </Pressable>
            </View>

            <Pressable
              onPress={() => navigateTab('assistant')}
              accessibilityLabel="Assistant IA"
              style={styles.navItem}
            >
              <MessageSquare
                size={21}
                color={
                  activeTab === 'assistant'
                    ? theme.brandAccentText
                    : theme.textMuted
                }
              />
              {activeTab === 'assistant' && (
                <View
                  style={[
                    styles.navDot,
                    { backgroundColor: theme.brandAccentText },
                  ]}
                />
              )}
            </Pressable>

            <Pressable
              onPress={() => navigateTab('progression')}
              accessibilityLabel="Progression"
              style={styles.navItem}
            >
              <PieChart
                size={21}
                color={
                  activeTab === 'progression'
                    ? theme.brandAccentText
                    : theme.textMuted
                }
              />
              {activeTab === 'progression' && (
                <View
                  style={[
                    styles.navDot,
                    { backgroundColor: theme.brandAccentText },
                  ]}
                />
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* Multimodal Capture Modal */}
      <CaptureModal
        visible={captureOpen}
        subjects={dashboard.subjects}
        defaultCourseId={captureDefaultCourseId}
        theme={theme}
        onClose={() => {
          playTap();
          setCaptureOpen(false);
        }}
        onIngestionComplete={() => void refreshData()}
        onNavigateToAssistant={(cid) => {
          setCaptureOpen(false);
          setAssistantCourseId(cid);
          navigateTab('assistant');
        }}
        onNavigateToCourse={(cid) => {
          setCaptureOpen(false);
          handleOpenCourseById(cid);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MemorixShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  offlineBanner: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  offlineBannerText: {
    color: '#020617',
    fontSize: 12,
    fontWeight: '600',
  },
  header: {
    height: 56,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainScroll: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  errorBanner: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
  },
  errorClose: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  generatingWrap: {
    minHeight: 360,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  generatingText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  bottomNavOuter: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    alignItems: 'center',
  },
  bottomNavPill: {
    width: '100%',
    maxWidth: 420,
    height: 58,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  navItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  fabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginTop: -22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#6D28D9',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
});
