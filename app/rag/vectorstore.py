import json
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from langchain_core.embeddings import Embeddings
from langchain_pinecone import PineconeVectorStore
from pinecone import Pinecone, ServerlessSpec

from app.core.config import get_settings

settings = get_settings()

_embeddings = None
_vectorstore = None

EMBEDDING_DIMENSION = {
    "jina-embeddings-v3": 1024,
}


def get_embedding_dimension(model_name: str | None = None) -> int:
    name = (model_name or settings.jina_embedding_model or "").strip()
    if not name:
        raise RuntimeError("Embedding model name is not configured.")

    try:
        return EMBEDDING_DIMENSION[name.lower()]
    except KeyError as exc:
        raise ValueError(
            f"Unsupported embedding model '{name}' for Pinecone. "
            "Add its output dimension to EMBEDDING_DIMENSION."
        ) from exc


class JinaEmbeddings(Embeddings):
    """Use Jina's hosted embeddings API through LangChain's embeddings interface."""

    endpoint = "https://api.jina.ai/v1/embeddings"

    def __init__(self, api_key: str, model: str):
        self.api_key = api_key
        self.model = model

    def _embed(self, texts: list[str], task: str) -> list[list[float]]:
        payload = json.dumps({
            "model": self.model,
            "input": texts,
            "task": task,
            "dimensions": get_embedding_dimension(self.model),
        }).encode("utf-8")
        request = Request(
            self.endpoint,
            data=payload,
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )

        try:
            with urlopen(request, timeout=60) as response:
                result = json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(
                f"Jina embeddings API returned HTTP {exc.code}: {detail}"
            ) from exc
        except URLError as exc:
            raise RuntimeError(
                f"Could not reach the Jina embeddings API: {exc.reason}"
            ) from exc

        items = sorted(result["data"], key=lambda item: item["index"])
        return [item["embedding"] for item in items]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._embed(texts, "retrieval.passage")

    def embed_query(self, text: str) -> list[float]:
        return self._embed([text], "retrieval.query")[0]


def get_embeddings():
    global _embeddings
    if _embeddings is None:
        if not settings.jina_api_key:
            raise RuntimeError("JINA_API_KEY is missing")
        _embeddings = JinaEmbeddings(
            api_key=settings.jina_api_key,
            model=settings.jina_embedding_model,
        )
    return _embeddings


def ensure_index():
    if not settings.pinecone_api_key:
        raise RuntimeError("PINECONE_API_KEY is missing")

    desired_dimension = get_embedding_dimension()
    pc = Pinecone(api_key=settings.pinecone_api_key)
    names = [index["name"] for index in pc.list_indexes()]

    if settings.pinecone_index_name in names:
        index_info = pc.describe_index(settings.pinecone_index_name)
        current_dimension = getattr(index_info, "dimension", None)
        if current_dimension is None and isinstance(index_info, dict):
            current_dimension = index_info.get("dimension")

        if current_dimension is not None and current_dimension != desired_dimension:
            raise RuntimeError(
                f"Pinecone index '{settings.pinecone_index_name}' has dimension "
                f"{current_dimension}; Jina model '{settings.jina_embedding_model}' "
                f"needs {desired_dimension}. Set PINECONE_INDEX_NAME to a new index "
                "name to preserve the existing index."
            )

    if settings.pinecone_index_name not in [
        index["name"] for index in pc.list_indexes()
    ]:
        pc.create_index(
            name=settings.pinecone_index_name,
            dimension=desired_dimension,
            metric="cosine",
            spec=ServerlessSpec(cloud="aws", region="us-east-1"),
        )
        while settings.pinecone_index_name not in [
            index["name"] for index in pc.list_indexes()
        ]:
            time.sleep(1)

    return pc.Index(settings.pinecone_index_name)


def get_vectorstore():
    global _vectorstore
    if _vectorstore is None:
        index = ensure_index()
        _vectorstore = PineconeVectorStore(
            index=index,
            embedding=get_embeddings(),
            namespace=settings.pinecone_namespace,
        )
    return _vectorstore


def get_retriever():
    return get_vectorstore().as_retriever(search_kwargs={"k": settings.top_k})


def add_documents(chunks):
    store = get_vectorstore()
    return store.add_documents(chunks)
