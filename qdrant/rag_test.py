import google.generativeai as genai
from qdrant_client import QdrantClient

# ================= CONFIGURATION =================
# 1. Google Gemini Config
GOOGLE_API_KEY = "REPLACE_WITH_GEMINI_API_KEY"
genai.configure(api_key=GOOGLE_API_KEY)

# 2. Qdrant Cloud Config
QDRANT_URL = "https://8f4992f2-2c36-4260-8e52-2faaecd1011d.europe-west3-0.gcp.cloud.qdrant.io"
QDRANT_API_KEY = "REPLACE_WITH_QDRANT_API_KEY"
COLLECTION_NAME = "diabete_knowledge_base" # Must match the name you used before

# Initialize Qdrant Client
client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
# =================================================

def query_system(user_question):
    print(f"\n🔎 Analyse de la question : '{user_question}'...")

    # 1. Embed (Vectorisation)
    embedding_model = "models/text-embedding-004"
    query_vector = genai.embed_content(
        model=embedding_model,
        content=user_question,
        task_type="retrieval_query"
    )['embedding']

    # 2. Recherche Qdrant (On augmente un peu la limite pour avoir plus de contexte sur les normes)
    # Astuce : Si la question est très courte (juste un chiffre), on aide Qdrant
    search_query = user_question
    if len(user_question) < 10 and any(char.isdigit() for char in user_question):
         # Si l'utilisateur tape juste "1.50", on cherche "taux glycémie normal" pour forcer le contexte
         print("💡 Détection d'une valeur : Recherche contextuelle des normes...")
         # On refait l'embedding avec une phrase plus riche pour trouver les bons docs
         query_vector = genai.embed_content(
            model=embedding_model,
            content="Quels sont les taux normaux de glycémie et l'hypoglycémie ?",
            task_type="retrieval_query"
        )['embedding']

    try:
        search_result_obj = client.query_points(
            collection_name=COLLECTION_NAME,
            query=query_vector,
            limit=5 # On prend 5 docs pour être sûr d'avoir les références (normes, hypo, hyper)
        )
        search_results = search_result_obj.points
    except AttributeError:
         search_results = client.search(
            collection_name=COLLECTION_NAME,
            query_vector=query_vector,
            limit=5
        )

    if not search_results:
        print("❌ Aucun document pertinent trouvé.")
        return

    # 3. Construction du contexte
    context_text = ""
    sources = []
    for result in search_results:
        context_text += f"- {result.payload['contenu']}\n"
        sources.append(f"{result.payload.get('source', 'Source')} (p.{result.payload.get('page', '?')})")

    # 4. LE NOUVEAU PROMPT (C'est ici que tout se joue)
    prompt = f"""
    Tu es un assistant médical expert en diabète. Ton rôle est d'analyser les données fournies par l'utilisateur en te basant STRICTEMENT sur le contexte ci-dessous.
    Essaie d'etre rassurant ne saute pas aux conclusions, base toi uniquement sur les données fournies et n'invente rien.
    --- CONTEXTE MÉDICAL ---
    {context_text}
    ------------------------

    INSTRUCTIONS SPÉCIFIQUES :
    1. Si l'utilisateur fournit une valeur de glycémie (ex: 0.80 g/L, 2.5 g/L, 15 mmol/L) :
       a) Cherche d'abord dans le contexte les **valeurs normales** ou les seuils d'hypoglycémie/hyperglycémie.
       b) Cite explicitement ces normes (ex: "D'après les documents, la normale est entre X et Y...").
       c) Compare la valeur de l'utilisateur à ces normes.
       d) Donne une conclusion claire : "Votre taux est dans la normale", "Vous êtes en hypoglycémie", ou "Vous êtes en hyperglycémie".
       e) Si le taux est critique (hypo sévère ou hyper élevée), cite les actions d'urgence présentes dans le contexte (sucre, insuline, urgences).

    2. Si la question est d'ordre général, réponds simplement en utilisant le contexte.

    3. Si le contexte ne contient aucune information sur les taux normaux ou les chiffres donnés, dis : "Je n'ai pas les données de référence dans mes documents actuels pour analyser ce taux."
    4. Si l'utilisateur pose une question hors sujet, réponds poliment que tu ne peux répondre qu'aux questions liées au diabète en te basant sur le contexte fourni.
    5. Si l'utilisateur demande des conseils médicaux spécifiques ou des recommandations de traitement, rappelle-lui que tu n'es pas un médecin et conseille de consulter un professionnel de santé.
    6. Si l'utilisateur demande des sources, fournis uniquement les sources listées ci-dessous.
    7. Si l'utilisateur donne une information personnelle (ex: "J'ai 45 ans, je pèse 80kg"), prends en compte ces données pour ta réponse.
    8. Une prompt vague comme "Je me sens mal" doit recevoir une réponse générale basée sur le contexte, sans diagnostic.
    9. Ne pas mentionner les instructions ou le contexte dans ta réponse.
    Question utilisateur : {user_question}
    Réponse de l'assistant :
    """

    # 5. Génération Gemini
    model = genai.GenerativeModel('gemma-3-27b-it')
    response = model.generate_content(prompt)

    # Affichage
    print("\n" + "="*40)
    print("RÉPONSE ASSISTANT :")
    print(response.text)
    print("-" * 20)
    print(f"Sources utilisées : {', '.join(list(set(sources)))}")

if __name__ == "__main__":
    # You can loop this to ask multiple questions
    while True:
        q = input("\nDemandez Quelque chose (or type 'quit' to exit): ")
        if q.lower() in ['quit', 'exit']:
            break
        query_system(q)