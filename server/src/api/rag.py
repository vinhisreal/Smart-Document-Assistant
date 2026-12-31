from functools import lru_cache

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.models.rag import (
    ChatRequest,
    ChatResponse,
    DeleteResponse,
    IngestResponse,
    ListFilesResponse,
)
from src.services.rag_service import RAGService

router = APIRouter()


@lru_cache
def get_rag_service() -> RAGService:
    return RAGService()

@router.post("/ingest", response_model=IngestResponse)
async def ingest_pdf(
    file: UploadFile = File(...),
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db) 
):
    return await service.ingest_file(file, db)

@router.get("/files", response_model=ListFilesResponse)
async def get_all_documents(
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db) 
):
    docs = await service.list_files(db)
    return ListFilesResponse(
        documents=docs, 
        count=len(docs)
    )

@router.post("/chat", response_model=ChatResponse)
async def chat_document(
    request: ChatRequest,
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    result = await service.chat(request.query, db)
    return ChatResponse(
        answer=result["answer"],
        sources=result["sources"],
        topic=result.get("topic"),
        topic_changed=result.get("topic_changed"),
    )


@router.delete("/files/{doc_id}", response_model=DeleteResponse)
async def delete_document(
    doc_id: str,
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    message = await service.delete_file(doc_id, db)
    return DeleteResponse(message=message)


@router.delete("/reset", response_model=DeleteResponse)
async def reset_system(
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db)
):
    message = await service.reset_database(db)
    return DeleteResponse(message=message)