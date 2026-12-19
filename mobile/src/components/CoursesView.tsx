import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  History,
  Layers,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, loadOfflineCache } from '../lib/api';
import {
  playPop,
  playSuccess,
  playTap,
  playWhoosh,
  playWrong,
} from '../lib/sound';
import type { AppTheme } from '../theme';
import type {
  Course,
  DocumentRecord,
  FlashcardConfidence,
  FlashcardItem,
  MasteryNode,
  QuizSession,
  Subject,
} from '../types/memorix';
import { SubjectIcon } from './DashboardView';
import { DocumentReaderModal } from './DocumentReaderModal';
import { QuizReviewModal, formatQuizDate } from './QuizReviewModal';

interface CoursesViewProps {
  subjects: Subject[];
  selectedSubjectId: string | null;
  selectedCourseId: string | null;
  theme: AppTheme;
  offline: boolean;
  masteryNodes: MasteryNode[];
  onSelectSubject: (subjectId: string) => void;
  onSelectCourse: (courseId: string) => void;
  onOpenCapture: (courseId?: string) => void;
  onStartQuiz: (
    courseId: string,
    weakNotions?: string[],
    count?: number
  ) => void;
  onReplayQuiz?: (quiz: QuizSession) => void;
  onAskAssistant: (courseId: string, prefill?: string) => void;
  onSubjectsRefresh: () => void;
}

