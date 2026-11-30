import google.generativeai as genai

API_KEY = "REPLACE_WITH_GEMINI_API_KEY" # Remplacez par votre clé
genai.configure(api_key=API_KEY)

print("🔍 Recherche des modèles disponibles...")
try:
    for m in genai.list_models():
        if 'generateContent' in m.supported_generation_methods:
            print(f"- {m.name}")
except Exception as e:
    print(f"Erreur : {e}")