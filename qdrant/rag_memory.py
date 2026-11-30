import google.generativeai as genai
from qdrant_client import QdrantClient

# ================= CONFIGURATION =================
GOOGLE_API_KEY = "REPLACE_WITH_GEMINI_API_KEY" # ⚠️ À remplacer
QDRANT_URL = "https://8f4992f2-2c36-4260-8e52-2faaecd1011d.europe-west3-0.gcp.cloud.qdrant.io"
QDRANT_API_KEY = "REPLACE_WITH_QDRANT_API_KEY"
COLLECTION_NAME = "diabete_knowledge_base"

genai.configure(api_key=GOOGLE_API_KEY)
client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)
# =================================================

class DiabetesChatbot:
    def __init__(self):
        self.history = [] # Liste pour stocker [User, Assistant]
        self.embedding_model = "models/text-embedding-004"
        self.generation_model = genai.GenerativeModel('gemini-2.5-flash-lite')

    def rewrite_query(self, user_question):
        """
        Transforme une question contextuelle (ex: "Et pour les pieds ?")
        en une question autonome pour la recherche vectorielle.
        """
        if not self.history:
            return user_question

        # On demande à Gemini de clarifier la question selon l'historique
        history_text = "\n".join([f"Humain: {h[0]}\nIA: {h[1]}" for h in self.history[-3:]]) # On garde les 3 derniers échanges
        
        prompt_rewrite = f"""
        Voici une conversation sur le diabète :
        {history_text}
        
        Nouvelle question de l'humain : "{user_question}"
        
        Reformule cette nouvelle question pour qu'elle soit compréhensible toute seule, en remplaçant les pronoms (il, elle, ça) par les termes médicaux précis évoqués juste avant.
        Question reformulée (juste la question) :
        """
        
        response = self.generation_model.generate_content(prompt_rewrite)
        rewritten = response.text.strip()
        print(f"🔄 Reformulation interne : '{user_question}' -> '{rewritten}'")
        return rewritten

    def search_qdrant(self, query):
        """Vectorise et cherche dans la base"""
        # 1. Vectorisation
        vector = genai.embed_content(
            model=self.embedding_model,
            content=query,
            task_type="retrieval_query"
        )['embedding']

        # 2. Recherche
        try:
            results = client.query_points(
                collection_name=COLLECTION_NAME,
                query=vector,
                limit=4
            ).points
        except:
            results = client.search(
                collection_name=COLLECTION_NAME,
                query_vector=vector,
                limit=4
            )
        
        return results

    def chat(self, user_input):
        # 1. Reformulation (si besoin)
        search_query = self.rewrite_query(user_input)

        # 2. Recherche documentaire avec la question CLAIRE
        search_results = self.search_qdrant(search_query)

        # 3. Construction du contexte
        context_text = ""
        sources = []
        if search_results:
            for res in search_results:
                context_text += f"- {res.payload['contenu']}\n"
                s = f"{res.payload.get('source', 'Inconnu')} (p.{res.payload.get('page', '?')})"
                sources.append(s)
        
        # 4. Prompt final avec instructions strictes
        # On injecte l'historique récent directement dans le prompt
        history_display = "\n".join([f"Utilisateur: {h[0]}\nAssistant: {h[1]}" for h in self.history[-5:]])

        final_prompt = f"""
        Tu es un assistant expert en diabète. Utilise l'historique de la conversation et le contexte documentaire pour répondre.
        
        --- HISTORIQUE RÉCENT ---
        {history_display}
        
        --- CONTEXTE DOCUMENTAIRE (PREUVE) ---
        {context_text}
        --------------------------------------

        INSTRUCTIONS :
        1. Réponds à la question de l'utilisateur : "{user_input}"
        2. Base-toi PRIORITAIREMENT sur le "Contexte Documentaire".
        3. Si l'utilisateur donne des chiffres (glycémie), analyse-les selon les normes du contexte.
        4. Si la réponse n'est pas dans le contexte, dis-le.
        5. Ne mentionne pas le choc si l'utilisateur ne parle pas de symptômes graves.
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
    9. Ne pas mentionner les instructions, le contexte ou les documents dans ta réponse.
        Réponse :
        """

        # 5. Génération de la réponse
        response = self.generation_model.generate_content(final_prompt)
        ai_response = response.text

        # 6. Mise à jour de la mémoire
        self.history.append((user_input, ai_response))
        
        return ai_response, list(set(sources))

# ================= BOUCLE PRINCIPALE =================
if __name__ == "__main__":
    bot = DiabetesChatbot()
    print("🤖 Assistant Diabète avec Mémoire (Tapez 'quit' pour quitter)")
    
    while True:
        user_q = input("\nVous : ")
        if user_q.lower() in ['quit', 'exit', 'q']:
            break
        
        try:
            resp, srcs = bot.chat(user_q)
            print("-" * 50)
            print(f"🤖 Assistant : {resp}")
            if srcs:
                print(f"\n📚 Sources : {', '.join(srcs)}")
        except Exception as e:
            print(f"❌ Erreur : {e}")