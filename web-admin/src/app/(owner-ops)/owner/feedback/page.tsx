"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { 
  AlertCircle,
  HelpCircle, 
  Plus, 
  RefreshCw, 
  Send, 
  MessageSquare, 
  Image as ImageIcon,
  CheckCircle,
  XCircle,
  Clock,
  ExternalLink,
  X
} from "lucide-react";
import { apiGet, apiPost } from "@/utils/apiClient";
import PageHeader from "@/components/ui/PageHeader";
import MetricStrip from "@/components/ui/MetricStrip";
import FilterToolbar from "@/components/ui/FilterToolbar";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select as UISelect, Textarea } from "@/components/ui/Input";
import PageContainer from "@/components/ui/PageContainer";
import { surfacePadding } from "@/components/ui/design-tokens";
import { useToast } from "@/components/ui/Toast";
import ConfirmDialog from "@/components/ops/ConfirmDialog";

type Attachment = {
  id: string;
  file_url: string;
  file_name?: string;
  file_type?: string;
};

type FeedbackReport = {
  id: string;
  title: string;
  description: string;
  type: "bug" | "suggestion" | "support";
  category: "ui" | "function" | "data" | "payment" | "invoice" | "other";
  priority: "low" | "medium" | "high" | "urgent";
  status: "new" | "in_progress" | "resolved" | "reopened" | "closed";
  related_screen?: string;
  created_at: string;
  updated_at: string;
  attachments?: Attachment[];
  comments_count: number;
};

type Comment = {
  id: string;
  userId: string;
  role: "owner" | "admin";
  message: string;
  createdAt: string;
  senderName: string;
  senderAvatar: string | null;
};

const typeLabelMap = {
  bug: "Báo lỗi",
  suggestion: "Góp ý cải thiện",
  support: "Yêu cầu hỗ trợ",
};

const categoryLabelMap = {
  ui: "Giao diện",
  function: "Chức năng",
  data: "Dữ liệu",
  payment: "Thanh toán",
  invoice: "Hóa đơn",
  other: "Khác",
};

