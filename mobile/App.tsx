import { Ionicons } from '@expo/vector-icons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  DEFAULT_API_URL,
  getApiUrl,
  initApiConfig,
  mobileApi,
  setApiUrl,
  setToken,
} from './src/api';
import { STUDY_NIGHT } from './src/theme';
import type {
  CitationRef,
  Course,
  DashboardPayload,
  FlashcardItem,
  ProgressionPayload,
  QuizSession,
  RagSession,
  StudyLevel,
  Subject,
  UserProfile,
} from './src/types';

type TabKey = 'home' | 'courses' | 'assistant' | 'progression';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('home');

  // Auth & Server config state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('etudiant@supcom.tn');
  const [password, setPassword] = useState('memorix2026');
  const [fullName, setFullName] = useState('');
  const [studyLevel, setStudyLevel] = useState<StudyLevel>('Licence');
  const [apiUrlInput, setApiUrlInput] = useState(DEFAULT_API_URL);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverStatus, setServerStatus] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Main data state
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [progression, setProgression] = useState<ProgressionPayload | null>(null);
  const [ragHistory, setRagHistory] = useState<RagSession[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // Courses & Flashcards state
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  // Capture Modal state
  const [captureVisible, setCaptureVisible] = useState(false);
  const [captureCourseId, setCaptureCourseId] = useState<string>('');
  const [textNoteInput, setTextNoteInput] = useState('');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureMsg, setCaptureMsg] = useState<string | null>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  // Assistant RAG state
  const [ragCourseId, setRagCourseId] = useState<string | null>(null);
  const [ragQuestion, setRagQuestion] = useState('');
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [activeCitation, setActiveCitation] = useState<CitationRef | null>(null);

  // Quiz Runner state
  const [activeQuiz, setActiveQuiz] = useState<QuizSession | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizBusy, setQuizBusy] = useState(false);

  const allCourses = useMemo(
    () => (dashboard?.subjects ?? []).flatMap((s) => s.courses),
    [dashboard]
  );

  const loadAppData = useCallback(async () => {
    const [dash, prog, hist] = await Promise.all([
      mobileApi.getDashboard(),
      mobileApi.getProgression(),
      mobileApi.getRagHistory(),
    ]);
    setDashboard(dash);
    setUser(dash.user);
    setProgression(prog);
    setRagHistory(Array.isArray(hist.sessions) ? hist.sessions.filter(Boolean) : []);
    if (!captureCourseId && dash.subjects[0]?.courses[0]?.id) {
      setCaptureCourseId(dash.subjects[0].courses[0].id);
    }
  }, [captureCourseId]);

  useEffect(() => {
    void (async () => {
      try {
        const cfg = await initApiConfig();
        setApiUrlInput(cfg.apiUrl);
        if (cfg.token) {
          await loadAppData();
        }
      } catch {
        await setToken(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [loadAppData]);

  const handleTestServer = async () => {
    setServerStatus('Test de connexion...');
    try {
      const clean = await setApiUrl(apiUrlInput);
      setApiUrlInput(clean);
      const res = await mobileApi.health(clean);
      setServerStatus(`Connecté (${res.service})`);
    } catch (err) {
      setServerStatus(`Échec : ${(err as Error).message}`);
    }
  };

  const handleAuth = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await setApiUrl(apiUrlInput);
      if (authMode === 'login') {
        await mobileApi.login(email.trim(), password);
      } else {
        await mobileApi.register({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          studyLevel,
        });
      }
      await loadAppData();
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await setToken(null);
    setUser(null);
    setDashboard(null);
    setProgression(null);
    setRagHistory([]);
    setSelectedSubject(null);
    setSelectedCourse(null);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAppData();
    } finally {
      setRefreshing(false);
    }
  };

  const openCourseDetails = async (course: Course) => {
    setSelectedCourse(course);
    setCardIndex(0);
    setCardFlipped(false);
    try {
      const res = await mobileApi.getFlashcards(course.id);
      setFlashcards(res.flashcards);
    } catch {
      setFlashcards([]);
    }
  };

  const pollDocumentStatus = async (docId: string) => {
    for (let i = 0; i < 16; i += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const { document } = await mobileApi.getDocumentStatus(docId);
        if (document.indexingStatus === 'INDEXE') {
          setCaptureMsg(`"${document.filename}" indexé (${document.chunkCount} passages).`);
          await loadAppData();
          return;
        }
        if (document.indexingStatus === 'ERREUR') {
          setCaptureMsg(document.errorMessage || 'Erreur lors de l’indexation.');
          await loadAppData();
          return;
        }
      } catch {
        // continue polling
      }
    }
    await loadAppData();
  };

  const handlePickPdf = async () => {
    if (!captureCourseId) return;
    setCaptureMsg(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      setCaptureBusy(true);
      setCaptureMsg('Envoi et indexation du document...');
      const uploadRes = await mobileApi.uploadFile({
        courseId: captureCourseId,
        docType: 'PDF_NATIF',
        file: {
          uri: asset.uri,
          name: asset.name || 'cours.pdf',
          mimeType: asset.mimeType || 'application/pdf',
        },
      });
      await pollDocumentStatus(uploadRes.document.id);
    } catch (err) {
      setCaptureMsg((err as Error).message);
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleCaptureImage = async (fromCamera: boolean) => {
    if (!captureCourseId) return;
    setCaptureMsg(null);
    try {
      const perm = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setCaptureMsg('Permission caméra/galerie refusée.');
        return;
      }
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.85 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      setCaptureBusy(true);
      setCaptureMsg('Extraction OCR Gemini Vision en cours...');
      const uploadRes = await mobileApi.uploadFile({
        courseId: captureCourseId,
        docType: 'IMAGE_OCR',
        file: {
          uri: asset.uri,
          name: asset.fileName || `scan_${Date.now()}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
        },
      });
      await pollDocumentStatus(uploadRes.document.id);
    } catch (err) {
      setCaptureMsg((err as Error).message);
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleToggleAudioRecord = async () => {
    if (!captureCourseId) return;
    setCaptureMsg(null);
    if (recorderState.isRecording) {
      setCaptureBusy(true);
      try {
        await audioRecorder.stop();
        await setAudioModeAsync({ allowsRecording: false });
        const uri = audioRecorder.uri;
        if (!uri) throw new Error('Enregistrement audio introuvable.');
        setCaptureMsg('Transcription audio en cours...');
        const uploadRes = await mobileApi.uploadFile({
          courseId: captureCourseId,
          docType: 'AUDIO_STT',
          file: {
            uri,
            name: `note_vocale_${Date.now()}.m4a`,
            mimeType: 'audio/m4a',
          },
        });
        await pollDocumentStatus(uploadRes.document.id);
      } catch (err) {
        setCaptureMsg((err as Error).message);
      } finally {
        setCaptureBusy(false);
      }
      return;
    }

    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setCaptureMsg('Permission microphone refusée.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setCaptureMsg('Enregistrement en cours... Appuyez à nouveau pour arrêter.');
    } catch (err) {
      setCaptureMsg((err as Error).message);
    }
  };

  const handleSubmitTextNote = async () => {
    if (!captureCourseId || !textNoteInput.trim()) return;
    setCaptureBusy(true);
    setCaptureMsg('Indexation de la note...');
    try {
      const uploadRes = await mobileApi.uploadFile({
        courseId: captureCourseId,
        docType: 'PDF_NATIF',
        textNote: textNoteInput.trim(),
        filename: `note_${Date.now()}.txt`,
      });
      setTextNoteInput('');
      await pollDocumentStatus(uploadRes.document.id);
    } catch (err) {
      setCaptureMsg((err as Error).message);
    } finally {
      setCaptureBusy(false);
    }
  };

  const handleAskRag = async () => {
    if (!ragQuestion.trim() || ragLoading) return;
    setRagError(null);
    setRagLoading(true);
    try {
      const res = await mobileApi.askRag(ragQuestion.trim(), ragCourseId);
      setRagHistory((prev) => [res.session, ...prev.filter((s) => s?.id)]);
      setRagQuestion('');
    } catch (err) {
      setRagError((err as Error).message);
    } finally {
      setRagLoading(false);
    }
  };

  const handleStartQuiz = async (courseId: string) => {
    setQuizBusy(true);
    try {
      const res = await mobileApi.generateQuiz(courseId, 5);
      setActiveQuiz(res.quiz);
      setQuizAnswers({});
      setQuizIndex(0);
    } catch (err) {
      setRagError((err as Error).message);
    } finally {
      setQuizBusy(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    setQuizBusy(true);
    try {
      const res = await mobileApi.submitQuiz(activeQuiz.id, quizAnswers);
      setActiveQuiz(res.quiz);
      await loadAppData();
    } finally {
      setQuizBusy(false);
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={STUDY_NIGHT.lilac} />
        <Text style={[styles.mutedText, { marginTop: 12 }]}>Chargement de Memorix...</Text>
      </SafeAreaView>
    );
  }

  // ---------------- AUTH VIEW ----------------
  if (!user) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView contentContainerStyle={styles.authScroll}>
            <View style={styles.brandRow}>
              <View style={styles.brandIcon}>
                <Ionicons name="sparkles" size={22} color="#FFFFFF" />
              </View>
              <View>
                <Text style={styles.brandTitle}>Memorix</Text>
                <Text style={styles.mutedText}>Assistant d'apprentissage intelligent</Text>
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.segment}>
                <TouchableOpacity
                  style={[styles.segBtn, authMode === 'login' && styles.segActive]}
                  onPress={() => setAuthMode('login')}
                >
                  <Text style={styles.segText}>Connexion</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segBtn, authMode === 'register' && styles.segActive]}
                  onPress={() => setAuthMode('register')}
                >
                  <Text style={styles.segText}>Inscription</Text>
                </TouchableOpacity>
              </View>

              {authMode === 'register' && (
                <>
                  <Text style={styles.label}>Nom complet</Text>
                  <TextInput
                    style={styles.input}
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Yasmine Ben Ali"
                    placeholderTextColor={STUDY_NIGHT.textMuted}
                  />
                  <Text style={styles.label}>Niveau</Text>
                  <View style={styles.rowGap}>
                    {(['Licence', 'Master', 'Alternance'] as StudyLevel[]).map((lvl) => (
                      <TouchableOpacity
                        key={lvl}
                        onPress={() => setStudyLevel(lvl)}
                        style={[
                          styles.chip,
                          studyLevel === lvl && styles.chipActive,
                        ]}
                      >
                        <Text style={styles.chipText}>{lvl}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.label}>Email étudiant</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholderTextColor={STUDY_NIGHT.textMuted}
              />

              <Text style={styles.label}>Mot de passe</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholderTextColor={STUDY_NIGHT.textMuted}
              />

              {authError && <Text style={styles.errorText}>{authError}</Text>}

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleAuth}
                disabled={authLoading}
              >
                {authLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {authMode === 'login' ? 'Se connecter' : 'Créer mon compte'}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => setShowServerConfig((v) => !v)}
              >
                <Ionicons name="server-outline" size={14} color={STUDY_NIGHT.lilac} />
                <Text style={styles.linkText}>
                  {showServerConfig ? 'Masquer serveur API' : 'Configurer URL du serveur API'}
                </Text>
              </TouchableOpacity>

              {showServerConfig && (
                <View style={styles.serverBox}>
                  <Text style={styles.label}>URL Backend (LAN ou Cloud Run)</Text>
                  <TextInput
                    style={styles.input}
                    value={apiUrlInput}
                    onChangeText={setApiUrlInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="http://192.168.1.25:3000"
                    placeholderTextColor={STUDY_NIGHT.textMuted}
                  />
                  <TouchableOpacity style={styles.secondaryBtn} onPress={handleTestServer}>
                    <Text style={styles.secondaryBtnText}>Tester la connexion (/api/health)</Text>
                  </TouchableOpacity>
                  {serverStatus && <Text style={styles.mutedText}>{serverStatus}</Text>}
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ---------------- QUIZ RUNNER OVERLAY ----------------
  if (activeQuiz) {
    const isFinished = activeQuiz.scoreObtained !== null;
    const currentQ = activeQuiz.questions[quizIndex];
    const totalQ = activeQuiz.questions.length;

    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.rowBetween}>
            <TouchableOpacity style={styles.pillBtn} onPress={() => setActiveQuiz(null)}>
              <Text style={styles.pillBtnText}>← Quitter</Text>
            </TouchableOpacity>
            <Text style={styles.mutedText}>{activeQuiz.courseTitle}</Text>
          </View>

          {isFinished ? (
            <View style={{ gap: 14 }}>
              <View style={[styles.card, { borderColor: STUDY_NIGHT.primary }]}>
                <Text style={styles.kicker}>RÉSULTAT DU QUIZ</Text>
                <Text style={styles.heroScore}>
                  {activeQuiz.scoreObtained} / {totalQ}
                </Text>
                <Text style={styles.mutedText}>
                  Votre graphe de maîtrise a été actualisé automatiquement.
                </Text>
              </View>

              {activeQuiz.corrections.map((c, idx) => (
                <View
                  key={c.questionId}
                  style={[
                    styles.card,
                    {
                      borderColor: c.isCorrect ? STUDY_NIGHT.success : STUDY_NIGHT.danger,
                    },
                  ]}
                >
                  <Text style={styles.cardTitle}>
                    {idx + 1}. {c.prompt}
                  </Text>
                  <Text
                    style={{
                      color: c.isCorrect ? '#4ADE80' : '#F87171',
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    {c.isCorrect ? '✓ Bonne réponse' : '✕ À revoir'} · {c.sourceLabel}
                  </Text>
                  <Text style={styles.bodyText}>{c.explanation}</Text>
                </View>
              ))}
            </View>
          ) : (
            currentQ && (
              <View style={{ gap: 14 }}>
                <Text style={styles.kicker}>
                  QUESTION {quizIndex + 1} / {totalQ} · {currentQ.notionTag}
                </Text>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{currentQ.prompt}</Text>
                </View>

                {currentQ.options.map((opt, oIdx) => {
                  const selected = quizAnswers[currentQ.id] === oIdx;
                  return (
                    <TouchableOpacity
                      key={oIdx}
                      style={[
                        styles.optionBtn,
                        selected && {
                          borderColor: STUDY_NIGHT.lilac,
                          backgroundColor: '#2E1065',
                        },
                      ]}
                      onPress={() =>
                        setQuizAnswers((prev) => ({ ...prev, [currentQ.id]: oIdx }))
                      }
                    >
                      <Text style={styles.optionText}>{opt}</Text>
                    </TouchableOpacity>
                  );
                })}

                <View style={styles.rowBetween}>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { flex: 1, marginRight: 8 }]}
                    disabled={quizIndex === 0}
                    onPress={() => setQuizIndex((i) => Math.max(0, i - 1))}
                  >
                    <Text style={styles.secondaryBtnText}>Précédent</Text>
                  </TouchableOpacity>
                  {quizIndex < totalQ - 1 ? (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, marginLeft: 8 }]}
                      onPress={() => setQuizIndex((i) => i + 1)}
                    >
                      <Text style={styles.primaryBtnText}>Suivant</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, marginLeft: 8 }]}
                      onPress={handleSubmitQuiz}
                      disabled={quizBusy}
                    >
                      <Text style={styles.primaryBtnText}>
                        {quizBusy ? 'Correction...' : 'Valider le quiz'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.rowGap}>
          <View style={styles.brandIconSm}>
            <Ionicons name="sparkles" size={16} color="#FFFFFF" />
          </View>
          <View>
            <Text style={styles.headerTitle}>Memorix</Text>
            <Text style={styles.headerSub}>{user.fullName} · {user.studyLevel}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.pillBtn} onPress={handleSignOut}>
          <Ionicons name="log-out-outline" size={16} color={STUDY_NIGHT.text} />
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={STUDY_NIGHT.lilac}
          />
        }
      >
        {activeTab === 'home' && dashboard && (
          <View style={{ gap: 16 }}>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>Maîtrise globale</Text>
              <Text style={styles.heroScore}>{dashboard.user.globalMastery}%</Text>
              <Text style={styles.heroSub}>
                {dashboard.user.coursesCount} cours · {dashboard.user.quizzesCount} quiz complétés
              </Text>
            </View>

            {dashboard.nextRevision && (
              <View style={styles.card}>
                <Text style={styles.kicker}>PROCHAINE RÉVISION</Text>
                <Text style={styles.cardTitle}>{dashboard.nextRevision.title}</Text>
                <Text style={styles.bodyText}>{dashboard.nextRevision.subtitle}</Text>
                {dashboard.nextRevision.courseId && (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={quizBusy}
                    onPress={() => handleStartQuiz(dashboard.nextRevision!.courseId!)}
                  >
                    <Text style={styles.primaryBtnText}>
                      {quizBusy ? 'Génération...' : 'Lancer le quiz ciblé (5 questions)'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <Text style={styles.sectionTitle}>Mes matières</Text>
            {dashboard.subjects.map((subj) => (
              <TouchableOpacity
                key={subj.id}
                style={styles.card}
                onPress={() => {
                  setSelectedSubject(subj);
                  setSelectedCourse(null);
                  setActiveTab('courses');
                }}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.rowGap}>
                    <View
                      style={[styles.dot, { backgroundColor: subj.colorHex }]}
                    />
                    <Text style={styles.cardTitle}>{subj.name}</Text>
                  </View>
                  <Text style={styles.percentText}>{subj.masteryRate}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${subj.masteryRate}%`,
                        backgroundColor: subj.colorHex,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.mutedText}>{subj.courses.length} cours</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {activeTab === 'courses' && dashboard && (
          <View style={{ gap: 14 }}>
            {selectedCourse ? (
              <View style={{ gap: 14 }}>
                <TouchableOpacity
                  style={styles.pillBtn}
                  onPress={() => setSelectedCourse(null)}
                >
                  <Text style={styles.pillBtnText}>← Retour aux cours</Text>
                </TouchableOpacity>

                <View style={styles.card}>
                  <Text style={styles.kicker}>{selectedCourse.chapterLabel}</Text>
                  <Text style={styles.cardTitle}>{selectedCourse.title}</Text>
                  <View style={styles.rowGap}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1 }]}
                      onPress={() => {
                        setCaptureCourseId(selectedCourse.id);
                        setCaptureVisible(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>+ Capturer</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryBtn, { flex: 1 }]}
                      disabled={quizBusy}
                      onPress={() => handleStartQuiz(selectedCourse.id)}
                    >
                      <Text style={styles.secondaryBtnText}>
                        {quizBusy ? 'Génération...' : 'Quiz QCM'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.sectionTitle}>Documents indexés</Text>
                {selectedCourse.documents.map((doc) => (
                  <View key={doc.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{doc.filename}</Text>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color:
                            doc.indexingStatus === 'INDEXE'
                              ? '#4ADE80'
                              : doc.indexingStatus === 'ERREUR'
                                ? '#F87171'
                                : '#FBBF24',
                        }}
                      >
                        {doc.indexingStatus}
                      </Text>
                    </View>
                    <Text style={styles.mutedText}>
                      {doc.docType} · {doc.pageCount} p. · {doc.chunkCount} passages
                    </Text>
                    {doc.errorMessage && (
                      <Text style={styles.errorText}>{doc.errorMessage}</Text>
                    )}
                  </View>
                ))}

                {selectedCourse.summary && (
                  <View style={styles.card}>
                    <Text style={styles.kicker}>FICHE DE SYNTHÈSE</Text>
                    {selectedCourse.summary.keyPoints.map((kp, i) => (
                      <Text key={i} style={styles.bodyText}>
                        • {kp}
                      </Text>
                    ))}
                  </View>
                )}

                {flashcards.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.kicker}>
                      FLASHCARD {cardIndex + 1} / {flashcards.length}
                    </Text>
                    <TouchableOpacity onPress={() => setCardFlipped((f) => !f)}>
                      <Text style={styles.cardTitle}>
                        {cardFlipped
                          ? flashcards[cardIndex].answer
                          : flashcards[cardIndex].question}
                      </Text>
                      <Text style={[styles.mutedText, { marginTop: 8 }]}>
                        {cardFlipped
                          ? `Source : ${flashcards[cardIndex].sourceLabel}`
                          : 'Appuyez pour retourner la carte'}
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.rowBetween}>
                      {(['a_revoir', 'moyen', 'acquis'] as const).map((conf) => (
                        <TouchableOpacity
                          key={conf}
                          style={styles.chip}
                          onPress={async () => {
                            await mobileApi.reviewFlashcard(flashcards[cardIndex].id, conf);
                            setCardFlipped(false);
                            setCardIndex((i) => (i + 1) % flashcards.length);
                          }}
                        >
                          <Text style={styles.chipText}>{conf.replace('_', ' ')}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.rowGap}>
                    <TouchableOpacity
                      style={[styles.chip, !selectedSubject && styles.chipActive]}
                      onPress={() => setSelectedSubject(null)}
                    >
                      <Text style={styles.chipText}>Toutes</Text>
                    </TouchableOpacity>
                    {dashboard.subjects.map((s) => (
                      <TouchableOpacity
                        key={s.id}
                        style={[
                          styles.chip,
                          selectedSubject?.id === s.id && styles.chipActive,
                        ]}
                        onPress={() => setSelectedSubject(s)}
                      >
                        <Text style={styles.chipText}>{s.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>

                {(selectedSubject ? [selectedSubject] : dashboard.subjects).flatMap(
                  (subj) =>
                    subj.courses.map((course) => (
                      <TouchableOpacity
                        key={course.id}
                        style={styles.card}
                        onPress={() => void openCourseDetails(course)}
                      >
                        <Text style={[styles.kicker, { color: subj.colorHex }]}>
                          {subj.name} · {course.chapterLabel}
                        </Text>
                        <Text style={styles.cardTitle}>{course.title}</Text>
                        <Text style={styles.mutedText}>
                          {course.documents.length} document(s)
                        </Text>
                      </TouchableOpacity>
                    ))
                )}
              </>
            )}
          </View>
        )}

        {activeTab === 'assistant' && (
          <View style={{ gap: 14 }}>
            <Text style={styles.sectionTitle}>Assistant RAG Sourcé</Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  style={[styles.chip, !ragCourseId && styles.chipActive]}
                  onPress={() => setRagCourseId(null)}
                >
                  <Text style={styles.chipText}>Tous les cours</Text>
                </TouchableOpacity>
                {allCourses.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[styles.chip, ragCourseId === c.id && styles.chipActive]}
                    onPress={() => setRagCourseId(c.id)}
                  >
                    <Text style={styles.chipText}>{c.title}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.card}>
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                value={ragQuestion}
                onChangeText={setRagQuestion}
                multiline
                placeholder="Posez une question sur vos cours..."
                placeholderTextColor={STUDY_NIGHT.textMuted}
              />
              {ragError && <Text style={styles.errorText}>{ragError}</Text>}
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleAskRag}
                disabled={ragLoading}
              >
                {ragLoading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Interroger mes cours</Text>
                )}
              </TouchableOpacity>
            </View>

            {ragHistory
              .filter((s) => Boolean(s && s.id))
              .map((session) => (
                <View
                  key={session.id}
                  style={[
                    styles.card,
                    session.outOfScope && {
                      borderColor: STUDY_NIGHT.warning,
                      backgroundColor: '#2A1B08',
                    },
                  ]}
                >
                  <Text style={styles.kicker}>
                    {session.courseTitle} · {session.outOfScope ? 'HORS PÉRIMÈTRE' : 'SOURCÉ'}
                  </Text>
                  <Text style={styles.cardTitle}>{session.question}</Text>
                  <Text style={styles.bodyText}>{session.answer}</Text>

                  {session.citations?.length > 0 && (
                    <View style={[styles.rowGap, { flexWrap: 'wrap', marginTop: 6 }]}>
                      {session.citations.map((cit) => (
                        <TouchableOpacity
                          key={cit.chunkId}
                          style={styles.citationPill}
                          onPress={() => setActiveCitation(cit)}
                        >
                          <Ionicons
                            name="document-text-outline"
                            size={12}
                            color={STUDY_NIGHT.lilac}
                          />
                          <Text style={styles.citationText}>
                            {cit.chapterLabel} · p.{cit.pageNumber}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              ))}
          </View>
        )}

        {activeTab === 'progression' && progression && (
          <View style={{ gap: 14 }}>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>Maîtrise globale</Text>
              <Text style={styles.heroScore}>{progression.globalMastery}%</Text>
              <Text style={styles.heroSub}>
                Évolution : {progression.masteryDelta >= 0 ? '+' : ''}
                {progression.masteryDelta}%
              </Text>
            </View>

            <Text style={styles.sectionTitle}>Notions à renforcer</Text>
            {progression.weakNotions.map((node) => (
              <View key={node.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{node.fullTitle}</Text>
                  <Text
                    style={{
                      color:
                        node.level === 'faible'
                          ? '#F87171'
                          : node.level === 'moyen'
                            ? '#FBBF24'
                            : '#4ADE80',
                      fontWeight: '700',
                    }}
                  >
                    {node.masteryPercent}%
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${node.masteryPercent}%`,
                        backgroundColor:
                          node.level === 'faible'
                            ? STUDY_NIGHT.danger
                            : STUDY_NIGHT.warning,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}

            <View style={styles.card}>
              <Text style={styles.kicker}>SERVEUR CONNECTÉ</Text>
              <Text style={styles.mutedText}>{getApiUrl()}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom Tab Bar + Center Capture FAB */}
      <View style={styles.tabBar}>
        {(
          [
            ['home', 'Accueil', 'home-outline'],
            ['courses', 'Cours', 'book-outline'],
          ] as const
        ).map(([key, label, icon]) => (
          <TouchableOpacity
            key={key}
            style={styles.tabBtn}
            onPress={() => setActiveTab(key)}
          >
            <Ionicons
              name={icon}
              size={20}
              color={activeTab === key ? STUDY_NIGHT.lilac : STUDY_NIGHT.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === key && { color: STUDY_NIGHT.lilac },
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          style={styles.fab}
          onPress={() => {
            if (!captureCourseId && allCourses[0]?.id) {
              setCaptureCourseId(allCourses[0].id);
            }
            setCaptureVisible(true);
          }}
        >
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </TouchableOpacity>

        {(
          [
            ['assistant', 'Assistant', 'chatbubble-ellipses-outline'],
            ['progression', 'Progrès', 'stats-chart-outline'],
          ] as const
        ).map(([key, label, icon]) => (
          <TouchableOpacity
            key={key}
            style={styles.tabBtn}
            onPress={() => setActiveTab(key)}
          >
            <Ionicons
              name={icon}
              size={20}
              color={activeTab === key ? STUDY_NIGHT.lilac : STUDY_NIGHT.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === key && { color: STUDY_NIGHT.lilac },
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Multimodal Capture Modal */}
      <Modal
        visible={captureVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCaptureVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Capturer un document</Text>
              <TouchableOpacity onPress={() => setCaptureVisible(false)}>
                <Ionicons name="close" size={22} color={STUDY_NIGHT.text} />
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Cours de destination</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.rowGap}>
                {allCourses.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={[
                      styles.chip,
                      captureCourseId === c.id && styles.chipActive,
                    ]}
                    onPress={() => setCaptureCourseId(c.id)}
                  >
                    <Text style={styles.chipText}>{c.title}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={styles.captureGrid}>
              <TouchableOpacity
                style={styles.captureTile}
                disabled={captureBusy}
                onPress={handlePickPdf}
              >
                <Ionicons name="document-attach-outline" size={22} color={STUDY_NIGHT.info} />
                <Text style={styles.captureTileText}>Importer PDF</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.captureTile}
                disabled={captureBusy}
                onPress={() => handleCaptureImage(true)}
              >
                <Ionicons name="camera-outline" size={22} color={STUDY_NIGHT.lilac} />
                <Text style={styles.captureTileText}>Caméra OCR</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.captureTile}
                disabled={captureBusy}
                onPress={() => handleCaptureImage(false)}
              >
                <Ionicons name="image-outline" size={22} color={STUDY_NIGHT.success} />
                <Text style={styles.captureTileText}>Galerie OCR</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.captureTile,
                  recorderState.isRecording && { borderColor: STUDY_NIGHT.danger },
                ]}
                disabled={captureBusy}
                onPress={handleToggleAudioRecord}
              >
                <Ionicons
                  name={recorderState.isRecording ? 'stop-circle' : 'mic-outline'}
                  size={22}
                  color={
                    recorderState.isRecording ? STUDY_NIGHT.danger : STUDY_NIGHT.warning
                  }
                />
                <Text style={styles.captureTileText}>
                  {recorderState.isRecording ? 'Arrêter audio' : 'Note vocale'}
                </Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={[styles.input, { minHeight: 60 }]}
              value={textNoteInput}
              onChangeText={setTextNoteInput}
              multiline
              placeholder="Ou coller une note de cours texte..."
              placeholderTextColor={STUDY_NIGHT.textMuted}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              disabled={captureBusy || !textNoteInput.trim()}
              onPress={handleSubmitTextNote}
            >
              <Text style={styles.primaryBtnText}>Indexer la note texte</Text>
            </TouchableOpacity>

            {captureBusy && <ActivityIndicator color={STUDY_NIGHT.lilac} />}
            {captureMsg && <Text style={styles.bodyText}>{captureMsg}</Text>}
          </View>
        </View>
      </Modal>

      {/* Citation Inspection Modal */}
      <Modal
        visible={Boolean(activeCitation)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveCitation(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.kicker}>SOURCE CITÉE</Text>
              <TouchableOpacity onPress={() => setActiveCitation(null)}>
                <Ionicons name="close" size={22} color={STUDY_NIGHT.text} />
              </TouchableOpacity>
            </View>
            {activeCitation && (
              <>
                <Text style={styles.cardTitle}>{activeCitation.docName}</Text>
                <Text style={styles.mutedText}>
                  {activeCitation.chapterLabel} · Page {activeCitation.pageNumber}/
                  {activeCitation.totalPages} · Pertinence {Math.round(activeCitation.score * 100)}%
                </Text>
                <View style={styles.excerptBox}>
                  <Text style={styles.bodyText}>{activeCitation.excerpt}</Text>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: STUDY_NIGHT.background,
    paddingTop: Platform.OS === 'android' ? RNStatusBar.currentHeight ?? 12 : 0,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  authScroll: {
    padding: 20,
    gap: 20,
  },
  scroll: {
    padding: 16,
    paddingBottom: 28,
    gap: 14,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: STUDY_NIGHT.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: STUDY_NIGHT.text,
    fontSize: 17,
    fontWeight: '800',
  },
  headerSub: {
    color: STUDY_NIGHT.textMuted,
    fontSize: 11,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  brandIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: STUDY_NIGHT.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIconSm: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: STUDY_NIGHT.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: STUDY_NIGHT.text,
    fontSize: 24,
    fontWeight: '800',
  },
  card: {
    backgroundColor: STUDY_NIGHT.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
    padding: 16,
    gap: 10,
  },
  heroCard: {
    backgroundColor: STUDY_NIGHT.primary,
    borderRadius: 22,
    padding: 20,
    gap: 6,
  },
  heroLabel: {
    color: '#DDD6FE',
    fontSize: 13,
    fontWeight: '700',
  },
  heroScore: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
  },
  heroSub: {
    color: '#EDE9FE',
    fontSize: 12,
  },
  sectionTitle: {
    color: STUDY_NIGHT.text,
    fontSize: 16,
    fontWeight: '700',
  },
  cardTitle: {
    color: STUDY_NIGHT.text,
    fontSize: 15,
    fontWeight: '700',
  },
  bodyText: {
    color: '#E2E8F0',
    fontSize: 13.5,
    lineHeight: 20,
  },
  mutedText: {
    color: STUDY_NIGHT.textMuted,
    fontSize: 12,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12.5,
    fontWeight: '600',
  },
  kicker: {
    color: STUDY_NIGHT.lilac,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  label: {
    color: STUDY_NIGHT.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    backgroundColor: STUDY_NIGHT.background,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: STUDY_NIGHT.text,
    fontSize: 14,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: STUDY_NIGHT.background,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  segActive: {
    backgroundColor: STUDY_NIGHT.primary,
  },
  segText: {
    color: STUDY_NIGHT.text,
    fontSize: 13,
    fontWeight: '700',
  },
  primaryBtn: {
    minHeight: 46,
    backgroundColor: STUDY_NIGHT.primaryBright,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 44,
    backgroundColor: STUDY_NIGHT.surfaceAlt,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: STUDY_NIGHT.text,
    fontSize: 13,
    fontWeight: '600',
  },
  pillBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: STUDY_NIGHT.surface,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
  },
  pillBtnText: {
    color: STUDY_NIGHT.text,
    fontSize: 12,
    fontWeight: '600',
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  linkText: {
    color: STUDY_NIGHT.lilac,
    fontSize: 12.5,
    fontWeight: '600',
  },
  serverBox: {
    backgroundColor: STUDY_NIGHT.surfaceAlt,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  percentText: {
    color: STUDY_NIGHT.lilac,
    fontWeight: '800',
    fontSize: 14,
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: STUDY_NIGHT.background,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: STUDY_NIGHT.background,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
  },
  chipActive: {
    backgroundColor: STUDY_NIGHT.primary,
    borderColor: STUDY_NIGHT.lilac,
  },
  chipText: {
    color: STUDY_NIGHT.text,
    fontSize: 12,
    fontWeight: '600',
  },
  citationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#2E1065',
    borderWidth: 1,
    borderColor: STUDY_NIGHT.primary,
  },
  citationText: {
    color: '#DDD6FE',
    fontSize: 11.5,
    fontWeight: '600',
  },
  optionBtn: {
    backgroundColor: STUDY_NIGHT.surface,
    borderWidth: 1.5,
    borderColor: STUDY_NIGHT.border,
    borderRadius: 14,
    padding: 14,
  },
  optionText: {
    color: STUDY_NIGHT.text,
    fontSize: 14,
    fontWeight: '500',
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: STUDY_NIGHT.surface,
    borderTopWidth: 1,
    borderTopColor: STUDY_NIGHT.border,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tabBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    flex: 1,
  },
  tabText: {
    color: STUDY_NIGHT.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: STUDY_NIGHT.primaryBright,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14,
    borderWidth: 3,
    borderColor: STUDY_NIGHT.background,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: STUDY_NIGHT.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: STUDY_NIGHT.border,
    padding: 20,
    gap: 12,
  },
  captureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  captureTile: {
    width: '48%',
    backgroundColor: STUDY_NIGHT.background,
    borderWidth: 1,
    borderColor: STUDY_NIGHT.border,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  captureTileText: {
    color: STUDY_NIGHT.text,
    fontSize: 12.5,
    fontWeight: '600',
  },
  excerptBox: {
    backgroundColor: STUDY_NIGHT.background,
    borderRadius: 12,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: STUDY_NIGHT.lilac,
  },
});
