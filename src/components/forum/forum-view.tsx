"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  HeartIcon,
  Loader2Icon,
  LogInIcon,
  MessageSquareIcon,
  MessagesSquareIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  StoreIcon,
  Trash2Icon,
  UserRoundIcon,
  XIcon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState, errorMessage } from "@/components/common/error-state";
import {
  ResponsiveSheet,
  ResponsiveSheetBody,
  ResponsiveSheetContent,
  ResponsiveSheetDescription,
  ResponsiveSheetFooter,
  ResponsiveSheetHeader,
  ResponsiveSheetTitle,
} from "@/components/common/responsive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useNow } from "@/hooks/use-now";
import { useSession } from "@/hooks/use-session";
import { api } from "@/lib/api/client";
import {
  FORUM_POST_MAX,
  FORUM_REPLY_MAX,
  FORUM_TITLE_MAX,
  FORUM_TOPICS,
  FORUM_TOPIC_LABELS,
  type CreateForumPostBody,
  type CreateForumReplyBody,
  type ForumAuthorView,
  type ForumLikeResponse,
  type ForumListResponse,
  type ForumPostResponse,
  type ForumPostView,
  type ForumReplyResponse,
  type ForumTopic,
} from "@/lib/contracts";
import { formatClockId, wibDate } from "@/lib/time";
import { cn } from "@/lib/utils";

const TOPIC_STYLE: Record<ForumTopic, string> = {
  UMUM: "bg-muted text-muted-foreground",
  REKOMENDASI: "bg-brand-soft text-primary",
  PROMO_WARUNG: "bg-deal/15 text-deal",
  TIPS_HEMAT: "bg-leaf/15 text-leaf",
};

function formatRelativeTime(iso: string, nowMs: number | null): string {
  const d = new Date(iso);
  const target = wibDate(d);
  const [, month, day] = target.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const staticLabel = `${Number(day)} ${months[Number(month) - 1] ?? month} ${formatClockId(d)}`;

  if (nowMs === null) return staticLabel;
  const diffSec = Math.max(0, Math.floor((nowMs - d.getTime()) / 1000));
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  if (wibDate(new Date(nowMs)) === target) return `Hari ini, ${formatClockId(d)} WIB`;
  return staticLabel;
}

