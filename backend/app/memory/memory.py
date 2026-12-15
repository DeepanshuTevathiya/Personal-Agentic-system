from sentence_transformers import SentenceTransformer, CrossEncoder
from app.database.db import db_store_memory, db_update_memory
from app.database.config import supabase

# LOADING EMBEDDING MODEL -----------------------------------------------------------------------
_embedding_model = None

def get_embedding_model():
    global _embedding_model

    if _embedding_model is None:
        _embedding_model = SentenceTransformer(
            "sentence-transformers/all-MiniLM-L12-v2"
        )

    return _embedding_model

_reranker_model = None


def get_reranker():
    """Lazily load the cross-encoder reranker once."""
    global _reranker_model

    if _reranker_model is None:
        _reranker_model = CrossEncoder(
            "cross-encoder/ms-marco-MiniLM-L-6-v2"
        )

    return _reranker_model


def rerank_memories(query: str, candidates: list[dict], top_k: int) -> list[dict]:
    """Score (query, content) pairs with the cross-encoder and return top_k."""
    if not candidates or top_k <= 0:
        return []
    if len(candidates) == 1:
        return candidates[:top_k]

    reranker = get_reranker()
    pairs = [(query, str(item.get("content") or "")) for item in candidates]
    scores = reranker.predict(pairs)

    ranked = sorted(
        zip(scores, candidates),
        key=lambda item: float(item[0]),
        reverse=True,
    )
    return [item for _, item in ranked[:top_k]]

def create_embeddings(text: str):
    model = get_embedding_model()

    embeddings = model.encode(text)

    return embeddings.tolist()

# STORE EMDDINGS OF CONTENT ----------------------------------------------------------
def store_memory(
    user_id: int,
    source_type: str,
    source_id: int,
    content: str
):
    embedding = create_embeddings(content)

    result = db_store_memory(
        user_id=user_id,
        source_type=source_type,
        source_id=source_id,
        content=content,
        embedding=embedding
    )

    return result

# RETRIEVE CONTENT FROM DATABASE    (#RETRIEVER)
def retrieve_memories(
        user_id: int,
        query: str,
        top_k: int = 3,
        source_types: list[str] | None = None
):
    query_embedding = create_embeddings(query)
    candidate_count = min(max(top_k * 4, 12), 50)

    result = supabase.rpc(
        "match_memories",
        {
            "query_embedding": query_embedding,
            "match_user_id": user_id,
            "match_count": candidate_count,
            "match_source_types": source_types
        }
    ).execute()

    return rerank_memories(query, result.data or [], top_k)

# UPDATE CONTENT IN DATABASE
def update_memory(
        user_id: int,
        source_id: int,
        source_type: str,
        content: str
):
    embedding = create_embeddings(content)

    result = db_update_memory(
        user_id=user_id,
        source_type=source_type,
        source_id=source_id,
        content=content,
        embedding=embedding
    )

    return result