import { useState, useRef } from "react";
import axios from "axios";
import {
  Upload,
  FileText,
  X,
  CheckCircle,
  Loader2,
  AlertCircle,
} from "lucide-react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1/rag";
const API_INGEST_URL = `${API_BASE}/ingest`;
const ALLOWED_EXTENSIONS = [".pdf", ".txt", ".md"];

const isAllowedFile = (file) => {
  const name = (file?.name || "").toLowerCase();
  return (
    ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext)) ||
    file?.type === "application/pdf"
  );
};

export default function UploadBox({ onUploadSuccess, onError }) {
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState("idle");
  const [progressText, setProgressText] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  const addSelectedFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    const valid = incoming.filter(isAllowedFile);
    const invalidCount = incoming.length - valid.length;

    if (invalidCount > 0 && onError) {
      onError("Một số file bị bỏ qua. Chỉ hỗ trợ .pdf, .txt hoặc .md!");
    }

    if (valid.length > 0) {
      setFiles((prev) => {
        const existingNames = new Set(prev.map((f) => f.name));
        const uniqueNew = valid.filter((f) => !existingNames.has(f.name));
        return [...prev, ...uniqueNew];
      });
      setStatus("idle");
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      addSelectedFiles(e.target.files);
      e.target.value = "";
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addSelectedFiles(e.dataTransfer.files);
    }
  };

  const handleUpload = async () => {
    if (files.length === 0) return;

    setStatus("uploading");
    const uploadedNames = [];

    try {
      for (let i = 0; i < files.length; i += 1) {
        const currentFile = files[i];
        setProgressText(`Đang xử lý ${i + 1}/${files.length}...`);

        const formData = new FormData();
        formData.append("file", currentFile);

        await axios.post(API_INGEST_URL, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        uploadedNames.push(currentFile.name);
      }

      setStatus("success");
      setFiles([]);
      setProgressText("");

      if (onUploadSuccess) onUploadSuccess(uploadedNames);
      setTimeout(() => setStatus("idle"), 3000);
    } catch (error) {
      console.error("Lỗi upload file:", error);
      setStatus("error");
      setProgressText("");
      if (onError) onError("Lỗi khi tải file lên server.");
    }
  };

  const isUploading = status === "uploading";

  const removeFile = (name) => {
    setFiles((prev) => prev.filter((f) => f.name !== name));
    setStatus("idle");
  };

  const clearAllFiles = () => {
    setFiles([]);
    setStatus("idle");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="w-full">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
        onChange={handleFileChange}
        className="hidden"
      />

      {files.length === 0 && status !== "success" && (
        <div
          className={`border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition-all duration-200 ${
            dragActive
              ? "border-blue-500 bg-blue-500/10"
              : "border-gray-700 hover:border-gray-500 hover:bg-[#282A2C]"
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <div className="bg-[#1E1F20] p-3 rounded-full mb-2 shadow-md">
            <Upload size={18} className="text-blue-400" />
          </div>
          <p className="text-sm font-medium text-gray-300">Tải lên tài liệu</p>
          <p className="text-[10px] text-gray-500 mt-1 text-center">
            Hỗ trợ nhiều file (.pdf, .txt, .md)
          </p>
        </div>
      )}

      {files.length > 0 && status !== "success" && (
        <div className="bg-[#282A2C] rounded-xl p-3 border border-gray-700 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-gray-300">
              Đã chọn {files.length} file
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="text-[10px] text-blue-400 hover:text-blue-300 px-1.5 py-0.5 rounded hover:bg-gray-700/60"
              >
                + Thêm
              </button>
              <button
                type="button"
                onClick={clearAllFiles}
                disabled={isUploading}
                className="text-gray-500 hover:text-white p-1 rounded-full hover:bg-gray-700 transition"
                title="Xóa danh sách chọn"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="max-h-28 overflow-y-auto space-y-1.5 mb-3 pr-1">
            {files.map((file) => (
              <div
                key={file.name}
                className="flex items-center justify-between bg-[#1E1F20] px-2 py-1.5 rounded-lg"
              >
                <div className="flex items-center gap-2 overflow-hidden">
                  <FileText size={14} className="text-red-400 flex-shrink-0" />
                  <span className="text-xs text-gray-200 truncate max-w-[130px]">
                    {file.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(file.name)}
                  disabled={isUploading}
                  className="text-gray-500 hover:text-white p-0.5 rounded"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleUpload}
            disabled={isUploading}
            className={`w-full py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-all ${
              isUploading
                ? "bg-gray-700 text-gray-400 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20"
            }`}
          >
            {isUploading ? (
              <>
                <Loader2 size={16} className="animate-spin" />{" "}
                {progressText || "Đang xử lý..."}
              </>
            ) : (
              `Bắt đầu học (${files.length})`
            )}
          </button>

          {status === "error" && (
            <div className="mt-2 text-xs text-red-400 flex items-center gap-1 justify-center">
              <AlertCircle size={12} /> Lỗi upload
            </div>
          )}
        </div>
      )}

      {status === "success" && (
        <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 flex flex-col items-center animate-in zoom-in duration-300">
          <CheckCircle size={32} className="text-green-400 mb-2" />
          <p className="text-sm font-semibold text-green-400">Hoàn tất!</p>
          <button
            type="button"
            onClick={() => setStatus("idle")}
            className="mt-3 text-xs text-gray-400 hover:text-white underline"
          >
            Thêm tài liệu khác
          </button>
        </div>
      )}
    </div>
  );
}
