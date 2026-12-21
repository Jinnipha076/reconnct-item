"use client";

import type { PostRow, ProfileRow } from "./domain";
import { COMMUNITY_PROFILES } from "./community-posts";

export type ReportTargetType = "post" | "comment" | "profile" | "chat";
export type ReportStatus = "open" | "reviewing" | "resolved" | "dismissed";

export interface AdminReport {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  target_title: string;
  target_owner_id?: string | null;
  target_owner_name?: string | null;
  post_id?: string | null;
  reporter_id: string;
  reporter_name: string;
  reason: string;
  status: ReportStatus;
  resolution_note?: string | null;
  handled_by?: string | null;
  handled_at?: string | null;
  created_at: string;
  source: "local" | "supabase";
}

export interface SuspendedUserInfo {
  user_id: string;
  display_name: string;
  reason: string;
  suspended_by: string;
  suspended_at: string;
}

export type AdminActionType =
  | "hide_post"
  | "unhide_post"
  | "delete_post"
  | "suspend_user"
  | "unsuspend_user"
  | "report_reviewing"
  | "report_resolved"
  | "report_dismissed";

export interface AdminLogEntry {
  id: string;
  admin_id: string;
  admin_name: string;
  action: AdminActionType;
  target_type: ReportTargetType | "user";
  target_id: string;
  target_label: string;
  reason: string;
  created_at: string;
}

export interface AdminStoreState {
  hiddenPostIds: Record<string, { reason: string; by: string; at: string }>;
  deletedPostIds: Record<string, { reason: string; by: string; at: string }>;
  suspendedUsers: Record<string, SuspendedUserInfo>;
  reports: AdminReport[];
  logs: AdminLogEntry[];
}

const ADMIN_STORE_KEY = "reunite_admin_store_v1";
const DEMO_ADMIN_KEY = "reunite_demo_admin_enabled";
const EVENT_NAME = "reunite_admin_changed";

function getSeedReports(): AdminReport[] {
  const now = Date.now();
  return [
    {
      id: "rep-seed-1",
      target_type: "post",
      target_id: "post-found-1",
      target_title: "พบกระเป๋าเป้ Anello สีกรมท่า แถวลานกิจกรรม",
      target_owner_id: "user-somchai",
      target_owner_name: "สมชาย ใจดี",
      post_id: "post-found-1",
      reporter_id: "user-karn",
      reporter_name: "กานต์ พิชิตชัย",
      reason: "สงสัยว่าข้อมูลสถานที่เก็บของไม่ชัดเจน อยากให้แอดมินตรวจสอบ",
      status: "open",
      created_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      source: "local",
    },
    {
      id: "rep-seed-2",
      target_type: "comment",
      target_id: "cmt-seed-1",
      target_title: "คอมเมนต์ในประกาศ: ทำกุญแจรถยนต์ Honda City หล่นหาย",
      target_owner_id: "user-ploy",
      target_owner_name: "น้องพลอย สยาม",
      post_id: "post-lost-1",
      reporter_id: "user-praew",
      reporter_name: "น้องแพรว มรภ.",
      reason: "คอมเมนต์มีการแนบเบอร์โทรศัพท์ส่วนตัวในพื้นที่สาธารณะ",
      status: "reviewing",
      resolution_note: "กำลังตรวจสอบเนื้อหาและเตรียมแจ้งเตือนเจ้าของคอมเมนต์",
      handled_by: "ผู้ดูแลระบบ",
      handled_at: new Date(now - 90 * 60 * 1000).toISOString(),
      created_at: new Date(now - 6 * 3600 * 1000).toISOString(),
      source: "local",
    },
    {
      id: "rep-seed-3",
      target_type: "profile",
      target_id: "user-karn",
      target_title: "โปรไฟล์: กานต์ พิชิตชัย",
      target_owner_id: "user-karn",
      target_owner_name: "กานต์ พิชิตชัย",
      reporter_id: "user-sombat",
      reporter_name: "ลุงสมบัติ รปภ.",
      reason: "ขอยืนยันความถูกต้องของบัญชีเนื่องจากมีประกาศคล้ายกันซ้ำ",
      status: "resolved",
      resolution_note: "ตรวจสอบแล้วเป็นประกาศคนละชิ้นกัน ไม่มีเจตนาสแปม",
      handled_by: "ผู้ดูแลระบบ",
      handled_at: new Date(now - 24 * 3600 * 1000).toISOString(),
      created_at: new Date(now - 28 * 3600 * 1000).toISOString(),
      source: "local",
    },
  ];
}

