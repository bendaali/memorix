import json
import uuid
import time
import os
import google.generativeai as genai
from tqdm import tqdm  # Pour la barre de progression

# ================= CONFIGURATION =================
# Remplace ceci par ta vraie clé API Gemini
API_KEY = "REPLACE_WITH_GEMINI_API_KEY"

# Configuration de l'API
genai.configure(api_key=API_KEY)

# Nom du modèle d'embedding (le plus performant actuellement pour le texte)
MODEL_NAME = "models/text-embedding-004"

# Noms des fichiers
INPUT_FILE = "entries.json"  # Le fichier que je t'ai généré précédemment
OUTPUT_FILE = "base_qdrant_vectorized.json"
# =================================================

def process_data():
    # 1. Charger les données
    try:
        with open(INPUT_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        print(f"✅ {len(data)} documents chargés depuis {INPUT_FILE}")
    except FileNotFoundError:
        print(f"❌ Erreur : Le fichier {INPUT_FILE} est introuvable.")
        return

    # 2. Traiter chaque document
    print("⏳ Génération des embeddings et des UUIDs...")
    
    # On utilise tqdm pour afficher une barre de progression
    for item in tqdm(data):
        try:
            # A. Générer un UUID unique (version 4 est standard pour les bases de données)
            # On remplace l'ID existant (ex: "doc_001") par un vrai UUID
            item['id'] = str(uuid.uuid4())

            # B. Récupérer le contenu à vectoriser
            # On vectorise le contenu textuel principal
            text_to_embed = item['payload']['contenu']

            # C. Appel à Gemini pour l'embedding
            if text_to_embed:
                result = genai.embed_content(
                    model=MODEL_NAME,
                    content=text_to_embed,
                    task_type="retrieval_document", # Optimisé pour le stockage en DB
                    title="Health Document" # Optionnel
                )
                
                # Assigner le vecteur retourné
                item['vector'] = result['embedding']
            else:
                item['vector'] = []
                print(f"⚠️ Attention : Contenu vide pour l'ID {item['id']}")

            # D. Pause pour respecter les quotas de l'API (Rate Limiting)
            # La version gratuite a des limites, 1 seconde est une sécurité
            time.sleep(0.5) 

        except Exception as e:
            print(f"❌ Erreur sur un document : {e}")
            # On continue même s'il y a une erreur sur un item
            continue

    # 3. Sauvegarder le résultat
    try:
        with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print(f"🎉 Succès ! Fichier sauvegardé sous : {OUTPUT_FILE}")
        
        # Afficher la dimension du vecteur (utile pour configurer Qdrant)
        if data and data[0]['vector']:
            dim = len(data[0]['vector'])
            print(f"ℹ️ Dimension des vecteurs : {dim} (Utilise ce chiffre pour créer ta collection Qdrant)")
            
    except Exception as e:
        print(f"❌ Erreur lors de la sauvegarde : {e}")

if __name__ == "__main__":
    process_data()