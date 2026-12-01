import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  FileText,
  FolderPlus,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { playPop, playSuccess } from '../lib/sound';
import type { DocumentRecord, DocumentType, Subject } from '../types/memorix';
import { ConfettiBurst } from './Effects';

interface CaptureModalProps {
  subjects: Subject[];
  defaultCourseId?: string | null;
  onClose: () => void;
  onIngestionComplete: (courseId: string) => void;
  onNavigateToAssistant: (courseId: string) => void;
  onNavigateToCourse: (courseId: string) => void;
}

export function CaptureModal({
  subjects,
  defaultCourseId,
  onClose,
  onIngestionComplete,
  onNavigateToAssistant,
  onNavigateToCourse,
}: CaptureModalProps) {
  const allCourses = subjects.flatMap((s) =>
    s.courses.map((c) => ({ ...c, subjectName: s.name }))
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    defaultCourseId || allCourses[0]?.id || ''
  );
  const [creatingCourse, setCreatingCourse] = useState(allCourses.length === 0);
  const [newSubjectName, setNewSubjectName] = useState(subjects[0]?.name || 'Réseaux');
  const [newCourseTitle, setNewCourseTitle] = useState('');

  const [sourceMode, setSourceMode] = useState<'menu' | 'camera' | 'voice' | 'text'>('menu');
  const [activeDoc, setActiveDoc] = useState<DocumentRecord | null>(null);
  const [textNote, setTextNote] = useState('');
  const [noteTitle, setNoteTitle] = useState('notes_cours_amphi.txt');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Camera OCR refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Voice Note refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (recordingState !== 'recording') return;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recordingState]);

  // Poll active document indexing status
  useEffect(() => {
    if (
      !activeDoc ||
      activeDoc.indexingStatus === 'INDEXE' ||
      activeDoc.indexingStatus === 'ERREUR'
    ) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await api.documentStatus(activeDoc.id);
        setActiveDoc(res.document);
        if (res.document.indexingStatus === 'INDEXE') {
          playSuccess();
          onIngestionComplete(res.document.courseId);
        }
      } catch {
        // ignore transient poll error
      }
    }, 900);

    return () => clearInterval(interval);
  }, [activeDoc, onIngestionComplete]);

  const ensureTargetCourseId = async (): Promise<string> => {
    if (!creatingCourse && selectedCourseId) return selectedCourseId;
    if (!newCourseTitle.trim()) {
      throw new Error('Donnez un titre au nouveau cours.');
    }

    let subject = subjects.find(
      (s) => s.name.toLowerCase() === newSubjectName.trim().toLowerCase()
    );
    if (!subject) {
      const subRes = await api.createSubject({
        name: newSubjectName.trim() || 'Nouvelle matière',
        colorHex: '#A78BFA',
        iconName: 'book',
      });
      subject = subRes.subject;
    }

    const courseRes = await api.createCourse({
      subjectId: subject.id,
      title: newCourseTitle.trim(),
      chapterLabel: 'Chap. 1',
    });
    setSelectedCourseId(courseRes.course.id);
    setCreatingCourse(false);
    return courseRes.course.id;
  };

  const dispatchUpload = async (payload: {
    docType: DocumentType;
    file?: File | Blob;
    filename?: string;
    textNote?: string;
  }) => {
    setError(null);
    setSubmitting(true);
    try {
      const courseId = await ensureTargetCourseId();
      const res = await api.uploadDocument({
        courseId,
        ...payload,
      });
      setActiveDoc(res.document);
      setSourceMode('menu');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const startCamera = async () => {
    setError(null);
    setSourceMode('camera');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const capturePhoto = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (blob) {
          void dispatchUpload({
            docType: 'IMAGE_OCR',
            file: blob,
            filename: `tableau_amphi_${Date.now()}.jpg`,
          });
        }
      },
      'image/jpeg',
      0.9
    );
  };

  const startVoiceRecording = async () => {
    setError(null);
    setSourceMode('voice');
    setElapsedSec(0);
    setRecordedBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setRecordedBlob(blob);
        setRecordingState('ready');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingState('recording');
    } catch {
      setError("Microphone inaccessible. Vous pouvez importer un fichier audio ci-dessous.");
      setRecordingState('idle');
    }
  };

  const formatDuration = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  // Indexing Ready Screen ("Cours prêt !")
  if (activeDoc && activeDoc.indexingStatus === 'INDEXE') {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.88, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
          className="relative overflow-hidden w-full max-w-md rounded-3xl bg-white dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-6 flex flex-col items-center text-center gap-5"
        >
          <ConfettiBurst active={true} count={36} />
          <motion.div
            initial={{ scale: 0, rotate: -25 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.08 }}
            className="w-20 h-20 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30"
          >
            <Check className="w-10 h-10 stroke-[3]" />
          </motion.div>
          <div>
            <h2 className="text-2xl font-bold">Cours prêt !</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {activeDoc.filename} · {activeDoc.pageCount} page(s)
            </p>
          </div>

          <div className="w-full rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 text-left text-sm">
            {[
              'Texte extrait',
              `Découpé en ${activeDoc.chunkCount} passages`,
              'Indexé pour la recherche vectorielle',
            ].map((step, i) => (
              <motion.div
                key={step}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.16 + i * 0.1 }}
                className="flex items-center gap-2.5"
              >
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <span>{step}</span>
              </motion.div>
            ))}
          </div>

          <div className="w-full flex flex-col gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                playPop();
                onNavigateToAssistant(activeDoc.courseId);
              }}
              className="min-h-[48px] w-full rounded-2xl bg-brand-violet hover:bg-brand-violet-hover text-white font-semibold text-sm transition-colors btn-tactile"
            >
              Poser une question
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                playPop();
                onNavigateToCourse(activeDoc.courseId);
              }}
              className="min-h-[48px] w-full rounded-2xl border border-brand-violet text-brand-violet dark:text-brand-lilac font-semibold text-sm hover:bg-brand-violet/10 transition-colors"
            >
              Voir le cours
            </motion.button>
          </div>
        </motion.div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 36, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-night-surface border border-slate-200 dark:border-slate-800 p-6 flex flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Importer un cours</h2>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Fermer"
            className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Destination Picker */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Destination
            </span>
            <button
              type="button"
              onClick={() => setCreatingCourse((v) => !v)}
              className="text-xs font-semibold text-brand-violet dark:text-brand-lilac inline-flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>{creatingCourse ? 'Cours existant' : 'Nouveau cours'}</span>
            </button>
          </div>

          {!creatingCourse && allCourses.length > 0 ? (
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="min-h-[46px] px-4 rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              {allCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.subjectName} › {c.title}
                </option>
              ))}
            </select>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Matière (ex: Réseaux)"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-700 text-sm"
              />
              <input
                type="text"
                placeholder="Titre du cours (ex: Chap. 5)"
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-4 py-3 text-xs text-red-700 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {/* Active Indexing / Error Card */}
        {activeDoc && (
          <div
            className={`rounded-2xl p-4 border flex flex-col gap-3 ${
              activeDoc.indexingStatus === 'ERREUR'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800'
                : 'bg-slate-50 dark:bg-night-card border-slate-200 dark:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{activeDoc.filename}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeDoc.docType === 'IMAGE_OCR'
                    ? 'Photo · OCR'
                    : activeDoc.docType === 'AUDIO_STT'
                      ? 'Note vocale · STT'
                      : 'Document PDF'}
                </p>
              </div>
              {activeDoc.indexingStatus === 'ERREUR' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-600 text-white text-xs font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Erreur</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 text-xs font-semibold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>En cours</span>
                </span>
              )}
            </div>

            {activeDoc.indexingStatus === 'ERREUR' ? (
              <>
                <p className="text-xs text-red-700 dark:text-red-200">
                  {activeDoc.errorMessage || 'Texte illisible.'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="flex-1 min-h-[44px] rounded-xl bg-brand-violet text-white text-xs font-semibold"
                  >
                    Reprendre la photo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void api.retryDocument(activeDoc.id).then((r) => setActiveDoc(r.document))
                    }
                    className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Réessayer l&apos;extraction</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{
                    width: activeDoc.stepsCompleted.chunked
                      ? '80%'
                      : activeDoc.stepsCompleted.textExtracted
                        ? '50%'
                        : '25%',
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Multimodal Source Selection */}
        {sourceMode === 'menu' && (
          <div className="flex flex-col gap-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Choisir la source
            </span>

            {/* PDF / File */}
            <label className="cursor-pointer rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-800 hover:border-brand-lilac p-4 flex items-center gap-3.5 transition-colors">
              <div className="w-11 h-11 rounded-xl bg-brand-violet text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">Document PDF ou Texte</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Depuis vos fichiers (.pdf, .txt, .md)
                </p>
              </div>
              <Upload className="w-4 h-4 text-slate-400" />
              <input
                type="file"
                accept=".pdf,.txt,.md,application/pdf,text/plain"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void dispatchUpload({
                      docType: 'PDF_NATIF',
                      file,
                      filename: file.name,
                    });
                  }
                }}
              />
            </label>

            {/* Camera OCR */}
            <button
              type="button"
              onClick={() => void startCamera()}
              className="text-left rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-800 hover:border-blue-400 p-4 flex items-center gap-3.5 transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">Photo / Scan OCR</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Caméra + extraction Gemini Vision automatique
                </p>
              </div>
            </button>

            {/* Voice Note */}
            <button
              type="button"
              onClick={() => void startVoiceRecording()}
              className="text-left rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-800 hover:border-amber-400 p-4 flex items-center gap-3.5 transition-colors"
            >
              <div className="w-11 h-11 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">Note vocale</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enregistrement + transcription automatique
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSourceMode('text')}
              className="text-xs font-medium text-brand-violet dark:text-brand-lilac self-start pt-1 hover:underline"
            >
              Ou coller directement un extrait de cours →
            </button>
          </div>
        )}

        {/* Camera Scanner UI */}
        {sourceMode === 'camera' && (
          <div className="flex flex-col gap-4">
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center border border-slate-700">
              {cameraActive ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <p className="text-xs text-slate-400 px-6 text-center">
                  Caméra non disponible sur cet appareil — importez une photo ci-dessous.
                </p>
              )}
              <div className="absolute inset-6 border-2 border-dashed border-brand-lilac/80 rounded-xl pointer-events-none" />
              <span className="absolute bottom-3 px-3 py-1 rounded-full bg-black/70 text-white text-[11px]">
                Cadrez le tableau ou la page
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="cursor-pointer min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-2">
                <Upload className="w-4 h-4" />
                <span>Galerie</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      stopCamera();
                      void dispatchUpload({
                        docType: 'IMAGE_OCR',
                        file,
                        filename: file.name,
                      });
                    }
                  }}
                />
              </label>

              {cameraActive && (
                <button
                  type="button"
                  onClick={() => void capturePhoto()}
                  disabled={submitting}
                  className="w-14 h-14 rounded-full bg-white border-4 border-brand-violet shadow-lg"
                  aria-label="Capturer la photo"
                />
              )}

              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setSourceMode('menu');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {/* Voice Note Recorder UI */}
        {sourceMode === 'voice' && (
          <div className="flex flex-col items-center gap-5 py-4">
            <div className="text-4xl font-bold tabular-nums tracking-tight">
              {formatDuration(elapsedSec)}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {recordingState === 'recording'
                ? 'Enregistrement en cours…'
                : recordingState === 'paused'
                  ? 'Enregistrement en pause'
                  : recordingState === 'ready'
                    ? 'Note prête pour transcription'
                    : 'Importez un fichier audio (.mp3, .wav, .webm)'}
            </p>

            {/* Static/animated waveform bars */}
            <div className="flex items-center justify-center gap-1.5 h-12">
              {[24, 40, 28, 46, 32, 48, 26, 38, 22, 42, 30, 20].map((h, i) => (
                <div
                  key={i}
                  className={`w-1.5 rounded-full transition-all ${
                    recordingState === 'recording'
                      ? 'bg-brand-violet dark:bg-brand-lilac animate-pulse'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                  style={{ height: `${h}px` }}
                />
              ))}
            </div>

            <div className="flex items-center gap-4">
              {recordingState === 'recording' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      mediaRecorderRef.current?.pause();
                      setRecordingState('paused');
                    }}
                    className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                    aria-label="Pause"
                  >
                    <Pause className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mediaRecorderRef.current?.stop()}
                    className="w-16 h-16 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg"
                    aria-label="Arrêter"
                  >
                    <Square className="w-6 h-6 fill-current" />
                  </button>
                </>
              )}

              {recordingState === 'paused' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      mediaRecorderRef.current?.resume();
                      setRecordingState('recording');
                    }}
                    className="w-12 h-12 rounded-full bg-brand-violet text-white flex items-center justify-center"
                    aria-label="Reprendre"
                  >
                    <Play className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mediaRecorderRef.current?.stop()}
                    className="w-16 h-16 rounded-full bg-red-600 text-white flex items-center justify-center"
                    aria-label="Arrêter"
                  >
                    <Square className="w-6 h-6 fill-current" />
                  </button>
                </>
              )}

              {recordingState === 'ready' && recordedBlob && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void dispatchUpload({
                      docType: 'AUDIO_STT',
                      file: recordedBlob,
                      filename: `note_vocale_${Date.now()}.webm`,
                    })
                  }
                  className="min-h-[48px] px-6 rounded-2xl bg-emerald-600 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Check className="w-5 h-5" />
                  <span>Transcrire et indexer</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-4 pt-2">
              <label className="cursor-pointer text-xs font-semibold text-brand-violet dark:text-brand-lilac hover:underline">
                Importer un fichier audio
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void dispatchUpload({
                        docType: 'AUDIO_STT',
                        file,
                        filename: file.name,
                      });
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setSourceMode('menu')}
                className="text-xs text-slate-500 hover:underline"
              >
                Retour
              </button>
            </div>
          </div>
        )}

        {/* Direct Text Note */}
        {sourceMode === 'text' && (
          <div className="flex flex-col gap-3">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Nom du fichier (ex: cours_chap5.txt)"
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-700 text-sm"
            />
            <textarea
              rows={5}
              value={textNote}
              onChange={(e) => setTextNote(e.target.value)}
              placeholder="Collez ici vos notes de cours pour l'indexation vectorielle et la génération de quiz…"
              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-night-card border border-slate-200 dark:border-slate-700 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSourceMode('menu')}
                className="min-h-[46px] px-4 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Retour
              </button>
              <button
                type="button"
                disabled={submitting || !textNote.trim()}
                onClick={() =>
                  void dispatchUpload({
                    docType: 'PDF_NATIF',
                    textNote,
                    filename: noteTitle,
                  })
                }
                className="flex-1 min-h-[46px] rounded-2xl bg-brand-violet text-white text-xs font-semibold disabled:opacity-50"
              >
                {submitting ? 'Envoi…' : 'Indexer ce cours'}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