function getSeedLogs(): AdminLogEntry[] {
  const now = Date.now();
  return [
    {
      id: "log-seed-1",
      admin_id: "system-admin",
      admin_name: "ผู้ดูแลระบบ",
      action: "report_resolved",
      target_type: "profile",
      target_id: "user-karn",
      target_label: "โปรไฟล์: กานต์ พิชิตชัย",
      reason: "ตรวจสอบแล้วเป็นประกาศคนละชิ้นกัน ไม่มีเจตนาสแปม",
      created_at: new Date(now - 24 * 3600 * 1000).toISOString(),
    },
    {
      id: "log-seed-2",
      admin_id: "system-admin",
      admin_name: "ผู้ดูแลระบบ",
      action: "report_reviewing",
      target_type: "comment",
      target_id: "cmt-seed-1",
      target_label: "คอมเมนต์ในประกาศ: ทำกุญแจรถยนต์ Honda City หล่นหาย",
      reason: "รับเรื่องตรวจสอบข้อความที่เปิดเผยข้อมูลติดต่อ",
      created_at: new Date(now - 90 * 60 * 1000).toISOString(),
    },
  ];
}

function emptyState(): AdminStoreState {
  return {
    hiddenPostIds: {},
    deletedPostIds: {},
    suspendedUsers: {},
    reports: [],
    logs: [],
  };
}

export function readAdminStore(): AdminStoreState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(ADMIN_STORE_KEY);
    if (!raw) {
      const initial: AdminStoreState = {
        hiddenPostIds: {},
        deletedPostIds: {},
        suspendedUsers: {},
        reports: getSeedReports(),
        logs: getSeedLogs(),
      };
      localStorage.setItem(ADMIN_STORE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<AdminStoreState>;
    return {
      hiddenPostIds: parsed.hiddenPostIds ?? {},
      deletedPostIds: parsed.deletedPostIds ?? {},
      suspendedUsers: parsed.suspendedUsers ?? {},
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return emptyState();
  }
}

export function writeAdminStore(state: AdminStoreState) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ADMIN_STORE_KEY, JSON.stringify(state));
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeAdminStore(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => listener();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener("storage", handler);
  };
}

export function isDemoAdminEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(DEMO_ADMIN_KEY) === "true";
}

export function setDemoAdminEnabled(enabled: boolean) {
  if (typeof window === "undefined") return;
  if (enabled) {
    localStorage.setItem(DEMO_ADMIN_KEY, "true");
  } else {
    localStorage.removeItem(DEMO_ADMIN_KEY);
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function isPostHiddenLocally(postId: string): boolean {
  const store = readAdminStore();
  return Boolean(store.hiddenPostIds[postId] || store.deletedPostIds[postId]);
}

export function isPostDeletedLocally(postId: string): boolean {
  return Boolean(readAdminStore().deletedPostIds[postId]);
}

export function getSuspendedInfo(userId: string | null | undefined): SuspendedUserInfo | null {
  if (!userId) return null;
  return readAdminStore().suspendedUsers[userId] ?? null;
}

export function filterVisiblePosts<T extends Pick<PostRow, "id" | "is_hidden" | "user_id">>(
  posts: T[]
): T[] {
  const store = readAdminStore();
  return posts.filter((p) => {
    if (p.is_hidden) return false;
    if (store.deletedPostIds[p.id]) return false;
    if (store.hiddenPostIds[p.id]) return false;
    return true;
  });
}

function makeLog(
  adminId: string,
  adminName: string,
  action: AdminActionType,
  targetType: ReportTargetType | "user",
  targetId: string,
  targetLabel: string,
  reason: string
): AdminLogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    admin_id: adminId,
    admin_name: adminName,
    action,
    target_type: targetType,
    target_id: targetId,
    target_label: targetLabel,
    reason: reason.trim() || "—",
    created_at: new Date().toISOString(),
  };
}

export function adminHidePost(params: {
  postId: string;
  postTitle: string;
  hide: boolean;
  reason: string;
  adminId: string;
  adminName: string;
}) {
  const store = readAdminStore();
  const at = new Date().toISOString();
  if (params.hide) {
    store.hiddenPostIds[params.postId] = {
      reason: params.reason.trim() || "ซ่อนโดยผู้ดูแลระบบ",
      by: params.adminName,
      at,
    };
  } else {
    delete store.hiddenPostIds[params.postId];
  }
  store.logs.unshift(
    makeLog(
      params.adminId,
      params.adminName,
      params.hide ? "hide_post" : "unhide_post",
      "post",
      params.postId,
      params.postTitle,
      params.reason || (params.hide ? "ซ่อนประกาศจากหน้าฟีด" : "แสดงประกาศกลับสู่หน้าฟีด")
    )
  );
  writeAdminStore(store);
}

