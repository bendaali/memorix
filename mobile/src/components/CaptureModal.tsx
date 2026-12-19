import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Mic,
  RefreshCw,
  Square,
  Upload,
  X,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, type ReactNativeFilePayload } from '../lib/api';
import { playPop, playSuccess } from '../lib/sound';
import type { AppTheme } from '../theme';
import type { DocumentRecord, DocumentType, Subject } from '../types/memorix';
import { ConfettiBurst } from './Effects';

interface CaptureModalProps {
  visible: boolean;
  subjects: Subject[];
  defaultCourseId?: string | null;
  theme: AppTheme;
  onClose: () => void;
  onIngestionComplete: (courseId: string) => void;
  onNavigateToAssistant: (courseId: string) => void;
  onNavigateToCourse: (courseId: string) => void;
}

export function CaptureModal({
  visible,
  subjects,
  defaultCourseId,
  theme,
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
  const [coursePickerOpen, setCoursePickerOpen] = useState(false);
  const [creatingCourse, setCreatingCourse] = useState(allCourses.length === 0);
  const [newSubjectName, setNewSubjectName] = useState(
    subjects[0]?.name || 'Réseaux'
  );
  const [newCourseTitle, setNewCourseTitle] = useState('');

  const [sourceMode, setSourceMode] = useState<'menu' | 'voice' | 'text'>(
    'menu'
  );
  const [activeDoc, setActiveDoc] = useState<DocumentRecord | null>(null);
  const [textNote, setTextNote] = useState('');
  const [noteTitle, setNoteTitle] = useState('notes_cours_amphi.txt');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Voice Note recorder (expo-audio, Expo SDK 58)
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recordingState, setRecordingState] = useState<
    'idle' | 'recording' | 'ready'
  >('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (defaultCourseId) {
      setSelectedCourseId(defaultCourseId);
      setCreatingCourse(false);
    } else if (!selectedCourseId && allCourses[0]?.id) {
      setSelectedCourseId(allCourses[0].id);
      setCreatingCourse(false);
    } else if (allCourses.length === 0) {
      setCreatingCourse(true);
    }
  }, [visible, defaultCourseId, allCourses.length]);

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

    const interval = setInterval(() => {
      void api
        .documentStatus(activeDoc.id)
        .then((res) => {
          setActiveDoc(res.document);
          if (res.document.indexingStatus === 'INDEXE') {
            playSuccess();
            onIngestionComplete(res.document.courseId);
          }
        })
        .catch(() => {});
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
    file?: ReactNativeFilePayload;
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

  const pickDocument = async () => {
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain', 'text/markdown'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await dispatchUpload({
        docType: 'PDF_NATIF',
        filename: asset.name || 'cours.pdf',
        file: {
          uri: asset.uri,
          name: asset.name || 'cours.pdf',
          type: asset.mimeType || 'application/pdf',
        },
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const launchOcrCamera = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError('Autorisation caméra requise pour scanner un tableau ou cours.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.fileName || `tableau_amphi_${Date.now()}.jpg`;
      await dispatchUpload({
        docType: 'IMAGE_OCR',
        filename: name,
        file: {
          uri: asset.uri,
          name,
          type: asset.mimeType || 'image/jpeg',
          base64: asset.base64 || undefined,
        },
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const pickGalleryImage = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError('Autorisation galerie requise.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        base64: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.fileName || `scan_cours_${Date.now()}.jpg`;
      await dispatchUpload({
        docType: 'IMAGE_OCR',
        filename: name,
        file: {
          uri: asset.uri,
          name,
          type: asset.mimeType || 'image/jpeg',
          base64: asset.base64 || undefined,
        },
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const startVoiceRecording = async () => {
    setError(null);
    setSourceMode('voice');
    setElapsedSec(0);
    setRecordedUri(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError(
          'Microphone refusé. Vous pouvez importer un fichier audio ci-dessous.'
        );
        setRecordingState('idle');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecordingState('recording');
    } catch {
      setError(
        'Microphone inaccessible. Vous pouvez importer un fichier audio ci-dessous.'
      );
      setRecordingState('idle');
    }
  };

  const stopVoiceRecording = async () => {
    try {
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      if (uri) {
        setRecordedUri(uri);
        setRecordingState('ready');
      } else {
        setRecordingState('idle');
      }
    } catch {
      setRecordingState('idle');
    }
  };

  const pickAudioFile = async () => {
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      await dispatchUpload({
        docType: 'AUDIO_STT',
        filename: asset.name || 'note_vocale.m4a',
        file: {
          uri: asset.uri,
          name: asset.name || 'note_vocale.m4a',
          type: asset.mimeType || 'audio/m4a',
        },
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const formatDuration = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const handleCloseModal = () => {
    if (recordingState === 'recording') {
      void audioRecorder.stop().catch(() => {});
    }
    setActiveDoc(null);
    setSourceMode('menu');
    setRecordingState('idle');
    onClose();
  };

  const selectedCourseObj = allCourses.find((c) => c.id === selectedCourseId);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleCloseModal}
    >
      <View style={styles.backdrop}>
        {activeDoc && activeDoc.indexingStatus === 'INDEXE' ? (
          /* Indexing Ready Screen ("Cours prêt !") */
          <View
            style={[
              styles.readySheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                overflow: 'hidden',
              },
            ]}
          >
            <ConfettiBurst active={true} count={28} />
            <View style={styles.readyCircle}>
              <Check size={40} color="#FFFFFF" strokeWidth={3} />
            </View>
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.titleLg, { color: theme.text }]}>
                Cours prêt !
              </Text>
              <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                {activeDoc.filename} · {activeDoc.pageCount} page(s)
              </Text>
            </View>

            <View
              style={[
                styles.stepsBox,
                { backgroundColor: theme.card, borderColor: theme.border },
              ]}
            >
              <View style={styles.rowCenterGap}>
                <CheckCircle2 size={18} color="#10B981" />
                <Text style={[styles.bodyText, { color: theme.text }]}>
                  Texte extrait
                </Text>
              </View>
              <View style={styles.rowCenterGap}>
                <CheckCircle2 size={18} color="#10B981" />
                <Text style={[styles.bodyText, { color: theme.text }]}>
                  Découpé en {activeDoc.chunkCount} passages
                </Text>
              </View>
              <View style={styles.rowCenterGap}>
                <CheckCircle2 size={18} color="#10B981" />
                <Text style={[styles.bodyText, { color: theme.text }]}>
                  Indexé pour la recherche vectorielle
                </Text>
              </View>
            </View>

            <View style={{ width: '100%', gap: 10 }}>
              <Pressable
                onPress={() => {
                  playPop();
                  const cid = activeDoc.courseId;
                  setActiveDoc(null);
                  onNavigateToAssistant(cid);
                }}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.brandViolet },
                ]}
              >
                <Text style={styles.primaryBtnText}>Poser une question</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  playPop();
                  const cid = activeDoc.courseId;
                  setActiveDoc(null);
                  onNavigateToCourse(cid);
                }}
                style={[
                  styles.outlineBtn,
                  { borderColor: theme.brandViolet },
                ]}
              >
                <Text
                  style={[styles.boldMid, { color: theme.brandAccentText }]}
                >
                  Voir le cours
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 16 }}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.titleMd, { color: theme.text }]}>
                  Importer un cours
                </Text>
                <Pressable
                  onPress={handleCloseModal}
                  accessibilityLabel="Fermer"
                  style={[
                    styles.closeBtn,
                    { backgroundColor: theme.elevated },
                  ]}
                >
                  <X size={20} color={theme.text} />
                </Pressable>
              </View>

              {/* Destination Picker */}
              <View style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
                    Destination
                  </Text>
                  <Pressable
                    onPress={() => setCreatingCourse((v) => !v)}
                    style={styles.rowCenterGap}
                  >
                    <FolderPlus size={14} color={theme.brandAccentText} />
                    <Text
                      style={[
                        styles.boldSmall,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      {creatingCourse ? 'Cours existant' : 'Nouveau cours'}
                    </Text>
                  </Pressable>
                </View>

                {!creatingCourse && allCourses.length > 0 ? (
                  <>
                    <Pressable
                      onPress={() => setCoursePickerOpen((v) => !v)}
                      style={[
                        styles.pickerBtn,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.boldMid,
                          { color: theme.text, flex: 1 },
                        ]}
                      >
                        {selectedCourseObj
                          ? `${selectedCourseObj.subjectName} › ${selectedCourseObj.title}`
                          : 'Sélectionner un cours'}
                      </Text>
                      <ChevronDown size={16} color={theme.textMuted} />
                    </Pressable>
                    {coursePickerOpen && (
                      <View
                        style={[
                          styles.dropdownBox,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        {allCourses.map((c) => (
                          <Pressable
                            key={c.id}
                            onPress={() => {
                              setSelectedCourseId(c.id);
                              setCoursePickerOpen(false);
                            }}
                            style={[
                              styles.dropdownRow,
                              {
                                backgroundColor:
                                  c.id === selectedCourseId
                                    ? theme.brandTintBg
                                    : 'transparent',
                              },
                            ]}
                          >
                            <Text
                              style={[styles.boldSmall, { color: theme.text }]}
                            >
                              {c.subjectName} › {c.title}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      placeholder="Matière (ex: Réseaux)"
                      placeholderTextColor={theme.textMuted}
                      value={newSubjectName}
                      onChangeText={setNewSubjectName}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                    <TextInput
                      placeholder="Titre du cours (ex: Chap. 5)"
                      placeholderTextColor={theme.textMuted}
                      value={newCourseTitle}
                      onChangeText={setNewCourseTitle}
                      style={[
                        styles.input,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          color: theme.text,
                        },
                      ]}
                    />
                  </View>
                )}
              </View>

              {error && (
                <View
                  style={[
                    styles.errorBox,
                    {
                      backgroundColor: theme.redBg,
                      borderColor: theme.redBorder,
                    },
                  ]}
                >
                  <Text style={[styles.metaSmall, { color: theme.redText }]}>
                    {error}
                  </Text>
                </View>
              )}

              {submitting && !activeDoc && (
                <View
                  style={[
                    styles.activeCard,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.brandViolet,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    },
                  ]}
                >
                  <ActivityIndicator size="small" color={theme.brandLilac} />
                  <Text style={[styles.boldSmall, { color: theme.text }]}>
                    Envoi du document vers Memorix…
                  </Text>
                </View>
              )}

              {/* Active Indexing / Error Card */}
              {activeDoc && (
                <View
                  style={[
                    styles.activeCard,
                    {
                      backgroundColor:
                        activeDoc.indexingStatus === 'ERREUR'
                          ? theme.redBg
                          : theme.card,
                      borderColor:
                        activeDoc.indexingStatus === 'ERREUR'
                          ? theme.redBorder
                          : theme.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={[styles.boldMid, { color: theme.text }]}
                      >
                        {activeDoc.filename}
                      </Text>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        {activeDoc.docType === 'IMAGE_OCR'
                          ? 'Photo · OCR'
                          : activeDoc.docType === 'AUDIO_STT'
                            ? 'Note vocale · STT'
                            : 'Document PDF'}
                      </Text>
                    </View>
                    {activeDoc.indexingStatus === 'ERREUR' ? (
                      <View style={styles.errPill}>
                        <AlertTriangle size={13} color="#FFFFFF" />
                        <Text style={styles.errPillText}>Erreur</Text>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.pendingPill,
                          { backgroundColor: theme.amberBg },
                        ]}
                      >
                        <ActivityIndicator
                          size="small"
                          color={theme.amberText}
                        />
                        <Text
                          style={[
                            styles.boldSmall,
                            { color: theme.amberText },
                          ]}
                        >
                          {activeDoc.stepsCompleted.indexed ? "Préparation des fiches…" : "En cours"}
                        </Text>
                      </View>
                    )}
                  </View>

                  {activeDoc.indexingStatus === 'ERREUR' ? (
                    <>
                      <Text
                        style={[styles.metaSmall, { color: theme.redText }]}
                      >
                        {activeDoc.errorMessage || 'Texte illisible.'}
                      </Text>
                      <View style={styles.rowCenterGap}>
                        <Pressable
                          onPress={() => void launchOcrCamera()}
                          style={[
                            styles.smallFlexBtn,
                            { backgroundColor: theme.brandViolet },
                          ]}
                        >
                          <Text style={styles.smallBtnText}>
                            Reprendre la photo
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            void api
                              .retryDocument(activeDoc.id)
                              .then((r) => setActiveDoc(r.document))
                          }
                          style={[
                            styles.smallFlexOutline,
                            { borderColor: theme.border },
                          ]}
                        >
                          <RefreshCw size={13} color={theme.text} />
                          <Text
                            style={[styles.boldSmall, { color: theme.text }]}
                          >
                            Réessayer
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <View
                      style={[
                        styles.progressTrack,
                        { backgroundColor: theme.elevated },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: activeDoc.stepsCompleted.chunked
                              ? '80%'
                              : activeDoc.stepsCompleted.textExtracted
                                ? '50%'
                                : '25%',
                            backgroundColor: '#F59E0B',
                          },
                        ]}
                      />
                    </View>
                  )}
                </View>
              )}

              {/* Source Menu */}
              {sourceMode === 'menu' && (
                <View style={{ gap: 10 }}>
                  <Text style={[styles.boldSmall, { color: theme.textMuted }]}>
                    Choisir la source
                  </Text>

                  <Pressable
                    disabled={submitting}
                    onPress={() => void pickDocument()}
                    style={[
                      styles.sourceOption,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.sourceIconBox,
                        { backgroundColor: theme.brandViolet },
                      ]}
                    >
                      <FileText size={20} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.boldMid, { color: theme.text }]}>
                        Document PDF ou Texte
                      </Text>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Depuis vos fichiers (.pdf, .txt, .md)
                      </Text>
                    </View>
                    <Upload size={16} color={theme.textMuted} />
                  </Pressable>

                  <Pressable
                    disabled={submitting}
                    onPress={() => void launchOcrCamera()}
                    style={[
                      styles.sourceOption,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.sourceIconBox,
                        { backgroundColor: '#2563EB' },
                      ]}
                    >
                      <Camera size={20} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.boldMid, { color: theme.text }]}>
                        Photo / Scan OCR (Caméra)
                      </Text>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Caméra + extraction Gemini Vision automatique
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    disabled={submitting}
                    onPress={() => void pickGalleryImage()}
                    style={[
                      styles.sourceOption,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.sourceIconBox,
                        { backgroundColor: '#0EA5E9' },
                      ]}
                    >
                      <ImageIcon size={20} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.boldMid, { color: theme.text }]}>
                        Importer une photo depuis la galerie
                      </Text>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Tableau ou notes déjà photographiés
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    disabled={submitting}
                    onPress={() => void startVoiceRecording()}
                    style={[
                      styles.sourceOption,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.sourceIconBox,
                        { backgroundColor: '#F59E0B' },
                      ]}
                    >
                      <Mic size={20} color="#020617" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.boldMid, { color: theme.text }]}>
                        Note vocale
                      </Text>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Enregistrement + transcription automatique
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => setSourceMode('text')}
                    style={{ paddingVertical: 6 }}
                  >
                    <Text
                      style={[
                        styles.boldSmall,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      Ou coller directement un extrait de cours →
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Voice Note Recorder */}
              {sourceMode === 'voice' && (
                <View style={styles.voiceWrap}>
                  <Text style={[styles.timerText, { color: theme.text }]}>
                    {formatDuration(elapsedSec)}
                  </Text>
                  <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                    {recordingState === 'recording'
                      ? 'Enregistrement en cours…'
                      : recordingState === 'ready'
                        ? 'Note prête pour transcription'
                        : 'Importez un fichier audio (.mp3, .wav, .m4a)'}
                  </Text>

                  <View style={styles.waveRow}>
                    {[24, 40, 28, 46, 32, 48, 26, 38, 22, 42, 30, 20].map(
                      (h, i) => (
                        <View
                          key={i}
                          style={[
                            styles.waveBar,
                            {
                              height: h,
                              backgroundColor:
                                recordingState === 'recording'
                                  ? theme.brandLilac
                                  : theme.elevated,
                            },
                          ]}
                        />
                      )
                    )}
                  </View>

                  {recordingState === 'recording' && (
                    <Pressable
                      onPress={() => void stopVoiceRecording()}
                      accessibilityLabel="Arrêter"
                      style={styles.stopCircle}
                    >
                      <Square size={22} color="#FFFFFF" fill="#FFFFFF" />
                    </Pressable>
                  )}

                  {recordingState === 'ready' && recordedUri && (
                    <Pressable
                      disabled={submitting}
                      onPress={() =>
                        void dispatchUpload({
                          docType: 'AUDIO_STT',
                          filename: `note_vocale_${Date.now()}.m4a`,
                          file: {
                            uri: recordedUri,
                            name: `note_vocale_${Date.now()}.m4a`,
                            type: 'audio/m4a',
                          },
                        })
                      }
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: '#059669', width: '100%' },
                      ]}
                    >
                      <Check size={18} color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>
                        Transcrire et indexer
                      </Text>
                    </Pressable>
                  )}

                  <View style={styles.rowCenterGap}>
                    <Pressable onPress={() => void pickAudioFile()}>
                      <Text
                        style={[
                          styles.boldSmall,
                          { color: theme.brandAccentText },
                        ]}
                      >
                        Importer un fichier audio
                      </Text>
                    </Pressable>
                    <Text style={{ color: theme.textMuted }}>·</Text>
                    <Pressable onPress={() => setSourceMode('menu')}>
                      <Text
                        style={[styles.metaSmall, { color: theme.textMuted }]}
                      >
                        Retour
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Direct Text Note */}
              {sourceMode === 'text' && (
                <View style={{ gap: 10 }}>
                  <TextInput
                    value={noteTitle}
                    onChangeText={setNoteTitle}
                    placeholder="Nom du fichier (ex: cours_chap5.txt)"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  <TextInput
                    value={textNote}
                    onChangeText={setTextNote}
                    multiline
                    numberOfLines={5}
                    textAlignVertical="top"
                    placeholder="Collez ici vos notes de cours pour l'indexation vectorielle et la génération de quiz…"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.textarea,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  <View style={styles.rowCenterGap}>
                    <Pressable
                      onPress={() => setSourceMode('menu')}
                      style={[
                        styles.smallFlexOutline,
                        { borderColor: theme.border, minHeight: 46 },
                      ]}
                    >
                      <Text style={[styles.boldSmall, { color: theme.text }]}>
                        Retour
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={submitting || !textNote.trim()}
                      onPress={() =>
                        void dispatchUpload({
                          docType: 'PDF_NATIF',
                          textNote,
                          filename: noteTitle,
                        })
                      }
                      style={[
                        styles.primaryBtn,
                        {
                          flex: 2,
                          backgroundColor: theme.brandViolet,
                          opacity: submitting || !textNote.trim() ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {submitting ? 'Envoi…' : 'Indexer ce cours'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    padding: 20,
  },
  readySheet: {
    margin: 20,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderRadius: 26,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 18,
  },
  readyCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepsBox: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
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
  titleLg: { fontSize: 24, fontWeight: '700' },
  titleMd: { fontSize: 20, fontWeight: '700' },
  boldMid: { fontSize: 14, fontWeight: '600' },
  boldSmall: { fontSize: 12, fontWeight: '600' },
  metaSmall: { fontSize: 12, lineHeight: 17 },
  bodyText: { fontSize: 14 },
  pickerBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dropdownBox: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dropdownRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  input: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 14,
  },
  textarea: {
    minHeight: 120,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    fontSize: 14,
  },
  errorBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  activeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  errPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#DC2626',
  },
  errPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999 },
  smallFlexBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  smallFlexOutline: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sourceOption: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sourceIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceWrap: {
    alignItems: 'center',
    gap: 16,
    paddingVertical: 12,
  },
  timerText: {
    fontSize: 36,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 52,
  },
  waveBar: {
    width: 6,
    borderRadius: 999,
  },
  stopCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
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
});
