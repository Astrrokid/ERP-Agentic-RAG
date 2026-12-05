# Marasoft Pay ERP Help Desk

A document-grounded help desk for Marasoft Pay ERP. Users ask questions through a branded web page; the app searches uploaded documents and uses Groq to check and explain relevant passages. If the documents do not support an answer, it says so instead of answering from general knowledge or searching the public web.

## How it works

```text
Question
   ↓
Jina embeddings → Pinecone document search
   ↓
Groq checks whether the retrieved passages support the question
   ├─ Supported → Groq writes an answer from those passages
   └─ Not supported → The app says the uploaded documents do not contain enough information
```

The search may retry once with a clearer version of the question. The retry still searches the same Pinecone document collection. Greetings and unrelated questions are not answered as general chat.

## Technology

| Part | Technology |
|---|---|
| Web interface | FastAPI templates, HTML, CSS, JavaScript |
| API | FastAPI |
| Workflow | LangGraph |
| Language model | Groq (`openai/gpt-oss-20b` by default) |
| Embeddings | Jina API (`jina-embeddings-v3`, 1,024 dimensions) |
| Vector database | Pinecone |
| Query audit | SQLite |

## Project layout

```text
app/
  api/routes.py          Chat, health, and document upload endpoints
  core/config.py         Environment-based settings
  rag/state.py           LangGraph state and evidence grade
  rag/vectorstore.py     Jina embeddings and Pinecone access
  rag/workflow.py        Document retrieval, evidence check, and answer flow
  services/ingestion.py  PDF, TXT, Markdown, and DOCX loading and chunking
  services/audit.py      SQLite query audit
  main.py                FastAPI app and web page
data/sample_kb/          Example documents for initial ingestion
static/                  Brand images, CSS, fonts, and browser JavaScript
templates/index.html     Marasoft Pay ERP Help Desk page
uploads/                 Documents uploaded through the help desk
ingest_sample_kb.py      Indexes files from data/sample_kb/
run.py                   Local development server entry point
```

## Requirements

- Python 3.14 or newer
- A [Groq API key](https://console.groq.com/keys)
- A Jina API key
- A Pinecone API key and Pinecone account
- [uv](https://docs.astral.sh/uv/) for dependency and environment management

## Setup on Windows PowerShell

From the project folder, install the dependencies:

```powershell
uv sync
```

Create a `.env` file in the project root. Set the required API keys and, if desired, override the defaults:

```env
GROQ_API_KEY=your_groq_api_key
JINA_API_KEY=your_jina_api_key
PINECONE_API_KEY=your_pinecone_api_key

# Optional settings; these are the current defaults
GROQ_MODEL=openai/gpt-oss-20b
JINA_EMBEDDING_MODEL=jina-embeddings-v3
PINECONE_INDEX_NAME=fde-it-support-rag-jina-v3
PINECONE_NAMESPACE=Agentic_RAG
ADMIN_API_KEY=replace-this-with-a-long-random-secret
```

The app creates the Pinecone index when needed. The configured Jina model produces 1,024-dimensional vectors. If switching from a different embedding model or dimension, use a new Pinecone index and ingest the documents again.

### Add documents

For initial sample ingestion, place supported files (`.pdf`, `.txt`, `.md`, or `.docx`) in `data/sample_kb/`, then run:

```powershell
uv run ingest_sample_kb.py
```

The included sample files are generic IT support examples, not Marasoft Pay ERP manuals. Ingest the current Marasoft Pay documentation before expecting the help desk to answer ERP questions. You can add documents from the website with **Upload a guide** or use the protected `/api/ingest` endpoint.

Files added through the website are saved in `uploads/` and indexed in the configured Pinecone namespace.

### Start the app

```powershell
uv run run.py
```

Open the help desk at <http://127.0.0.1:8000>. The interactive API documentation is at <http://127.0.0.1:8000/docs>.

## API endpoints

### `GET /api/health`

Returns the service status.

### `POST /api/chat`

Request:

```json
{
  "question": "How do I record a split payment for a reservation?"
}
```

The response includes the answer, source label, workflow trace, and document citations. The source is `private_kb` when document passages support the answer, or `insufficient_evidence` when they do not.

### `POST /api/ingest`

Uploads and indexes one PDF, TXT, Markdown, or DOCX file. Send the admin secret in the `X-Admin-Key` header. The secret is configured with `ADMIN_API_KEY`.

## Configuration reference

| Variable | Required | Default / purpose |
|---|---:|---|
| `GROQ_API_KEY` | Yes | Groq access for evidence checks, query rewriting, and answers |
| `JINA_API_KEY` | Yes | Jina embeddings API access |
| `PINECONE_API_KEY` | Yes | Pinecone vector database access |
| `GROQ_MODEL` | No | `openai/gpt-oss-20b` |
| `JINA_EMBEDDING_MODEL` | No | `jina-embeddings-v3` |
| `PINECONE_INDEX_NAME` | No | `fde-it-support-rag-jina-v3` |
| `PINECONE_NAMESPACE` | No | `Agentic_RAG` |
| `ADMIN_API_KEY` | No | `change-me`; replace this before exposing the upload endpoint |
| `TOP_K` | No | Number of document passages to retrieve; default `4` |
| `MAX_RETRIES` | No | Document-search retries; default `1` |
| `APP_ENV` | No | Environment label; default `development` |
| `UPLOAD_DIR` | No | Upload storage directory; defaults to the project `uploads/` folder |
| `SAMPLE_KB_DIR` | No | Sample ingestion directory; defaults to `data/sample_kb/` |
| `AUDIT_DB_PATH` | No | SQLite audit database; defaults to `data/audit.db` |

## Notes

- Keep `.env` out of source control and do not share API keys.
- The upload endpoint uses a shared admin key. Use a strong secret and protect the service appropriately before making it reachable outside your development machine.
- Answers depend on the contents and quality of the indexed documents. Check that the right documents are loaded into the configured Pinecone index and namespace.
- The GT Walsheim font files are loaded from `static/css/gt-walsheim-pro/` through `static/css/stylesheet_font.css`.
