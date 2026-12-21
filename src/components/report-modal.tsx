"use client";

import { useState } from "react";
import { Flag, X, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import {
  REPORT_TARGET_LABEL,
  submitLocalReport,
  type ReportTargetType,
} from "@/lib/admin-store";

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: string;
  targetTitle: string;
  targetOwnerId?: string | null;
  targetOwnerName?: string | null;
  postId?: string | null;
  reporterId: string;
  reporterName: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

const REASON_PRESETS: Record<ReportTargetType, string[]> = {
  post: [
    "ประกาศปลอม / ข้อมูลไม่ตรงความจริง",
    "สแปม / โพสต์ซ้ำ",
    "มีภาพหรือข้อมูลส่วนตัวที่ไม่เหมาะสม",
    "สถานที่เก็บของหรือรายละเอียดน่าสงสัย",
  ],
  comment: [
    "เปิดเผยเบอร์โทร / อีเมล / ข้อมูลส่วนตัว",
    "ข้อความไม่สุภาพ / คุกคาม",
    "แอบอ้างเป็นเจ้าของสิ่งของ",
    "สแปม / ลิงก์หลอกลวง",
  ],
  profile: [
    "บัญชีปลอม / แอบอ้างบุคคลอื่น",
    "ลงประกาศสแปมจำนวนมาก",
    "พฤติกรรมหลอกลวง / น่าสงสัย",
  ],
  chat: [
    "ส่งข้อมูลส่วนตัว / ชวนคุยออกนอกระบบน่าสงสัย",
    "ข้อความข่มขู่หรือคุกคาม",
    "หลอกลวง / เรียกเก็บเงิน",
  ],
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ReportModal({
  targetType,
  targetId,
  targetTitle,
  targetOwnerId,
  targetOwnerName,
  postId,
  reporterId,
  reporterName,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [selectedPreset, setSelectedPreset] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);

  const label = REPORT_TARGET_LABEL[targetType];
  const presets = REASON_PRESETS[targetType];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const combinedReason = [selectedPreset, detail.trim()].filter(Boolean).join(" — ");
    if (!combinedReason) {
      toast.error("กรุณาเลือกหรือระบุเหตุผลในการรายงาน");
      return;
    }

    setBusy(true);
    try {
      let insertedId: string | undefined;
      let source: "local" | "supabase" = "local";

      // If this is a real Supabase post and reporter is a Supabase UUID, insert directly into reports table
      if (
        targetType === "post" &&
        UUID_REGEX.test(targetId) &&
        UUID_REGEX.test(reporterId)
      ) {
        const { data, error } = await supabase
          .from("reports")
          .insert({
            post_id: targetId,
            reporter_id: reporterId,
            reason: combinedReason,
          })
          .select("id")
          .maybeSingle();

        if (!error && data?.id) {
          insertedId = data.id;
          source = "supabase";
        }
      }

      // Always keep a copy in admin-store for immediate local/community visibility in /admin
      if (source === "local") {
        submitLocalReport({
          id: insertedId,
          targetType,
          targetId,
          targetTitle,
          targetOwnerId,
          targetOwnerName,
          postId,
          reporterId,
          reporterName,
          reason: combinedReason,
          source,
        });
      }

      toast.success(`ส่งรายงาน${label}ให้ผู้ดูแลระบบเรียบร้อยแล้ว`);
      onSubmitted?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ส่งรายงานไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="size-9 rounded-xl bg-destructive/15 text-destructive flex items-center justify-center">
              <Flag className="size-4" />
            </span>
            <div>
              <h2 className="text-[16px] font-bold">รายงาน{label}</h2>
              <p className="text-[11.5px] text-muted-foreground truncate max-w-[240px]">
                {targetTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="size-8 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground cursor-pointer"
            aria-label="ปิด"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex gap-2 text-[12px] text-foreground/90">
            <ShieldAlert className="size-4 text-amber-500 shrink-0 mt-0.5" />
            <p>
              รายงานของคุณจะถูกเก็บไว้ในระบบเพื่อให้ผู้ดูแลระบบตรวจสอบอย่างเป็นธรรม
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[13px] font-semibold">เลือกเหตุผลหลัก</p>
            <div className="space-y-1.5">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setSelectedPreset((prev) => (prev === preset ? "" : preset))
                  }
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[13px] transition cursor-pointer ${
                    selectedPreset === preset
                      ? "border-destructive bg-destructive/10 text-destructive font-medium"
                      : "border-border bg-background hover:border-destructive/40"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[13px] font-semibold block mb-1.5">
              รายละเอียดเพิ่มเติม (ถ้ามี)
            </label>
            <textarea
              rows={3}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="อธิบายเพิ่มเติมเพื่อให้ผู้ดูแลตรวจสอบได้เร็วขึ้น..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-[13.5px] focus:outline-none focus:border-destructive resize-none"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl border border-border text-[13px] font-medium hover:bg-muted cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={busy || (!selectedPreset && !detail.trim())}
              className="flex-[1.6] h-11 rounded-xl bg-destructive text-destructive-foreground text-[13px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Flag className="size-4" />}
              ส่งรายงาน
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
