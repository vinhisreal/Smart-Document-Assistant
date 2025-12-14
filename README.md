# 🤖 Smart Document Retrieval Assistant (RAG System)

> **Role:** Product Owner & Solution Architect
> **Solution Type:** Business Process Automation / Knowledge Management
> **Tech Stack:** Python, LangChain, Gemini API, FAISS, ReactJS

## 1. Business Context & Problem Statement
**The Challenge:**
Employees in the HR and Legal departments spend approximately **2-3 hours daily** manually searching for information within internal regulations, contracts, and policy documents (PDFs). This manual process leads to:
* High operational costs.
* Slow response times to internal queries.
* Risk of human error in information extraction.

**The Solution:**
I designed and prototyped an **AI-powered Knowledge Assistant** using **RAG (Retrieval-Augmented Generation)** technology. This system allows staff to query internal documents using natural Vietnamese language and receive instant, cited answers.

---

## 2. System Analysis & Design 

### A. Data Processing Pipeline (The "Engine")
*How the system transforms raw PDF files into a searchable knowledge base.*

![Data Flow Diagram](https://res.cloudinary.com/vinhisreal/image/upload/v1765728644/project1-Trang-1.drawio_rz0yj9.png)

### B. Solution Architecture (System Flow)
*The interaction flow between the End-User, the Application, and the AI Core.*

![Sequence Diagram](https://res.cloudinary.com/vinhisreal/image/upload/v1765728652/project1-Trang-2.drawio_mfivyr.png)

---

## 3. Product Features & Validation

### Key Features Designed:
1.  **Natural Language Query:** Users ask questions like *"Quy định về nghỉ phép năm 2025 như thế nào?"* instead of searching for keywords.
2.  **Source Citation:** Every AI-generated answer includes a direct reference to the source file (e.g., `[Source: Employee_Handbook_v2.pdf, Page 15]`) to ensure **transparency and trust**.
3.  **Admin Dashboard:** An interface for Operation Managers to upload/remove documents without coding.

### Impact Estimation:
* **Reduced Search Time:** From ~15 minutes/query to **< 5 seconds**.
* **Accessibility:** Enabled non-technical staff to access complex legal data easily.

---

## 4. Technical Specifications (For Dev Team)
*This section outlines the technical requirements handed over to the development team.*

* **LLM Engine:** Google Gemini 2.5 Flash (Optimized for speed and cost).
* **Vector Database:** FAISS (Facebook AI Similarity Search) for local indexing.
* **Backend API:** FastAPI (Python) with async support.
* **Frontend:** ReactJS for a responsive user interface.

## 5. Setup & Usage
(Giữ lại phần hướng dẫn chạy code đơn giản của bạn ở đây để chứng minh project chạy được)