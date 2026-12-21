"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Flag,
  FileText,
  Users,
  History,
  Eye,
  EyeOff,
  Trash2,
  Ban,
  CheckCircle2,
  XCircle,
  Search,
  ExternalLink,
  X,
  AlertTriangle,
  Clock,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/theme-toggle";
import { StatusBadge, TypeBadge } from "@/components/badges";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase/client";
import { COMMUNITY_POSTS, COMMUNITY_PROFILES } from "@/lib/community-posts";
import {
  CATEGORY_EMOJI,
  CATEGORY_LABEL,
  initialsOf,
  relativeTime,
  type PostRow,
  type ProfileRow,
} from "@/lib/domain";
import {
  ADMIN_ACTION_LABEL,
  REPORT_STATUS_LABEL,
  REPORT_TARGET_LABEL,
  adminDeletePost,
  adminHidePost,
  adminSetUserSuspended,
  adminUpdateReportStatus,
  readAdminStore,
  subscribeAdminStore,
  type AdminReport,
  type AdminStoreState,
  type ReportStatus,
  type ReportTargetType,
} from "@/lib/admin-store";

type AdminTab = "reports" | "posts" | "users" | "logs";

type ReasonModalState =
  | {
      kind: "hide_post";
      post: PostRow & { source: "supabase" | "community" };
      hide: boolean;
    }
  | {
      kind: "delete_post";
      post: PostRow & { source: "supabase" | "community" };
    }
  | {
      kind: "suspend_user";
      user: ProfileRow & { source: "supabase" | "community" | "local" };
      suspend: boolean;
    }
  | {
      kind: "resolve_report";
      report: AdminReport;
      nextStatus: Exclude<ReportStatus, "open">;
    }
  | null;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-muted-foreground text-sm">
          กำลังโหลดศูนย์ผู้ดูแลระบบ...
        </div>
      }
    >
      <AdminConsole />
    </Suspense>
  );
}

