from functools import lru_cache

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.models.rag import (
    ChatRequest,
    ChatResponse,
    DeleteResponse,
    IngestResponse,
    ListFilesResponse,
    SummarizeResponse,
)

ALLOWED_EXTENSIONS = (".pdf", ".txt", ".md")
from src.services.rag_service import RAGService

router = APIRouter()


@lru_cache
def get_rag_service() -> RAGService:
    return RAGService()

@router.post("/ingest", response_model=IngestResponse)
async def ingest_pdf(
    file: UploadFile = File(...),
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    filename = (file.filename or "").lower()
    if not filename.endswith(ALLOWED_EXTENSIONS) and file.content_type != "application/pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Chỉ hỗ trợ định dạng file .pdf, .txt hoặc .md.",
        )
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
    query = request.query.strip()
    if not query:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Câu hỏi không được để trống.",
        )
    result = await service.chat(
        query, db, history=request.history, selected_files=request.selected_files
    )
    return ChatResponse(
        answer=result["answer"],
        sources=result["sources"],
        citations=result.get("citations", []),
        topic=result.get("topic"),
        topic_changed=result.get("topic_changed"),
    )


@router.post("/chat/stream")
async def chat_document_stream(
    request: ChatRequest,
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    query = request.query.strip()
    if not query:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Câu hỏi không được để trống.",
        )
    return StreamingResponse(
        service.chat_stream(
            query, db, history=request.history, selected_files=request.selected_files
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/summarize/{doc_id}", response_model=SummarizeResponse)
async def summarize_document(
    doc_id: str,
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    result = await service.summarize_file(doc_id, db)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Không tìm thấy tài liệu {doc_id}.",
        )
    return SummarizeResponse(**result)


@router.delete("/files/{doc_id}", response_model=DeleteResponse)
async def delete_document(
    doc_id: str,
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db),
):
    message = await service.delete_file(doc_id, db)
    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Không tìm thấy tài liệu {doc_id}.",
        )
    return DeleteResponse(message=message)


@router.delete("/reset", response_model=DeleteResponse)
async def reset_system(
    service: RAGService = Depends(get_rag_service),
    db: AsyncSession = Depends(get_db)
):
    message = await service.reset_database(db)
    return DeleteResponse(message=message)