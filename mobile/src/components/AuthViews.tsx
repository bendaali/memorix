import { ArrowLeft, GraduationCap, Lock, ShieldCheck } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { api, setStoredToken } from '../lib/api';
import type { AppTheme } from '../theme';
import type { StudyLevel, UserProfile } from '../types/memorix';

export function SplashView() {
  return (
    <View style={styles.splashRoot}>
      <View style={styles.splashCircle}>
        <GraduationCap size={48} color="#FFFFFF" />
      </View>
      <Text style={styles.splashTitle}>Memorix</Text>
      <Text style={styles.splashSubtitle}>
        Votre assistant d&apos;apprentissage intelligent
      </Text>
      <View style={styles.splashBarTrack}>
        <View style={styles.splashBarFill} />
      </View>
    </View>
  );
}

interface AuthViewProps {
  theme: AppTheme;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthView({ theme, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('etudiant@supcom.tn');
  const [password, setPassword] = useState('memorix2026');
  const [studyLevel, setStudyLevel] = useState<StudyLevel>('Master');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    if (mode === 'register' && !fullName.trim()) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Veuillez renseigner votre email et mot de passe.');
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
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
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
    width: 160,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
  },
  splashBarFill: {
    width: '55%',
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#A78BFA',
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