export function CoursesView({
  subjects,
  selectedSubjectId,
  selectedCourseId,
  theme,
  offline,
  masteryNodes,
  onSelectSubject,
  onSelectCourse,
  onOpenCapture,
  onStartQuiz,
  onReplayQuiz,
  onAskAssistant,
  onSubjectsRefresh,
}: CoursesViewProps) {
  const activeSubject =
    subjects.find((s) => s.id === selectedSubjectId) || subjects[0] || null;
  const activeCourse: Course | null =
    activeSubject?.courses.find((c) => c.id === selectedCourseId) ||
    activeSubject?.courses[0] ||
    null;

  const [tab, setTab] = useState<'documents' | 'resume' | 'quiz'>('resume');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<
    'all' | 'courses' | 'questions' | 'notions'
  >('all');
  const [searchResults, setSearchResults] = useState<
    Array<{
      id: string;
      kind: 'COURS' | 'QUESTION' | 'NOTION';
      title: string;
      subtitle: string;
      snippet: string;
      courseId?: string;
      notionId?: string;
    }>
  >([]);
  const [searching, setSearching] = useState(false);

  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [flashcardMode, setFlashcardMode] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const flipAnim = useRef(new Animated.Value(0)).current;
  const [activeNotion, setActiveNotion] = useState<MasteryNode | null>(null);
  const [coursePickerOpen, setCoursePickerOpen] = useState(false);

  // Document reader, past quizzes & delete confirmation state
  const [readingDoc, setReadingDoc] = useState<DocumentRecord | null>(null);
  const [courseQuizzes, setCourseQuizzes] = useState<QuizSession[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [reviewingQuiz, setReviewingQuiz] = useState<QuizSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'document'; id: string; label: string }
    | { kind: 'course'; id: string; label: string }
    | { kind: 'subject'; id: string; label: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const flipCardTo = (nextFlipped: boolean) => {
    playWhoosh();
    setCardFlipped(nextFlipped);
    Animated.spring(flipAnim, {
      toValue: nextFlipped ? 180 : 0,
      stiffness: 220,
      damping: 22,
      useNativeDriver: true,
    }).start();
  };

  useEffect(() => {
    let current = true;
    setCardIndex(0);
    setFlashcards([]);
    setCourseQuizzes([]);
    setLoadingQuizzes(false);
    if (!activeCourse) return;
    const courseId = activeCourse.id;
    const load = async () => {
      if (!offline) {
        setLoadingQuizzes(true);
        try {
          const [cards, history] = await Promise.all([api.flashcards(courseId), api.quizzes(courseId)]);
          if (current) {
            setFlashcards(cards.flashcards);
            setCourseQuizzes(history.quizzes);
          }
          return;
        } catch {
          // Use only this course's cached items if the connection was lost.
        } finally {
          if (current) setLoadingQuizzes(false);
        }
      }
      const cached = await loadOfflineCache();
      if (current) {
        setFlashcards((cached.flashcards || []).filter(f => f.courseId === courseId));
        setCourseQuizzes((cached.cachedQuizzes || []).filter(q => q.courseId === courseId));
      }
    };
    void load();
    return () => { current = false; };
  }, [activeCourse?.id, activeCourse?.documents.length, offline]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (deleteTarget.kind === 'document') {
        await api.deleteDocument(deleteTarget.id);
        if (readingDoc?.id === deleteTarget.id) {
          setReadingDoc(null);
        }
      } else if (deleteTarget.kind === 'course') {
        await api.deleteCourse(deleteTarget.id);
      } else if (deleteTarget.kind === 'subject') {
        await api.deleteSubject(deleteTarget.id);
      }
      setDeleteTarget(null);
      onSubjectsRefresh();
    } catch (err) {
      setDeleteError(
        (err as Error).message || 'Impossible de supprimer cet élément.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    await api.deleteQuiz(quizId);
    setCourseQuizzes((prev) => prev.filter((q) => q.id !== quizId));
    onSubjectsRefresh();
  };

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || offline) {
      setSearching(false);
      setSearchResults([]);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      setSearching(true);
      void api
        .search(q, searchFilter)
        .then((res) => { if (current) setSearchResults(res.results); })
        .catch(() => { if (current) setSearchResults([]); })
        .finally(() => { if (current) setSearching(false); });
    }, 280);
    return () => { current = false; clearTimeout(timer); };
  }, [searchQuery, searchFilter, offline]);

  const handleRefreshSummary = async () => {
    if (!activeCourse || offline) return;
    setSummarizing(true);
    setSummaryError(null);
    try {
      await api.summarizeCourse(activeCourse.id);
      onSubjectsRefresh();
    } catch (err) {
      setSummaryError((err as Error).message);
    } finally {
      setSummarizing(false);
    }
  };

  const handleReviewCard = async (confidence: FlashcardConfidence) => {
    const card = flashcards[cardIndex];
    if (!card) return;
    if (confidence === 'acquis') playSuccess();
    else if (confidence === 'moyen') playTap();
    else playWrong();

    setFlashcards((prev) =>
      prev.map((c) => (c.id === card.id ? { ...c, confidence } : c))
    );
    if (!offline) {
      void api.reviewFlashcard(card.id, confidence).catch(() => {});
    }
    flipAnim.setValue(0);
    setCardFlipped(false);
    setCardIndex((i) => (i + 1) % Math.max(1, flashcards.length));
  };

  // Notion detail view
  if (activeNotion) {
    const levelBg =
      activeNotion.level === 'maitrise'
        ? theme.emeraldBg
        : activeNotion.level === 'moyen'
          ? theme.amberBg
          : theme.redBg;
    const levelText =
      activeNotion.level === 'maitrise'
        ? theme.emeraldText
        : activeNotion.level === 'moyen'
          ? theme.amberText
          : theme.redText;
    const levelLabel =
      activeNotion.level === 'maitrise'
        ? 'Maîtrisé'
        : activeNotion.level === 'moyen'
          ? 'À consolider'
          : 'Faible';

    return (
      <View style={styles.container}>
        <Pressable
          onPress={() => setActiveNotion(null)}
          style={[
            styles.backChip,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.backChipText, { color: theme.text }]}>
            ← Retour aux cours
          </Text>
        </Pressable>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.card, borderColor: theme.border, gap: 18 },
          ]}
        >
          <View>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              {activeNotion.description}
            </Text>
            <Text style={[styles.titleLg, { color: theme.text, marginTop: 4 }]}>
              {activeNotion.fullTitle}
            </Text>
          </View>

          <View style={styles.rowCenterGap}>
            <View style={[styles.pillBadge, { backgroundColor: levelBg }]}>
              <Text style={[styles.pillBadgeText, { color: levelText }]}>
                {levelLabel}
              </Text>
            </View>
            <View
              style={[
                styles.progressTrack,
                { flex: 1, height: 8, backgroundColor: theme.elevated },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${activeNotion.masteryPercent}%`,
                    backgroundColor: '#F59E0B',
                  },
                ]}
              />
            </View>
            <Text style={[styles.boldSmall, { color: theme.text }]}>
              {activeNotion.masteryPercent}%
            </Text>
          </View>

          <View
            style={[
              styles.innerBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.microLabel, { color: theme.textMuted }]}>
              Définition
            </Text>
            <Text style={[styles.bodyText, { color: theme.text, marginTop: 6 }]}>
              {activeNotion.definition}
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[styles.metaBold, { color: theme.textMuted }]}>
              Vu dans
            </Text>
            <View style={styles.wrapRow}>
              {activeNotion.seenIn.map((loc) => (
                <View
                  key={loc}
                  style={[styles.tagChip, { backgroundColor: theme.elevated }]}
                >
                  <Text style={[styles.tagChipText, { color: theme.text }]}>
                    {loc}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <Pressable
              onPress={() =>
                onStartQuiz(activeNotion.courseId, [activeNotion.label], 5)
              }
              style={[
                styles.fullBtn,
                { backgroundColor: theme.brandViolet },
              ]}
            >
              <Text style={styles.fullBtnText}>Quiz sur cette notion</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                onAskAssistant(
                  activeNotion.courseId,
                  `Explique-moi la notion : ${activeNotion.fullTitle}`
                )
              }
              style={[
                styles.outlineBtn,
                { borderColor: theme.brandViolet },
              ]}
            >
              <Text
                style={[
                  styles.outlineBtnText,
                  { color: theme.brandAccentText },
                ]}
              >
                Demander à l&apos;assistant
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  // Flashcards Flip Mode (3D Animated Flip)
  if (flashcardMode && flashcards.length > 0) {
    const currentCard = flashcards[cardIndex] || flashcards[0];
    const frontRotate = flipAnim.interpolate({
      inputRange: [0, 180],
      outputRange: ['0deg', '180deg'],
    });
    const backRotate = flipAnim.interpolate({
      inputRange: [0, 180],
      outputRange: ['180deg', '360deg'],
    });

    return (
      <View style={styles.container}>
        <View style={styles.rowBetween}>
          <Pressable
            onPress={() => {
              playTap();
              flipAnim.setValue(0);
              setFlashcardMode(false);
              setCardFlipped(false);
            }}
            style={[
              styles.backChip,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.backChipText, { color: theme.text }]}>
              ← Retour au cours
            </Text>
          </Pressable>
          <Text style={[styles.metaBold, { color: theme.textMuted }]}>
            Fiche {cardIndex + 1} / {flashcards.length}
          </Text>
        </View>

        <View
          style={[
            styles.progressTrack,
            { backgroundColor: theme.elevated, height: 8 },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${((cardIndex + 1) / flashcards.length) * 100}%`,
                backgroundColor: theme.brandViolet,
              },
            ]}
          />
        </View>

        <Pressable
          onPress={() => flipCardTo(!cardFlipped)}
          style={styles.flashcardStage}
        >
          {/* Front Face */}
          <Animated.View
            style={[
              styles.flashcardFace,
              {
                transform: [{ perspective: 1000 }, { rotateY: frontRotate }],
              },
            ]}
          >
            <LinearGradient
              colors={['#23154B', '#13192D']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.flashcardBox}
            >
              <Text style={styles.flashcardHeader}>
                Question · {currentCard.sourceLabel}
              </Text>
              <Text style={styles.flashcardMain}>{currentCard.question}</Text>
              <View style={styles.rowCenterGap}>
                <RotateCw size={14} color="#CBD5E1" />
                <Text style={styles.flashcardHint}>Touchez pour retourner</Text>
              </View>
            </LinearGradient>
          </Animated.View>

          {/* Back Face */}
          <Animated.View
            style={[
              styles.flashcardFace,
              {
                transform: [{ perspective: 1000 }, { rotateY: backRotate }],
              },
            ]}
          >
            <LinearGradient
              colors={['#132F2B', '#0F1B2E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[
                styles.flashcardBox,
                { borderColor: 'rgba(16, 185, 129, 0.55)' },
              ]}
            >
              <Text style={[styles.flashcardHeader, { color: '#6EE7B7' }]}>
                Réponse · {currentCard.sourceLabel}
              </Text>
              <Text style={styles.flashcardMain}>{currentCard.answer}</Text>
              <View style={styles.rowCenterGap}>
                <RotateCw size={14} color="#A7F3D0" />
                <Text style={styles.flashcardHint}>
                  Évaluez votre maîtrise ci-dessous
                </Text>
              </View>
            </LinearGradient>
          </Animated.View>
        </Pressable>

        {!cardFlipped ? (
          <Pressable
            onPress={() => flipCardTo(true)}
            style={[styles.fullBtn, { backgroundColor: theme.brandViolet }]}
          >
            <Text style={styles.fullBtnText}>Afficher la réponse</Text>
          </Pressable>
        ) : (
          <View style={styles.confidenceRow}>
            <Pressable
              onPress={() => void handleReviewCard('a_revoir')}
              style={[
                styles.confidenceBtn,
                {
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  borderColor: '#EF4444',
                },
              ]}
            >
              <Text style={[styles.confidenceText, { color: theme.redText }]}>
                À revoir
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleReviewCard('moyen')}
              style={[
                styles.confidenceBtn,
                {
                  backgroundColor: 'rgba(245, 158, 11, 0.15)',
                  borderColor: '#F59E0B',
                },
              ]}
            >
              <Text style={[styles.confidenceText, { color: theme.amberText }]}>
                Moyen
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleReviewCard('acquis')}
              style={[
                styles.confidenceBtn,
                {
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  borderColor: '#10B981',
                },
              ]}
            >
              <Text
                style={[styles.confidenceText, { color: theme.emeraldText }]}
              >
                Acquis
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Semantic Search Bar */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border, gap: 12 },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Search size={16} color={theme.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            editable={!offline}
            placeholder={
              offline
                ? 'Recherche indisponible hors connexion'
                : 'Recherche sémantique (ex: OSPF, Dijkstra, VLAN)…'
            }
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {searching && <ActivityIndicator size="small" color={theme.brandLilac} />}
        </View>

        <View style={styles.wrapRow}>
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'courses', label: 'Cours' },
              { id: 'questions', label: 'Questions' },
              { id: 'notions', label: 'Notions' },
            ] as const
          ).map((f) => {
            const active = searchFilter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setSearchFilter(f.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.brandViolet
                      : theme.elevated,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {searchQuery.trim().length > 0 && (
          <View
            style={[styles.searchResultsWrap, { borderTopColor: theme.border }]}
          >
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              {searchResults.length} résultat(s) pertinent(s)
            </Text>
            {searchResults.map((res) => (
              <Pressable
                key={res.id}
                onPress={() => {
                  if (res.notionId) {
                    const n = masteryNodes.find((m) => m.id === res.notionId);
                    if (n) setActiveNotion(n);
                  } else if (res.courseId) {
                    onSelectCourse(res.courseId);
                    setSearchQuery('');
                  }
                }}
                style={[
                  styles.searchResultItem,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text
                    numberOfLines={1}
                    style={[styles.boldSmall, { color: theme.text, flex: 1 }]}
                  >
                    {res.title}
                  </Text>
                  <View
                    style={[
                      styles.kindBadge,
                      { backgroundColor: theme.brandTintBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.kindBadgeText,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      {res.kind}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  {res.subtitle}
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.snippetText, { color: theme.textSecondary }]}
                >
                  {res.snippet}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Horizontal Subject Switcher */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.subjectStrip}
      >
        {subjects.map((subj) => {
          const active = activeSubject?.id === subj.id;
          return (
            <Pressable
              key={subj.id}
              onPress={() => onSelectSubject(subj.id)}
              style={[
                styles.subjectPill,
                {
                  backgroundColor: active ? theme.brandViolet : theme.card,
                  borderColor: active ? theme.brandViolet : theme.border,
                },
              ]}
            >
              <SubjectIcon
                name={subj.iconName}
                color={active ? '#FFFFFF' : subj.colorHex}
                size={18}
              />
              <Text
                style={[
                  styles.subjectPillText,
                  { color: active ? '#FFFFFF' : theme.text },
                ]}
              >
                {subj.name}
              </Text>
              <Text
                style={[
                  styles.subjectPillPct,
                  { color: active ? 'rgba(255,255,255,0.8)' : theme.textMuted },
                ]}
              >
                {subj.masteryRate}%
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!activeCourse ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.card,
              borderColor: theme.border,
              alignItems: 'center',
              paddingVertical: 32,
              gap: 12,
            },
          ]}
        >
          <BookOpen size={32} color={theme.brandLilac} />
          <Text style={[styles.boldMid, { color: theme.text }]}>
            Aucun cours dans cette matière
          </Text>
          <Pressable
            disabled={offline}
            onPress={() => onOpenCapture()}
            style={[
              styles.smallPrimaryBtn,
              {
                backgroundColor: theme.brandViolet,
                opacity: offline ? 0.5 : 1,
              },
            ]}
          >
            <Plus size={16} color="#FFFFFF" />
            <Text style={styles.smallPrimaryBtnText}>Importer un document</Text>
          </Pressable>
          {activeSubject && !offline && (
            <Pressable
              onPress={() => {
                playTap();
                setDeleteError(null);
                setDeleteTarget({
                  kind: 'subject',
                  id: activeSubject.id,
                  label: activeSubject.name,
                });
              }}
              style={[
                styles.regenBtn,
                {
                  backgroundColor: theme.redBg,
                  borderColor: theme.redBorder,
                },
              ]}
            >
              <Trash2 size={14} color={theme.redText} />
              <Text style={[styles.boldSmall, { color: theme.redText }]}>
                Supprimer « {activeSubject.name} »
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={{ gap: 18 }}>
          {/* Course Header & Course Switcher */}
          <View style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  {activeSubject?.name} · {activeCourse.chapterLabel}
                </Text>
                <Text style={[styles.titleLg, { color: theme.text }]}>
                  {activeCourse.title}
                </Text>
              </View>
              {!offline && (
                <Pressable
                  onPress={() => {
                    playTap();
                    setDeleteError(null);
                    setDeleteTarget({
                      kind: 'course',
                      id: activeCourse.id,
                      label: activeCourse.title,
                    });
                  }}
                  accessibilityLabel="Supprimer ce cours"
                  style={[
                    styles.trashIconBtn,
                    { backgroundColor: theme.redBg, borderColor: theme.redBorder },
                  ]}
                >
                  <Trash2 size={16} color={theme.redText} />
                </Pressable>
              )}
            </View>

            {activeSubject && activeSubject.courses.length > 1 && (
              <Pressable
                onPress={() => setCoursePickerOpen(true)}
                style={[
                  styles.pickerBtn,
                  { backgroundColor: theme.card, borderColor: theme.border },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.boldSmall, { color: theme.text, flex: 1 }]}
                >
                  {activeCourse.chapterLabel} — {activeCourse.title}
                </Text>
                <ChevronDown size={16} color={theme.textMuted} />
              </Pressable>
            )}
          </View>

          {/* 3-Tab Segmented Control */}
          <View
            style={[
              styles.segmentWrap,
              { backgroundColor: theme.card, borderColor: theme.border },
            ]}
          >
            {(
              [
                { id: 'documents', label: 'Documents' },
                { id: 'resume', label: 'Résumé' },
                { id: 'quiz', label: 'Quiz & Fiches' },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    if (tab !== t.id) {
                      playTap();
                      setTab(t.id);
                    }
                  }}
                  style={[
                    styles.segmentBtn,
                    active && { backgroundColor: theme.brandViolet },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* TAB 1: Documents */}
          {tab === 'documents' && (
            <View style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Documents du cours ({activeCourse.documents.length})
                </Text>
                <Pressable
                  disabled={offline}
                  onPress={() => onOpenCapture(activeCourse.id)}
                  style={[
                    styles.smallPrimaryBtn,
                    {
                      backgroundColor: theme.brandViolet,
                      opacity: offline ? 0.5 : 1,
                    },
                  ]}
                >
                  <Plus size={15} color="#FFFFFF" />
                  <Text style={styles.smallPrimaryBtnText}>Ajouter</Text>
                </Pressable>
              </View>

              {activeCourse.documents.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      alignItems: 'center',
                      paddingVertical: 24,
                      gap: 8,
                    },
                  ]}
                >
                  <FileText size={26} color={theme.textMuted} />
                  <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                    Aucun document importé dans ce cours.
                  </Text>
                </View>
              ) : (
                activeCourse.documents.map((doc) => (
                  <Pressable
                    key={doc.id}
                    onPress={() => {
                      playTap();
                      setReadingDoc(doc);
                    }}
                    style={({ pressed }) => [
                      styles.docRow,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <View style={[styles.rowCenterGap, { flex: 1 }]}>
                      <View
                        style={[
                          styles.docIconBox,
                          { backgroundColor: theme.brandTintBg },
                        ]}
                      >
                        <FileText size={18} color={theme.brandAccentText} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={[styles.boldMid, { color: theme.text }]}
                        >
                          {doc.filename}
                        </Text>
                        <View style={styles.docMetaLine}>
                          <Text
                            style={[styles.metaSmall, { color: theme.textMuted }]}
                          >
                            {doc.pageCount} page(s) · {doc.chunkCount} passages
                          </Text>
                          {doc.indexingStatus === 'INDEXE' && (
                            <View style={styles.readHintPill}>
                              <Eye size={11} color={theme.brandAccentText} />
                              <Text
                                style={[
                                  styles.readHintText,
                                  { color: theme.brandAccentText },
                                ]}
                              >
                                Lire
                              </Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </View>

                    <View style={styles.docRightGroup}>
                      {doc.indexingStatus === 'INDEXE' && (
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: theme.emeraldBg },
                          ]}
                        >
                          <CheckCircle2 size={13} color={theme.emeraldText} />
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: theme.emeraldText },
                            ]}
                          >
                            Indexé
                          </Text>
                        </View>
                      )}
                      {(doc.indexingStatus === 'EN_COURS' ||
                        doc.indexingStatus === 'EN_ATTENTE') && (
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: theme.amberBg },
                          ]}
                        >
                          <Clock size={13} color={theme.amberText} />
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: theme.amberText },
                            ]}
                          >
                            En cours
                          </Text>
                        </View>
                      )}
                      {doc.indexingStatus === 'ERREUR' && (
                        <View
                          style={[
                            styles.statusBadge,
                            { backgroundColor: theme.redBg },
                          ]}
                        >
                          <AlertTriangle size={13} color={theme.redText} />
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: theme.redText },
                            ]}
                          >
                            Erreur
                          </Text>
                        </View>
                      )}

                      {!offline && (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            playTap();
                            setDeleteError(null);
                            setDeleteTarget({
                              kind: 'document',
                              id: doc.id,
                              label: doc.filename,
                            });
                          }}
                          accessibilityLabel={`Supprimer ${doc.filename}`}
                          style={[
                            styles.docDeleteBtn,
                            {
                              backgroundColor: theme.redBg,
                              borderColor: theme.redBorder,
                            },
                          ]}
                        >
                          <Trash2 size={14} color={theme.redText} />
                        </Pressable>
                      )}
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          )}

          {/* TAB 2: Résumé IA */}
          {tab === 'resume' && (
            <View style={{ gap: 16 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Points clés
                </Text>
                <Pressable
                  disabled={summarizing || offline}
                  onPress={() => void handleRefreshSummary()}
                  style={[
                    styles.regenBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      opacity: summarizing || offline ? 0.5 : 1,
                    },
                  ]}
                >
                  {summarizing ? (
                    <ActivityIndicator size="small" color={theme.brandLilac} />
                  ) : (
                    <RefreshCw size={14} color={theme.text} />
                  )}
                  <Text style={[styles.boldSmall, { color: theme.text }]}>
                    {summarizing ? 'Synthèse…' : "Régénérer avec l'IA"}
                  </Text>
                </Pressable>
              </View>

              {summaryError && (
                <Text style={{ fontSize: 12, color: '#EF4444' }}>
                  {summaryError}
                </Text>
              )}

              {activeCourse.summary ? (
                <>
                  <View
                    style={[
                      styles.card,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        gap: 12,
                      },
                    ]}
                  >
                    {activeCourse.summary.keyPoints.map((point, idx) => (
                      <View key={idx} style={styles.bulletRow}>
                        <View
                          style={[
                            styles.bulletDot,
                            { backgroundColor: theme.brandLilac },
                          ]}
                        />
                        <Text
                          style={[
                            styles.bodyText,
                            { color: theme.textSecondary, flex: 1 },
                          ]}
                        >
                          {point}
                        </Text>
                      </View>
                    ))}
                    <View
                      style={[
                        styles.dividerTop,
                        { borderTopColor: theme.border },
                      ]}
                    >
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Généré à partir de{' '}
                        {activeCourse.summary.sourceDocCount} document(s)
                      </Text>
                    </View>
                  </View>

                  <View style={{ gap: 10 }}>
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      Définitions à retenir
                    </Text>
                    {activeCourse.summary.definitions.map((def, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.card,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                            gap: 6,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.boldSmall,
                            { color: theme.brandAccentText },
                          ]}
                        >
                          {def.term}
                        </Text>
                        <Text
                          style={[
                            styles.bodyText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {def.definition}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                      alignItems: 'center',
                      gap: 12,
                    },
                  ]}
                >
                  <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                    Aucun résumé généré pour ce cours pour le moment.
                  </Text>
                  <Pressable
                    disabled={summarizing || offline}
                    onPress={() => void handleRefreshSummary()}
                    style={[
                      styles.smallPrimaryBtn,
                      { backgroundColor: theme.brandViolet },
                    ]}
                  >
                    <Text style={styles.smallPrimaryBtnText}>
                      Générer le résumé IA
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {/* TAB 3: Quiz & Fiches */}
          {tab === 'quiz' && (
            <View style={{ gap: 14 }}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    gap: 14,
                  },
                ]}
              >
                <View style={{ gap: 4 }}>
                  <View style={styles.rowCenterGap}>
                    <Sparkles size={16} color={theme.brandAccentText} />
                    <Text
                      style={[
                        styles.boldSmall,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      Évaluation adaptative QCM
                    </Text>
                  </View>
                  <Text style={[styles.titleMd, { color: theme.text }]}>
                    Passer un quiz
                  </Text>
                  <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                    Questions générées depuis vos documents avec correction
                    sourcée et détection automatique des lacunes.
                  </Text>
                </View>

                <View style={styles.rowCenterGap}>
                  <Pressable
                    onPress={() => onStartQuiz(activeCourse.id, [], 5)}
                    style={[
                      styles.quizPrimaryBtn,
                      { backgroundColor: theme.brandViolet },
                    ]}
                  >
                    <Text style={styles.smallPrimaryBtnText}>
                      {offline ? 'Quiz en cache (5 Q.)' : 'Quiz rapide (5 Q.)'}
                    </Text>
                  </Pressable>
                  {!offline && (
                    <Pressable
                      onPress={() => onStartQuiz(activeCourse.id, [], 10)}
                      style={[
                        styles.quizSecondaryBtn,
                        { borderColor: theme.brandViolet },
                      ]}
                    >
                      <Text
                        style={[
                          styles.boldSmall,
                          { color: theme.brandAccentText },
                        ]}
                      >
                        Complet (10 Q.)
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>

              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    gap: 14,
                  },
                ]}
              >
                <View style={{ gap: 4 }}>
                  <View style={styles.rowCenterGap}>
                    <Layers size={16} color="#10B981" />
                    <Text style={[styles.boldSmall, { color: '#10B981' }]}>
                      Répétition espacée
                    </Text>
                  </View>
                  <Text style={[styles.titleMd, { color: theme.text }]}>
                    Fiches de révision
                  </Text>
                  <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                    {flashcards.length} fiche(s) générée(s) depuis ce cours.
                    Retournez chaque carte et évaluez votre maîtrise.
                  </Text>
                </View>

                <Pressable
                  disabled={flashcards.length === 0}
                  onPress={() => {
                    playPop();
                    flipAnim.setValue(0);
                    setCardIndex(0);
                    setCardFlipped(false);
                    setFlashcardMode(true);
                  }}
                  style={[
                    styles.fullBtn,
                    {
                      backgroundColor: theme.isDark ? '#1E293B' : '#0F172A',
                      opacity: flashcards.length === 0 ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text style={styles.fullBtnText}>Réviser les fiches</Text>
                  <ChevronRight size={16} color="#FFFFFF" />
                </Pressable>
              </View>

              {/* Past Quizzes History for this Course */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    gap: 12,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.rowCenterGap}>
                    <History size={16} color={theme.brandAccentText} />
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      Historique des quiz ({courseQuizzes.length})
                    </Text>
                  </View>
                  {loadingQuizzes && (
                    <ActivityIndicator
                      size="small"
                      color={theme.brandAccentText}
                    />
                  )}
                </View>

                {courseQuizzes.length === 0 ? (
                  <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                    Aucun quiz enregistré pour ce cours. Lancez un quiz pour
                    consulter vos scores et corrections ici.
                  </Text>
                ) : (
                  <View style={{ gap: 8 }}>
                    {courseQuizzes.map((q) => {
                      const hasScore =
                        q.scoreObtained !== null &&
                        q.scoreObtained !== undefined;
                      const pct = hasScore
                        ? Math.round(
                            ((q.scoreObtained ?? 0) /
                              Math.max(1, q.questions.length)) *
                              100
                          )
                        : null;
                      const badgeBg =
                        pct === null
                          ? theme.elevated
                          : pct >= 80
                            ? theme.emeraldBg
                            : pct >= 50
                              ? theme.amberBg
                              : theme.redBg;
                      const badgeColor =
                        pct === null
                          ? theme.textMuted
                          : pct >= 80
                            ? theme.emeraldText
                            : pct >= 50
                              ? theme.amberText
                              : theme.redText;
                      return (
                        <Pressable
                          key={q.id}
                          onPress={() => {
                            playTap();
                            setReviewingQuiz(q);
                          }}
                          style={({ pressed }) => [
                            styles.historyQuizRow,
                            {
                              backgroundColor: theme.surface,
                              borderColor: theme.border,
                              opacity: pressed ? 0.85 : 1,
                            },
                          ]}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text
                              style={[styles.boldSmall, { color: theme.text }]}
                            >
                              {formatQuizDate(q.takenAt) || 'Quiz récent'} ·{' '}
                              {q.questions.length} Q.
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.metaSmall,
                                { color: theme.textMuted },
                              ]}
                            >
                              {q.weakNotions.length > 0
                                ? `À revoir : ${q.weakNotions.slice(0, 2).join(', ')}`
                                : hasScore
                                  ? 'Appuyez pour voir vos réponses'
                                  : 'Non soumis — appuyez pour consulter'}
                            </Text>
                          </View>
                          <View style={styles.rowCenterGap}>
                            <View
                              style={[
                                styles.statusBadge,
                                { backgroundColor: badgeBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.statusBadgeText,
                                  { color: badgeColor },
                                ]}
                              >
                                {hasScore
                                  ? `${q.scoreObtained}/${q.questions.length} · ${pct}%`
                                  : 'En cours'}
                              </Text>
                            </View>
                            <ChevronRight size={15} color={theme.textMuted} />
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      )}

      {/* Course Selector Modal */}
      <Modal
        visible={coursePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCoursePickerOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setCoursePickerOpen(false)}
        >
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.titleMd, { color: theme.text, marginBottom: 10 }]}>
              Choisir un cours
            </Text>
            {activeSubject?.courses.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => {
                  onSelectCourse(c.id);
                  setCoursePickerOpen(false);
                }}
                style={[
                  styles.modalOption,
                  {
                    backgroundColor:
                      c.id === activeCourse?.id
                        ? theme.brandTintBg
                        : theme.card,
                    borderColor:
                      c.id === activeCourse?.id
                        ? theme.brandViolet
                        : theme.border,
                  },
                ]}
              >
                <Text style={[styles.boldMid, { color: theme.text }]}>
                  {c.chapterLabel} — {c.title}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>

      {/* Document Reader Modal */}
      <DocumentReaderModal
        document={readingDoc}
        theme={theme}
        offline={offline}
        onClose={() => setReadingDoc(null)}
        onDeleteRequest={(doc) => {
          setReadingDoc(null);
          setDeleteError(null);
          setDeleteTarget({
            kind: 'document',
            id: doc.id,
            label: doc.filename,
          });
        }}
      />

      {/* Past Quiz Review Modal */}
      <QuizReviewModal
        quiz={reviewingQuiz}
        theme={theme}
        offline={offline}
        onClose={() => setReviewingQuiz(null)}
        onReplayQuiz={onReplayQuiz}
        onDeleteQuiz={handleDeleteQuiz}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        visible={Boolean(deleteTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.modalSheet,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.titleMd, { color: theme.text }]}>
              {deleteTarget?.kind === 'course'
                ? 'Supprimer ce cours ?'
                : deleteTarget?.kind === 'subject'
                  ? 'Supprimer cette matière ?'
                  : 'Supprimer ce document ?'}
            </Text>
            <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
              {deleteTarget?.kind === 'course'
                ? `« ${deleteTarget.label} » ainsi que tous ses documents, fiches et quiz seront définitivement supprimés.`
                : `« ${deleteTarget?.label} » et ses passages indexés seront définitivement supprimés.`}
            </Text>
            {deleteError && (
              <Text style={[styles.metaSmall, { color: theme.redText }]}>
                {deleteError}
              </Text>
            )}
            <View style={styles.confirmModalActions}>
              <Pressable
                disabled={deleting}
                onPress={() => setDeleteTarget(null)}
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: theme.card, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.boldSmall, { color: theme.text }]}>
                  Annuler
                </Text>
              </Pressable>
              <Pressable
                disabled={deleting}
                onPress={() => void handleConfirmDelete()}
                style={[
                  styles.modalDeleteBtn,
                  { opacity: deleting ? 0.65 : 1 },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Trash2 size={14} color="#FFFFFF" />
                )}
                <Text style={styles.modalDeleteText}>
                  {deleting ? 'Suppression…' : 'Supprimer'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 18 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  searchResultsWrap: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  searchResultItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  kindBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  snippetText: {
    fontSize: 12,
    lineHeight: 17,
  },
  subjectStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  subjectPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subjectPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  subjectPillPct: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  pickerBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowCenterGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  titleLg: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  titleMd: {
    fontSize: 18,
    fontWeight: '700',
  },
  boldMid: {
    fontSize: 14,
    fontWeight: '600',
  },
  boldSmall: {
    fontSize: 12,
    fontWeight: '600',
  },
  metaSmall: {
    fontSize: 12,
    lineHeight: 17,
  },
  metaBold: {
    fontSize: 12,
    fontWeight: '600',
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  smallPrimaryBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  smallPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  docRow: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  docIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  regenBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
  },
  dividerTop: {
    paddingTop: 10,
    borderTopWidth: 1,
  },
  quizPrimaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizSecondaryBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullBtn: {
    minHeight: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fullBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  outlineBtn: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  backChip: {
    alignSelf: 'flex-start',
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  backChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pillBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressTrack: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  innerBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  tagChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tagChipText: {
    fontSize: 12,
    fontWeight: '500',
  },
  flashcardStage: {
    minHeight: 290,
    position: 'relative',
  },
  flashcardFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backfaceVisibility: 'hidden',
  },
  flashcardBox: {
    flex: 1,
    minHeight: 290,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(109, 40, 217, 0.6)',
    padding: 24,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flashcardHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: '#A78BFA',
    textAlign: 'center',
  },
  flashcardMain: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 27,
  },
  flashcardHint: {
    fontSize: 12,
    color: '#CBD5E1',
  },
  confidenceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  confidenceBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confidenceText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalSheet: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  modalOption: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  trashIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  readHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  readHintText: {
    fontSize: 11,
    fontWeight: '600',
  },
  docRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  docDeleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyQuizRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  confirmModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalDeleteText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
