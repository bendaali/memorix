# Memorix · Guide de soutenance

## Démonstration en trois minutes

**Avant de présenter** — Suivre le [démarrage rapide](README.md), ouvrir [Memorix](http://localhost:8081) et se connecter. La base de démonstration neuve contient quatre cours et 21 notions. Les scores persistent entre les sessions. Pour une répétition, relever le score initial.

### 1. Lire le graphe · 45 secondes

Dans **Progression**, choisir **Graphes & Probabilités** puis **Dijkstra**. Montrer la définition, la référence à la page 7 et le prérequis **Plus court chemin**. Sélectionner ce prérequis pour retrouver les deux algorithmes qui en dépendent. Bayes reste indépendant. Les flèches vont du prérequis à la notion étudiée.

### 2. Mesurer l'apprentissage · 45 secondes

Revenir sur **Dijkstra** et lancer **Quiz ciblé**. Choisir « Algorithme de plus court chemin pour des poids non négatifs. » puis **Valider → Voir mon résultat → Voir mes recommandations**. Revenir au graphe. Pour une première réponse correcte, Dijkstra passe de 50 à 58 % et devient **Moyen**. Vérifier que Bellman-Ford conserve son score. Une erreur produit une recommandation avec une source à relire.

### 3. Construire un graphe avec un autre cours · 90 secondes

Ouvrir **+ → Nouveau cours**, sélectionner la matière Réseaux et saisir « Services Internet ». Choisir **Ou coller directement un extrait de cours** et copier cet exemple.

```text
TCP : protocole de transport fiable et ordonné.
HTTP : utilise TCP pour échanger une requête et une réponse.
DNS : associe un nom de domaine à une adresse IP.
```

Choisir **Indexer ce cours**. Après indexation, ouvrir **Progression → Services Internet**. Avec l'extraction locale, TCP précède HTTP et DNS est indépendant. Avec Gemini, le modèle peut enrichir les définitions et modifier les liens proposés.

Dans **Assistant IA**, choisir ce cours. Demander « Quelle garantie offre le protocole TCP ? » puis montrer la source. Demander ensuite « Comment préparer une tarte aux pommes ? » pour vérifier le traitement d'une question hors cours. Sans clé, la recherche renvoie les passages locaux pertinents. En cas d'attente du modèle, poursuivre la présentation sur les cours fournis.

## Comment vérifier le résultat

| Étape | Comportement contrôlé |
| --- | --- |
| Import | Texte ou PDF avec couche texte en local. OCR et transcription avec Gemini. Un échec de lecture permet de réessayer. |
| Découpage | Fenêtres de 750 caractères avec 120 caractères en commun, sans franchir une page. Une page vide conserve son numéro. La lecture reconstitue le texte normalisé dans l'ordre numérique, sans répéter le chevauchement. |
| Recherche | Les passages PostgreSQL et les vecteurs Qdrant sont filtrés par compte et par cours sélectionné. Une citation doit désigner un passage retrouvé. |
| Notions | Le glossaire, les sigles et les termes fréquents donnent jusqu'à 12 candidats locaux par document. La synthèse et les quiz peuvent enrichir le graphe. Chaque cours possède ses propres identifiants et scores. |
| Liens | Trois prérequis au maximum par notion. Les cycles et les références absentes sont écartés. Les relations déduites restent à valider par l'étudiant. |
| Correction | Une seule variation par notion et par tentative. Toutes les réponses justes ajoutent 8 points. Une erreur retire 12 points. Bornes de 25 à 98 %. Moyen dès 55 %, maîtrisé dès 80 %. Une soumission répétée conserve le résultat initial. |
| Suivi | La matière combine son score précédent (65 %) et celui du quiz (35 %). La maîtrise globale est la moyenne des matières. Les recommandations du cours ciblent les notions à reprendre. |

## Périmètre vérifié et limites

- Les commandes du [README](README.md) permettent de rejouer les tests. Les contrôles IA utilisent un PDF synthétique, une image et, si fourni, un fichier WAV. Les quotas et les réponses peuvent varier. Pour les grands cours, les résumés, fiches et QCM utilisent un contexte limité.
- Pour montrer le cache, ouvrir **Progression**, activer **Profil → Mode hors connexion (test cache)**, consulter le graphe puis choisir **Reconnecter**. Les exercices hors ligne restent locaux. La lecture intégrale des supports demande le serveur. Sur le web, recharger la page termine la session en mémoire.
- La démonstration a été contrôlée dans le navigateur et l'APK a été lancé sur émulateur Android. La caméra et le microphone d'un téléphone physique restent à vérifier.
- L'interface principale est en français. Les préférences de langue et de rappel sont enregistrées. La traduction anglaise est partielle et les notifications système ne sont pas programmées.
- L'APK utilise une signature de développement. La publication nécessite une configuration de production, une signature dédiée et une nouvelle revue de sécurité.
