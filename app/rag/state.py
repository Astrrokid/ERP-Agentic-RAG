from typing import List, Literal
from typing_extensions import TypedDict
from pydantic import BaseModel, Field
from langchain_core.documents import Document

class EvidenceGrade(BaseModel):
    grade: Literal["good", "weak"] = Field(
        description="Good only when uploaded document passages directly support the answer"
    )

class AgentState(TypedDict):
    question: str
    current_query: str
    kb_docs: List[Document]
    kb_grade: str
    answer: str
    source_used: str
    retry_count: int
    trace: List[str]
    citations: List[dict]
