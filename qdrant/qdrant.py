import json
from qdrant_client import QdrantClient
from qdrant_client.http import models
from tqdm import tqdm # Barre de progression

# ================= CONFIGURATION =================
# Remplacer par tes infos Qdrant Cloud
QDRANT_URL = "https://8f4992f2-2c36-4260-8e52-2faaecd1011d.europe-west3-0.gcp.cloud.qdrant.io" 
QDRANT_API_KEY = "REPLACE_WITH_QDRANT_API_KEY"

# Nom de ta collection
COLLECTION_NAME = "diabete_knowledge_base"

# Fichier source (celui généré par le script Gemini précédent)
INPUT_FILE = "base_qdrant_vectorized.json"

# Dimension des vecteurs (768 pour Gemini Text-Embedding-004)
VECTOR_SIZE = 768 
# =================================================

def upload_data():
    # 1. Connexion au Cloud
    print(f"🔌 Connexion à Qdrant Cloud...")
    try:
        client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
        # Petit test pour voir si la connexion passe
        client.get_collections()
        print("✅ Connexion réussie !")
    except Exception as e:
        print(f"❌ Erreur de connexion : {e}")
        return

    # 2. Vérification / Création de la collection
    print(f"🛠 Vérification de la collection '{COLLECTION_NAME}'...")
    
    # On vérifie si la collection existe déjà
    collections = client.get_collections()
    exists = any(c.name == COLLECTION_NAME for c in collections.collections)

    if not exists:
        print(f"✨ Création de la collection (Dimension: {VECTOR_SIZE})...")
        client.create_collection(
            collection_name=COLLECTION_NAME,
            vectors_config=models.VectorParams(
                size=VECTOR_SIZE,
                distance=models.Distance.COSINE
            )
        )
    else:
        print(f"ℹ️ La collection existe déjà. On ajoute les données dedans.")

    # 3. Chargement du fichier JSON
    try:
        with open(INPUT_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        print(f"📂 Fichier chargé : {len(data)} documents trouvés.")
    except FileNotFoundError:
        print(f"❌ Fichier {INPUT_FILE} introuvable.")
        return

    # 4. Préparation et Envoi des données (Batching)
    # Qdrant préfère qu'on envoie les points par paquets (ex: 100 par 100)
    batch_size = 50
    points_buffer = []
    
    print("🚀 Démarrage de l'upload...")

    for item in tqdm(data):
        # Vérification de sécurité : on ne charge que si un vecteur existe
        if not item.get('vector') or len(item['vector']) == 0:
            continue

        # Création de l'objet Point pour Qdrant
        point = models.PointStruct(
            id=item['id'],
            vector=item['vector'],
            payload=item['payload']
        )
        points_buffer.append(point)

        # Si le buffer est plein, on envoie
        if len(points_buffer) >= batch_size:
            client.upsert(
                collection_name=COLLECTION_NAME,
                points=points_buffer
            )
            points_buffer = [] # On vide le buffer

    # Envoyer les derniers points restants (s'il en reste moins de 50)
    if points_buffer:
        client.upsert(
            collection_name=COLLECTION_NAME,
            points=points_buffer
        )

    print(f"🎉 Terminé ! Toutes les données sont dans Qdrant Cloud.")
    
    # 5. Vérification finale
    info = client.get_collection(collection_name=COLLECTION_NAME)
    print(f"📊 Statut actuel de la collection : {info.points_count} vecteurs stockés.")

if __name__ == "__main__":
    upload_data()