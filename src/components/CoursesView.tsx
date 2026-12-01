import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { api, loadOfflineCache } from '../lib/api';
import { playPop, playSuccess, playTap, playWhoosh, playWrong } from '../lib/sound';
import type {
  Course,
  FlashcardConfidence,
  FlashcardItem,
  MasteryNode,
  Subject,
} from '../types/memorix';
import { SubjectIcon } from './DashboardView';

interface CoursesViewProps {
  subjects: Subject[];
  selectedSubjectId: string | null;
  selectedCourseId: string | null;
  offline: boolean;
  masteryNodes: MasteryNode[];
  onSelectSubject: (subjectId: string) => void;
  onSelectCourse: (courseId: string) => void;
  onOpenCapture: (courseId?: string) => void;
  onStartQuiz: (courseId: string, weakNotions?: string[], count?: number) => void;
  onAskAssistant: (courseId: string, prefill?: string) => void;
  onSubjectsRefresh: () => void;
}

export function CoursesView({
  subjects,
  selectedSubjectId,
  selectedCourseId,
  offline,
  masteryNodes,
  onSelectSubject,
  onSelectCourse,
  onOpenCapture,
  onStartQuiz,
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
  const [activeNotion, setActiveNotion] = useState<MasteryNode | null>(null);

  useEffect(() => {
    if (!activeCourse) return;
    if (offline) {
      const cached = loadOfflineCache().flashcards || [];
      setFlashcards(cached.filter((f) => f.courseId === activeCourse.id));
      return;
    }
    void api
      .flashcards(activeCourse.id)
      .then((r) => setFlashcards(r.flashcards))
      .catch(() => {});
  }, [activeCourse?.id, offline]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || offline) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.search(q, searchFilter);
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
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
    setCardFlipped(false);
    setCardIndex((i) => (i + 1) % Math.max(1, flashcards.length));
  };

  // Notion detail modal/card
  if (activeNotion) {
    return (
      <div className="flex flex-col gap-5 max-w-2xl mx-auto">
        <button
          type="button"
          onClick={() => setActiveNotion(null)}
          className="self-start min-h-[44px] px-4 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
        >
          ← Retour aux cours
        </button>

        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-6 flex flex-col gap-5">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {activeNotion.description}
            </span>
            <h1 className="text-2xl font-bold mt-1">{activeNotion.fullTitle}</h1>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                activeNotion.level === 'maitrise'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : activeNotion.level === 'moyen'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : 'bg-red-500/15 text-red-600 dark:text-red-300'
              }`}
            >
              {activeNotion.level === 'maitrise'
                ? 'Maîtrisé'
                : activeNotion.level === 'moyen'
                  ? 'À consolider'
                  : 'Faible'}
            </span>
            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full"
                style={{ width: `${activeNotion.masteryPercent}%` }}
              />
            </div>
            <span className="text-xs font-semibold tabular-nums">
              {activeNotion.masteryPercent}%
            </span>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-4">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Définition
            </span>
            <p className="text-sm mt-1.5 leading-relaxed">{activeNotion.definition}</p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Vu dans
            </span>
            <div className="flex flex-wrap gap-2">
              {activeNotion.seenIn.map((loc) => (
                <span
                  key={loc}
                  className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                >
                  {loc}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() => onStartQuiz(activeNotion.courseId, [activeNotion.label], 5)}
              className="flex-1 min-h-[48px] rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-sm font-semibold"
            >
              Quiz sur cette notion
            </button>
            <button
              type="button"
              onClick={() =>
                onAskAssistant(
                  activeNotion.courseId,
                  `Explique-moi la notion : ${activeNotion.fullTitle}`
                )
              }
              className="flex-1 min-h-[48px] rounded-2xl border border-brand-violet text-brand-violet dark:text-brand-lilac text-sm font-semibold"
            >
              Demander à l&apos;assistant
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Flashcards Flip Mode ("Fiche de révision")
  if (flashcardMode && flashcards.length > 0) {
    const currentCard = flashcards[cardIndex] || flashcards[0];
    return (
      <div className="flex flex-col gap-5 max-w-xl mx-auto">
        <div className="flex items-center justify-between">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              playTap();
              setFlashcardMode(false);
              setCardFlipped(false);
            }}
            className="min-h-[44px] px-4 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
          >
            ← Retour au cours
          </motion.button>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            Fiche {cardIndex + 1} / {flashcards.length} · {activeCourse?.title}
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <motion.div
            className="h-full bg-brand-violet rounded-full"
            initial={false}
            animate={{ width: `${((cardIndex + 1) / flashcards.length) * 100}%` }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
          />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={currentCard.id}
            initial={{ opacity: 0, x: 36, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -36, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="perspective-1000 w-full"
          >
            <motion.button
              type="button"
              onClick={() => {
                playWhoosh();
                setCardFlipped((f) => !f);
              }}
              animate={{ rotateY: cardFlipped ? 180 : 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className="relative w-full min-h-[290px] preserve-3d cursor-pointer text-center"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {/* Front Face (Question) */}
              <div className="absolute inset-0 backface-hidden rounded-3xl bg-gradient-to-br from-[#23154B] to-[#13192D] border border-brand-violet/60 text-white p-8 flex flex-col items-center justify-between shadow-xl">
                <span className="text-xs font-semibold text-brand-lilac">
                  Question · {currentCard.sourceLabel}
                </span>
                <p className="text-lg sm:text-xl font-bold leading-snug max-w-md text-balance">
                  {currentCard.question}
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Touchez pour retourner</span>
                </span>
              </div>

              {/* Back Face (Answer) */}
              <div
                className="absolute inset-0 backface-hidden rounded-3xl bg-gradient-to-br from-[#132F2B] to-[#0F1B2E] border border-emerald-500/50 text-white p-8 flex flex-col items-center justify-between shadow-xl"
                style={{ transform: 'rotateY(180deg)' }}
              >
                <span className="text-xs font-semibold text-emerald-300">
                  Réponse · {currentCard.sourceLabel}
                </span>
                <p className="text-lg sm:text-xl font-bold leading-snug max-w-md text-balance">
                  {currentCard.answer}
                </p>
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-200/80">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Évaluez votre maîtrise ci-dessous</span>
                </span>
              </div>
            </motion.button>
          </motion.div>
        </AnimatePresence>

        {!cardFlipped ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              playWhoosh();
              setCardFlipped(true);
            }}
            className="min-h-[48px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-semibold text-sm btn-tactile"
          >
            Afficher la réponse
          </motion.button>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className="grid grid-cols-3 gap-2.5"
          >
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void handleReviewCard('a_revoir')}
              className="min-h-[48px] rounded-2xl bg-red-500/15 border border-red-500 text-red-500 dark:text-red-300 text-xs font-semibold"
            >
              À revoir
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void handleReviewCard('moyen')}
              className="min-h-[48px] rounded-2xl bg-amber-500/15 border border-amber-500 text-amber-600 dark:text-amber-300 text-xs font-semibold"
            >
              Moyen
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => void handleReviewCard('acquis')}
              className="min-h-[48px] rounded-2xl bg-emerald-500/15 border border-emerald-500 text-emerald-600 dark:text-emerald-300 text-xs font-semibold"
            >
              Acquis
            </motion.button>
          </motion.div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Semantic Search Bar */}
      <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2.5 px-3.5 min-h-[44px] rounded-xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-700">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              offline
                ? 'Recherche indisponible hors connexion'
                : 'Recherche sémantique (ex: routage dynamique, Dijkstra, VLAN)…'
            }
            disabled={offline}
            className="w-full bg-transparent text-sm focus:outline-none"
          />
          {searching && <Loader2 className="w-4 h-4 animate-spin text-brand-lilac" />}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'courses', label: 'Cours' },
              { id: 'questions', label: 'Questions' },
              { id: 'notions', label: 'Notions' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSearchFilter(f.id)}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                searchFilter === f.id
                  ? 'bg-brand-violet text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {searchQuery.trim() && (
          <div className="flex flex-col gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {searchResults.length} résultat(s) pertinent(s)
            </span>
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => {
                  if (res.notionId) {
                    const n = masteryNodes.find((m) => m.id === res.notionId);
                    if (n) setActiveNotion(n);
                  } else if (res.courseId) {
                    onSelectCourse(res.courseId);
                    setSearchQuery('');
                  }
                }}
                className="text-left rounded-xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3 hover:border-brand-lilac transition-colors flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{res.title}</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-brand-violet/15 text-brand-violet dark:text-brand-lilac">
                    {res.kind}
                  </span>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {res.subtitle}
                </span>
                <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                  {res.snippet}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Subject Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {subjects.map((subj) => (
          <button
            key={subj.id}
            type="button"
            onClick={() => onSelectSubject(subj.id)}
            className={`min-h-[44px] px-4 rounded-2xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              activeSubject?.id === subj.id
                ? 'bg-brand-violet text-white border-brand-violet'
                : 'bg-white dark:bg-night-card border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SubjectIcon
              name={subj.iconName}
              color={activeSubject?.id === subj.id ? '#FFFFFF' : subj.colorHex}
            />
            <span>{subj.name}</span>
            <span className="opacity-75 tabular-nums">{subj.masteryRate}%</span>
          </button>
        ))}
      </div>

      {!activeCourse ? (
        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-8 text-center flex flex-col items-center gap-3">
          <BookOpen className="w-8 h-8 text-brand-lilac" />
          <p className="text-sm font-semibold">Aucun cours dans cette matière</p>
          <button
            type="button"
            disabled={offline}
            onClick={() => onOpenCapture()}
            className="min-h-[44px] px-5 rounded-2xl bg-brand-violet text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Importer un document</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Course Header & Course Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {activeSubject?.name} · {activeCourse.chapterLabel}
              </span>
              <h1 className="text-2xl font-bold tracking-tight mt-0.5">
                {activeCourse.title}
              </h1>
            </div>
            {activeSubject && activeSubject.courses.length > 1 && (
              <select
                value={activeCourse.id}
                onChange={(e) => onSelectCourse(e.target.value)}
                className="min-h-[44px] px-3.5 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold"
              >
                {activeSubject.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.chapterLabel} — {c.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 3-Tab Segmented Control (Documents | Résumé | Quiz & Fiches) */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 max-w-md">
            {(
              [
                { id: 'documents', label: 'Documents' },
                { id: 'resume', label: 'Résumé' },
                { id: 'quiz', label: 'Quiz & Fiches' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (tab !== t.id) {
                    playTap();
                    setTab(t.id);
                  }
                }}
                className={`relative min-h-[40px] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === t.id
                    ? 'text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab === t.id && (
                  <motion.span
                    layoutId="courses-subtab-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-brand-violet shadow-sm"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: Documents */}
          {tab === 'documents' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">
                  Documents du cours ({activeCourse.documents.length})
                </h2>
                <button
                  type="button"
                  disabled={offline}
                  onClick={() => onOpenCapture(activeCourse.id)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-brand-violet text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter</span>
                </button>
              </div>

              {activeCourse.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-brand-violet/15 text-brand-violet dark:text-brand-lilac flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{doc.filename}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {doc.pageCount} page(s) · {doc.chunkCount} passages
                      </p>
                    </div>
                  </div>

                  {doc.indexingStatus === 'INDEXE' && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-semibold shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Indexé</span>
                    </span>
                  )}
                  {(doc.indexingStatus === 'EN_COURS' ||
                    doc.indexingStatus === 'EN_ATTENTE') && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-semibold shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>En cours</span>
                    </span>
                  )}
                  {doc.indexingStatus === 'ERREUR' && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-red-500/15 text-red-600 dark:text-red-300 text-xs font-semibold shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Erreur</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: Résumé IA */}
          {tab === 'resume' && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Points clés</h2>
                <button
                  type="button"
                  disabled={summarizing || offline}
                  onClick={() => void handleRefreshSummary()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-brand-lilac disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${summarizing ? 'animate-spin' : ''}`}
                  />
                  <span>{summarizing ? 'Synthèse…' : 'Régénérer avec l’IA'}</span>
                </button>
              </div>

              {summaryError && (
                <p className="text-xs text-red-500">{summaryError}</p>
              )}

              {activeCourse.summary ? (
                <>
                  <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3">
                    {activeCourse.summary.keyPoints.map((point, idx) => (
                      <div key={idx} className="flex items-start gap-2.5 text-sm">
                        <span className="w-2 h-2 rounded-full bg-brand-lilac mt-2 shrink-0" />
                        <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                          {point}
                        </p>
                      </div>
                    ))}
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                      Généré à partir de {activeCourse.summary.sourceDocCount} document(s)
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <h2 className="text-base font-semibold">Définitions à retenir</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {activeCourse.summary.definitions.map((def, idx) => (
                        <div
                          key={idx}
                          className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-1.5"
                        >
                          <span className="text-xs font-semibold text-brand-violet dark:text-brand-lilac">
                            {def.term}
                          </span>
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {def.definition}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-6 text-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                    Aucun résumé généré pour ce cours pour le moment.
                  </p>
                  <button
                    type="button"
                    disabled={summarizing || offline}
                    onClick={() => void handleRefreshSummary()}
                    className="min-h-[44px] px-5 rounded-2xl bg-brand-violet text-white text-xs font-semibold"
                  >
                    Générer le résumé IA
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Quiz & Fiches de révision */}
          {tab === 'quiz' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-brand-violet dark:text-brand-lilac text-xs font-semibold mb-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>Évaluation adaptative QCM</span>
                  </div>
                  <h3 className="text-lg font-bold">Passer un quiz</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Questions générées depuis vos documents avec correction sourcée et détection automatique des lacunes.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onStartQuiz(activeCourse.id, [], 5)}
                    className="flex-1 min-h-[46px] rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-xs font-semibold"
                  >
                    {offline ? 'Quiz en cache (5 Q.)' : 'Quiz rapide (5 Q.)'}
                  </button>
                  {!offline && (
                    <button
                      type="button"
                      onClick={() => onStartQuiz(activeCourse.id, [], 10)}
                      className="min-h-[46px] px-4 rounded-2xl border border-brand-violet text-brand-violet dark:text-brand-lilac text-xs font-semibold"
                    >
                      Complet (10 Q.)
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-emerald-500 text-xs font-semibold mb-1.5">
                    <Layers className="w-4 h-4" />
                    <span>Répétition espacée</span>
                  </div>
                  <h3 className="text-lg font-bold">Fiches de révision</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {flashcards.length} fiche(s) générée(s) depuis ce cours. Retournez chaque carte et évaluez votre maîtrise.
                  </p>
                </div>
                <motion.button
                  type="button"
                  disabled={flashcards.length === 0}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    playPop();
                    setCardIndex(0);
                    setCardFlipped(false);
                    setFlashcardMode(true);
                  }}
                  className="min-h-[46px] w-full rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <span>Réviser les fiches</span>
                  <ChevronRight className="w-4 h-4" />
                </motion.button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
