# Memorix

Memorix est une application de révision sur Android et dans le navigateur. À partir d’un support de cours, elle identifie les notions, relie leurs prérequis et propose des quiz ciblés. Chaque notion affiche sa définition, ses sources et son niveau de maîtrise.

**[Guide de soutenance en 3 minutes](DEMO.md)** · [Installation Android](#android) · [Tests](#tests)

## Démarrage rapide

La démonstration web nécessite **Docker avec Compose v2** et une connexion Internet pour la première compilation. Sur Windows, démarrer Docker Desktop en mode conteneurs Linux. Aucune clé Gemini ni installation locale de Node.js ou Python n’est nécessaire pour ce parcours.

### 1. Récupérer le projet

**Depuis GitHub**, ouvrir un terminal et exécuter

```sh
git clone https://github.com/bendaali/memorix.git
cd memorix
```

**Depuis l’archive de remise**, extraire `Memorix-Submission.zip` et ouvrir un terminal dans le dossier `Memorix` contenant `docker-compose.yml`. Passer directement à l’étape 2.

### 2. Lancer les services

```sh
docker compose up -d --build --wait
```

Ouvrir **[http://localhost:8081](http://localhost:8081)** et cliquer sur **Se connecter**. La première exécution sur une base vide crée le compte de démonstration et ses quatre cours.

| Compte de démonstration local | Valeur préremplie |
| --- | --- |
| Adresse e-mail | `etudiant@supcom.tn` |
| Mot de passe | `memorix2026` |

### 3. Vérifier le graphe en une minute

1. Dans **Progression → Graphes & Probabilités**, sélectionner **Dijkstra**.
2. Repérer son prérequis **Plus court chemin** et la référence à la page 7.
3. Lancer **Quiz ciblé** et choisir la réponse mentionnant les poids non négatifs.
4. Sélectionner **Valider → Voir mon résultat → Voir mes recommandations**, puis revenir au graphe.

Sur une base neuve, Dijkstra passe de **50 % à 58 %**. Bellman-Ford et les autres notions gardent leur score. Le [guide de soutenance](DEMO.md) propose aussi un exemple de cours à importer pour construire son propre graphe.

## Fonctionnalités

| Avec Docker seul | Avec une clé Gemini en complément |
| --- | --- |
| Import de notes et de PDF contenant du texte | Reconnaissance de texte sur image et transcription audio |
| Extraction locale de notions et graphe interactif | Synthèses, définitions et prérequis proposés par le modèle |
| Recherche de passages par mots-clés avec références | Recherche vectorielle et réponses fondées sur les passages retrouvés |
| Quiz ciblés, historique, progression et recommandations | Génération de QCM et de fiches de révision |

Pour activer Gemini, copier `.env.example` dans `.env` à la racine si ce fichier n’existe pas encore. Renseigner `GEMINI_API_KEY`, puis exécuter `docker compose up -d --wait`. Le champ `ai.configured` de [l’API](http://localhost:8000/api/health) indique la présence d’une clé. Les quotas et la disponibilité des modèles peuvent varier.

> Les fonctions IA transmettent les contenus traités à Gemini. Utiliser uniquement des supports autorisés et garder le fichier `.env` hors du dépôt. Le compte de démonstration est public et destiné à un usage local.

## Commandes utiles

| Besoin | Commande ou lien |
| --- | --- |
| Vérifier les services | `docker compose ps` |
| Diagnostiquer un problème | `docker compose logs --tail 50 backend web` |
| Consulter l’API | [État du serveur](http://localhost:8000/api/health) · [Documentation interactive](http://localhost:8000/docs) |
| Arrêter en conservant les données | `docker compose stop` |
| Reprendre la démonstration | `docker compose up -d --wait` |

Si Docker signale un conflit de port, vérifier la disponibilité des ports `8081`, `8000`, `5432`, `6333` et `6334`. Les scores persistent après un redémarrage. Si la base contient déjà d’autres utilisateurs, se connecter avec un compte existant ou s’inscrire.

## Android

L’archive remise contient **`Memorix-Demo.apk`**, signé avec une clé de développement pour ARM64 et x86-64. Le dépôt GitHub contient les sources et le script de compilation. Pour une démonstration sur ordinateur, le navigateur suffit.

Démarrer les services Docker. Avec Android Platform Tools installé, lancer un émulateur ou connecter un téléphone en USB et autoriser le débogage. Dans le dossier contenant l’APK, exécuter

```sh
adb devices
adb reverse tcp:8000 tcp:8000
adb install -r Memorix-Demo.apk
```

Ouvrir **Memorix Demo**. L’APK contacte `http://127.0.0.1:8000` sur l’appareil. La commande `adb reverse` redirige ce port vers l’API du PC. Garder le câble connecté et répéter la redirection après chaque reconnexion USB.

<details>
<summary>Compiler l’APK ou développer avec Expo</summary>

Sous Windows, avec PowerShell 7, Node.js 24 LTS, JDK 21 et le SDK Android, lancer depuis la racine du projet

```powershell
pwsh -File scripts/build-demo.ps1
```

Le script utilise un dossier de travail temporaire à chemin court et écrit l’APK dans `output/`.

Pour développer avec Expo, définir `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000` dans `mobile/.env` avec le tunnel USB actif. Le port 8081 est réservé au client Docker.

```sh
cd mobile
npm ci
npm start -- --port 8082
```

</details>

## Tests

Depuis la racine, avec les services Docker démarrés, exécuter les **12 tests automatisés**. Ils utilisent un schéma PostgreSQL et une collection Qdrant temporaires et couvrent notamment le découpage, l’isolation entre comptes et cours, le graphe, les citations et la correction des quiz.

```sh
docker compose run --rm --no-deps -v "./backend/tests:/app/tests:ro" backend python -m unittest discover -s tests -v
```

<details>
<summary>Vérifier les fonctions IA et le client Expo</summary>

Le test suivant envoie des données synthétiques à Gemini et consomme du quota. Pour inclure la transcription, monter également un fichier WAV de test prononçant « TCP » dans `/tmp/test-speech.wav`.

```sh
docker compose run --rm --no-deps -v "./backend/tests:/app/tests:ro" -e PYTHONPATH=/app backend python tests/live_pipeline.py
```

Pour contrôler TypeScript et compiler la version web, lancer depuis la racine

```sh
cd mobile
npm ci
npm run typecheck
npm run build:web
```

</details>

## Architecture et remise

Le client [Expo et React Native](mobile/) utilise une [API FastAPI](backend/app/main.py). PostgreSQL conserve les cours, les textes et les résultats. Qdrant stocke les vecteurs utilisés pour la recherche sémantique.

| Module | Rôle |
| --- | --- |
| [Découpage](backend/app/chunking.py) | Fenêtres de 750 caractères, chevauchement de 120 caractères et conservation des pages |
| [Recherche](backend/app/qdrant_service.py) et [IA](backend/app/gemini_service.py) | Sélection des passages, citations et génération |
| [Graphe](backend/app/knowledge.py) et [quiz](backend/app/practice.py) | Extraction des notions, calcul des prérequis et suivi de la maîtrise |
| [Visualisation](mobile/src/components/KnowledgeGraph.tsx) | Navigation entre les notions, les sources et les quiz |

La version évaluée utilise `mobile/`, `backend/` et `docker-compose.yml`. Les anciens prototypes du dépôt sont exclus de l’archive. Le [guide de soutenance](DEMO.md) détaille les règles de calcul et les limites de la version présentée.

Pour reproduire l’archive avec Python 3.10 ou supérieur, placer l’APK dans `output/` ou à la racine, puis exécuter `python scripts/package.py`. Le script produit `output/Memorix-Submission.zip` et `output/SHA256SUMS.txt` en excluant les secrets locaux, les données et les dossiers de compilation.