function AdminConsole() {
  const qc = useQueryClient();
  const {
    profile,
    user,
    userId,
    isAdmin,
    isDemoAdmin,
    effectiveIsAdmin,
    enableDemoAdmin,
    disableDemoAdmin,
    loading,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>("reports");
  const [adminStore, setAdminStore] = useState<AdminStoreState>({
    hiddenPostIds: {},
    deletedPostIds: {},
    suspendedUsers: {},
    reports: [],
    logs: [],
  });
  const [storeReady, setStoreReady] = useState(false);

  // Filters
  const [reportStatusFilter, setReportStatusFilter] = useState<ReportStatus | "all">("all");
  const [reportTypeFilter, setReportTypeFilter] = useState<ReportTargetType | "all">("all");
  const [postQuery, setPostQuery] = useState("");
  const [postFilter, setPostFilter] = useState<"all" | "visible" | "hidden" | "deleted" | "lost" | "found">("all");
  const [userQuery, setUserQuery] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "active" | "suspended">("all");
  const [logFilter, setLogFilter] = useState<string>("all");

  // Reason / Confirm Modal
  const [modal, setModal] = useState<ReasonModalState>(null);
  const [modalReason, setModalReason] = useState("");
  const [modalBusy, setModalBusy] = useState(false);

  useEffect(() => {
    const sync = () => {
      setAdminStore(readAdminStore());
      setStoreReady(true);
    };
    sync();
    return subscribeAdminStore(sync);
  }, []);

  // Load Supabase posts (if accessible)
  const { data: supabasePosts = [], refetch: refetchPosts } = useQuery({
    queryKey: ["admin-supabase-posts"],
    enabled: effectiveIsAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) {
        console.warn("Admin posts fetch notice:", error.message);
        return [] as PostRow[];
      }
      return (data ?? []) as PostRow[];
    },
  });

  // Load Supabase profiles (if accessible)
  const { data: supabaseProfiles = [], refetch: refetchProfiles } = useQuery({
    queryKey: ["admin-supabase-profiles"],
    enabled: effectiveIsAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) {
        console.warn("Admin profiles fetch notice:", error.message);
        return [] as ProfileRow[];
      }
      return (data ?? []) as ProfileRow[];
    },
  });

  // Load Supabase reports (if accessible)
  const { data: supabaseReports = [], refetch: refetchReports } = useQuery({
    queryKey: ["admin-supabase-reports"],
    enabled: effectiveIsAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) {
        console.warn("Admin reports fetch notice:", error.message);
        return [];
      }
      return data ?? [];
    },
  });

  // Merge posts (Supabase + Community)
  const allPosts = useMemo(() => {
    const map = new Map<string, PostRow & { source: "supabase" | "community" }>();
    for (const p of supabasePosts) {
      map.set(p.id, { ...p, source: "supabase" });
    }
    for (const p of COMMUNITY_POSTS) {
      if (!map.has(p.id)) {
        map.set(p.id, { ...p, source: "community" });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [supabasePosts]);

  // Merge users/profiles
  const allUsers = useMemo(() => {
    const map = new Map<string, ProfileRow & { source: "supabase" | "community" | "local" }>();
    for (const p of supabaseProfiles) {
      map.set(p.id, { ...p, source: "supabase" });
    }
    for (const p of Object.values(COMMUNITY_PROFILES)) {
      if (!map.has(p.id)) {
        map.set(p.id, { ...p, source: "community" });
      }
    }
    if (profile && !map.has(profile.id)) {
      map.set(profile.id, { ...profile, source: "local" });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [supabaseProfiles, profile]);

  const postMap = useMemo(() => new Map(allPosts.map((p) => [p.id, p])), [allPosts]);
  const userMap = useMemo(() => new Map(allUsers.map((u) => [u.id, u])), [allUsers]);

  // Post count per user
  const postCountByUser = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPosts) {
      if (adminStore.deletedPostIds[p.id]) continue;
      counts.set(p.user_id, (counts.get(p.user_id) ?? 0) + 1);
    }
    return counts;
  }, [allPosts, adminStore.deletedPostIds]);

  // Merge reports (Supabase + Local)
  const allReports = useMemo<AdminReport[]>(() => {
    const map = new Map<string, AdminReport>();

    for (const r of supabaseReports) {
      const targetPost = postMap.get(r.post_id);
      const reporter = userMap.get(r.reporter_id);
      const owner = targetPost ? userMap.get(targetPost.user_id) : undefined;
      map.set(r.id, {
        id: r.id,
        target_type: "post",
        target_id: r.post_id,
        target_title: targetPost?.title || `ประกาศ #${r.post_id.slice(0, 8)}`,
        target_owner_id: targetPost?.user_id ?? null,
        target_owner_name: owner?.display_name ?? null,
        post_id: r.post_id,
        reporter_id: r.reporter_id,
        reporter_name: reporter?.display_name || `ผู้ใช้ #${r.reporter_id.slice(0, 6)}`,
        reason: r.reason,
        status: r.status as ReportStatus,
        created_at: r.created_at,
        source: "supabase",
      });
    }

    for (const r of adminStore.reports) {
      if (!map.has(r.id)) {
        map.set(r.id, r);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [supabaseReports, adminStore.reports, postMap, userMap]);

  // Helpers
  const isPostDeleted = (postId: string) => Boolean(adminStore.deletedPostIds[postId]);
  const isPostHidden = (p: PostRow) =>
    Boolean(p.is_hidden || adminStore.hiddenPostIds[p.id]);
  const isUserSuspended = (uid: string) => Boolean(adminStore.suspendedUsers[uid]);

  // KPIs
  const pendingReportsCount = allReports.filter(
    (r) => r.status === "open" || r.status === "reviewing"
  ).length;
  const visiblePostsCount = allPosts.filter(
    (p) => !isPostDeleted(p.id) && !isPostHidden(p)
  ).length;
  const hiddenPostsCount = allPosts.filter(
    (p) => !isPostDeleted(p.id) && isPostHidden(p)
  ).length;
  const suspendedCount = Object.keys(adminStore.suspendedUsers).length;

  // Filtered lists
  const filteredReports = useMemo(() => {
    return allReports.filter((r) => {
      if (reportStatusFilter !== "all" && r.status !== reportStatusFilter) return false;
      if (reportTypeFilter !== "all" && r.target_type !== reportTypeFilter) return false;
      return true;
    });
  }, [allReports, reportStatusFilter, reportTypeFilter]);

  const filteredPosts = useMemo(() => {
    const q = postQuery.trim().toLowerCase();
    return allPosts.filter((p) => {
      const deleted = isPostDeleted(p.id);
      const hidden = isPostHidden(p);
      if (postFilter === "visible" && (deleted || hidden)) return false;
      if (postFilter === "hidden" && (deleted || !hidden)) return false;
      if (postFilter === "deleted" && !deleted) return false;
      if (postFilter === "lost" && (deleted || p.type !== "lost")) return false;
      if (postFilter === "found" && (deleted || p.type !== "found")) return false;
      if (q) {
        const author = userMap.get(p.user_id)?.display_name?.toLowerCase() || "";
        const hit =
          p.title.toLowerCase().includes(q) ||
          p.location_text.toLowerCase().includes(q) ||
          author.includes(q);
        if (!hit) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPosts, postFilter, postQuery, adminStore.deletedPostIds, adminStore.hiddenPostIds, userMap]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return allUsers.filter((u) => {
      const suspended = Boolean(adminStore.suspendedUsers[u.id]);
      if (userFilter === "active" && suspended) return false;
      if (userFilter === "suspended" && !suspended) return false;
      if (q) {
        const hit =
          u.display_name.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [allUsers, userFilter, userQuery, adminStore.suspendedUsers]);

  const filteredLogs = useMemo(() => {
    if (logFilter === "all") return adminStore.logs;
    return adminStore.logs.filter((l) => l.action === logFilter);
  }, [adminStore.logs, logFilter]);

  const adminName = profile?.display_name || user?.email?.split("@")[0] || "ผู้ดูแลระบบ";
  const adminId = userId || "local-admin";

  function openModal(next: ReasonModalState) {
    setModal(next);
    setModalReason("");
  }

  async function confirmModalAction(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    setModalBusy(true);

    try {
      if (modal.kind === "hide_post") {
        const { post, hide } = modal;
        // Try updating Supabase when real admin + UUID post
        if (isAdmin && post.source === "supabase" && UUID_REGEX.test(post.id)) {
          const { error } = await supabase
            .from("posts")
            .update({ is_hidden: hide })
            .eq("id", post.id);
          if (error) {
            console.warn("Supabase hide post notice:", error.message);
          }
        }
        adminHidePost({
          postId: post.id,
          postTitle: post.title,
          hide,
          reason: modalReason,
          adminId,
          adminName,
        });
        toast.success(hide ? "ซ่อนประกาศเรียบร้อยแล้ว" : "นำประกาศกลับมาแสดงแล้ว");
        void qc.invalidateQueries({ queryKey: ["posts"] });
        void qc.invalidateQueries({ queryKey: ["search-posts"] });
        void qc.invalidateQueries({ queryKey: ["post", post.id] });
        void refetchPosts();
      } else if (modal.kind === "delete_post") {
        const { post } = modal;
        if (isAdmin && post.source === "supabase" && UUID_REGEX.test(post.id)) {
          const { error } = await supabase.from("posts").delete().eq("id", post.id);
          if (error) {
            console.warn("Supabase delete post notice:", error.message);
          }
        }
        adminDeletePost({
          postId: post.id,
          postTitle: post.title,
          reason: modalReason,
          adminId,
          adminName,
        });
        toast.success("ลบประกาศออกจากระบบเรียบร้อยแล้ว");
        void qc.invalidateQueries({ queryKey: ["posts"] });
        void qc.invalidateQueries({ queryKey: ["search-posts"] });
        void qc.invalidateQueries({ queryKey: ["post", post.id] });
        void refetchPosts();
      } else if (modal.kind === "suspend_user") {
        const { user: targetUser, suspend } = modal;
        adminSetUserSuspended({
          userId: targetUser.id,
          displayName: targetUser.display_name,
          suspend,
          reason: modalReason,
          adminId,
          adminName,
        });
        toast.success(
          suspend
            ? `ระงับบัญชี ${targetUser.display_name} แล้ว`
            : `ปลดระงับบัญชี ${targetUser.display_name} แล้ว`
        );
      } else if (modal.kind === "resolve_report") {
        const { report, nextStatus } = modal;
        if (isAdmin && report.source === "supabase" && UUID_REGEX.test(report.id)) {
          const { error } = await supabase
            .from("reports")
            .update({ status: nextStatus })
            .eq("id", report.id);
          if (error) {
            console.warn("Supabase report update notice:", error.message);
          }
        }
        adminUpdateReportStatus({
          reportId: report.id,
          targetType: report.target_type,
          targetId: report.target_id,
          targetTitle: report.target_title,
          status: nextStatus,
          note: modalReason,
          adminId,
          adminName,
        });
        toast.success(`อัปเดตสถานะรายงานเป็น "${REPORT_STATUS_LABEL[nextStatus]}"`);
        void refetchReports();
      }
      setModal(null);
      setModalReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    } finally {
      setModalBusy(false);
    }
  }

  function handleQuickRefresh() {
    void refetchPosts();
    void refetchProfiles();
    void refetchReports();
    setAdminStore(readAdminStore());
    toast.success("รีเฟรชข้อมูลล่าสุดแล้ว");
  }

  // Loading state
  if (loading || !storeReady) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6 text-muted-foreground text-sm">
        กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...
      </div>
    );
  }

  // Access Gate when not admin and demo mode not enabled
  if (!effectiveIsAdmin) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="border-b border-border bg-surface/90 backdrop-blur sticky top-0 z-20">
          <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
            <Link
              href="/profile"
              className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> กลับหน้าโปรไฟล์
            </Link>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-3xl bg-surface border border-border p-6 shadow-[var(--shadow-card)] text-center space-y-4">
            <div className="size-16 rounded-2xl bg-primary-soft text-primary mx-auto flex items-center justify-center">
              <Shield className="size-8" />
            </div>
            <div>
              <h1 className="text-[20px] font-bold">พื้นที่สำหรับผู้ดูแลระบบ (Admin)</h1>
              <p className="mt-2 text-[13.5px] text-muted-foreground leading-relaxed">
                สิทธิ์ผู้ดูแลระบบจริงจะตรวจสอบจากตาราง <code className="px-1.5 py-0.5 rounded bg-muted text-foreground text-[12px]">user_roles</code>{" "}
                (`role = &apos;admin&apos;`) บน Supabase
              </p>
            </div>

            {!userId && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-[12.5px] text-amber-700 dark:text-amber-300">
                คุณยังไม่ได้เข้าสู่ระบบ หากมีบัญชีแอดมินกรุณาเข้าสู่ระบบก่อน
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  enableDemoAdmin();
                  toast.success("เปิดใช้งานโหมดทดสอบผู้ดูแลระบบแล้ว");
                }}
                className="w-full h-12 rounded-xl bg-primary text-primary-foreground font-semibold text-[14px] shadow-[var(--shadow-pop)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="size-4" />
                เปิดใช้งานโหมดทดสอบผู้ดูแลระบบ (Demo)
              </button>
              <Link
                href={userId ? "/profile" : "/auth"}
                className="w-full h-11 rounded-xl border border-border bg-background text-[13.5px] font-medium flex items-center justify-center hover:bg-muted transition"
              >
                {userId ? "กลับไปหน้าโปรไฟล์" : "ไปหน้าเข้าสู่ระบบ"}
              </Link>
            </div>

            <p className="text-[11.5px] text-muted-foreground leading-relaxed pt-1 border-t border-border">
              หมายเหตุ: โหมด Demo จะบันทึกการซ่อน/ลบประกาศ, ระงับบัญชี และรายงานไว้ในเครื่องนี้ (`localStorage`) เพื่อให้ทดสอบ UI ได้ครบ โดยไม่แก้ไขสิทธิ์ฐานข้อมูล Supabase จริง
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-12">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur border-b border-border">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="size-9 rounded-xl bg-background border border-border flex items-center justify-center hover:border-primary/40 transition"
              aria-label="กลับหน้าแรก"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[18px] font-bold leading-tight">
                  ศูนย์ผู้ดูแลระบบ (Admin)
                </h1>
                {isAdmin ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    สิทธิ์จริง (Supabase)
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                    โหมด Demo (Local)
                  </span>
                )}
              </div>
              <p className="text-[12px] text-muted-foreground">
                ซ่อน/ลบประกาศ · ระงับบัญชี · รับรายงาน · บันทึกการกระทำ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickRefresh}
              className="h-9 px-3 rounded-xl border border-border bg-background text-[12.5px] font-medium flex items-center gap-1.5 hover:border-primary/40 cursor-pointer"
            >
              <RefreshCw className="size-3.5" /> รีเฟรช
            </button>
            <ThemeToggle />
            {isDemoAdmin && !isAdmin && (
              <button
                type="button"
                onClick={() => {
                  disableDemoAdmin();
                  toast.success("ออกจากโหมดทดสอบผู้ดูแลระบบแล้ว");
                }}
                className="h-9 px-3 rounded-xl border border-destructive/30 text-destructive text-[12px] font-medium hover:bg-destructive/10 cursor-pointer"
              >
                ออกจาก Demo
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* Demo mode info strip */}
        {isDemoAdmin && !isAdmin && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-2.5 text-[12.5px]">
            <AlertTriangle className="size-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-foreground/90 leading-relaxed">
              <strong>กำลังใช้งานโหมดทดสอบ (Demo Admin):</strong> การซ่อน/ลบประกาศและการระงับบัญชีจะทำงานทันทีในหน้าฟีด ค้นหา และหน้ารายละเอียดของเบราว์เซอร์นี้ พร้อมบันทึกไว้ในตาราง Audit Log ด้านล่าง
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard
            label="รายงานรอจัดการ"
            value={pendingReportsCount}
            icon={<Flag className="size-4" />}
            accent="text-destructive bg-destructive/10"
            onClick={() => setTab("reports")}
          />
          <KpiCard
            label="ประกาศแสดง / ซ่อน"
            value={`${visiblePostsCount} / ${hiddenPostsCount}`}
            icon={<FileText className="size-4" />}
            accent="text-primary bg-primary-soft"
            onClick={() => setTab("posts")}
          />
          <KpiCard
            label="บัญชีถูกระงับ"
            value={suspendedCount}
            icon={<Ban className="size-4" />}
            accent="text-amber-600 dark:text-amber-400 bg-amber-500/15"
            onClick={() => setTab("users")}
          />
          <KpiCard
            label="บันทึกการกระทำ"
            value={adminStore.logs.length}
            icon={<History className="size-4" />}
            accent="text-blue-600 dark:text-blue-400 bg-blue-500/15"
            onClick={() => setTab("logs")}
          />
        </section>

        {/* Tabs Navigation */}
        <nav className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          <AdminTabBtn
            active={tab === "reports"}
            onClick={() => setTab("reports")}
            icon={<Flag className="size-4" />}
            label="รับรายงาน"
            count={pendingReportsCount > 0 ? pendingReportsCount : undefined}
            alert={pendingReportsCount > 0}
          />
          <AdminTabBtn
            active={tab === "posts"}
            onClick={() => setTab("posts")}
            icon={<FileText className="size-4" />}
            label="จัดการประกาศ"
            count={allPosts.length}
          />
          <AdminTabBtn
            active={tab === "users"}
            onClick={() => setTab("users")}
            icon={<Users className="size-4" />}
            label="จัดการบัญชีผู้ใช้"
            count={allUsers.length}
          />
          <AdminTabBtn
            active={tab === "logs"}
            onClick={() => setTab("logs")}
            icon={<History className="size-4" />}
            label="บันทึกแอดมิน"
            count={adminStore.logs.length}
          />
        </nav>

        {/* TAB 1: REPORTS */}
        {tab === "reports" && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {(["all", "open", "reviewing", "resolved", "dismissed"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setReportStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-xl text-[12px] font-medium border shrink-0 cursor-pointer transition ${
                      reportStatusFilter === s
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-surface border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "all" ? "ทุกสถานะ" : REPORT_STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {(["all", "post", "comment", "profile", "chat"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setReportTypeFilter(t)}
                    className={`px-2.5 py-1.5 rounded-xl text-[12px] font-medium border shrink-0 cursor-pointer transition ${
                      reportTypeFilter === t
                        ? "bg-foreground text-background border-foreground"
                        : "bg-surface border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t === "all" ? "ทุกประเภท" : REPORT_TARGET_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>

            {filteredReports.length === 0 ? (
              <EmptyState text="ไม่มีรายการรายงานที่ตรงกับตัวกรอง" />
            ) : (
              <div className="space-y-3">
                {filteredReports.map((r) => {
                  const relatedPost = r.post_id ? postMap.get(r.post_id) : undefined;
                  const relatedUser = r.target_owner_id
                    ? userMap.get(r.target_owner_id)
                    : undefined;
                  const statusTone =
                    r.status === "open"
                      ? "bg-destructive/15 text-destructive border-destructive/30"
                      : r.status === "reviewing"
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                        : r.status === "resolved"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          : "bg-muted text-muted-foreground border-border";

                  return (
                    <div
                      key={r.id}
                      className="rounded-2xl bg-surface border border-border p-4 space-y-3 shadow-[var(--shadow-card)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusTone}`}
                          >
                            {REPORT_STATUS_LABEL[r.status]}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-soft text-primary">
                            {REPORT_TARGET_LABEL[r.target_type]}
                          </span>
                          <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                            {r.source === "supabase" ? "Supabase" : "ในแอป"}
                          </span>
                        </div>
                        <span className="text-[11.5px] text-muted-foreground flex items-center gap-1">
                          <Clock className="size-3" /> {relativeTime(r.created_at)}
                        </span>
                      </div>

                      <div>
                        <p className="font-semibold text-[15px] text-foreground">
                          {r.target_title}
                        </p>
                        <p className="mt-1 text-[13px] text-foreground/90 bg-muted/50 rounded-xl p-2.5 border border-border/60">
                          <span className="font-semibold text-destructive">เหตุผล:</span> {r.reason}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                          <span>ผู้รายงาน: <strong className="text-foreground">{r.reporter_name}</strong></span>
                          {r.target_owner_name && (
                            <span>เจ้าของเนื้อหา: <strong className="text-foreground">{r.target_owner_name}</strong></span>
                          )}
                        </div>
                        {r.resolution_note && (
                          <p className="mt-2 text-[12px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
                            <strong>หมายเหตุแอดมิน ({r.handled_by || "ผู้ดูแล"}):</strong> {r.resolution_note}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border/70">
                        {r.status === "open" && (
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                kind: "resolve_report",
                                report: r,
                                nextStatus: "reviewing",
                              })
                            }
                            className="h-8 px-3 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[12px] font-medium hover:bg-amber-500/25 cursor-pointer"
                          >
                            รับเรื่องตรวจสอบ
                          </button>
                        )}
                        {(r.status === "open" || r.status === "reviewing") && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                openModal({
                                  kind: "resolve_report",
                                  report: r,
                                  nextStatus: "resolved",
                                })
                              }
                              className="h-8 px-3 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[12px] font-medium flex items-center gap-1 hover:bg-emerald-500/25 cursor-pointer"
                            >
                              <CheckCircle2 className="size-3.5" /> จัดการแล้ว
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openModal({
                                  kind: "resolve_report",
                                  report: r,
                                  nextStatus: "dismissed",
                                })
                              }
                              className="h-8 px-3 rounded-lg bg-muted text-muted-foreground border border-border text-[12px] font-medium flex items-center gap-1 hover:text-foreground cursor-pointer"
                            >
                              <XCircle className="size-3.5" /> ไม่พบความผิด
                            </button>
                          </>
                        )}

                        {relatedPost && !isPostDeleted(relatedPost.id) && (
                          <>
                            <Link
                              href={`/post/${relatedPost.id}`}
                              className="h-8 px-3 rounded-lg border border-border bg-background text-[12px] font-medium flex items-center gap-1 hover:border-primary/40"
                            >
                              <ExternalLink className="size-3" /> ดูประกาศ
                            </Link>
                            <button
                              type="button"
                              onClick={() =>
                                openModal({
                                  kind: "hide_post",
                                  post: relatedPost,
                                  hide: !isPostHidden(relatedPost),
                                })
                              }
                              className="h-8 px-3 rounded-lg border border-border bg-background text-[12px] font-medium flex items-center gap-1 hover:border-amber-500/50 cursor-pointer"
                            >
                              {isPostHidden(relatedPost) ? (
                                <>
                                  <Eye className="size-3.5" /> แสดงประกาศ
                                </>
                              ) : (
                                <>
                                  <EyeOff className="size-3.5" /> ซ่อนประกาศ
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openModal({ kind: "delete_post", post: relatedPost })
                              }
                              className="h-8 px-3 rounded-lg border border-destructive/30 text-destructive text-[12px] font-medium flex items-center gap-1 hover:bg-destructive/10 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" /> ลบประกาศ
                            </button>
                          </>
                        )}

                        {relatedUser && (
                          <button
                            type="button"
                            onClick={() =>
                              openModal({
                                kind: "suspend_user",
                                user: relatedUser,
                                suspend: !isUserSuspended(relatedUser.id),
                              })
                            }
                            className="h-8 px-3 rounded-lg border border-destructive/30 text-destructive text-[12px] font-medium flex items-center gap-1 hover:bg-destructive/10 cursor-pointer"
                          >
                            <Ban className="size-3.5" />
                            {isUserSuspended(relatedUser.id) ? "ปลดระงับบัญชี" : "ระงับบัญชี"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: POSTS MANAGEMENT */}
        {tab === "posts" && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 flex items-center gap-2 px-3.5 h-10 rounded-xl bg-surface border border-border focus-within:border-primary">
                <Search className="size-4 text-muted-foreground" />
                <input
                  value={postQuery}
                  onChange={(e) => setPostQuery(e.target.value)}
                  placeholder="ค้นหาชื่อประกาศ, สถานที่, หรือผู้โพสต์..."
                  className="flex-1 bg-transparent text-[13.5px] focus:outline-none"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {([
                  { id: "all", label: "ทั้งหมด" },
                  { id: "visible", label: "แสดงอยู่" },
                  { id: "hidden", label: "ซ่อนอยู่" },
                  { id: "deleted", label: "ถูกลบ" },
                  { id: "lost", label: "ของหาย" },
                  { id: "found", label: "พบของ" },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPostFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-[12px] font-medium border shrink-0 cursor-pointer ${
                      postFilter === f.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-surface border-border text-muted-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredPosts.length === 0 ? (
              <EmptyState text="ไม่พบประกาศที่ตรงกับเงื่อนไข" />
            ) : (
              <div className="space-y-3">
                {filteredPosts.map((p) => {
                  const deleted = isPostDeleted(p.id);
                  const hidden = isPostHidden(p);
                  const author = userMap.get(p.user_id);
                  const hiddenMeta = adminStore.hiddenPostIds[p.id];
                  const deletedMeta = adminStore.deletedPostIds[p.id];

                  return (
                    <div
                      key={p.id}
                      className={`rounded-2xl bg-surface border p-4 flex flex-col sm:flex-row gap-3 sm:items-center shadow-[var(--shadow-card)] ${
                        deleted
                          ? "border-destructive/40 opacity-75"
                          : hidden
                            ? "border-amber-500/40"
                            : "border-border"
                      }`}
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <div
                          className="size-16 shrink-0 rounded-xl flex items-center justify-center text-3xl overflow-hidden"
                          style={{ background: `oklch(0.94 0.05 ${p.image_hue})` }}
                        >
                          {p.image_url ? (
                            <img src={p.image_url} alt="" className="size-full object-cover" />
                          ) : (
                            p.image_emoji
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <TypeBadge type={p.type} />
                            <StatusBadge status={p.status} />
                            {deleted && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-destructive/15 text-destructive">
                                ถูกลบแล้ว
                              </span>
                            )}
                            {!deleted && hidden && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                ซ่อนอยู่
                              </span>
                            )}
                            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                              {p.source === "supabase" ? "Supabase" : "ชุมชน"}
                            </span>
                          </div>

                          <h3 className="font-semibold text-[14.5px] truncate">{p.title}</h3>
                          <p className="text-[12px] text-muted-foreground truncate">
                            {CATEGORY_EMOJI[p.category]} {CATEGORY_LABEL[p.category]} · โดย{" "}
                            <strong className="text-foreground">
                              {author?.display_name || "ผู้ใช้งาน"}
                            </strong>{" "}
                            · {relativeTime(p.created_at)}
                          </p>
                          {(deletedMeta?.reason || hiddenMeta?.reason) && (
                            <p className="text-[11.5px] text-amber-700 dark:text-amber-400">
                              เหตุผล: {deletedMeta?.reason || hiddenMeta?.reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Link
                          href={`/post/${p.id}`}
                          className="h-9 px-3 rounded-xl border border-border bg-background text-[12px] font-medium flex items-center gap-1 hover:border-primary/40"
                        >
                          <ExternalLink className="size-3.5" /> ดู
                        </Link>
                        {!deleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => openModal({ kind: "hide_post", post: p, hide: !hidden })}
                              className={`h-9 px-3 rounded-xl border text-[12px] font-medium flex items-center gap-1 cursor-pointer ${
                                hidden
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {hidden ? (
                                <>
                                  <Eye className="size-3.5" /> แสดงอีกครั้ง
                                </>
                              ) : (
                                <>
                                  <EyeOff className="size-3.5" /> ซ่อน
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openModal({ kind: "delete_post", post: p })}
                              className="h-9 px-3 rounded-xl border border-destructive/30 text-destructive text-[12px] font-medium flex items-center gap-1 hover:bg-destructive/10 cursor-pointer"
                            >
                              <Trash2 className="size-3.5" /> ลบ
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: USERS MANAGEMENT */}
        {tab === "users" && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 flex items-center gap-2 px-3.5 h-10 rounded-xl bg-surface border border-border focus-within:border-primary">
                <Search className="size-4 text-muted-foreground" />
                <input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="ค้นหาชื่อผู้ใช้หรือรหัสบัญชี..."
                  className="flex-1 bg-transparent text-[13.5px] focus:outline-none"
                />
              </div>
              <div className="flex gap-1.5">
                {([
                  { id: "all", label: "ทั้งหมด" },
                  { id: "active", label: "ปกติ" },
                  { id: "suspended", label: "ถูกระงับ" },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-[12px] font-medium border shrink-0 cursor-pointer ${
                      userFilter === f.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-surface border-border text-muted-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <EmptyState text="ไม่พบบัญชีผู้ใช้ที่ตรงกับเงื่อนไข" />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredUsers.map((u) => {
                  const suspended = adminStore.suspendedUsers[u.id];
                  const postsCount = postCountByUser.get(u.id) ?? 0;

                  return (
                    <div
                      key={u.id}
                      className={`rounded-2xl bg-surface border p-4 space-y-3 shadow-[var(--shadow-card)] ${
                        suspended ? "border-destructive/40" : "border-border"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="size-12 rounded-2xl bg-primary-soft text-primary flex items-center justify-center text-2xl font-bold shrink-0">
                          {u.avatar_emoji || initialsOf(u.display_name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-[15px] flex items-center gap-1.5 truncate">
                            <span className="truncate">{u.display_name}</span>
                            {u.verified && (
                              <ShieldCheck className="size-4 text-primary shrink-0" />
                            )}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground mt-0.5">
                            <span>★ {Number(u.reputation ?? 5).toFixed(1)}</span>
                            <span>· {postsCount} ประกาศ</span>
                            <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-muted">
                              {u.source === "supabase" ? "Supabase" : u.source === "community" ? "ชุมชน" : "เครื่องนี้"}
                            </span>
                          </div>
                        </div>
                        {suspended ? (
                          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-destructive/15 text-destructive shrink-0">
                            ถูกระงับ
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                            ปกติ
                          </span>
                        )}
                      </div>

                      {suspended && (
                        <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-3 py-2 text-[12px] text-destructive">
                          <p><strong>เหตุผลที่ระงับ:</strong> {suspended.reason}</p>
                          <p className="opacity-80 mt-0.5">
                            โดย {suspended.suspended_by} · {relativeTime(suspended.suspended_at)}
                          </p>
                        </div>
                      )}

                      <div className="flex justify-end pt-1 border-t border-border/60">
                        <button
                          type="button"
                          onClick={() =>
                            openModal({
                              kind: "suspend_user",
                              user: u,
                              suspend: !suspended,
                            })
                          }
                          className={`h-9 px-3.5 rounded-xl text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer border transition ${
                            suspended
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                              : "border-destructive/30 text-destructive hover:bg-destructive/10"
                          }`}
                        >
                          {suspended ? (
                            <>
                              <CheckCircle2 className="size-3.5" /> ปลดระงับบัญชี
                            </>
                          ) : (
                            <>
                              <Ban className="size-3.5" /> ระงับบัญชี
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: AUDIT LOG */}
        {tab === "logs" && (
          <section className="space-y-4">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[
                { id: "all", label: "ทั้งหมด" },
                { id: "hide_post", label: "ซ่อนประกาศ" },
                { id: "delete_post", label: "ลบประกาศ" },
                { id: "suspend_user", label: "ระงับบัญชี" },
                { id: "unsuspend_user", label: "ปลดระงับ" },
                { id: "report_resolved", label: "ปิดรายงาน" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLogFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-[12px] font-medium border shrink-0 cursor-pointer ${
                    logFilter === f.id
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-surface border-border text-muted-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredLogs.length === 0 ? (
              <EmptyState text="ยังไม่มีบันทึกการกระทำของแอดมิน" />
            ) : (
              <div className="space-y-2.5">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-2xl bg-surface border border-border p-3.5 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-soft text-primary">
                          {ADMIN_ACTION_LABEL[log.action]}
                        </span>
                        <span className="text-[13.5px] font-semibold text-foreground truncate">
                          {log.target_label}
                        </span>
                      </div>
                      <p className="text-[12.5px] text-muted-foreground">
                        เหตุผล/หมายเหตุ: <span className="text-foreground/90">{log.reason}</span>
                      </p>
                      <p className="text-[11.5px] text-muted-foreground">
                        โดย <strong className="text-foreground">{log.admin_name}</strong>
                      </p>
                    </div>
                    <span className="text-[11.5px] text-muted-foreground shrink-0 flex items-center gap-1">
                      <Clock className="size-3" /> {relativeTime(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Reason / Confirmation Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md bg-surface border border-border rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="size-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <ShieldAlert className="size-4" />
                </span>
                <h2 className="text-[16px] font-bold">
                  {modal.kind === "hide_post"
                    ? modal.hide
                      ? "ยืนยันการซ่อนประกาศ"
                      : "ยืนยันการแสดงประกาศอีกครั้ง"
                    : modal.kind === "delete_post"
                      ? "ยืนยันการลบประกาศ"
                      : modal.kind === "suspend_user"
                        ? modal.suspend
                          ? "ยืนยันการระงับบัญชี"
                          : "ยืนยันการปลดระงับบัญชี"
                        : `อัปเดตสถานะ: ${REPORT_STATUS_LABEL[modal.nextStatus]}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="size-8 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={confirmModalAction} className="mt-4 space-y-4">
              <div className="rounded-xl bg-muted/60 p-3 text-[13px] text-foreground">
                <span className="text-muted-foreground">เป้าหมาย: </span>
                <strong>
                  {modal.kind === "hide_post" || modal.kind === "delete_post"
                    ? modal.post.title
                    : modal.kind === "suspend_user"
                      ? modal.user.display_name
                      : modal.report.target_title}
                </strong>
              </div>

              <div>
                <label className="text-[13px] font-semibold block mb-1.5">
                  {modal.kind === "resolve_report"
                    ? "หมายเหตุการตรวจสอบ"
                    : "เหตุผล (บันทึกลง Audit Log)"}
                </label>
                <textarea
                  rows={3}
                  value={modalReason}
                  onChange={(e) => setModalReason(e.target.value)}
                  required={
                    modal.kind === "delete_post" ||
                    (modal.kind === "suspend_user" && modal.suspend)
                  }
                  placeholder="ระบุเหตุผลสั้นๆ เพื่อใช้ตรวจสอบย้อนหลัง..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-[13.5px] focus:outline-none focus:border-primary resize-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="flex-1 h-11 rounded-xl border border-border text-[13px] font-medium hover:bg-muted cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={modalBusy}
                  className={`flex-[1.5] h-11 rounded-xl text-[13px] font-semibold cursor-pointer disabled:opacity-60 ${
                    modal.kind === "delete_post" ||
                    (modal.kind === "suspend_user" && modal.suspend)
                      ? "bg-destructive text-destructive-foreground"
                      : "bg-primary text-primary-foreground"
                  }`}
                >
                  {modalBusy ? "กำลังดำเนินการ..." : "ยืนยันดำเนินการ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  accent,
  onClick,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  accent: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left rounded-2xl bg-surface border border-border p-4 shadow-[var(--shadow-card)] hover:border-primary/40 transition cursor-pointer"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`size-8 rounded-xl flex items-center justify-center ${accent}`}>
          {icon}
        </span>
      </div>
      <p className="mt-3 text-[22px] font-bold leading-none">{value}</p>
      <p className="mt-1 text-[12px] text-muted-foreground">{label}</p>
    </button>
  );
}

function AdminTabBtn({
  active,
  onClick,
  icon,
  label,
  count,
  alert,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count?: number;
  alert?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-10 px-4 rounded-xl border text-[13px] font-semibold flex items-center gap-2 shrink-0 transition cursor-pointer ${
        active
          ? "bg-primary text-primary-foreground border-primary shadow-[var(--shadow-pop)]"
          : "bg-surface border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      <span>{label}</span>
      {typeof count === "number" && (
        <span
          className={`text-[11px] px-1.5 py-0.5 rounded-full font-bold ${
            active
              ? "bg-white/20 text-white"
              : alert
                ? "bg-destructive text-destructive-foreground"
                : "bg-muted text-foreground"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-10 text-center text-[13.5px] text-muted-foreground">
      {text}
    </div>
  );
}
