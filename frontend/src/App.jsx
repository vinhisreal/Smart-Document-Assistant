import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import axios from "axios";
import {
  Send,
  Menu,
  Plus,
  User,
  Sparkles,
  StopCircle,
  Trash2,
  FileText,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSearch,
  X,
} from "lucide-react";
import UploadBox from "./components/UploadBox";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1/rag";
const STORAGE_KEY = "docubot_messages_v1";
const SUGGESTED_PROMPTS = [
  "Tóm tắt các nội dung chính trong tài liệu.",
  "Liệt kê những quy định hoặc điều khoản quan trọng nhất.",
  "Có mốc thời gian, hạn chót hoặc con số nào cần lưu ý không?",
];
const INITIAL_MESSAGE = {
  role: "assistant",
  text: "Xin chào! Tôi là AI trợ lý tài liệu. Bạn cần giúp gì hôm nay?",
};

const loadSavedMessages = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (err) {
    console.error("Lỗi đọc lịch sử chat:", err);
  }
  return [INITIAL_MESSAGE];
};

export default function App() {
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState(loadSavedMessages);
  const [isLoading, setLoading] = useState(false);
  const [isSidebarOpen, setSidebarOpen] = useState(true);
  const [files, setFiles] = useState([]);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [expandedCitation, setExpandedCitation] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [summarizingId, setSummarizingId] = useState(null);
  const messagesEndRef = useRef(null);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch (err) {
      console.error("Lỗi lưu lịch sử chat:", err);
    }
  }, [messages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const fetchFiles = useCallback(async () => {
    try {
      const res = await axios.get(`${API_BASE}/files`);
      setFiles(res.data.documents || []);
    } catch (err) {
      console.error("Lỗi load file:", err);
    }
  }, []); 
  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]); 

  const handleDelete = async (docId, filename) => {
    if (!window.confirm(`Xóa file "${filename}"? AI sẽ quên kiến thức này.`))
      return;

    try {
      await axios.delete(`${API_BASE}/files/${docId}`);
      setSelectedFiles((prev) => prev.filter((name) => name !== filename));
      fetchFiles();
    } catch (err) {
      console.error("Lỗi xóa file:", err);
      alert("Xóa thất bại!");
    }
  };

  const toggleFileScope = (filename) => {
    setSelectedFiles((prev) =>
      prev.includes(filename)
        ? prev.filter((f) => f !== filename)
        : [...prev, filename]
    );
  };

  const handleSummarize = async (doc) => {
    if (isLoading || summarizingId) return;
    setSummarizingId(doc.id);
    setMessages((prev) => [
      ...prev,
      { role: "user", text: `Tóm tắt tài liệu: ${doc.filename}` },
    ]);

    try {
      const res = await axios.post(`${API_BASE}/summarize/${doc.id}`);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.data.summary,
          sources: [doc.filename],
        },
      ]);
    } catch (err) {
      console.error("Lỗi tóm tắt:", err);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `⚠️ Không thể tóm tắt tài liệu "${doc.filename}".`,
        },
      ]);
    } finally {
      setSummarizingId(null);
    }
  };

  const handleExportMarkdown = () => {
    const lines = [
      "# Lịch sử hỏi đáp - Smart Document Assistant",
      "",
      ...messages.map((m) => {
        const speaker = m.role === "user" ? "## Người dùng" : "## Trợ lý AI";
        const sourcesText =
          m.citations && m.citations.length > 0
            ? `\n\n**Nguồn tham khảo:**\n${m.citations
                .map(
                  (c) =>
                    `- ${c.filename}${c.page ? ` (Trang ${c.page})` : ""}`
                )
                .join("\n")}`
            : m.sources && m.sources.length > 0
            ? `\n\n**Nguồn tham khảo:** ${m.sources.join(", ")}`
            : "";
        return `${speaker}\n\n${m.text}${sourcesText}\n\n---`;
      }),
    ];

    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    link.href = url;
    link.download = `docubot-chat-${dateTag}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2000);
    } catch (err) {
      console.error("Lỗi copy:", err);
    }
  };

  const stopGenerating = () => {
    abortControllerRef.current?.abort();
  };

  const sendMessage = async (overrideQuery) => {
    const trimmedQuery = (
      typeof overrideQuery === "string" ? overrideQuery : query
    ).trim();
    if (!trimmedQuery || isLoading) return;

    const historyPayload = messages
      .slice(1)
      .filter((m) => m.text && !m.text.startsWith("⚠️"))
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMessage = { role: "user", text: trimmedQuery };
    setMessages((prev) => [
      ...prev,
      userMessage,
      { role: "assistant", text: "", sources: [], citations: [] },
    ]);
    if (typeof overrideQuery !== "string") {
      setQuery("");
    }
    setLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(`${API_BASE}/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmedQuery,
          history: historyPayload,
          selected_files: selectedFiles,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const event of events) {
          const line = event
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const payload = JSON.parse(line.slice(6));
          if (payload.type === "sources") {
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              updated[updated.length - 1] = {
                ...last,
                sources: payload.sources || [],
                citations: payload.citations || [],
              };
              return updated;
            });
          } else if (payload.type === "token") {
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              updated[updated.length - 1] = {
                ...last,
                text: `${last.text}${payload.content}`,
              };
              return updated;
            });
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (!last.text) {
            updated[updated.length - 1] = {
              ...last,
              text: "Đã dừng tạo câu trả lời.",
            };
          }
          return updated;
        });
      } else {
        console.error("Lỗi gửi tin nhắn:", err);
        setMessages((prev) => {
          const updated = [...prev];
          updated[updated.length - 1] = {
            role: "assistant",
            text: "⚠️ Xin lỗi, có lỗi xảy ra khi kết nối server.",
          };
          return updated;
        });
      }
    } finally {
      abortControllerRef.current = null;
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };
  const handleNewChat = async () => {
    if (
      !window.confirm(
        "Bắt đầu cuộc trò chuyện mới? \nCẢNH BÁO: Tất cả file và lịch sử chat sẽ bị xóa sạch."
      )
    )
      return;

    setLoading(true);
    try {
      await axios.delete(`${API_BASE}/reset`);

      const resetMessages = [
        {
          role: "assistant",
          text: "Xin chào! Hệ thống đã được làm mới. Hãy upload tài liệu để bắt đầu.",
        },
      ];
      localStorage.removeItem(STORAGE_KEY);
      setMessages(resetMessages);
      setExpandedCitation(null);
      setSelectedFiles([]);
      setQuery("");
      fetchFiles();
    } catch (err) {
      console.error("Lỗi reset:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-[#131314] text-gray-200 font-sans overflow-hidden">
      {/* --- SIDEBAR --- */}
      <div
        className={`${
          isSidebarOpen ? "w-72" : "w-0"
        } bg-[#1E1F20] transition-all duration-300 flex flex-col border-r border-gray-800 overflow-hidden`}
      >
        <div className="p-4 flex flex-col h-full">
          <div
            onClick={handleNewChat}
            className="flex items-center gap-3 bg-[#282A2C] hover:bg-[#37393B] p-3 rounded-full cursor-pointer transition-colors mb-6 text-sm font-medium text-gray-300 select-none"
          >
            <Plus size={18} />
            <span>Cuộc trò chuyện mới</span>
          </div>

          <div className="mb-4">
            <p className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider pl-2">
              Tài liệu
            </p>
            <UploadBox
              onUploadSuccess={fetchFiles}
              onError={(msg) =>
                setMessages((prev) => [
                  ...prev,
                  { role: "assistant", text: `⚠️ ${msg}` },
                ])
              }
            />
          </div>

          {/* Danh sách file */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-1">
            {files.length === 0 && (
              <p className="text-xs text-gray-600 text-center mt-4">
                Chưa có tài liệu
              </p>
            )}

            {files.map((doc) => {
              const isSelected = selectedFiles.includes(doc.filename);
              return (
                <div
                  key={doc.id}
                  onClick={() => toggleFileScope(doc.filename)}
                  className={`group flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-blue-500/15 border border-blue-500/40"
                      : "hover:bg-[#282A2C] border border-transparent"
                  }`}
                  title={`${doc.filename} (Nhấn để lọc phạm vi hỏi đáp)`}
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FileText
                      size={14}
                      className={`flex-shrink-0 ${
                        isSelected ? "text-blue-400" : "text-gray-500"
                      }`}
                    />
                    <span
                      className={`text-xs truncate max-w-[130px] ${
                        isSelected ? "text-blue-300 font-medium" : "text-gray-300"
                      }`}
                    >
                      {doc.filename}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSummarize(doc);
                      }}
                      disabled={isLoading || summarizingId === doc.id}
                      className="text-gray-500 hover:text-blue-400 opacity-0 group-hover:opacity-100 transition p-1 hover:bg-[#37393B] rounded"
                      title="Tóm tắt tài liệu"
                    >
                      <FileSearch size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(doc.id, doc.filename);
                      }}
                      className="text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition p-1 hover:bg-[#37393B] rounded"
                      title="Xóa tài liệu"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-auto pt-4 text-[10px] text-gray-600 text-center border-t border-gray-800">
            Powered by Vinhisreal
          </div>
        </div>
      </div>

      {/* --- MAIN CHAT AREA --- */}
      <div className="flex-1 flex flex-col relative bg-[#131314]">
        {/* Header Mobile */}
        <div className="p-4 flex items-center justify-between absolute top-0 left-0 right-0 z-10 bg-[#131314]/80 backdrop-blur-sm">
          <button
            onClick={() => setSidebarOpen(!isSidebarOpen)}
            className="p-2 hover:bg-[#282A2C] rounded-full transition-colors text-gray-400"
          >
            <Menu size={20} />
          </button>
          <span className="font-semibold text-gray-300 opacity-0 md:opacity-100 transition-opacity text-sm">
            Document ChatBot
          </span>
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={messages.length <= 1}
            className="p-2 hover:bg-[#282A2C] rounded-full transition-colors text-gray-400 disabled:opacity-40 disabled:cursor-not-allowed"
            title="Xuất hội thoại ra Markdown (.md)"
          >
            <Download size={18} />
          </button>
        </div>

        {/* Khu vực hiển thị tin nhắn */}
        <div className="mt-0 flex-1 overflow-y-auto p-4 pt-16 pb-32 scrollbar-thin scrollbar-thumb-gray-800 scrollbar-track-transparent">
          <div className="max-w-3xl mx-auto space-y-8">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300 ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {/* Avatar AI */}
                {msg.role === "assistant" && (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-red-500 flex items-center justify-center flex-shrink-0 mt-1">
                    <Sparkles size={16} className="text-white" />
                  </div>
                )}

                {/* Nội dung tin nhắn */}
                <div
                  className={`max-w-[85%] ${
                    msg.role === "user"
                      ? "bg-[#282A2C] rounded-2xl rounded-tr-sm px-5 py-3 text-gray-100"
                      : "px-2 py-1 text-gray-100"
                  }`}
                >
                  <div className="prose prose-invert prose-p:leading-relaxed prose-pre:bg-[#1E1F20] prose-pre:rounded-lg max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {msg.text || (isLoading && idx === messages.length - 1 ? "..." : "")}
                    </ReactMarkdown>
                  </div>

                  {/* NÚT COPY */}
                  {msg.role === "assistant" && msg.text && idx > 0 && (
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        onClick={() => handleCopy(msg.text, idx)}
                        className="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-200 transition-colors py-1 px-2 rounded hover:bg-[#1E1F20]"
                        title="Sao chép câu trả lời"
                      >
                        {copiedIdx === idx ? (
                          <>
                            <Check size={12} className="text-green-400" />
                            <span className="text-green-400">Đã sao chép</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* NGUỒN THAM KHẢO & TRÍCH DẪN CHI TIẾT */}
                  {msg.role === "assistant" &&
                    ((msg.citations && msg.citations.length > 0) ||
                      (msg.sources && msg.sources.length > 0)) && (
                      <div className="mt-3 pt-3 border-t border-gray-800/50">
                        <p className="text-[10px] text-gray-500 font-bold mb-2 uppercase tracking-wider flex items-center gap-1">
                          <Sparkles size={10} /> Nguồn tham khảo:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.citations && msg.citations.length > 0
                            ? msg.citations.map((cit, i) => {
                                const citKey = `${idx}-${i}`;
                                const isOpen = expandedCitation === citKey;
                                return (
                                  <button
                                    key={i}
                                    type="button"
                                    onClick={() =>
                                      setExpandedCitation(isOpen ? null : citKey)
                                    }
                                    className={`inline-flex items-center gap-1 text-[10px] bg-[#1E1F20] text-blue-400 px-2 py-1 rounded border transition-colors ${
                                      isOpen
                                        ? "border-blue-500 bg-blue-500/10"
                                        : "border-gray-700/50 hover:border-blue-500/50"
                                    }`}
                                    title="Nhấn để xem đoạn trích gốc"
                                  >
                                    <span>
                                      📄 {cit.filename}
                                      {cit.page ? ` · Trang ${cit.page}` : ""}
                                    </span>
                                    {isOpen ? (
                                      <ChevronUp size={10} />
                                    ) : (
                                      <ChevronDown size={10} />
                                    )}
                                  </button>
                                );
                              })
                            : msg.sources.map((src, i) => (
                                <span
                                  key={i}
                                  className="text-[10px] bg-[#1E1F20] text-blue-400 px-2 py-1 rounded border border-gray-700/50 truncate max-w-[200px]"
                                  title={src}
                                >
                                  📄 {src}
                                </span>
                              ))}
                        </div>

                        {msg.citations &&
                          msg.citations.map((cit, i) => {
                            const citKey = `${idx}-${i}`;
                            if (expandedCitation !== citKey) return null;
                            return (
                              <div
                                key={citKey}
                                className="mt-2 p-3 rounded-lg bg-[#1E1F20] border border-gray-700/60 text-xs text-gray-300 leading-relaxed"
                              >
                                <p className="text-[10px] text-blue-400 font-semibold mb-1">
                                  {cit.filename}
                                  {cit.page ? ` — Trang ${cit.page}` : ""}
                                </p>
                                <p className="italic text-gray-400">
                                  "{cit.snippet}"
                                </p>
                              </div>
                            );
                          })}
                      </div>
                    )}
                </div>

                {/* Avatar User */}
                {msg.role === "user" && (
                  <div className="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center flex-shrink-0 mt-1">
                    <User size={16} className="text-white" />
                  </div>
                )}
              </div>
            ))}

            {/* Gợi ý câu hỏi nhanh */}
            {messages.length === 1 && files.length > 0 && !isLoading && (
              <div className="flex flex-wrap gap-2 pl-12">
                {SUGGESTED_PROMPTS.map((promptText, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => sendMessage(promptText)}
                    className="text-xs bg-[#1E1F20] hover:bg-[#282A2C] text-gray-300 border border-gray-700/70 hover:border-blue-500/50 px-3 py-2 rounded-xl transition-colors text-left"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            )}

            {/* Loading */}
            {isLoading && (
              <div className="flex gap-4">
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-red-500 flex items-center justify-center flex-shrink-0 animate-spin-slow">
                  <Sparkles size={16} className="text-white" />
                </div>
                <div className="flex items-center gap-1 h-8">
                  <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-red-400 rounded-full animate-bounce delay-75"></div>
                  <div className="w-2 h-2 bg-yellow-400 rounded-full animate-bounce delay-150"></div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* --- INPUT AREA --- */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#131314] via-[#131314] to-transparent pt-10 pb-6 px-4">
          {selectedFiles.length > 0 && (
            <div className="max-w-3xl mx-auto mb-2 flex items-center gap-2 flex-wrap px-2">
              <span className="text-[11px] text-blue-400 bg-blue-500/10 border border-blue-500/30 px-2.5 py-1 rounded-full inline-flex items-center gap-1.5">
                Đang hỏi trong {selectedFiles.length} tài liệu đã chọn
                <button
                  type="button"
                  onClick={() => setSelectedFiles([])}
                  className="hover:text-white"
                  title="Hỏi trên tất cả tài liệu"
                >
                  <X size={12} />
                </button>
              </span>
            </div>
          )}
          <div className="max-w-3xl mx-auto bg-[#1E1F20] rounded-full flex items-center px-2 py-2 border border-gray-700/50 focus-within:border-gray-500 focus-within:bg-[#282A2C] transition-all shadow-xl">
            <div className="p-2 rounded-full hover:bg-gray-700 cursor-pointer transition text-gray-400">
              <Plus size={20} />
            </div>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent text-white placeholder-gray-400 focus:outline-none ml-2 text-base"
              placeholder="Hỏi bất cứ điều gì về tài liệu..."
              disabled={isLoading}
              autoFocus
            />
            <button
              onClick={() => (isLoading ? stopGenerating() : sendMessage())}
              disabled={!isLoading && !query.trim()}
              className={`ml-2 p-2 rounded-full transition-all ${
                isLoading
                  ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                  : query.trim()
                  ? "bg-white text-black hover:bg-gray-200"
                  : "bg-transparent text-gray-500 cursor-not-allowed"
              }`}
              title={isLoading ? "Dừng trả lời" : "Gửi câu hỏi"}
            >
              {isLoading ? <StopCircle size={20} /> : <Send size={20} />}
            </button>
          </div>
          <p className="text-center text-[11px] text-gray-500 mt-3 font-medium">
            DocuBot có thể hiển thị thông tin không chính xác, hãy kiểm chứng
            lại.
          </p>
        </div>
      </div>
    </div>
  );
}
