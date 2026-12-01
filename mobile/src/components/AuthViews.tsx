import {
  ArrowLeft,
  GraduationCap,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, getApiBaseUrl, setStoredToken } from '../lib/api';
import type { AppTheme } from '../theme';
import type { StudyLevel, UserProfile } from '../types/memorix';

export interface SplashViewProps {
  statusText?: string;
  apiUrl?: string;
  slowWarning?: boolean;
  errorMessage?: string | null;
  canContinueOffline?: boolean;
  onRetry?: () => void;
  onContinueOffline?: () => void;
  onGoToLogin?: () => void;
}

export function SplashView({
  statusText = 'Connexion au serveur Memorix…',
  apiUrl,
  slowWarning = false,
  errorMessage = null,
  canContinueOffline = false,
  onRetry,
  onContinueOffline,
  onGoToLogin,
}: SplashViewProps) {
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (errorMessage) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(slideAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [errorMessage, slideAnim]);

  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-20, 92],
  });

  const resolvedApi = apiUrl || getApiBaseUrl();

  return (
    <View style={styles.splashRoot}>
      <View style={styles.splashCircle}>
        <GraduationCap size={48} color="#FFFFFF" />
      </View>
      <Text style={styles.splashTitle}>Memorix</Text>
      <Text style={styles.splashSubtitle}>
        Votre assistant d&apos;apprentissage intelligent
      </Text>

      {!errorMessage ? (
        <>
          <View style={styles.splashBarTrack}>
            <Animated.View
              style={[
                styles.splashBarFill,
                { transform: [{ translateX }] },
              ]}
            />
          </View>
          <Text style={styles.splashStatusText}>{statusText}</Text>
          {slowWarning && (
            <View style={styles.splashSlowBox}>
              <Text style={styles.splashUrlText}>Serveur : {resolvedApi}</Text>
              <View style={styles.splashActionsRow}>
                {canContinueOffline && onContinueOffline && (
                  <Pressable
                    onPress={onContinueOffline}
                    style={styles.splashSecondaryBtn}
                  >
                    <WifiOff size={14} color="#FDE68A" />
                    <Text style={styles.splashSecondaryBtnText}>
                      Mode hors ligne
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </>
      ) : (
        <View style={styles.splashErrorCard}>
          <View style={styles.splashErrorHeader}>
            <WifiOff size={18} color="#FBBF24" />
            <Text style={styles.splashErrorTitle}>Serveur inaccessible</Text>
          </View>
          <Text style={styles.splashErrorBody}>{errorMessage}</Text>
          <Text style={styles.splashUrlText}>API ciblée : {resolvedApi}</Text>
          <View style={styles.splashErrorButtons}>
            {onRetry && (
              <Pressable onPress={onRetry} style={styles.splashPrimaryBtn}>
                <RefreshCw size={15} color="#FFFFFF" />
                <Text style={styles.splashPrimaryBtnText}>Réessayer</Text>
              </Pressable>
            )}
            {canContinueOffline && onContinueOffline && (
              <Pressable
                onPress={onContinueOffline}
                style={styles.splashSecondaryBtn}
              >
                <WifiOff size={14} color="#FDE68A" />
                <Text style={styles.splashSecondaryBtnText}>
                  Continuer hors ligne
                </Text>
              </Pressable>
            )}
            {!canContinueOffline && onGoToLogin && (
              <Pressable
                onPress={onGoToLogin}
                style={styles.splashSecondaryBtn}
              >
                <Text style={styles.splashSecondaryBtnText}>
                  Écran de connexion
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

interface AuthViewProps {
  theme: AppTheme;
  initialError?: string | null;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthView({
  theme,
  initialError = null,
  onAuthenticated,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('etudiant@supcom.tn');
  const [password, setPassword] = useState('memorix2026');
  const [studyLevel, setStudyLevel] = useState<StudyLevel>('Master');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [serverState, setServerState] = useState<
    'checking' | 'online' | 'offline'
  >('checking');

  const checkServer = useCallback(async () => {
    setServerState('checking');
    try {
      await api.health(3000);
      setServerState('online');
      setError((prev) =>
        prev && prev.includes('Impossible de joindre') ? null : prev
      );
    } catch {
      setServerState('offline');
    }
  }, []);

  useEffect(() => {
    void checkServer();
  }, [checkServer]);

  const handleSubmit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (mode === 'register' && !fullName.trim()) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    if (!cleanEmail || !password) {
      setError('Veuillez renseigner votre email et mot de passe.');
      return;
    }
    if (
      mode === 'register' &&
      (!cleanEmail.includes('@') || !cleanEmail.split('@')[1]?.includes('.'))
    ) {
      setError('Veuillez saisir une adresse email valide.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email: email.trim(), password })
          : await api.register({
              fullName: fullName.trim(),
              email: email.trim(),
              password,
              studyLevel,
            });
      await setStoredToken(res.token);
      setServerState('online');
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
      void checkServer();
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.authSafe, { backgroundColor: theme.canvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.authScroll}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.authCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {mode === 'login' ? (
              <View style={styles.headerRow}>
                <View
                  style={[
                    styles.brandBadge,
                    { backgroundColor: theme.brandViolet },
                  ]}
                >
                  <GraduationCap size={24} color="#FFFFFF" />
                </View>
                <View>
                  <Text
                    style={[
                      styles.brandSmall,
                      { color: theme.brandAccentText },
                    ]}
                  >
                    Memorix
                  </Text>
                  <Text style={[styles.heading, { color: theme.text }]}>
                    Bon retour !
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.headerRow}>
                <Pressable
                  onPress={() => {
                    setMode('login');
                    setError(null);
                  }}
                  accessibilityLabel="Retour à la connexion"
                  style={[
                    styles.backBtn,
                    { backgroundColor: theme.elevated },
                  ]}
                >
                  <ArrowLeft size={20} color={theme.text} />
                </Pressable>
                <View>
                  <Text style={[styles.heading, { color: theme.text }]}>
                    Créer un compte
                  </Text>
                  <Text style={[styles.subText, { color: theme.textMuted }]}>
                    Centralisez vos cours en 30 secondes
                  </Text>
                </View>
              </View>
            )}

            {mode === 'login' && (
              <Text style={[styles.introText, { color: theme.textMuted }]}>
                Connectez-vous pour retrouver vos cours, fiches et quiz adaptés.
              </Text>
            )}

            {/* Server Connection Status Banner */}
            <View
              style={[
                styles.serverStatusBar,
                {
                  backgroundColor:
                    serverState === 'offline'
                      ? theme.amberBg
                      : serverState === 'online'
                        ? theme.emeraldBg
                        : theme.card,
                  borderColor:
                    serverState === 'offline'
                      ? theme.amberBorder
                      : serverState === 'online'
                        ? theme.emerald
                        : theme.border,
                },
              ]}
            >
              <View style={styles.serverStatusLeft}>
                {serverState === 'checking' ? (
                  <ActivityIndicator size="small" color={theme.textMuted} />
                ) : serverState === 'online' ? (
                  <Wifi size={14} color={theme.emeraldText} />
                ) : (
                  <WifiOff size={14} color={theme.amberText} />
                )}
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.serverStatusLabel,
                      {
                        color:
                          serverState === 'offline'
                            ? theme.amberText
                            : serverState === 'online'
                              ? theme.emeraldText
                              : theme.textMuted,
                      },
                    ]}
                  >
                    {serverState === 'checking'
                      ? 'Vérification du serveur…'
                      : serverState === 'online'
                        ? 'Serveur Memorix connecté'
                        : 'Serveur hors ligne'}
                  </Text>
                  {serverState === 'offline' && (
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.serverUrlSmall,
                        { color: theme.textMuted },
                      ]}
                    >
                      {getApiBaseUrl()}
                    </Text>
                  )}
                </View>
              </View>
              {serverState !== 'checking' && (
                <Pressable
                  onPress={() => void checkServer()}
                  style={[
                    styles.serverRetryBtn,
                    { borderColor: theme.border, backgroundColor: theme.surface },
                  ]}
                >
                  <RefreshCw size={12} color={theme.text} />
                  <Text style={[styles.serverRetryText, { color: theme.text }]}>
                    Tester
                  </Text>
                </Pressable>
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
                <Text style={[styles.errorText, { color: theme.redText }]}>
                  {error}
                </Text>
              </View>
            )}

            <View style={styles.formGap}>
              {mode === 'register' && (
                <View style={styles.fieldGroup}>
                  <Text
                    style={[styles.fieldLabel, { color: theme.textSecondary }]}
                  >
                    Nom complet
                  </Text>
                  <TextInput
                    placeholder="Prénom Nom"
                    placeholderTextColor={theme.textMuted}
                    value={fullName}
                    onChangeText={setFullName}
                    autoCapitalize="words"
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                </View>
              )}

              <View style={styles.fieldGroup}>
                <Text
                  style={[styles.fieldLabel, { color: theme.textSecondary }]}
                >
                  Email universitaire
                </Text>
                <TextInput
                  placeholder="etudiant@supcom.tn"
                  placeholderTextColor={theme.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text
                  style={[styles.fieldLabel, { color: theme.textSecondary }]}
                >
                  Mot de passe
                </Text>
                <TextInput
                  placeholder="8 caractères minimum"
                  placeholderTextColor={theme.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>

              {mode === 'register' && (
                <View style={styles.fieldGroup}>
                  <Text
                    style={[styles.fieldLabel, { color: theme.textSecondary }]}
                  >
                    Niveau d&apos;études
                  </Text>
                  <View style={styles.levelRow}>
                    {(['Licence', 'Master', 'Alternance'] as StudyLevel[]).map(
                      (lvl) => {
                        const active = studyLevel === lvl;
                        return (
                          <Pressable
                            key={lvl}
                            onPress={() => setStudyLevel(lvl)}
                            style={[
                              styles.levelPill,
                              {
                                backgroundColor: active
                                  ? theme.brandViolet
                                  : theme.inputBg,
                                borderColor: active
                                  ? theme.brandViolet
                                  : theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.levelPillText,
                                {
                                  color: active
                                    ? '#FFFFFF'
                                    : theme.textSecondary,
                                },
                              ]}
                            >
                              {lvl}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </View>
                </View>
              )}

              <Pressable
                onPress={() => void handleSubmit()}
                disabled={loading}
                style={({ pressed }) => [
                  styles.submitBtn,
                  {
                    backgroundColor: theme.brandViolet,
                    opacity: loading || pressed ? 0.75 : 1,
                  },
                ]}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Lock size={16} color="#FFFFFF" />
                )}
                <Text style={styles.submitBtnText}>
                  {loading
                    ? 'Vérification...'
                    : mode === 'login'
                      ? 'Se connecter'
                      : 'Créer mon compte'}
                </Text>
              </Pressable>
            </View>

            {mode === 'login' ? (
              <View style={styles.footerCenter}>
                <Pressable
                  onPress={() => {
                    setMode('register');
                    setError(null);
                  }}
                >
                  <Text style={[styles.switchText, { color: theme.textMuted }]}>
                    Pas encore de compte ?{' '}
                    <Text
                      style={[
                        styles.switchAccent,
                        { color: theme.brandAccentText },
                      ]}
                    >
                      S&apos;inscrire
                    </Text>
                  </Text>
                </Pressable>
                <Text style={[styles.demoHint, { color: theme.textMuted }]}>
                  Compte démo prérempli : etudiant@supcom.tn / memorix2026
                </Text>
              </View>
            ) : (
              <View style={styles.privacyRow}>
                <ShieldCheck size={16} color="#10B981" />
                <Text style={[styles.privacyText, { color: theme.textMuted }]}>
                  Vos cours restent privés et sécurisés
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  splashRoot: {
    flex: 1,
    backgroundColor: '#181038',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  splashCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    shadowColor: '#6D28D9',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 10,
  },
  splashTitle: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  splashSubtitle: {
    fontSize: 14,
    color: 'rgba(221, 214, 254, 0.8)',
    textAlign: 'center',
    maxWidth: 260,
    marginBottom: 32,
  },
  splashBarTrack: {
    width: 180,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
  },
  splashBarFill: {
    width: 84,
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#A78BFA',
  },
  splashStatusText: {
    marginTop: 14,
    fontSize: 13,
    color: 'rgba(221, 214, 254, 0.9)',
    textAlign: 'center',
  },
  splashSlowBox: {
    marginTop: 12,
    alignItems: 'center',
    gap: 10,
  },
  splashUrlText: {
    fontSize: 11,
    color: 'rgba(196, 181, 253, 0.72)',
    textAlign: 'center',
  },
  splashActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  splashErrorCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  splashErrorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splashErrorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FDE68A',
  },
  splashErrorBody: {
    fontSize: 12,
    lineHeight: 18,
    color: 'rgba(241, 245, 249, 0.88)',
  },
  splashErrorButtons: {
    marginTop: 6,
    gap: 8,
  },
  splashPrimaryBtn: {
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: '#6D28D9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  splashPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  splashSecondaryBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.38)',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  splashSecondaryBtnText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '600',
  },
  serverStatusBar: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  serverStatusLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serverStatusLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  serverUrlSmall: {
    fontSize: 10,
    marginTop: 1,
  },
  serverRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  serverRetryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  authSafe: {
    flex: 1,
  },
  authScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 28,
  },
  authCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  brandBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandSmall: {
    fontSize: 12,
    fontWeight: '600',
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subText: {
    fontSize: 12,
    marginTop: 2,
  },
  introText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  errorBox: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
  },
  formGap: {
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    fontSize: 14,
  },
  levelRow: {
    flexDirection: 'row',
    gap: 8,
  },
  levelPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  footerCenter: {
    marginTop: 24,
    alignItems: 'center',
    gap: 10,
  },
  switchText: {
    fontSize: 14,
    textAlign: 'center',
  },
  switchAccent: {
    fontWeight: '700',
  },
  demoHint: {
    fontSize: 11,
    textAlign: 'center',
  },
  privacyRow: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  privacyText: {
    fontSize: 12,
  },
});