export function adminDeletePost(params: {
  postId: string;
  postTitle: string;
  reason: string;
  adminId: string;
  adminName: string;
}) {
  const store = readAdminStore();
  store.deletedPostIds[params.postId] = {
    reason: params.reason.trim() || "ลบโดยผู้ดูแลระบบ",
    by: params.adminName,
    at: new Date().toISOString(),
  };
  delete store.hiddenPostIds[params.postId];
  store.logs.unshift(
    makeLog(
      params.adminId,
      params.adminName,
      "delete_post",
      "post",
      params.postId,
      params.postTitle,
      params.reason || "ลบประกาศออกจากระบบ"
    )
  );
  writeAdminStore(store);
}

export function adminSetUserSuspended(params: {
  userId: string;
  displayName: string;
  suspend: boolean;
  reason: string;
  adminId: string;
  adminName: string;
}) {
  const store = readAdminStore();
  if (params.suspend) {
    store.suspendedUsers[params.userId] = {
      user_id: params.userId,
      display_name: params.displayName,
      reason: params.reason.trim() || "ละเมิดข้อตกลงการใช้งาน",
      suspended_by: params.adminName,
      suspended_at: new Date().toISOString(),
    };
  } else {
    delete store.suspendedUsers[params.userId];
  }
  store.logs.unshift(
    makeLog(
      params.adminId,
      params.adminName,
      params.suspend ? "suspend_user" : "unsuspend_user",
      "user",
      params.userId,
      params.displayName,
      params.reason || (params.suspend ? "ระงับบัญชีผู้ใช้" : "ปลดระงับบัญชีผู้ใช้")
    )
  );
  writeAdminStore(store);
}

export function submitLocalReport(params: {
  id?: string;
  targetType: ReportTargetType;
  targetId: string;
  targetTitle: string;
  targetOwnerId?: string | null;
  targetOwnerName?: string | null;
  postId?: string | null;
  reporterId: string;
  reporterName: string;
  reason: string;
  source?: "local" | "supabase";
}): AdminReport {
  const store = readAdminStore();
  const report: AdminReport = {
    id: params.id || `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    target_type: params.targetType,
    target_id: params.targetId,
    target_title: params.targetTitle,
    target_owner_id: params.targetOwnerId ?? null,
    target_owner_name: params.targetOwnerName ?? null,
    post_id: params.postId ?? (params.targetType === "post" ? params.targetId : null),
    reporter_id: params.reporterId,
    reporter_name: params.reporterName,
    reason: params.reason.trim(),
    status: "open",
    created_at: new Date().toISOString(),
    source: params.source ?? "local",
  };
  store.reports.unshift(report);
  writeAdminStore(store);
  return report;
}

export function adminUpdateReportStatus(params: {
  reportId: string;
  targetType: ReportTargetType;
  targetId: string;
  targetTitle: string;
  status: ReportStatus;
  note: string;
  adminId: string;
  adminName: string;
}) {
  const store = readAdminStore();
  const idx = store.reports.findIndex((r) => r.id === params.reportId);
  const now = new Date().toISOString();
  if (idx >= 0) {
    store.reports[idx] = {
      ...store.reports[idx],
      status: params.status,
      resolution_note: params.note.trim() || store.reports[idx].resolution_note || null,
      handled_by: params.adminName,
      handled_at: now,
    };
  }
  const actionMap: Record<Exclude<ReportStatus, "open">, AdminActionType> = {
    reviewing: "report_reviewing",
    resolved: "report_resolved",
    dismissed: "report_dismissed",
  };
  if (params.status !== "open") {
    store.logs.unshift(
      makeLog(
        params.adminId,
        params.adminName,
        actionMap[params.status],
        params.targetType,
        params.targetId,
        params.targetTitle,
        params.note.trim() || `เปลี่ยนสถานะรายงานเป็น ${params.status}`
      )
    );
  }
  writeAdminStore(store);
}

export function getCommunityProfilesList(): ProfileRow[] {
  return Object.values(COMMUNITY_PROFILES);
}

export const REPORT_TARGET_LABEL: Record<ReportTargetType, string> = {
  post: "ประกาศ",
  comment: "คอมเมนต์",
  profile: "โปรไฟล์",
  chat: "แชท",
};

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  open: "รอตรวจสอบ",
  reviewing: "กำลังตรวจสอบ",
  resolved: "จัดการแล้ว",
  dismissed: "ไม่พบความผิด",
};

export const ADMIN_ACTION_LABEL: Record<AdminActionType, string> = {
  hide_post: "ซ่อนประกาศ",
  unhide_post: "แสดงประกาศอีกครั้ง",
  delete_post: "ลบประกาศ",
  suspend_user: "ระงับบัญชี",
  unsuspend_user: "ปลดระงับบัญชี",
  report_reviewing: "รับเรื่องรายงาน",
  report_resolved: "ปิดรายงาน (จัดการแล้ว)",
  report_dismissed: "ปิดรายงาน (ไม่พบความผิด)",
};
