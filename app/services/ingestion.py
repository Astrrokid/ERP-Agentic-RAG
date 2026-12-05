from pathlib import Path
from typing import Iterable
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from docx import Document as DocxDocument


SUPPORTED = {".pdf", ".txt", ".docx", ".md"}


def _sanitize_unicode(value):
    """Replace malformed surrogate code points before text reaches an API."""
    if isinstance(value, str):
        cleaned = []
        index = 0
        while index < len(value):
            codepoint = ord(value[index])
            if 0xD800 <= codepoint <= 0xDBFF:
                if index + 1 < len(value):
                    low = ord(value[index + 1])
                    if 0xDC00 <= low <= 0xDFFF:
                        scalar = 0x10000 + ((codepoint - 0xD800) << 10) + low - 0xDC00
                        cleaned.append(chr(scalar))
                        index += 2
                        continue
                cleaned.append("\uFFFD")
            elif 0xDC00 <= codepoint <= 0xDFFF:
                cleaned.append("\uFFFD")
            else:
                cleaned.append(value[index])
            index += 1
        return "".join(cleaned)
    if isinstance(value, dict):
        return {key: _sanitize_unicode(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_sanitize_unicode(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_sanitize_unicode(item) for item in value)
    return value


def load_file(path: Path) -> list[Document]:
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        loader = PyPDFLoader(str(path))
        return loader.load()
    if suffix in {".txt", ".md"}:
        loader = TextLoader(str(path), encoding="utf-8")
        return loader.load()
    if suffix == ".docx":
        doc = DocxDocument(str(path))
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        return [Document(page_content=text, metadata={"source": str(path)})]

    raise ValueError(f"Unsupported file type: {suffix}")

def chunk_documents(docs: Iterable[Document]) -> list[Document]:
    splitter = RecursiveCharacterTextSplitter(chunk_size=900, chunk_overlap=120, add_start_index=True)
    clean_docs = [
        Document(
            page_content=_sanitize_unicode(doc.page_content),
            metadata=_sanitize_unicode(doc.metadata),
            id=doc.id,
        )
        for doc in docs
    ]
    return splitter.split_documents(clean_docs)

