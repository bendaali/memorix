import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  History,
  Loader2,
  Mic,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, loadOfflineCache } from '../lib/api';
import { playPop, playTap } from '../lib/sound';
import type { CitationRef, RagSession, Subject } from '../types/memorix';

interface AssistantViewProps {
  subjects: Subject[];
  initialCourseId?: string | null;
  initialPrompt?: string | null;
  offline: boolean;
  onOpenCourse: (courseId: string) => void;
}

export function AssistantView({
  subjects,
  initialCourseId,
  initialPrompt,
  offline,
  onOpenCourse,
}: AssistantViewProps) {
  const allCourses = subjects.flatMap((s) =>
    s.courses.map((c) => ({ ...c, subjectName: s.name }))
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    initialCourseId || ''
  );
  const [sessions, setSessions] = useState<RagSession[]>([]);
  const [question, setQuestion] = useState(initialPrompt || '');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showHistory, setShowHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationRef | null>(null);

  // Voice dictation
  const [dictating, setDictating] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    if (initialCourseId) setSelectedCourseId(initialCourseId);
  }, [initialCourseId]);

  useEffect(() => {
    if (initialPrompt) setQuestion(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (offline) {
      const cached = loadOfflineCache().ragHistory;
      setSessions(
        Array.isArray(cached)
          ? cached.filter((s): s is RagSession => Boolean(s && s.id))
          : []
      );
      return;
    }
    void api
      .ragHistory()
      .then((res) =>
        setSessions(
          Array.isArray(res?.sessions)
            ? res.sessions.filter((s): s is RagSession => Boolean(s && s.id))
            : []
        )
      )
      .catch(() => {});
  }, [offline]);

  const handleAsk = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const q = question.trim();
    if (!q || asking || offline) return;

    setAsking(true);
    setError(null);
    try {
      const res = await api.askRag(q, selectedCourseId || null);
      if (res?.session && res.session.id) {
        playPop();
        setSessions((prev) => [
          res.session,
          ...prev.filter((s): s is RagSession => Boolean(s && s.id)),
        ]);
        setQuestion('');
      } else {
        setError("Réponse invalide reçue de l'assistant.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAsking(false);
    }
  };

  const toggleDictation = async () => {
    if (dictating) {
      recorderRef.current?.stop();
      setDictating(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        try {
          const res = await api.transcribeAudio(blob);
          if (res.text) {
            setQuestion((prev) => (prev ? `${prev} ${res.text}` : res.text));
          }
        } catch (err) {
          setError((err as Error).message);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setDictating(true);
    } catch {
      setError('Microphone indisponible pour la dictée vocale.');
    }
  };

  const safeSessions = sessions.filter((s): s is RagSession => Boolean(s && s.id));
  const filteredHistory = safeSessions.filter((s) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      (s.question || '').toLowerCase().includes(q) ||
      (s.answer || '').toLowerCase().includes(q) ||
      (s.courseTitle || '').toLowerCase().includes(q)
    );
  });

  // Source Citée Screen
  if (activeCitation) {
    return (
      <div className="flex flex-col gap-5 max-w-2xl mx-auto">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveCitation(null)}
              aria-label="Retour à la réponse"
              className="w-11 h-11 rounded-full bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold">Source citée</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeCitation.docName} · p.{activeCitation.pageNumber}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-xs font-semibold tabular-nums shrink-0">
            Pertinence {activeCitation.score.toFixed(2).replace('.', ',')}
          </span>
        </div>

        <article className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-brand-violet dark:text-brand-lilac">
              {activeCitation.chapterLabel}
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              Page {activeCitation.pageNumber} / {activeCitation.totalPages}
            </span>
          </div>

          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            {activeCitation.contextBefore}
          </p>

          <div className="rounded-xl bg-violet-50 dark:bg-[#2E1065] border border-brand-violet p-4">
            <p className="text-sm font-medium text-violet-950 dark:text-violet-100 leading-relaxed">
              « {activeCitation.excerpt} »
            </p>
          </div>

          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            {activeCitation.contextAfter}
          </p>
        </article>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setActiveCitation(null)}
            className="flex-1 min-h-[48px] rounded-2xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-sm font-semibold"
          >
            Retour à la réponse
          </button>
          <button
            type="button"
            onClick={() => {
              const cid = activeCitation.courseId;
              setActiveCitation(null);
              onOpenCourse(cid);
            }}
            className="flex-1 min-h-[48px] rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white text-sm font-semibold"
          >
            Ouvrir le cours
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Assistant IA</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Réponses strictement sourcées depuis vos documents indexés
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            aria-label="Filtrer par cours"
            className="min-h-[42px] px-3 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold max-w-[190px]"
          >
            <option value="">Tous les cours</option>
            {allCourses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.subjectName} · {c.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-label="Historique des questions"
            className="min-h-[42px] px-3.5 rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-brand-lilac"
          >
            <History className="w-4 h-4" />
            <span className="hidden sm:inline">Historique</span>
          </button>
        </div>
      </div>

      {/* History Drawer */}
      {showHistory && (
        <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Historique des questions</h2>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2 px-3 min-h-[40px] rounded-xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-700">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Rechercher une question…"
              className="w-full bg-transparent text-xs focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
            {filteredHistory.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-slate-50 dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">
                    {item.question}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                      item.outOfScope || item.citations.length === 0
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : 'bg-brand-violet/15 text-brand-violet dark:text-brand-lilac'
                    }`}
                  >
                    {item.citations.length} source(s)
                  </span>
                </div>
                <p
                  className={`text-xs line-clamp-2 ${
                    item.outOfScope
                      ? 'text-amber-600 dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleAsk(e)}
        className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
      >
        <input
          type="text"
          value={question}
          disabled={offline}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            offline
              ? 'Assistant IA indisponible hors connexion'
              : 'Posez une question sur vos cours…'
          }
          className="flex-1 min-h-[44px] px-3 bg-transparent text-sm focus:outline-none"
        />
        <button
          type="button"
          disabled={offline}
          onClick={() => void toggleDictation()}
          aria-label="Dicter une question"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${
            dictating
              ? 'bg-red-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-brand-lilac'
          }`}
        >
          {dictating ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={offline || asking || !question.trim()}
          aria-label="Envoyer"
          className="w-11 h-11 rounded-xl bg-brand-violet hover:bg-brand-violet-hover text-white flex items-center justify-center disabled:opacity-40 transition-colors"
        >
          {asking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-5 h-5" />}
        </button>
      </form>

      {/* Quick Test Prompts */}
      {!offline && (
        <div className="flex flex-wrap gap-2">
          {[
            'Quelle différence entre OSPF et RIP ?',
            'Comment fonctionne un port Trunk 802.1Q ?',
            'Quel est le prix d’un routeur Cisco ?',
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                playTap();
                setQuestion(sample);
              }}
              className="text-xs px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-night-card border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-brand-lilac transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Conversation Thread */}
      <div className="flex flex-col gap-4">
        {safeSessions.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Posez une première question pour obtenir une réponse sourcée avec citations cliquables.
          </div>
        ) : (
          safeSessions.map((item, idx) => {
            const citations = Array.isArray(item.citations) ? item.citations : [];
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 380,
                  damping: 30,
                  delay: Math.min(idx * 0.04, 0.2),
                }}
                className="flex flex-col gap-3"
              >
                {/* User Question */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-brand-violet text-white px-4 py-3 text-sm">
                    {item.question}
                  </div>
                </div>

                {/* AI Response or Amber Guardrail */}
                {item.outOfScope ? (
                  <article
                    role="status"
                    className="rounded-2xl bg-amber-50 dark:bg-[#3A2A0A] border border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-100 p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Pas d&apos;information dans vos cours</span>
                    </div>
                    <p className="text-sm leading-relaxed">{item.answer}</p>
                  </article>
                ) : (
                  <article className="rounded-2xl bg-white dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-brand-violet dark:text-brand-lilac text-xs font-semibold">
                        <Sparkles className="w-4 h-4" />
                        <span>Réponse sourcée</span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.courseTitle}
                      </span>
                    </div>

                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                      {item.answer}
                    </p>

                    {citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {citations.map((cit) => (
                          <motion.button
                            key={cit.chunkId}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => {
                              playTap();
                              setActiveCitation(cit);
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-full bg-violet-100 dark:bg-[#3B2A72] text-violet-900 dark:text-violet-100 hover:bg-violet-200 dark:hover:bg-[#4C3691] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>
                              {cit.chapterLabel} • p.{cit.pageNumber}
                            </span>
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </article>
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