function AuthorBadge({ author }: { author: ForumAuthorView }) {
  const isMerchant = author.role === "PENJUAL";
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          "inline-flex size-9 shrink-0 items-center justify-center rounded-full",
          isMerchant ? "bg-brand-soft text-primary" : "bg-muted text-muted-foreground",
        )}
        aria-hidden
      >
        {isMerchant ? <StoreIcon className="size-4" /> : <UserRoundIcon className="size-4" />}
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-foreground">{author.display_name}</span>
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold",
              isMerchant ? "bg-brand-soft text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {isMerchant ? "Penjual" : "Pembeli"}
          </span>
        </div>
        {isMerchant && author.merchant_name && (
          <div className="truncate text-xs text-muted-foreground">
            {author.merchant_slug ? (
              <Link
                href={`/warung/${author.merchant_slug}`}
                onClick={(e) => e.stopPropagation()}
                className="font-medium text-primary hover:underline"
              >
                {author.merchant_name}
              </Link>
            ) : (
              <span>{author.merchant_name}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const forumKeys = {
  all: ["forum"] as const,
  list: (topic: ForumTopic | "ALL", q: string) => ["forum", "posts", topic, q] as const,
  detail: (id: string) => ["forum", "post", id] as const,
};

export function ForumView({ mode }: { mode: "customer" | "merchant" }) {
  const { user, isLoading: sessionLoading } = useSession();
  const now = useNow(30_000);
  const qc = useQueryClient();

  const [topicFilter, setTopicFilter] = useState<ForumTopic | "ALL">("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [activePostId, setActivePostId] = useState<string | null>(null);

  const [newTopic, setNewTopic] = useState<ForumTopic>(mode === "merchant" ? "PROMO_WARUNG" : "UMUM");
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [replyText, setReplyText] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "post"; id: string; title: string } | { kind: "reply"; id: string; postId: string } | null
  >(null);

  const trimmedQuery = searchInput.trim();
  const postsQuery = useQuery({
    queryKey: forumKeys.list(topicFilter, trimmedQuery),
    queryFn: () =>
      api.get<ForumListResponse>("/forum/posts", {
        topic: topicFilter !== "ALL" ? topicFilter : undefined,
        q: trimmedQuery || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: activePostId ? forumKeys.detail(activePostId) : ["forum", "post", "idle"],
    queryFn: () => api.get<ForumPostResponse>(`/forum/posts/${activePostId}`),
    enabled: Boolean(activePostId),
  });

  const invalidateForum = () => {
    void qc.invalidateQueries({ queryKey: forumKeys.all });
  };

  const createPost = useMutation({
    mutationFn: (payload: CreateForumPostBody) => api.post<ForumPostResponse>("/forum/posts", payload),
    onSuccess: (res) => {
      toast.success("Diskusi berhasil diterbitkan");
      setNewTitle("");
      setNewBody("");
      setComposerOpen(false);
      invalidateForum();
      setActivePostId(res.post.id);
    },
    onError: (err) => toast.error(errorMessage(err, "Gagal menerbitkan diskusi")),
  });

  const createReply = useMutation({
    mutationFn: ({ postId, body }: { postId: string; body: string }) => {
      const payload: CreateForumReplyBody = { body };
      return api.post<ForumReplyResponse>(`/forum/posts/${postId}/replies`, payload);
    },
    onSuccess: (_res, vars) => {
      setReplyText("");
      toast.success("Balasan terkirim");
      void qc.invalidateQueries({ queryKey: forumKeys.detail(vars.postId) });
      void qc.invalidateQueries({ queryKey: ["forum", "posts"] });
    },
    onError: (err) => toast.error(errorMessage(err, "Gagal mengirim balasan")),
  });

  const toggleLike = useMutation({
    mutationFn: (postId: string) => api.post<ForumLikeResponse>(`/forum/posts/${postId}/like`),
    onSuccess: (res, postId) => {
      qc.setQueriesData<ForumListResponse>({ queryKey: ["forum", "posts"] }, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          posts: prev.posts.map((p) =>
            p.id === postId ? { ...p, liked_by_me: res.liked, likes_count: res.likes_count } : p,
          ),
        };
      });
      qc.setQueryData<ForumPostResponse>(forumKeys.detail(postId), (prev) => {
        if (!prev) return prev;
        return {
          post: {
            ...prev.post,
            liked_by_me: res.liked,
            likes_count: res.likes_count,
          },
        };
      });
    },
    onError: (err) => toast.error(errorMessage(err, "Masuk dulu untuk menyukai diskusi")),
  });

  const confirmDelete = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.kind === "post") {
        await api.del(`/forum/posts/${deleteTarget.id}`);
      } else {
        await api.del(`/forum/replies/${deleteTarget.id}`);
      }
    },
    onSuccess: () => {
      const deleted = deleteTarget;
      setDeleteTarget(null);
      if (!deleted) return;
      if (deleted.kind === "post") {
        toast.success("Diskusi dihapus");
        if (activePostId === deleted.id) setActivePostId(null);
      } else {
        toast.success("Balasan dihapus");
        void qc.invalidateQueries({ queryKey: forumKeys.detail(deleted.postId) });
      }
      void qc.invalidateQueries({ queryKey: ["forum", "posts"] });
    },
    onError: (err) => toast.error(errorMessage(err, "Gagal menghapus")),
  });

  const handleOpenComposer = () => {
    if (!user) {
      toast.info("Silakan masuk dulu untuk membuat diskusi");
      return;
    }
    setComposerOpen(true);
  };

  const handleToggleLike = (postId: string) => {
    if (!user) {
      toast.info("Silakan masuk dulu untuk menyukai diskusi");
      return;
    }
    toggleLike.mutate(postId);
  };

  const loginHref = mode === "merchant" ? "/auth/login?next=/merchant/forum" : "/auth/login?next=/forum";
  const posts = postsQuery.data?.posts ?? [];
  const activePost: ForumPostView | undefined =
    detailQuery.data?.post ?? posts.find((p) => p.id === activePostId);

  return (
    <div className="space-y-4">
      {/* Banner / quick action row */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-primary">
            <MessagesSquareIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">Ruang diskusi pembeli dan mitra warung</h2>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Tanya menu, bagikan info promo malam, atau beri masukan langsung antar sesama pengguna Larisin.
            </p>
          </div>
        </div>
        {!sessionLoading && !user ? (
          <Button asChild size="sm" className="shrink-0 rounded-xl font-semibold">
            <Link href={loginHref}>
              <LogInIcon className="size-4" aria-hidden />
              Masuk untuk ikut ngobrol
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={handleOpenComposer}
            disabled={sessionLoading}
            className="shrink-0 rounded-xl font-semibold"
          >
            <PlusIcon className="size-4" aria-hidden />
            Buat diskusi
          </Button>
        )}
      </div>

      {/* Search & topic chips */}
      <div className="space-y-2.5">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari topik, nama warung, atau isi diskusi..."
            aria-label="Cari diskusi forum"
            className="h-11 rounded-xl bg-card pl-10 pr-9"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Hapus kata pencarian"
              className="absolute top-1/2 right-2.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter topik forum">
          <button
            type="button"
            onClick={() => setTopicFilter("ALL")}
            aria-pressed={topicFilter === "ALL"}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
              topicFilter === "ALL"
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            Semua
          </button>
          {FORUM_TOPICS.map((topic) => {
            const selected = topicFilter === topic;
            return (
              <button
                key={topic}
                type="button"
                onClick={() => setTopicFilter(topic)}
                aria-pressed={selected}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {FORUM_TOPIC_LABELS[topic]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feed */}
      {postsQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-12 w-full" />
            </div>
          ))}
        </div>
      ) : postsQuery.isError ? (
        <ErrorState
          error={postsQuery.error}
          onRetry={() => void postsQuery.refetch()}
          retrying={postsQuery.isRefetching}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={MessagesSquareIcon}
          title={trimmedQuery || topicFilter !== "ALL" ? "Belum ada diskusi yang cocok" : "Forum masih sepi"}
          description={
            trimmedQuery || topicFilter !== "ALL"
              ? "Coba ubah kata kunci atau pilih topik lain."
              : "Mulai obrolan pertama untuk pembeli dan warung di sekitarmu."
          }
          action={
            user ? (
              <Button type="button" onClick={handleOpenComposer} className="rounded-xl font-semibold">
                <PlusIcon className="size-4" aria-hidden />
                Mulai diskusi pertama
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={cn("grid gap-3", mode === "customer" ? "lg:grid-cols-2" : "xl:grid-cols-2")}>
          {posts.map((post) => (
            <article
              key={post.id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-card transition-colors hover:border-primary/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <AuthorBadge author={post.author} />
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                        TOPIC_STYLE[post.topic],
                      )}
                    >
                      {FORUM_TOPIC_LABELS[post.topic]}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {formatRelativeTime(post.created_at, now)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActivePostId(post.id)}
                  className="mt-3 block w-full text-left outline-none focus-visible:underline"
                >
                  <h3 className="text-base leading-snug font-bold text-foreground">{post.title}</h3>
                  <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                    {post.body}
                  </p>
                </button>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleLike(post.id)}
                    aria-pressed={post.liked_by_me}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                      post.liked_by_me
                        ? "bg-deal/15 text-deal"
                        : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <HeartIcon className={cn("size-3.5", post.liked_by_me && "fill-current")} aria-hidden />
                    <span className="tabular-nums">{post.likes_count}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePostId(post.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-muted/70 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <MessageSquareIcon className="size-3.5" aria-hidden />
                    <span className="tabular-nums">{post.replies_count}</span>
                    <span>Balas</span>
                  </button>
                </div>

                {post.can_delete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: "post", id: post.id, title: post.title })}
                    aria-label="Hapus diskusi"
                    className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2Icon className="size-4" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create Post Sheet */}
      <ResponsiveSheet open={composerOpen} onOpenChange={setComposerOpen}>
        <ResponsiveSheetContent>
          <ResponsiveSheetHeader>
            <ResponsiveSheetTitle>Buat diskusi baru</ResponsiveSheetTitle>
            <ResponsiveSheetDescription>
              Terlihat oleh semua pembeli dan penjual warung di Larisin.
            </ResponsiveSheetDescription>
          </ResponsiveSheetHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createPost.mutate({
                topic: newTopic,
                title: newTitle.trim(),
                body: newBody.trim(),
              });
            }}
          >
            <ResponsiveSheetBody className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Pilih topik</p>
                <div className="flex flex-wrap gap-1.5">
                  {FORUM_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setNewTopic(topic)}
                      aria-pressed={newTopic === topic}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                        newTopic === topic
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {FORUM_TOPIC_LABELS[topic]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="forum-new-title" className="text-xs font-semibold text-foreground">
                    Judul diskusi
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {newTitle.length}/{FORUM_TITLE_MAX}
                  </span>
                </div>
                <Input
                  id="forum-new-title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={FORUM_TITLE_MAX}
                  placeholder="Contoh: Info promo ayam geprek malam ini atau tanya lokasi"
                  required
                  className="h-11 rounded-xl"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="forum-new-body" className="text-xs font-semibold text-foreground">
                    Isi pesan
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {newBody.length}/{FORUM_POST_MAX}
                  </span>
                </div>
                <Textarea
                  id="forum-new-body"
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  maxLength={FORUM_POST_MAX}
                  rows={5}
                  placeholder="Tulis pertanyaan, info promo warung, atau rekomendasi makanan hemat..."
                  required
                  className="rounded-xl"
                />
              </div>
            </ResponsiveSheetBody>

            <ResponsiveSheetFooter>
              <Button
                type="submit"
                disabled={createPost.isPending || newTitle.trim().length < 3 || newBody.trim().length < 3}
                className="h-11 w-full rounded-xl font-semibold"
              >
                {createPost.isPending ? (
                  <Loader2Icon className="size-4 animate-spin" aria-hidden />
                ) : (
                  <SendIcon className="size-4" aria-hidden />
                )}
                Terbitkan diskusi
              </Button>
            </ResponsiveSheetFooter>
          </form>
        </ResponsiveSheetContent>
      </ResponsiveSheet>

      {/* Thread Detail + Replies Sheet */}
      <ResponsiveSheet
        open={Boolean(activePostId)}
        onOpenChange={(open) => {
          if (!open) {
            setActivePostId(null);
            setReplyText("");
          }
        }}
      >
        <ResponsiveSheetContent>
          <ResponsiveSheetHeader>
            <ResponsiveSheetTitle className="pr-8">
              {activePost ? activePost.title : "Memuat diskusi..."}
            </ResponsiveSheetTitle>
            <ResponsiveSheetDescription>
              {activePost
                ? `${FORUM_TOPIC_LABELS[activePost.topic]} • ${formatRelativeTime(activePost.created_at, now)}`
                : "Mengambil percakapan terbaru"}
            </ResponsiveSheetDescription>
          </ResponsiveSheetHeader>

          <ResponsiveSheetBody className="space-y-4">
            {activePost && (
              <>
                <div className="rounded-2xl border border-border bg-muted/35 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <AuthorBadge author={activePost.author} />
                    {activePost.can_delete && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({ kind: "post", id: activePost.id, title: activePost.title })
                        }
                        aria-label="Hapus diskusi"
                        className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2Icon className="size-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-foreground">
                    {activePost.body}
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleLike(activePost.id)}
                      aria-pressed={activePost.liked_by_me}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                        activePost.liked_by_me
                          ? "bg-deal/15 text-deal"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <HeartIcon className={cn("size-3.5", activePost.liked_by_me && "fill-current")} aria-hidden />
                      <span className="tabular-nums">{activePost.likes_count}</span> Suka
                    </button>
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                      {activePost.replies_count} balasan
                    </span>
                  </div>
                </div>

                {/* Replies list */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    Balasan
                  </h4>
                  {detailQuery.isLoading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-20 w-full rounded-xl" />
                      <Skeleton className="h-20 w-full rounded-xl" />
                    </div>
                  ) : detailQuery.isError ? (
                    <ErrorState
                      compact
                      error={detailQuery.error}
                      onRetry={() => void detailQuery.refetch()}
                      retrying={detailQuery.isRefetching}
                    />
                  ) : (detailQuery.data?.post.replies?.length ?? 0) === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      Belum ada balasan. Jadilah yang pertama menanggapi diskusi ini.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {detailQuery.data?.post.replies?.map((reply) => (
                        <li
                          key={reply.id}
                          className="rounded-2xl border border-border bg-card p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <AuthorBadge author={reply.author} />
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] text-muted-foreground tabular-nums">
                                {formatRelativeTime(reply.created_at, now)}
                              </span>
                              {reply.can_delete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: "reply",
                                      id: reply.id,
                                      postId: reply.post_id,
                                    })
                                  }
                                  aria-label="Hapus balasan"
                                  className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <Trash2Icon className="size-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-foreground">
                            {reply.body}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </ResponsiveSheetBody>

          {activePost && (
            <ResponsiveSheetFooter className="border-t border-border bg-background/95 pt-3">
              {user ? (
                <form
                  className="flex w-full items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = replyText.trim();
                    if (!clean) return;
                    createReply.mutate({ postId: activePost.id, body: clean });
                  }}
                >
                  <Textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    maxLength={FORUM_REPLY_MAX}
                    rows={2}
                    placeholder="Tulis balasan untuk diskusi ini..."
                    aria-label="Tulis balasan"
                    className="min-h-11 flex-1 resize-none rounded-xl"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={createReply.isPending || replyText.trim().length === 0}
                    aria-label="Kirim balasan"
                    className="size-11 shrink-0 rounded-xl"
                  >
                    {createReply.isPending ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <SendIcon className="size-4" />
                    )}
                  </Button>
                </form>
              ) : (
                <Button asChild className="h-11 w-full rounded-xl font-semibold">
                  <Link href={loginHref}>
                    <LogInIcon className="size-4" aria-hidden />
                    Masuk untuk membalas diskusi
                  </Link>
                </Button>
              )}
            </ResponsiveSheetFooter>
          )}
        </ResponsiveSheetContent>
      </ResponsiveSheet>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={deleteTarget?.kind === "post" ? "Hapus diskusi ini?" : "Hapus balasan ini?"}
        description={
          deleteTarget?.kind === "post"
            ? `Diskusi "${deleteTarget.title}" beserta semua balasannya akan dihapus permanen.`
            : "Balasan yang sudah dihapus tidak bisa dikembalikan."
        }
        confirmLabel="Hapus"
        destructive
        loading={confirmDelete.isPending}
        onConfirm={() => confirmDelete.mutate()}
      />
    </div>
  );
}
