import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import type {
  ChunkVectorRecord,
  Course,
  DocumentRecord,
  FlashcardItem,
  MasteryNode,
  QuizSession,
  RagSession,
  RevisionRecommendation,
  StudyLevel,
  Subject,
  UserProfile,
} from '../src/types/memorix.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface MemorixDatabase {
  users: StoredUser[];
  subjects: Subject[];
  chunks: ChunkVectorRecord[];
  ragSessions: RagSession[];
  quizzes: QuizSession[];
  masteryNodes: MasteryNode[];
  flashcards: FlashcardItem[];
  recommendations: RevisionRecommendation[];
  evolutionByUser: Record<string, Array<{ label: string; score: number }>>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'memorix-db.json');

let pgPool: Pool | null = null;
if (process.env.DATABASE_URL) {
  pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
}

function createDemoSeed(): MemorixDatabase {
  const demoUserId = 'user-demo-supcom';
  const passwordHash = bcrypt.hashSync('memorix2026', 10);

  const demoUser: StoredUser = {
    id: demoUserId,
    email: 'etudiant@supcom.tn',
    passwordHash,
    fullName: 'Aziz Ben Daali',
    studyLevel: 'Master',
    themePreference: 'dark',
    language: 'fr',
    reminders: {
      enabled: true,
      time: '19:00',
      days: [0, 1, 2, 3, 4],
    },
    globalMastery: 78,
    coursesCount: 4,
    quizzesCount: 12,
  };

  const docRoutageId = 'doc-routage-pdf';
  const docOsiId = 'doc-osi-pdf';
  const docBdId = 'doc-bd-pdf';
  const docMathsId = 'doc-maths-pdf';
  const docIaId = 'doc-ia-pdf';

  const courseRoutage: Course = {
    id: 'course-routage',
    subjectId: 'subj-reseaux',
    userId: demoUserId,
    title: 'Routage dynamique & VLAN',
    chapterLabel: 'Chap. 3',
    createdAt: new Date(Date.now() - 86400000 * 6).toISOString(),
    summary: {
      sourceDocCount: 2,
      updatedAt: new Date().toISOString(),
      keyPoints: [
        'Routage statique : routes configurées manuellement, déterministes mais rigides face aux pannes.',
        'RIP (vecteur de distance) : utilise le nombre de sauts comme métrique, limité à 15 sauts maximum.',
        'OSPF (état des liens) : applique l’algorithme de Dijkstra sur la base LSDB pour calculer le plus court chemin.',
        'VLAN 802.1Q : segmente logiquement les domaines de diffusion via des ports trunk étiquetés.',
      ],
      definitions: [
        {
          term: 'Métrique',
          definition:
            'Valeur numérique utilisée par un protocole de routage pour comparer et élire la meilleure route (sauts pour RIP, coût de bande passante pour OSPF).',
        },
        {
          term: 'Convergence',
          definition:
            'Délai nécessaire à l’ensemble des routeurs d’un réseau pour partager une vue cohérente après un changement de topologie.',
        },
        {
          term: 'Trunk 802.1Q',
          definition:
            'Lien inter-commutateurs transportant plusieurs VLAN grâce à l’insertion d’une étiquette de 4 octets dans la trame Ethernet.',
        },
      ],
    },
    documents: [
      {
        id: docRoutageId,
        courseId: 'course-routage',
        userId: demoUserId,
        filename: 'cours_routage.pdf',
        docType: 'PDF_NATIF',
        sizeBytes: 1_840_200,
        pageCount: 24,
        chunkCount: 6,
        indexingStatus: 'INDEXE',
        createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
        stepsCompleted: { textExtracted: true, chunked: true, indexed: true },
      },
      {
        id: docOsiId,
        courseId: 'course-routage',
        userId: demoUserId,
        filename: 'cours_osi_vlan.pdf',
        docType: 'PDF_NATIF',
        sizeBytes: 1_120_400,
        pageCount: 12,
        chunkCount: 3,
        indexingStatus: 'INDEXE',
        createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
        stepsCompleted: { textExtracted: true, chunked: true, indexed: true },
      },
    ],
  };

  const courseBd: Course = {
    id: 'course-bd',
    subjectId: 'subj-bd',
    userId: demoUserId,
    title: 'Normalisation & Indexation SQL',
    chapterLabel: 'Chap. 2',
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    summary: {
      sourceDocCount: 1,
      updatedAt: new Date().toISOString(),
      keyPoints: [
        'Les formes normales (1NF, 2NF, 3NF, BCNF) éliminent la redondance et les anomalies de mise à jour.',
        'Un index B-Tree réduit la complexité de recherche de O(n) à O(log n) sur les colonnes filtrées.',
        'Les propriétés ACID garantissent l’atomicité, la cohérence, l’isolation et la durabilité des transactions.',
      ],
      definitions: [
        {
          term: '3NF (Troisième forme normale)',
          definition:
            'Relation en 2NF où aucun attribut non-clé ne dépend transitivement d’une clé candidate.',
        },
        {
          term: 'Index B-Tree',
          definition:
            'Structure d’arbre équilibré maintenant les clés triées pour accélérer recherches exactes et requêtes par plage.',
        },
      ],
    },
    documents: [
      {
        id: docBdId,
        courseId: 'course-bd',
        userId: demoUserId,
        filename: 'bd_normalisation_index.pdf',
        docType: 'PDF_NATIF',
        sizeBytes: 980_500,
        pageCount: 10,
        chunkCount: 3,
        indexingStatus: 'INDEXE',
        createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
        stepsCompleted: { textExtracted: true, chunked: true, indexed: true },
      },
    ],
  };

  const courseMaths: Course = {
    id: 'course-maths',
    subjectId: 'subj-maths',
    userId: demoUserId,
    title: 'Graphes & Probabilités',
    chapterLabel: 'Chap. 4',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    summary: {
      sourceDocCount: 1,
      updatedAt: new Date().toISOString(),
      keyPoints: [
        'L’algorithme de Dijkstra calcule les plus courts chemins depuis une source unique dans un graphe à poids positifs.',
        'Bellman-Ford gère les poids négatifs et détecte les cycles absorbants en O(|V|·|E|).',
        'Le théorème de Bayes met à jour une probabilité a priori à partir d’une observation conditionnelle.',
      ],
      definitions: [
        {
          term: 'Complexité Dijkstra',
          definition:
            'En O((|V| + |E|) log |V|) avec une file de priorité par tas binaire.',
        },
      ],
    },
    documents: [
      {
        id: docMathsId,
        courseId: 'course-maths',
        userId: demoUserId,
        filename: 'maths_graphes_bayes.pdf',
        docType: 'PDF_NATIF',
        sizeBytes: 1_450_000,
        pageCount: 14,
        chunkCount: 2,
        indexingStatus: 'INDEXE',
        createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        stepsCompleted: { textExtracted: true, chunked: true, indexed: true },
      },
    ],
  };

  const courseIa: Course = {
    id: 'course-ia',
    subjectId: 'subj-ia',
    userId: demoUserId,
    title: 'Apprentissage Supervisé & RAG',
    chapterLabel: 'Chap. 1',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    summary: {
      sourceDocCount: 1,
      updatedAt: new Date().toISOString(),
      keyPoints: [
        'La descente de gradient ajuste les paramètres dans la direction opposée au gradient de la fonction de perte.',
        'La régularisation L2 (Ridge) pénalise les poids élevés pour réduire le surapprentissage (overfitting).',
        'La validation croisée k-fold évalue la généralisation sans fuite de données.',
      ],
      definitions: [
        {
          term: 'Overfitting',
          definition:
            'Situation où un modèle mémorise le bruit du jeu d’entraînement et généralise mal sur de nouvelles données.',
        },
      ],
    },
    documents: [
      {
        id: docIaId,
        courseId: 'course-ia',
        userId: demoUserId,
        filename: 'ia_ml_supervise.pdf',
        docType: 'PDF_NATIF',
        sizeBytes: 2_010_000,
        pageCount: 9,
        chunkCount: 2,
        indexingStatus: 'INDEXE',
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        stepsCompleted: { textExtracted: true, chunked: true, indexed: true },
      },
    ],
  };

  const subjects: Subject[] = [
    {
      id: 'subj-reseaux',
      userId: demoUserId,
      name: 'Réseaux',
      colorHex: '#38BDF8',
      iconName: 'network',
      masteryRate: 92,
      courses: [courseRoutage],
    },
    {
      id: 'subj-bd',
      userId: demoUserId,
      name: 'Bases de don.',
      colorHex: '#F59E0B',
      iconName: 'database',
      masteryRate: 76,
      courses: [courseBd],
    },
    {
      id: 'subj-maths',
      userId: demoUserId,
      name: 'Maths',
      colorHex: '#F87171',
      iconName: 'calculator',
      masteryRate: 66,
      courses: [courseMaths],
    },
    {
      id: 'subj-ia',
      userId: demoUserId,
      name: 'IA & ML',
      colorHex: '#4ADE80',
      iconName: 'brain',
      masteryRate: 85,
      courses: [courseIa],
    },
  ];

  const chunks: ChunkVectorRecord[] = [
    {
      id: 'chunk-ospf-12',
      documentId: docRoutageId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_routage.pdf',
      chapterLabel: 'Chap. 3',
      pageNumber: 12,
      textContent:
        "Contrairement aux protocoles à vecteur de distance, OSPF utilise l'état des liens pour calculer le plus court chemin vers chaque sous-réseau via l'algorithme de Dijkstra, garantissant une convergence rapide sans boucle de routage. Chaque routeur maintient une base de données topologique (LSDB) identique au sein d'une même aire OSPF.",
    },
    {
      id: 'chunk-rip-15',
      documentId: docRoutageId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_routage.pdf',
      chapterLabel: 'Chap. 3',
      pageNumber: 15,
      textContent:
        'RIP (Routing Information Protocol) est un protocole à vecteur de distance dont la métrique est uniquement le nombre de sauts (hop count). RIP limite les routes valides à 15 sauts maximum ; une distance de 16 sauts indique que le réseau de destination est inaccessible, ce qui restreint RIP aux petits réseaux.',
    },
    {
      id: 'chunk-bgp-18',
      documentId: docRoutageId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_routage.pdf',
      chapterLabel: 'Chap. 3',
      pageNumber: 18,
      textContent:
        'BGP (Border Gateway Protocol) est le protocole de routage inter-domaine (EGP) utilisé entre systèmes autonomes (AS) sur Internet. Contrairement à OSPF ou RIP qui optimisent une métrique interne, BGP sélectionne les routes selon des politiques et attributs AS-PATH.',
    },
    {
      id: 'chunk-arp-06',
      documentId: docRoutageId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_routage.pdf',
      chapterLabel: 'Chap. 2',
      pageNumber: 6,
      textContent:
        'Le protocole ARP (Address Resolution Protocol) résout une adresse IPv4 locale en adresse MAC physique via une requête diffusée en broadcast sur le segment Ethernet.',
    },
    {
      id: 'chunk-vlan-03',
      documentId: docOsiId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_osi_vlan.pdf',
      chapterLabel: 'Chap. 4',
      pageNumber: 3,
      textContent:
        'Un VLAN (Virtual Local Area Network) segmente un réseau physique de niveau 2 en plusieurs domaines de diffusion isolés. Les ports Trunk utilisant la norme IEEE 802.1Q insèrent une étiquette VLAN ID de 4 octets pour multiplexer plusieurs VLAN entre commutateurs.',
    },
    {
      id: 'chunk-osi-02',
      documentId: docOsiId,
      courseId: 'course-routage',
      userId: demoUserId,
      docName: 'cours_osi_vlan.pdf',
      chapterLabel: 'Chap. 1',
      pageNumber: 2,
      textContent:
        'Le modèle OSI comporte 7 couches : Physique, Liaison de données, Réseau (routage IP), Transport (TCP/UDP), Session, Présentation et Application. La couche transport assure l’acheminement fiable bout-en-bout via TCP ou sans connexion via UDP.',
    },
    {
      id: 'chunk-bd-04',
      documentId: docBdId,
      courseId: 'course-bd',
      userId: demoUserId,
      docName: 'bd_normalisation_index.pdf',
      chapterLabel: 'Chap. 2',
      pageNumber: 4,
      textContent:
        'Une relation est en troisième forme normale (3NF) si elle est en 2NF et qu’aucun attribut non-clé ne dépend transitivement de la clé primaire. La normalisation réduit la redondance et prévient les anomalies d’insertion, de modification et de suppression.',
    },
    {
      id: 'chunk-bd-08',
      documentId: docBdId,
      courseId: 'course-bd',
      userId: demoUserId,
      docName: 'bd_normalisation_index.pdf',
      chapterLabel: 'Chap. 2',
      pageNumber: 8,
      textContent:
        'Les index B-Tree en PostgreSQL maintiennent les valeurs triées dans un arbre équilibré, offrant un accès en O(log n) pour les égalités et les intervalles. Les transactions respectent les propriétés ACID : Atomicité, Cohérence, Isolation et Durabilité.',
    },
    {
      id: 'chunk-maths-07',
      documentId: docMathsId,
      courseId: 'course-maths',
      userId: demoUserId,
      docName: 'maths_graphes_bayes.pdf',
      chapterLabel: 'Chap. 4',
      pageNumber: 7,
      textContent:
        'L’algorithme de Dijkstra résout le problème du plus court chemin à partir d’un sommet source dans un graphe pondéré à arêtes positives en O((|V|+|E|) log |V|). Si des poids négatifs existent, Bellman-Ford est requis.',
    },
    {
      id: 'chunk-maths-11',
      documentId: docMathsId,
      courseId: 'course-maths',
      userId: demoUserId,
      docName: 'maths_graphes_bayes.pdf',
      chapterLabel: 'Chap. 4',
      pageNumber: 11,
      textContent:
        'Le théorème de Bayes exprime la probabilité a posteriori P(A|B) = P(B|A) · P(A) / P(B), fondamentale en inférence statistique et en classification probabiliste.',
    },
    {
      id: 'chunk-ia-03',
      documentId: docIaId,
      courseId: 'course-ia',
      userId: demoUserId,
      docName: 'ia_ml_supervise.pdf',
      chapterLabel: 'Chap. 1',
      pageNumber: 3,
      textContent:
        'Le surapprentissage (overfitting) survient lorsque le modèle possède trop de capacité et mémorise le bruit d’entraînement. On le limite par la validation croisée k-fold, la régularisation L2 (Ridge) ou l’augmentation de données.',
    },
    {
      id: 'chunk-ia-06',
      documentId: docIaId,
      courseId: 'course-ia',
      userId: demoUserId,
      docName: 'ia_ml_supervise.pdf',
      chapterLabel: 'Chap. 1',
      pageNumber: 6,
      textContent:
        'Dans une architecture RAG (Retrieval-Augmented Generation), la requête utilisateur est encodée par un modèle d’embedding puis comparée par similarité cosinus aux passages stockés dans une base vectorielle telle que Qdrant avant la synthèse LLM.',
    },
  ];

  const ragSessions: RagSession[] = [
    {
      id: 'rag-seed-1',
      userId: demoUserId,
      courseId: 'course-routage',
      courseTitle: 'Routage dynamique & VLAN',
      subjectName: 'Réseaux',
      question: 'Quelle différence entre OSPF et RIP ?',
      answer:
        "OSPF utilise l'état des liens et l'algorithme de Dijkstra pour converger rapidement sans boucle, tandis que RIP est un protocole à vecteur de distance qui compte les sauts et reste limité à 15 sauts maximum.",
      outOfScope: false,
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
      citations: [
        {
          chunkId: 'chunk-ospf-12',
          documentId: docRoutageId,
          courseId: 'course-routage',
          docName: 'cours_routage.pdf',
          chapterLabel: 'Chap. 3',
          pageNumber: 12,
          totalPages: 24,
          excerpt:
            "OSPF utilise l'état des liens pour calculer le plus court chemin vers chaque sous-réseau via l'algorithme de Dijkstra, garantissant une convergence rapide sans boucle de routage.",
          contextBefore:
            "Contrairement aux protocoles à vecteur de distance qui échangent l'intégralité de leur table de routage avec leurs voisins immédiats...",
          contextAfter:
            "Chaque routeur maintient ainsi une base de données topologique (LSDB) identique au sein d'une même aire OSPF.",
          score: 0.89,
        },
        {
          chunkId: 'chunk-rip-15',
          documentId: docRoutageId,
          courseId: 'course-routage',
          docName: 'cours_routage.pdf',
          chapterLabel: 'Chap. 3',
          pageNumber: 15,
          totalPages: 24,
          excerpt:
            'RIP limite les routes valides à 15 sauts maximum ; une distance de 16 sauts indique que le réseau de destination est inaccessible.',
          contextBefore:
            'RIP (Routing Information Protocol) est un protocole à vecteur de distance dont la métrique est le nombre de sauts.',
          contextAfter:
            'Cela restreint son usage aux réseaux de petite taille.',
          score: 0.85,
        },
      ],
    },
    {
      id: 'rag-seed-2',
      userId: demoUserId,
      courseId: 'course-routage',
      courseTitle: 'Routage dynamique & VLAN',
      subjectName: 'Réseaux',
      question: "Quel est le prix d'un routeur Cisco ?",
      answer:
        "Pas d'information dans vos cours. Aucun passage pertinent n'a été trouvé dans les documents indexés.",
      outOfScope: true,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      citations: [],
    },
  ];

  const masteryNodes: MasteryNode[] = [
    {
      id: 'node-reseaux',
      label: 'Réseaux',
      fullTitle: 'Réseaux & Protocoles',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 92,
      level: 'maitrise',
      description: 'Chap. 1 à 4 • 2 documents indexés',
      definition: 'Architecture en couches, routage IP et commutation Ethernet.',
      seenIn: ['Chap. 1 • p.2', 'Chap. 3 • p.12'],
      parentIds: [],
      tier: 0,
    },
    {
      id: 'node-osi',
      label: 'OSI',
      fullTitle: 'Modèle OSI',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 95,
      level: 'maitrise',
      description: 'Chap. 1 • 7 couches & encapsulation',
      definition: 'Modèle de référence réseau à 7 couches de Physique à Application.',
      seenIn: ['Chap. 1 • p.2'],
      parentIds: ['node-reseaux'],
      tier: 1,
    },
    {
      id: 'node-tcpip',
      label: 'TCP/IP',
      fullTitle: 'Suite TCP/IP',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 88,
      level: 'maitrise',
      description: 'Chap. 2 • Adressage & transport',
      definition: 'Transport fiable (TCP) ou datagramme léger (UDP) sur IP.',
      seenIn: ['Chap. 1 • p.2', 'Chap. 2 • p.6'],
      parentIds: ['node-reseaux'],
      tier: 1,
    },
    {
      id: 'node-routage',
      label: 'Routage',
      fullTitle: 'Routage dynamique',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 72,
      level: 'moyen',
      description: 'Chap. 3 • Statique vs dynamique',
      definition: 'Calcul et sélection des meilleurs chemins entre sous-réseaux IP.',
      seenIn: ['Chap. 3 • p.12', 'Chap. 3 • p.15'],
      parentIds: ['node-osi', 'node-tcpip'],
      tier: 2,
    },
    {
      id: 'node-ospf',
      label: 'OSPF',
      fullTitle: 'Protocole OSPF',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 68,
      level: 'moyen',
      description: 'Chap. 3 • État des liens (Dijkstra)',
      definition: 'Protocole à état des liens construisant une LSDB et exécutant Dijkstra.',
      seenIn: ['Chap. 3 • p.12'],
      parentIds: ['node-routage'],
      tier: 3,
    },
    {
      id: 'node-rip',
      label: 'RIP',
      fullTitle: 'Vecteur de distance (RIP)',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 54,
      level: 'moyen',
      description: 'Chap. 3 • Limité à 15 sauts',
      definition:
        'Chaque routeur partage sa table avec ses voisins. La métrique est le nombre de sauts (15 max pour RIP).',
      seenIn: ['Chap. 3 • p.15'],
      parentIds: ['node-routage'],
      tier: 3,
    },
    {
      id: 'node-vlan',
      label: 'VLAN',
      fullTitle: 'Segmentation VLAN',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 42,
      level: 'faible',
      description: 'Chap. 4 • Segmentation & 802.1Q',
      definition: 'Isolation logique des domaines de diffusion de niveau 2.',
      seenIn: ['Chap. 4 • p.3'],
      parentIds: ['node-routage'],
      tier: 3,
    },
    {
      id: 'node-trunk',
      label: 'Trunk',
      fullTitle: 'Trunking VLAN',
      courseId: 'course-routage',
      subjectId: 'subj-reseaux',
      masteryPercent: 48,
      level: 'faible',
      description: 'Chap. 4 • Ports trunk inter-switch',
      definition: 'Lien multiplexant plusieurs VLAN via étiquetage IEEE 802.1Q.',
      seenIn: ['Chap. 4 • p.3'],
      parentIds: ['node-routage'],
      tier: 3,
    },
  ];

  const flashcards: FlashcardItem[] = [
    {
      id: 'fc-1',
      courseId: 'course-routage',
      courseTitle: 'Routage dynamique & VLAN',
      notionId: 'node-rip',
      question: 'Quelle est la limite maximale de sauts du protocole RIP ?',
      answer: '15 sauts maximum (à 16 sauts, la destination est jugée inaccessible).',
      sourceLabel: 'Chap. 3 • p.15',
      confidence: 'a_revoir',
    },
    {
      id: 'fc-2',
      courseId: 'course-routage',
      courseTitle: 'Routage dynamique & VLAN',
      notionId: 'node-ospf',
      question: 'Quel algorithme OSPF exécute-t-il sur sa base LSDB ?',
      answer: "L'algorithme du plus court chemin de Dijkstra (SPF).",
      sourceLabel: 'Chap. 3 • p.12',
      confidence: 'moyen',
    },
    {
      id: 'fc-3',
      courseId: 'course-routage',
      courseTitle: 'Routage dynamique & VLAN',
      notionId: 'node-vlan',
      question: 'Quelle norme IEEE définit l’étiquetage des trames sur un lien Trunk ?',
      answer: 'La norme IEEE 802.1Q (ajout d’un tag de 4 octets).',
      sourceLabel: 'Chap. 4 • p.3',
      confidence: 'a_revoir',
    },
    {
      id: 'fc-4',
      courseId: 'course-bd',
      courseTitle: 'Normalisation & Indexation SQL',
      notionId: 'node-bd-3nf',
      question: 'Quelle condition distingue la 3NF de la 2NF ?',
      answer: "Aucun attribut non-clé ne dépend transitivement d'une clé candidate.",
      sourceLabel: 'Chap. 2 • p.4',
      confidence: 'acquis',
    },
  ];

  const recommendations: RevisionRecommendation[] = [
    {
      id: 'rec-1',
      priority: 'Prioritaire',
      notionName: 'Vecteur de distance',
      courseId: 'course-routage',
      sourceLabel: 'Chap. 3 • p.15',
      reason: 'Erreur récente sur la limite de sauts RIP et les boucles de routage.',
    },
    {
      id: 'rec-2',
      priority: 'Important',
      notionName: 'Sous-réseaux & OSPF',
      courseId: 'course-routage',
      sourceLabel: 'Chap. 3 • p.12',
      reason: 'Score intermédiaire (68 %) sur le calcul SPF et les aires OSPF.',
    },
    {
      id: 'rec-3',
      priority: 'À consolider',
      notionName: 'Trunking VLAN 802.1Q',
      courseId: 'course-routage',
      sourceLabel: 'Chap. 4 • p.3',
      reason: 'Maîtrise faible (42 %) sur la séparation des domaines de diffusion.',
    },
  ];

  return {
    users: [demoUser],
    subjects,
    chunks,
    ragSessions,
    quizzes: [],
    masteryNodes,
    flashcards,
    recommendations,
    evolutionByUser: {
      [demoUserId]: [
        { label: 'S1', score: 62 },
        { label: 'S2', score: 67 },
        { label: 'S3', score: 71 },
        { label: 'S4', score: 75 },
        { label: 'Auj.', score: 78 },
      ],
    },
  };
}

