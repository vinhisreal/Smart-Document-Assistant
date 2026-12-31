from typing import List, Literal

from pydantic import BaseModel


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    text: str


class SourceCitation(BaseModel):
    filename: str
    page: int | None = None
    snippet: str


class ChatRequest(BaseModel):
    query: str
    history: List[ChatMessage] = []
    selected_files: List[str] = []


class ChatResponse(BaseModel):
    answer: str
    sources: List[str] = []
    citations: List[SourceCitation] = []
    topic: str | None = None
    topic_changed: bool | None = None

class DocumentInfo(BaseModel):
    id: str
    filename: str

class ListFilesResponse(BaseModel):
    documents: List[DocumentInfo] 
    count: int

class IngestResponse(BaseModel):
    id: str       
    filename: str
    message: str
    chunks_count: int

class DeleteResponse(BaseModel):
    message: str


class SummarizeResponse(BaseModel):
    id: str
    filename: str
    summary: str