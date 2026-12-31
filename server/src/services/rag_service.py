import ast
import json
import os
import shutil
import uuid
from typing import AsyncGenerator

from fastapi import UploadFile
from langchain_classic.chains.combine_documents import create_stuff_documents_chain
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain_community.vectorstores import FAISS
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.models.document import Document
FAISS_INDEX_PATH = "faiss_index"

class RAGService:
    def __init__(self):
        os.environ["GOOGLE_API_KEY"] = settings.GOOGLE_API_KEY

        self.llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0)
        self.embeddings = HuggingFaceEmbeddings(model_name="bkai-foundation-models/vietnamese-bi-encoder")

        if os.path.exists(FAISS_INDEX_PATH):
            self.vector_db = FAISS.load_local(
                FAISS_INDEX_PATH, 
                self.embeddings, 
                allow_dangerous_deserialization=True
            )
        else:
            self.vector_db = FAISS.from_texts(["init"], self.embeddings)
            self.vector_db.delete([self.vector_db.index_to_docstore_id[0]])

        self.last_topic = None

        prompt = ChatPromptTemplate.from_template("""
            Bạn là trợ lý AI chuyên nghiệp. Hãy trả lời câu hỏi dựa trên ngữ cảnh tài liệu và lịch sử hội thoại sau.
            Nếu thông tin không có trong ngữ cảnh, hãy nói rõ là không tìm thấy trong tài liệu.

            <chat_history>
            {chat_history}
            </chat_history>

            <context>
            {context}
            </context>

            Câu hỏi: {input}
        """)
        self.document_chain = create_stuff_documents_chain(self.llm, prompt)

    async def ingest_file(self, file: UploadFile, db: AsyncSession):
        doc_id = str(uuid.uuid4())
        safe_filename = os.path.basename(file.filename or "document.pdf")
        temp_path = f"temp_{doc_id}_{safe_filename}"

        with open(temp_path, "wb") as f:
            shutil.copyfileobj(file.file, f)

        try:
            ext = os.path.splitext(safe_filename)[1].lower()
            if ext == ".pdf":
                loader = PyPDFLoader(temp_path)
            else:
                loader = TextLoader(temp_path, encoding="utf-8", autodetect_encoding=True)
            docs = loader.load()
            splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
            splits = splitter.split_documents(docs)

            for s in splits:
                s.metadata["source"] = doc_id
                s.metadata["original_name"] = safe_filename

            if splits:
                self.vector_db.add_documents(splits)
                self.vector_db.save_local(FAISS_INDEX_PATH)

            new_doc = Document(id=doc_id, filename=safe_filename)
            db.add(new_doc)
            await db.commit()

            return {
                "id": doc_id,
                "filename": safe_filename,
                "chunks_count": len(splits),
                "message": "OK",
            }
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)

    async def list_files(self, db: AsyncSession):
        result = await db.execute(select(Document))
        docs = result.scalars().all()
        return [{"id": d.id, "filename": d.filename} for d in docs]

    async def delete_file(self, doc_id: str, db: AsyncSession):
        query = delete(Document).where(Document.id == doc_id)
        res = await db.execute(query)
        await db.commit()
        
        if res.rowcount == 0:
            return None

        docstore = self.vector_db.docstore._dict
        ids_to_delete = [k for k, v in docstore.items() if v.metadata.get("source") == doc_id]
        
        if ids_to_delete:
            self.vector_db.delete(ids_to_delete)
            self.vector_db.save_local(FAISS_INDEX_PATH)

        return f"Deleted document {doc_id}"

    @staticmethod
    def _format_history(history: list | None, limit: int = 8) -> str:
        """Format recent conversation turns into readable text for prompt context."""
        if not history:
            return "Không có lịch sử trước đó."

        lines = []
        for msg in history[-limit:]:
            role = getattr(msg, "role", None) or msg.get("role", "user")
            text = getattr(msg, "text", None) or msg.get("text", "")
            label = "Người dùng" if role == "user" else "Trợ lý"
            if text.strip():
                lines.append(f"{label}: {text.strip()}")
        return "\n".join(lines) if lines else "Không có lịch sử trước đó."

    async def _contextualize_query(self, query: str, history_text: str) -> str:
        """Rewrite follow-up questions into standalone queries using recent history."""
        if history_text == "Không có lịch sử trước đó.":
            return query

        res = await self.llm.ainvoke(f"""
            Dựa trên lịch sử hội thoại dưới đây, hãy viết lại câu hỏi mới nhất thành một câu hỏi độc lập, rõ nghĩa bằng tiếng Việt (giữ nguyên ý định, không trả lời câu hỏi). Nếu câu hỏi đã rõ nghĩa, giữ nguyên.

            Lịch sử:
            {history_text}

            Câu hỏi mới nhất: "{query}"
            Chỉ trả về câu hỏi đã viết lại:
        """)
        rewritten = res.content.strip().strip('"')
        return rewritten or query

    @staticmethod
    def _extract_citations(docs: list) -> tuple[list[str], list[dict]]:
        """Extract unique source filenames and page-level snippet citations."""
        sources: list[str] = []
        seen_sources: set[str] = set()
        citations: list[dict] = []
        seen_citations: set[tuple[str, int | None]] = set()

        for doc in docs:
            filename = doc.metadata.get("original_name")
            if not filename:
                continue

            if filename not in seen_sources:
                seen_sources.add(filename)
                sources.append(filename)

            raw_page = doc.metadata.get("page")
            page = raw_page + 1 if isinstance(raw_page, int) else None
            key = (filename, page)
            if key not in seen_citations:
                seen_citations.add(key)
                snippet = " ".join(doc.page_content.split())
                if len(snippet) > 240:
                    snippet = f"{snippet[:240]}..."
                citations.append({
                    "filename": filename,
                    "page": page,
                    "snippet": snippet,
                })

        return sources, citations

    async def _prepare_retrieval(
        self,
        query: str,
        history: list | None,
        db: AsyncSession,
        selected_files: list[str] | None = None,
    ) -> dict:
        """Run topic classification, query rewriting, file routing, and FAISS retrieval."""
        history_text = self._format_history(history)
        standalone_query = await self._contextualize_query(query, history_text)

        topic_res = await self.llm.ainvoke(f"""
            Classify topic (1 word only): "{standalone_query}"
        """)
        topic = topic_res.content.strip().lower()
        changed = topic != self.last_topic
        self.last_topic = topic

        db_files = await self.list_files(db)
        all_filenames = [f["filename"] for f in db_files]
        if not all_filenames:
            return {"empty": True}

        scoped_files = [f for f in (selected_files or []) if f in all_filenames]
        if scoped_files:
            relevant_files = scoped_files
        else:
            router_res = await self.llm.ainvoke(f"""
                Question: "{standalone_query}"
                Files: {all_filenames}
                Return python list of relevant filenames.
            """)

            try:
                relevant_files = ast.literal_eval(router_res.content.strip())
                if not isinstance(relevant_files, list) or not relevant_files:
                    relevant_files = all_filenames
            except (ValueError, SyntaxError):
                relevant_files = all_filenames

        retriever = self.vector_db.as_retriever(
            search_kwargs={
                "k": 5,
                "fetch_k": 50,
                "filter": lambda metadata: metadata.get("original_name") in relevant_files,
            }
        )
        docs = retriever.invoke(standalone_query)
        sources, citations = self._extract_citations(docs)

        return {
            "empty": False,
            "docs": docs,
            "sources": sources,
            "citations": citations,
            "topic": topic,
            "topic_changed": changed,
            "history_text": history_text,
            "standalone_query": standalone_query,
        }

    async def chat(
        self,
        query: str,
        db: AsyncSession,
        history: list | None = None,
        selected_files: list[str] | None = None,
    ):
        prepared = await self._prepare_retrieval(query, history, db, selected_files)
        if prepared["empty"]:
            return {"answer": "Chưa có tài liệu nào.", "sources": [], "citations": []}

        answer = await self.document_chain.ainvoke({
            "input": query,
            "context": prepared["docs"],
            "chat_history": prepared["history_text"],
        })

        return {
            "answer": answer,
            "sources": prepared["sources"],
            "citations": prepared["citations"],
            "topic": prepared["topic"],
            "topic_changed": prepared["topic_changed"],
        }

    async def chat_stream(
        self,
        query: str,
        db: AsyncSession,
        history: list | None = None,
        selected_files: list[str] | None = None,
    ) -> AsyncGenerator[str, None]:
        """Stream answer tokens and source citations as Server-Sent Events."""
        prepared = await self._prepare_retrieval(query, history, db, selected_files)
        if prepared["empty"]:
            yield f"data: {json.dumps({'type': 'token', 'content': 'Chưa có tài liệu nào.'}, ensure_ascii=False)}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            return

        yield f"data: {json.dumps({'type': 'sources', 'sources': prepared['sources'], 'citations': prepared['citations']}, ensure_ascii=False)}\n\n"

        async for chunk in self.document_chain.astream({
            "input": query,
            "context": prepared["docs"],
            "chat_history": prepared["history_text"],
        }):
            if chunk:
                yield f"data: {json.dumps({'type': 'token', 'content': chunk}, ensure_ascii=False)}\n\n"

        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    async def summarize_file(self, doc_id: str, db: AsyncSession) -> dict | None:
        """Summarize a specific document by collecting its chunks from FAISS."""
        result = await db.execute(select(Document).where(Document.id == doc_id))
        doc = result.scalar_one_or_none()
        if not doc:
            return None

        docstore = self.vector_db.docstore._dict
        chunks = [
            v.page_content
            for v in docstore.values()
            if v.metadata.get("source") == doc_id
        ]
        if not chunks:
            return {
                "id": doc.id,
                "filename": doc.filename,
                "summary": "Tài liệu này chưa có nội dung văn bản để tóm tắt.",
            }

        combined_text = "\n\n".join(chunks[:12])
        res = await self.llm.ainvoke(f"""
            Hãy tóm tắt ngắn gọn, rõ ràng bằng tiếng Việt các ý chính và điểm quan trọng của tài liệu "{doc.filename}" dưới đây (trình bày dạng gạch đầu dòng):

            {combined_text}
        """)
        return {
            "id": doc.id,
            "filename": doc.filename,
            "summary": res.content.strip(),
        }

    async def reset_database(self, db: AsyncSession):
        """Xóa sạch sành sanh SQL và Vector DB"""
        
        await db.execute(delete(Document)) 
        await db.commit()

        self.vector_db = FAISS.from_texts(["init"], self.embeddings)
        self.vector_db.delete([self.vector_db.index_to_docstore_id[0]])
        self.vector_db.save_local(FAISS_INDEX_PATH)

        return "System reset successfully!"