class StoreManager {
  private db: MemorixDatabase;
  private pgReady = false;

  constructor() {
    this.db = this.loadFromDisk();
    void this.initPostgresIfConfigured();
  }

  private loadFromDisk(): MemorixDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as MemorixDatabase;
        if (parsed && Array.isArray(parsed.users)) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[Store] Failed loading JSON DB, regenerating seed:', err);
    }

    const seed = createDemoSeed();
    this.saveToDisk(seed);
    return seed;
  }

  private saveToDisk(data: MemorixDatabase): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[Store] Disk write failed:', err);
    }
  }

  private async initPostgresIfConfigured(): Promise<void> {
    if (!pgPool) return;
    try {
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS memorix_kv_state (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      const res = await pgPool.query(
        `SELECT payload FROM memorix_kv_state WHERE id = 'primary'`
      );
      if (res.rows.length > 0 && res.rows[0].payload) {
        this.db = res.rows[0].payload as MemorixDatabase;
      } else {
        await pgPool.query(
          `INSERT INTO memorix_kv_state (id, payload) VALUES ('primary', $1::jsonb)
           ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
          [JSON.stringify(this.db)]
        );
      }
      this.pgReady = true;
      console.log('[Store] Connected to local PostgreSQL.');
    } catch (err) {
      console.warn('[Store] Postgres unavailable, using local JSON store:', (err as Error).message);
    }
  }

  public persist(): void {
    this.saveToDisk(this.db);
    if (pgPool && this.pgReady) {
      void pgPool
        .query(
          `INSERT INTO memorix_kv_state (id, payload) VALUES ('primary', $1::jsonb)
           ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
          [JSON.stringify(this.db)]
        )
        .catch((err) => console.warn('[Store] Postgres sync warning:', err.message));
    }
  }

  public get state(): MemorixDatabase {
    return this.db;
  }

  public findUserByEmail(email: string): StoredUser | undefined {
    return this.db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
  }

  public findUserById(userId: string): StoredUser | undefined {
    return this.db.users.find((u) => u.id === userId);
  }

  public sanitizeUser(user: StoredUser): UserProfile {
    const { passwordHash: _ignored, ...profile } = user;
    const userSubjects = this.getSubjectsForUser(user.id);
    const totalCourses = userSubjects.reduce((acc, s) => acc + s.courses.length, 0);
    const userQuizzes = this.db.quizzes.filter((q) => q.userId === user.id && q.scoreObtained !== null);
    return {
      ...profile,
      coursesCount: totalCourses,
      quizzesCount: user.id === 'user-demo-supcom' ? 12 + userQuizzes.length : userQuizzes.length,
    };
  }

  public createUser(input: {
    fullName: string;
    email: string;
    password: string;
    studyLevel: StudyLevel;
  }): StoredUser {
    const newUser: StoredUser = {
      id: `user-${Date.now()}`,
      email: input.email.trim().toLowerCase(),
      passwordHash: bcrypt.hashSync(input.password, 10),
      fullName: input.fullName.trim(),
      studyLevel: input.studyLevel,
      themePreference: 'dark',
      language: 'fr',
      reminders: {
        enabled: true,
        time: '19:00',
        days: [0, 1, 2, 3, 4],
      },
      globalMastery: 0,
      coursesCount: 0,
      quizzesCount: 0,
    };
    this.db.users.push(newUser);
    this.db.evolutionByUser[newUser.id] = [{ label: 'Auj.', score: 0 }];
    this.persist();
    return newUser;
  }

  public getSubjectsForUser(userId: string): Subject[] {
    return this.db.subjects.filter((s) => s.userId === userId);
  }

  public findCourseForUser(
    userId: string,
    courseId: string
  ): { subject: Subject; course: Course } | null {
    for (const subject of this.getSubjectsForUser(userId)) {
      const course = subject.courses.find((c) => c.id === courseId);
      if (course) return { subject, course };
    }
    return null;
  }

  public findDocumentForUser(
    userId: string,
    docId: string
  ): { subject: Subject; course: Course; doc: DocumentRecord } | null {
    for (const subject of this.getSubjectsForUser(userId)) {
      for (const course of subject.courses) {
        const doc = course.documents.find((d) => d.id === docId);
        if (doc) return { subject, course, doc };
      }
    }
    return null;
  }

  public recalculateMastery(userId: string): void {
    const user = this.findUserById(userId);
    if (!user) return;
    const subjects = this.getSubjectsForUser(userId);
    if (subjects.length === 0) {
      user.globalMastery = 0;
      this.persist();
      return;
    }
    const avg = Math.round(
      subjects.reduce((sum, s) => sum + s.masteryRate, 0) / subjects.length
    );
    user.globalMastery = avg;

    const evo = this.db.evolutionByUser[userId] || [];
    if (evo.length === 0) {
      this.db.evolutionByUser[userId] = [{ label: 'Auj.', score: avg }];
    } else {
      evo[evo.length - 1] = { label: 'Auj.', score: avg };
    }
    this.persist();
  }
}

export const store = new StoreManager();