const statusConfig = {
  new: { label: "Mới gửi", color: "bg-blue-50 text-blue-700 border-blue-200" },
  in_progress: { label: "Đang xử lý", color: "bg-amber-50 text-amber-700 border-amber-200" },
  resolved: { label: "Đã xử lý xong", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  reopened: { label: "Cần kiểm tra lại", color: "bg-purple-50 text-purple-700 border-purple-200" },
  closed: { label: "Đã đóng", color: "bg-slate-100 text-slate-600 border-slate-200" },
};

const priorityConfig = {
  low: { label: "Thấp", color: "bg-slate-100 text-slate-600" },
  medium: { label: "Trung bình", color: "bg-blue-50 text-blue-600" },
  high: { label: "Cao", color: "bg-amber-50 text-amber-600" },
  urgent: { label: "Khẩn cấp", color: "bg-red-50 text-red-600" },
};

export default function OwnerFeedbackPage() {
  const { showToast } = useToast();
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [statusTab, setStatusTab] = useState<"all" | "open" | "resolved">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmCloseReport, setConfirmCloseReport] = useState(false);

  // Modal create ticket
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<"bug" | "suggestion" | "support">("bug");
  const [category, setCategory] = useState<"ui" | "function" | "data" | "payment" | "invoice" | "other">("ui");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [relatedScreen, setRelatedScreen] = useState("");
  const [attachments, setAttachments] = useState<Array<{ fileUrl: string; fileName: string; fileType: string }>>([]);

  // Modal ticket detail & comment chain
  const [selectedReport, setSelectedReport] = useState<FeedbackReport | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentInput, setCommentInput] = useState("");
  const [reopenReasonInput, setReopenReasonInput] = useState("");
  const [showReopenForm, setShowReopenForm] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const fetchReports = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiGet<{ data: FeedbackReport[] }>("/owner/feedback");
      setReports(res?.data || []);
    } catch (err: any) {
      setError(err?.message || "Không thể tải danh sách báo cáo lỗi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    if (attachments.length + files.length > 5) {
      showToast("Chỉ cho phép đính kèm tối đa 5 hình ảnh.", "error");
      return;
    }

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith("image/")) {
        showToast("Chỉ chấp nhận file hình ảnh.", "error");
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        showToast("Mỗi hình ảnh có dung lượng tối đa 2MB.", "error");
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setAttachments((prev) => [
          ...prev,
          { fileUrl: base64, fileName: file.name, fileType: file.type },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      showToast("Vui lòng nhập đủ tiêu đề và nội dung mô tả.", "error");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await apiPost("/owner/feedback", {
        title,
        description,
        type,
        category,
        priority,
        relatedScreen,
        attachments,
      });
      setSuccess("Gửi báo cáo lỗi/góp ý thành công!");
      setShowCreateModal(false);
      
      // Reset form
      setTitle("");
      setDescription("");
      setType("bug");
      setCategory("ui");
      setPriority("medium");
      setRelatedScreen("");
      setAttachments([]);

      fetchReports();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: any) {
      setError(err?.message || "Không thể gửi báo cáo lỗi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetail = async (report: FeedbackReport) => {
    setSelectedReport(report);
    setLoadingDetails(true);
    setComments([]);
    setCommentInput("");
    setReopenReasonInput("");
    setShowReopenForm(false);
    try {
      const res = await apiGet<{ report: FeedbackReport; comments: Comment[] }>(
        `/owner/feedback/${report.id}`
      );
      if (res?.report) {
        setSelectedReport(res.report);
      }
      setComments(res?.comments || []);
    } catch (err: any) {
      showToast(err?.message || "Không thể tải chi tiết phản hồi.", "error");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim() || !selectedReport) return;

    setSendingComment(true);
    try {
      await apiPost(`/owner/feedback/${selectedReport.id}/comments`, {
        message: commentInput,
      });
      setCommentInput("");
      // Reload comments
      handleOpenDetail(selectedReport);
    } catch (err: any) {
      showToast(err?.message || "Không thể gửi phản hồi.", "error");
    } finally {
      setSendingComment(false);
    }
  };

  const handleCloseReport = () => {
    if (!selectedReport) return;
    setConfirmCloseReport(true);
  };

  const confirmHandleCloseReport = async () => {
    if (!selectedReport) return;
    setConfirmCloseReport(false);
    try {
      await apiPost(`/owner/feedback/${selectedReport.id}/close`, {});
      setSuccess("Đã đóng báo cáo lỗi.");
      setSelectedReport(null);
      fetchReports();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      showToast(err?.message || "Không thể đóng báo cáo.", "error");
    }
  };

  const handleReopenReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport || !reopenReasonInput.trim()) return;

    try {
      await apiPost(`/owner/feedback/${selectedReport.id}/reopen`, {
        message: reopenReasonInput,
      });
      setSuccess("Yêu cầu xử lý lại đã được gửi.");
      setSelectedReport(null);
      fetchReports();
      setTimeout(() => setSuccess(""), 3000);
    } catch (err: any) {
      showToast(err?.message || "Không thể mở lại báo cáo lỗi.", "error");
    }
  };

  const openReportsCount = reports.filter((r) => ["new", "in_progress", "reopened"].includes(r.status)).length;
  const resolvedReportsCount = reports.filter((r) => ["resolved", "closed"].includes(r.status)).length;
  const visibleReports = reports.filter((r) => {
    if (statusTab === "open") return ["new", "in_progress", "reopened"].includes(r.status);
    if (statusTab === "resolved") return ["resolved", "closed"].includes(r.status);
    return true;
  });

  return (
    <PageContainer width="wide" className="pb-12">
      <PageHeader
        title="Báo cáo lỗi / Góp ý"
        description="Gửi yêu cầu hỗ trợ kỹ thuật, báo lỗi giao diện hoặc đề xuất tính năng mới."
        actions={
          <Button
            variant="primary"
            size="md"
            icon={<Plus size={15} />}
            onClick={() => setShowCreateModal(true)}
          >
            Tạo báo cáo mới
          </Button>
        }
      />

      <MetricStrip
        items={[
          { label: "Tổng yêu cầu đã gửi", value: `${reports.length} phiếu`, tone: "primary" },
          { label: "Đang xử lý", value: `${openReportsCount} phiếu`, tone: "warning" },
          { label: "Đã xử lý xong", value: `${resolvedReportsCount} phiếu`, tone: "success" },
        ]}
      />

      <FilterToolbar
        tabs={[
          { value: "all", label: "Tất cả", count: reports.length },
          { value: "open", label: "Đang mở", count: openReportsCount },
          { value: "resolved", label: "Đã đóng / Xử lý xong", count: resolvedReportsCount },
        ]}
        activeTab={statusTab}
        onTabChange={setStatusTab}
      />

      {(error || success) && (
        <div className={`mb-4 rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2.5 border ${
          error
            ? "border-red-200 bg-red-50 text-red-700"
            : "border-emerald-200 bg-emerald-50 text-emerald-700"
        }`}>
          <div className={`w-2 h-2 rounded-full ${error ? "bg-red-500" : "bg-emerald-500"}`} />
          <span className="flex-1">{error || success}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center">
          <RefreshCw className="animate-spin mx-auto text-slate-400 mb-3" size={26} />
          <span className="text-xs font-medium text-slate-500">Đang tải danh sách báo cáo...</span>
        </div>
      ) : visibleReports.length === 0 ? (
        <Card className="flex flex-col items-center p-12 text-center">
          <HelpCircle size={36} className="text-slate-300 mb-3" />
          <h3 className="text-sm font-semibold text-slate-800">Chưa có báo cáo hoặc góp ý phù hợp</h3>
          <p className="text-slate-500 text-xs mt-1 max-w-sm">Bất cứ lúc nào hệ thống gặp lỗi hoặc bạn có ý tưởng cải tiến, hãy gửi ngay cho đội ngũ kỹ thuật.</p>
          <Button variant="primary" size="md" onClick={() => setShowCreateModal(true)} className="mt-4">
            Gửi báo cáo mới
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-1 md:grid-cols-2">
          {visibleReports.map((report) => {
            const statusInfo = statusConfig[report.status] || { label: report.status, color: "bg-slate-100" };
            const priorityInfo = priorityConfig[report.priority] || { label: report.priority, color: "bg-slate-100" };
            
            return (
              <Card 
                key={report.id} 
                hover
                className={`flex cursor-pointer flex-col justify-between ${surfacePadding}`}
                onClick={() => handleOpenDetail(report)}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                      {typeLabelMap[report.type] || report.type}
                    </span>
                    <span className={`text-[11px] font-semibold border px-2.5 py-0.5 rounded-full ${statusInfo.color}`}>
                      {statusInfo.label}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 mb-1.5 truncate">
                    {report.title}
                  </h3>
                  <p className="text-xs text-slate-500 line-clamp-2 mb-3 leading-relaxed">
                    {report.description}
                  </p>
                </div>

                <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <div className="flex items-center gap-2.5">
                    <span>Ưu tiên: <strong className="text-slate-700">{priorityInfo.label}</strong></span>
                    <span className="w-1 h-1 rounded-full bg-slate-200" />
                    <span>Lĩnh vực: <strong className="text-slate-700">{categoryLabelMap[report.category] || report.category}</strong></span>
                  </div>

                  <div className="flex items-center gap-1.5 text-slate-800">
                    <MessageSquare size={12} className="text-slate-400" />
                    <span>{report.comments_count} phản hồi</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* CREATE REPORT MODAL */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tạo báo cáo lỗi / Góp ý"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white rounded-xl w-full max-w-lg overflow-hidden border border-slate-200 shadow-2xl flex flex-col max-h-[90vh]">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 tracking-tight">Tạo báo cáo lỗi / Góp ý</h3>
                  <p className="text-xs text-slate-500">Mô tả cụ thể vấn đề của bạn để kỹ thuật viên xử lý nhanh nhất.</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowCreateModal(false)} aria-label="Đóng"><X size={18} /></Button>
              </div>

              <form onSubmit={handleCreateReport} className="p-6 space-y-4 overflow-y-auto flex-1">
                <div>
                  <Label className="text-slate-800 text-xs">Tiêu đề ngắn gọn</Label>
                  <Input
                    type="text"
                    required
                    placeholder="Ví dụ: Không lưu được số điện nước..."
                    className="mt-1.5"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-slate-800 text-xs">Loại báo cáo</Label>
                    <UISelect
                      className="mt-1.5"
                      value={type}
                      onChange={(e) => setType(e.target.value as any)}
                    >
                      <option value="bug">Báo lỗi hệ thống</option>
                      <option value="suggestion">Góp ý cải thiện</option>
                      <option value="support">Yêu cầu hỗ trợ</option>
                    </UISelect>
                  </div>

                  <div>
                    <Label className="text-slate-800 text-xs">Mức độ ưu tiên</Label>
                    <UISelect
                      className="mt-1.5"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as any)}
                    >
                      <option value="low">Thấp</option>
                      <option value="medium">Trung bình</option>
                      <option value="high">Cao</option>
                      <option value="urgent">Khẩn cấp</option>
                    </UISelect>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-slate-800 text-xs">Lĩnh vực phát sinh</Label>
                    <UISelect
                      className="mt-1.5"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                    >
                      <option value="ui">Giao diện (UI)</option>
                      <option value="function">Chức năng (Function)</option>
                      <option value="data">Dữ liệu (Data)</option>
                      <option value="payment">Thanh toán (Payment)</option>
                      <option value="invoice">Hóa đơn (Invoice)</option>
                      <option value="other">Khác (Other)</option>
                    </UISelect>
                  </div>

                  <div>
                    <Label className="text-slate-800 text-xs">Màn hình liên quan (nếu có)</Label>
                    <Input
                      type="text"
                      placeholder="Ví dụ: /invoices/new"
                      className="mt-1.5"
                      value={relatedScreen}
                      onChange={(e) => setRelatedScreen(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-slate-800 text-xs">Mô tả chi tiết</Label>
                  <Textarea
                    required
                    rows={4}
                    placeholder="Mô tả cụ thể hoàn cảnh phát sinh lỗi, các bước tái hiện, thiết bị đang sử dụng..."
                    className="mt-1.5 resize-none"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div>
                  <Label className="text-slate-800 text-xs block mb-1.5">Ảnh chụp màn hình ({attachments.length}/5)</Label>
                  <div className="flex flex-wrap gap-2.5 items-center">
                    {attachments.map((att, idx) => (
                      <div key={idx} className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200">
                        <Image src={att.fileUrl} alt="Preview" width={64} height={64} unoptimized className="w-full h-full object-cover" />
                        <Button type="button" variant="danger-ghost" size="sm" aria-label="Gỡ ảnh" className="absolute right-0 top-0 h-5 w-5 min-h-0 rounded-bl-lg p-0" onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}><X size={11} /></Button>
                      </div>
                    ))}
                    {attachments.length < 5 && (
                      <label className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-200 hover:border-slate-400 cursor-pointer flex flex-col items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
                        <input type="file" accept="image/*" multiple onChange={handleImageUpload} className="hidden" />
                        <ImageIcon size={18} />
                      </label>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex gap-3 justify-end">
                  <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>
                    Hủy
                  </Button>
                  <Button type="submit" variant="primary" disabled={submitting} loading={submitting}>
                    Gửi báo cáo
                  </Button>
                </div>
              </form>
          </div>
        </div>
      )}

      {/* DETAIL WORKFLOW MODAL */}
      {selectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết báo cáo"
          className="fixed inset-0 z-50 flex items-center justify-end p-0 bg-slate-900/35 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white h-screen w-full max-w-xl border-l border-slate-200 shadow-2xl flex flex-col">
              {/* Header */}
              <div className="p-6 border-b border-slate-100 bg-[#F8F9F8] flex items-center justify-between">
                <div>
                  <span className="inline-block rounded-full bg-[#ECEEEB] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    Mã ticket: {selectedReport.id.slice(0, 8)}
                  </span>
                  <h3 className="text-lg font-semibold text-slate-900 tracking-tight mt-1 truncate max-w-sm">
                    {selectedReport.title}
                  </h3>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setSelectedReport(null)} aria-label="Đóng"><X size={18} /></Button>
              </div>

              {/* Main Area */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                
                {/* Description card */}
                <Card className={`border border-slate-200/60 bg-slate-50/50 ${surfacePadding}`}>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-3">
                    <span className="flex items-center gap-1.5">
                      <Clock size={12} />
                      {new Date(selectedReport.created_at).toLocaleString("vi-VN")}
                    </span>
                    <span className={`px-2.5 py-0.5 border rounded-full font-semibold ${statusConfig[selectedReport.status]?.color}`}>
                      {statusConfig[selectedReport.status]?.label}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 font-medium whitespace-pre-wrap leading-relaxed">
                    {selectedReport.description}
                  </p>

                  {selectedReport.related_screen && (
                    <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                      <ExternalLink size={12} />
                      <span>Màn hình phát sinh: {selectedReport.related_screen}</span>
                    </div>
                  )}

                  {/* Image attachments */}
                  {selectedReport.attachments && selectedReport.attachments.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-200/50">
                      <span className="text-xs font-semibold text-slate-700">Ảnh đính kèm</span>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {selectedReport.attachments.map((att) => (
                          <a href={att.file_url} target="_blank" rel="noopener noreferrer" key={att.id} className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200/60 hover:opacity-80 transition-opacity">
                            <Image src={att.file_url} alt="Attachment" width={64} height={64} unoptimized className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>

                {/* RESOLVED ACTION CARD */}
                {selectedReport.status === "resolved" && !showReopenForm && (
                  <Card className={`flex flex-col gap-3.5 border-2 border-emerald-200 bg-emerald-50/40 ${surfacePadding}`}>
                    <div className="flex items-start gap-3">
                      <AlertCircle className="text-emerald-600 mt-0.5 shrink-0" size={18} />
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">Vấn đề đã xử lý xong!</h4>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">Admin đã đánh dấu sự cố này được khắc phục. Vui lòng xác nhận kết quả kiểm tra lại của bạn.</p>
                      </div>
                    </div>
                    <div className="flex gap-2.5">
                      <Button 
                        onClick={handleCloseReport} 
                        variant="primary" 
                        icon={<CheckCircle size={14} />} 
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold px-4 py-2 text-xs flex-1"
                      >
                        Đã ổn, đóng báo cáo
                      </Button>
                      <Button 
                        onClick={() => setShowReopenForm(true)} 
                        variant="outline" 
                        icon={<XCircle size={14} />} 
                        className="border-red-200 bg-white hover:bg-red-50 text-red-600 rounded-xl font-semibold px-4 py-2 text-xs flex-1"
                      >
                        Chưa đúng, gửi lại
                      </Button>
                    </div>
                  </Card>
                )}

                {/* REOPEN REASON FORM */}
                {showReopenForm && (
                  <Card className={`animate-in slide-in-from-bottom-3 border-2 border-red-200 bg-red-50/30 ${surfacePadding}`}>
                    <h4 className="text-sm font-semibold text-slate-900 mb-1">Mô tả lý do xử lý chưa đạt</h4>
                    <p className="text-xs text-slate-500 font-medium mb-3">Vui lòng cung cấp chi tiết lỗi phát sinh thêm hoặc điểm chưa đúng.</p>
                    <form onSubmit={handleReopenReport} className="space-y-3">
                      <Textarea
                        required
                        rows={3}
                        placeholder="Nhập lý do cụ thể..."
                        className="resize-none text-xs"
                        value={reopenReasonInput}
                        onChange={(e) => setReopenReasonInput(e.target.value)}
                      />
                      <div className="flex gap-2 justify-end">
                        <Button type="button" variant="outline" onClick={() => setShowReopenForm(false)} className="text-xs">
                          Quay lại
                        </Button>
                        <Button type="submit" variant="danger" className="text-xs">
                          Gửi yêu cầu mở lại
                        </Button>
                      </div>
                    </form>
                  </Card>
                )}

                {/* Discussion Thread */}
                <div className="space-y-4">
                  <span className="block text-xs font-semibold text-slate-700">Thảo luận &amp; trao đổi</span>

                  {loadingDetails ? (
                    <div className="py-8 text-center">
                      <RefreshCw className="animate-spin mx-auto text-slate-300 mb-2" size={24} />
                      <span className="text-xs text-slate-400">Đang tải lịch sử trao đổi...</span>
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400 font-medium bg-slate-50 rounded-xl">
                      Chưa có phản hồi nào. Kỹ thuật viên sẽ liên hệ với bạn tại đây.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {comments.map((cmt) => {
                        const isAdmin = cmt.role === "admin";
                        return (
                          <div 
                            key={cmt.id} 
                            className={`flex gap-3 items-start ${isAdmin ? "flex-row-reverse text-right" : "text-left"}`}
                          >
                            <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center shrink-0 overflow-hidden border border-slate-100 shadow-sm">
                              {cmt.senderAvatar ? (
                                <Image src={cmt.senderAvatar} alt="avatar" width={32} height={32} unoptimized className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-xs font-semibold text-slate-500 uppercase">
                                  {cmt.senderName.slice(0, 1)}
                                </span>
                              )}
                            </div>

                            <div className="max-w-[75%]">
                              <div className="flex items-center gap-2 mb-1 justify-start">
                                <span className={`text-xs font-semibold ${isAdmin ? "text-indigo-600" : "text-slate-700"}`}>
                                  {cmt.senderName} {isAdmin && "🛡️ (Admin)"}
                                </span>
                                <span className="text-xs text-slate-500 font-semibold">
                                  {new Date(cmt.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </div>

                              <div className={`p-3.5 rounded-xl text-xs font-semibold leading-relaxed ${
                                isAdmin 
                                  ? "bg-slate-100 text-slate-800 rounded-tr-none" 
                                  : "bg-blue-600 text-white rounded-tl-none shadow-sm"
                              }`}>
                                {cmt.message}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Form Input Reply */}
              {selectedReport.status !== "closed" && (
                <form onSubmit={handleSendComment} className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-2">
                  <Input
                    type="text"
                    required
                    placeholder="Nhập phản hồi hoặc nội dung trao đổi..."
                    className="flex-1"
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                  />
                  <Button 
                    type="submit" 
                    variant="primary" 
                    disabled={sendingComment || !commentInput.trim()} 
                    icon={<Send size={13} />}
                    className="shrink-0"
                  >
                    Gửi
                  </Button>
                </form>
              )}
          </div>
        </div>
      )}
      {confirmCloseReport && (
        <ConfirmDialog
          title="Đóng báo cáo?"
          description="Bạn xác nhận lỗi này đã được xử lý xong ổn thỏa và muốn đóng báo cáo?"
          onConfirm={confirmHandleCloseReport}
          onCancel={() => setConfirmCloseReport(false)}
        />
      )}
    </PageContainer>
  );
}
