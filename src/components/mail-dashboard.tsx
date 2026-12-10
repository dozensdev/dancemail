import { useState, useMemo, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Tray,
  FileText,
  PaperPlaneTilt,
  WarningOctagon,
  Trash,
  Archive,
  Star,
  PencilSimpleLine,
  SidebarSimple,
  Columns,
  List,
  ArrowsClockwise,
  Gear,
  Sun,
  Moon,
  CaretDown,
  CaretUpDown,
  Plus,
  EnvelopeSimple,
  Check,
  Clock,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MailReader } from "@/components/mail-reader";
import { MailListView } from "@/components/mail-list-view";
import { MailSplitList } from "@/components/mail-split-list";
import { AccountMenu } from "@/components/account-menu";

const ComposeDialog = lazy(() =>
  import("@/components/compose-dialog").then((m) => ({ default: m.ComposeDialog }))
);
const SettingsDialog = lazy(() =>
  import("@/components/workspace_settings_ui").then((m) => ({
    default: m.WorkspaceSettingsUI,
  }))
);
const AccountDialog = lazy(() =>
  import("@/components/account-dialog").then((m) => ({
    default: m.AccountDialog,
  }))
);
import {
  apiFetch,
  type DomainItem,
  type LabelItem,
  type Mailbox,
  type MessageCounts,
  type MessageSummary,
  type ProviderConfig,
  type RoutingRuleItem,
  type ThreadMessage,
  type User,
} from "@/lib/api";
import {
  cn,
  LABEL_COLOR_MAP,
} from "@/lib/utils";

interface MailDashboardProps {
  appName: string;
  user: User;
  onLoggedOut: () => void;
}

type FolderKey =
  | "inbox"
  | "starred"
  | "snoozed"
  | "drafts"
  | "sent"
  | "spam"
  | "trash"
  | "archive";

export function MailDashboard({
  appName,
  user,
  onLoggedOut,
}: MailDashboardProps) {
  const queryClient = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [viewMode, setViewMode] = useState<"split" | "list">("split");
  const [splitWidth, setSplitWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("mail_split_width"));
      if (Number.isFinite(saved) && saved >= 280 && saved <= 680) return saved;
    } catch {
      // ignore storage errors
    }
    return 390;
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [darkMode, setDarkMode] = useState(() =>
    document.documentElement.classList.contains("dark")
  );

  const [activeFolder, setActiveFolder] = useState<FolderKey>("inbox");
  const [activeLabelId, setActiveLabelId] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<string>("all");
  const [selectedMailboxId, setSelectedMailboxId] = useState<string>("all");
  const [unreadFilter, setUnreadFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [pageLimit, setPageLimit] = useState(50);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDefaults, setComposeDefaults] = useState<{
    draftId?: string;
    to?: string;
    subject?: string;
    body?: string;
  }>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);

  const accountsQuery = useQuery({
    queryKey: ["auth-accounts"],
    queryFn: () =>
      apiFetch<{ accounts: (User & { active: boolean })[] }>(
        "/api/auth/accounts"
      ),
  });
  const loggedInAccounts = accountsQuery.data?.accounts ?? [
    { ...user, active: true },
  ];

  // Bootstrap settings (mailboxes, labels, domains, routingRules, provider)
  const bootstrapQuery = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () =>
      apiFetch<{
        mailboxes: Mailbox[];
        labels: LabelItem[];
        domains: DomainItem[];
        routingRules: RoutingRuleItem[];
        hasAppSecret?: boolean;
        provider: ProviderConfig | null;
      }>("/api/settings/bootstrap"),
  });

  const mailboxes = useMemo(
    () => bootstrapQuery.data?.mailboxes ?? [],
    [bootstrapQuery.data?.mailboxes]
  );
  const labels = useMemo(
    () => bootstrapQuery.data?.labels ?? [],
    [bootstrapQuery.data?.labels]
  );
  const domains = useMemo(
    () => bootstrapQuery.data?.domains ?? [],
    [bootstrapQuery.data?.domains]
  );
  const routingRules = bootstrapQuery.data?.routingRules ?? [];
  const provider = bootstrapQuery.data?.provider ?? null;

  const visibleMailboxes = useMemo(() => {
    if (selectedDomain === "all") return mailboxes;
    return mailboxes.filter(
      (m) => m.address.split("@")[1]?.toLowerCase() === selectedDomain
    );
  }, [mailboxes, selectedDomain]);

  const activeMailbox = useMemo(() => {
    if (selectedMailboxId === "all") return visibleMailboxes[0] ?? mailboxes[0];
    return (
      visibleMailboxes.find((m) => m.id === selectedMailboxId) ??
      visibleMailboxes[0] ??
      mailboxes[0]
    );
  }, [visibleMailboxes, mailboxes, selectedMailboxId]);

  const orgDomains = useMemo(() => {
    const set = new Set<string>();
    for (const d of domains) set.add(d.domain.toLowerCase());
    for (const m of mailboxes) {
      const dom = m.address.split("@")[1]?.toLowerCase();
      if (dom) set.add(dom);
    }
    return Array.from(set);
  }, [domains, mailboxes]);

  const countsQuery = useQuery({
    queryKey: ["counts"],
    queryFn: () => apiFetch<MessageCounts>("/api/messages/counts"),
    refetchInterval: 30_000,
  });

  const messagesQuery = useQuery({
    queryKey: [
      "messages",
      activeFolder,
      activeLabelId,
      selectedMailboxId,
      unreadFilter,
      searchQuery,
      pageLimit,
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      if (activeLabelId) {
        params.set("labelId", activeLabelId);
      } else if (activeFolder === "starred") {
        params.set("starred", "true");
      } else if (activeFolder === "snoozed") {
        params.set("snoozed", "true");
      } else {
        params.set("folder", activeFolder);
      }
      if (selectedMailboxId !== "all") params.set("mailboxId", selectedMailboxId);
      if (unreadFilter) params.set("unread", "true");
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", String(pageLimit));
      return apiFetch<{ messages: MessageSummary[]; hasMore?: boolean }>(
        `/api/messages?${params.toString()}`
      );
    },
    refetchInterval: 20_000,
  });

  const hasMoreMessages = Boolean(messagesQuery.data?.hasMore);

  const messageList = useMemo(
    () => messagesQuery.data?.messages ?? [],
    [messagesQuery.data?.messages]
  );

  const threadQuery = useQuery({
    queryKey: ["message-detail", selectedMessageId],
    queryFn: () =>
      apiFetch<{ message: ThreadMessage; thread: ThreadMessage[] }>(
        `/api/messages/${selectedMessageId}`
      ),
    enabled: Boolean(selectedMessageId),
  });

  const refreshAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["messages"] });
    queryClient.invalidateQueries({ queryKey: ["counts"] });
    queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    if (selectedMessageId) {
      queryClient.invalidateQueries({ queryKey: ["message-detail", selectedMessageId] });
    }
  }, [queryClient, selectedMessageId]);

  const selectMessage = useCallback(
    async (msg: MessageSummary) => {
      if (msg.folder === "drafts") {
        try {
          const detail = await apiFetch<{ message: ThreadMessage }>(
            `/api/messages/${msg.id}`
          );
          const m = detail.message;
          const toStr = m.toAddresses
            .map((t) => t.address)
            .filter((a) => a && a !== "draft@localhost")
            .join(", ");
          setComposeDefaults({
            draftId: m.id,
            to: toStr,
            subject: m.subject === "(Draft)" ? "" : m.subject,
            body: m.textBody,
          });
          setComposeOpen(true);
        } catch {
          toast.error("Failed to open draft");
        }
        return;
      }

      setSelectedMessageId(msg.id);
      if (!msg.isRead) {
        await apiFetch(`/api/messages/${msg.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isRead: true }),
        }).catch(() => {});
        queryClient.invalidateQueries({ queryKey: ["messages"] });
        queryClient.invalidateQueries({ queryKey: ["counts"] });
      }
    },
    [queryClient]
  );

  function handleSplitResizeStart(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = splitWidth;
    const containerWidth =
      splitContainerRef.current?.clientWidth ?? window.innerWidth;
    const maxWidth = Math.max(320, Math.min(680, containerWidth - 360));
    let latestWidth = startWidth;

    setIsResizingSplit(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      const next = Math.round(
        Math.min(maxWidth, Math.max(280, startWidth + (ev.clientX - startX)))
      );
      latestWidth = next;
      setSplitWidth(next);
    };

    const onUp = () => {
      setIsResizingSplit(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        localStorage.setItem("mail_split_width", String(latestWidth));
      } catch {
        // ignore storage errors
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  async function emptyFolder(folder: "trash" | "spam") {
    try {
      await apiFetch(`/api/messages/folder/${folder}`, { method: "DELETE" });
      setSelectedMessageId(null);
      setCheckedIds(new Set());
      toast.success(folder === "trash" ? "Trash emptied" : "Junk emptied");
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to empty folder");
    }
  }

  // Gmail-style keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "Escape" && selectedMessageId && viewMode === "list") {
        setSelectedMessageId(null);
      } else if (e.key === "c") {
        e.preventDefault();
        setComposeDefaults({});
        setComposeOpen(true);
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("mail-search-input")?.focus();
      } else if (e.key === "r" && selectedMessageId) {
        e.preventDefault();
        document.getElementById("inline-reply-box")?.focus();
      } else if (e.key === "e" && selectedMessageId) {
        e.preventDefault();
        apiFetch(`/api/messages/${selectedMessageId}`, {
          method: "PATCH",
          body: JSON.stringify({ folder: "archive" }),
        }).then(() => {
          toast.success("Archived");
          setSelectedMessageId(null);
          refreshAll();
        });
      } else if ((e.key === "j" || e.key === "k") && messageList.length > 0) {
        e.preventDefault();
        const idx = messageList.findIndex((m) => m.id === selectedMessageId);
        const nextIdx =
          e.key === "j"
            ? Math.min(messageList.length - 1, idx + 1)
            : Math.max(0, idx <= 0 ? 0 : idx - 1);
        selectMessage(messageList[nextIdx]);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedMessageId, messageList, viewMode, refreshAll, selectMessage]);

  async function toggleStar(e: React.MouseEvent, msg: MessageSummary) {
    e.stopPropagation();
    await apiFetch(`/api/messages/${msg.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isStarred: !msg.isStarred }),
    });
    refreshAll();
  }

  async function handleBulk(
    action: "read" | "unread" | "archive" | "trash" | "spam" | "delete"
  ) {
    if (checkedIds.size === 0) return;
    try {
      await apiFetch("/api/messages/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: Array.from(checkedIds), action }),
      });
      setCheckedIds(new Set());
      toast.success("Updated selected messages");
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk update failed");
    }
  }

  function toggleTheme() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("pb_theme", next ? "dark" : "light");
    } catch {}
  }

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    onLoggedOut();
  }

  async function handleSwitchAccount(targetUserId: string) {
    try {
      await apiFetch("/api/auth/switch", {
        method: "POST",
        body: JSON.stringify({ userId: targetUserId }),
      });
      setSelectedMessageId(null);
      setCheckedIds(new Set());
      queryClient.invalidateQueries();
      toast.success("Switched account");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Switch failed");
    }
  }

  const counts = countsQuery.data;
  const navItems: {
    key: FolderKey;
    label: string;
    icon: typeof Tray;
    count?: number;
  }[] = [
    { key: "inbox", label: "Inbox", icon: Tray, count: counts?.unreadInbox || undefined },
    { key: "starred", label: "Starred", icon: Star, count: counts?.starred || undefined },
    { key: "snoozed", label: "Snoozed", icon: Clock, count: counts?.snoozed || undefined },
    { key: "drafts", label: "Drafts", icon: FileText, count: counts?.folders?.drafts || undefined },
    { key: "sent", label: "Sent", icon: PaperPlaneTilt },
    { key: "spam", label: "Junk", icon: WarningOctagon, count: counts?.folders?.spam || undefined },
    { key: "trash", label: "Trash", icon: Trash },
    { key: "archive", label: "Archive", icon: Archive },
  ];

  const folderTitle = activeLabelId
    ? labels.find((l) => l.id === activeLabelId)?.name ?? "Label"
    : navItems.find((n) => n.key === activeFolder)?.label ?? "Inbox";

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-background text-foreground">
      {/* Main Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Bar (cleanly aligned with rounded-2xl mail card below) */}
        <header className="h-12 px-3 sm:px-4 pt-1 flex items-center justify-between gap-2 shrink-0 bg-background">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title="Toggle sidebar"
            >
              <SidebarSimple className="h-4 w-4" />
            </Button>

            {/* Static App Brand (text hidden on very narrow mobile so org selector fits cleanly) */}
            <div className="flex items-center gap-2 px-1 shrink-0">
              <span className="h-4 w-4 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 shrink-0" />
              <span className="font-semibold text-sm tracking-tight hidden sm:inline">
                {appName}
              </span>
            </div>

            <span className="text-muted-foreground/40 text-sm hidden sm:inline">/</span>

            {/* Organization / Domain Switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg border bg-card text-xs font-medium hover:bg-muted/60 transition-colors max-w-[130px] sm:max-w-[200px] shrink-0 cursor-pointer">
                  <span className="truncate">
                    {selectedDomain === "all" ? "All Orgs" : selectedDomain}
                  </span>
                  <CaretUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                  Organizations / Domains
                </div>
                <DropdownMenuItem
                  onClick={() => {
                    setSelectedDomain("all");
                    setSelectedMailboxId("all");
                  }}
                >
                  <span className="flex-1">All Organizations</span>
                  {selectedDomain === "all" && <Check className="h-3.5 w-3.5" />}
                </DropdownMenuItem>
                {orgDomains.map((dom) => (
                  <DropdownMenuItem
                    key={dom}
                    onClick={() => {
                      setSelectedDomain(dom);
                      const firstMb = mailboxes.find(
                        (m) => m.address.split("@")[1]?.toLowerCase() === dom
                      );
                      setSelectedMailboxId(firstMb ? firstMb.id : "all");
                    }}
                  >
                    <span className="flex-1 truncate">{dom}</span>
                    {selectedDomain === dom && <Check className="h-3.5 w-3.5" />}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Add domain
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 md:hidden"
              onClick={() => {
                setComposeDefaults({});
                setComposeOpen(true);
              }}
              title="Compose"
            >
              <PencilSimpleLine className="h-3.5 w-3.5" />
            </Button>

            {/* View Mode Toggle: Split vs List */}
            <div className="hidden md:flex items-center rounded-lg border p-0.5 bg-card/80">
              <button
                onClick={() => setViewMode("split")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
                  viewMode === "split"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
                title="Split View"
              >
                <Columns className="h-3.5 w-3.5" />
                Split
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
                  viewMode === "list"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
                title="List View"
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
            </div>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={refreshAll}
              title="Refresh"
            >
              <ArrowsClockwise
                className={cn("h-4 w-4", messagesQuery.isFetching && "animate-spin")}
              />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={toggleTheme}
              title="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setSettingsOpen(true)}
              title="Settings"
            >
              <Gear className="h-4 w-4" />
            </Button>

            <Separator orientation="vertical" className="h-5 mx-1" />

            <AccountMenu
              user={user}
              accounts={loggedInAccounts}
              darkMode={darkMode}
              onToggleTheme={toggleTheme}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenAddAccount={() => setAccountDialogOpen(true)}
              onSwitchAccount={handleSwitchAccount}
              onLogout={handleLogout}
            />
          </div>
        </header>

        {/* Body inside rounded-2xl card container (Chronicle mail-app.tsx style) */}
        <div className="flex-1 flex min-h-0 p-2 sm:p-3 bg-background">
          <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden rounded-2xl border bg-card shadow-xs relative">
            {/* Mobile backdrop when sidebar drawer is open */}
            {sidebarOpen && (
              <button
                type="button"
                aria-label="Close sidebar"
                className="fixed inset-0 z-30 bg-black/40 md:hidden cursor-default"
                onClick={() => setSidebarOpen(false)}
              />
            )}

            {/* Left Navigation Sidebar (opaque bg-card on mobile drawer, subtle tint on md+) */}
            {sidebarOpen && (
              <nav className="fixed inset-y-0 left-0 z-40 w-[240px] md:static md:w-[220px] border-r flex flex-col shrink-0 bg-card md:bg-muted/20 shadow-xl md:shadow-none">
                <div className="p-3 pb-0 space-y-2.5 shrink-0">
                  <Button
                    className="w-full"
                    onClick={() => {
                      setComposeDefaults({});
                      setComposeOpen(true);
                    }}
                  >
                    <PencilSimpleLine className="h-4 w-4" />
                    <span>Compose</span>
                  </Button>

                  {/* Account / Mailbox Switcher */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="w-full flex items-center justify-between rounded-lg border bg-background/50 px-2.5 h-8 text-xs font-medium hover:bg-muted/60 transition-colors cursor-pointer">
                        <span className="flex items-center gap-2 min-w-0">
                          <EnvelopeSimple className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate">
                            {selectedMailboxId === "all"
                              ? visibleMailboxes.length === 1
                                ? visibleMailboxes[0].address
                                : "All Mailboxes"
                              : activeMailbox?.address || "All Mailboxes"}
                          </span>
                        </span>
                        <CaretDown className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-56">
                      <DropdownMenuItem onClick={() => setSelectedMailboxId("all")}>
                        <span className="flex-1">All Mailboxes</span>
                        {selectedMailboxId === "all" && <Check className="h-3.5 w-3.5" />}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {visibleMailboxes.map((mb) => (
                        <DropdownMenuItem
                          key={mb.id}
                          onClick={() => setSelectedMailboxId(mb.id)}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-medium truncate">
                              {mb.address}
                            </div>
                            {mb.displayName && (
                              <div className="text-[11px] text-muted-foreground truncate">
                                {mb.displayName}
                              </div>
                            )}
                          </div>
                          {selectedMailboxId === mb.id && (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
              </div>

              {/* Folders + Labels (shadcn-dashboard-landing-template style) */}
              <div className="flex-1 overflow-y-auto p-3 space-y-5">
                <ul className="flex flex-col gap-0.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = !activeLabelId && activeFolder === item.key;
                    return (
                      <li key={item.key}>
                        <button
                          onClick={() => {
                            setActiveLabelId(null);
                            setActiveFolder(item.key);
                            setSelectedMessageId(null);
                            setCheckedIds(new Set());
                            if (window.innerWidth < 768) setSidebarOpen(false);
                          }}
                          className={cn(
                            "flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer",
                            active && "bg-muted font-medium text-foreground"
                          )}
                        >
                          <Icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
                          <span className="flex-1 text-left">{item.label}</span>
                          {item.count !== undefined && item.count > 0 && (
                            <span
                              className={cn(
                                "text-xs tabular-nums",
                                item.key === "inbox" ? "text-primary font-medium" : "text-muted-foreground"
                              )}
                            >
                              {item.count}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* Colored Labels */}
                <div className="flex flex-col gap-1">
                  <div className="px-2.5 pb-0.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Labels</span>
                    <button
                      onClick={() => setSettingsOpen(true)}
                      className="hover:text-foreground cursor-pointer"
                      title="Manage labels"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="flex flex-col gap-0.5">
                    {labels.map((lbl) => {
                      const active = activeLabelId === lbl.id;
                      const count = counts?.labels?.[lbl.id];
                      return (
                        <li key={lbl.id}>
                          <button
                            onClick={() => {
                              setActiveLabelId(active ? null : lbl.id);
                              setSelectedMessageId(null);
                              if (window.innerWidth < 768) setSidebarOpen(false);
                            }}
                            className={cn(
                              "flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer",
                              active && "bg-muted font-medium text-foreground"
                            )}
                          >
                            <span
                              className={cn(
                                "h-2 w-2 rounded-full shrink-0",
                                LABEL_COLOR_MAP[lbl.color] || "bg-zinc-500"
                              )}
                            />
                            <span className="flex-1 text-left truncate">{lbl.name}</span>
                            {count !== undefined && count > 0 && (
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {count}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </nav>
          )}

          {/* Main Workspace Area */}
          {viewMode === "split" ? (
            /* ================= SHADCN TEMPLATE SPLIT VIEW ================= */
            <div ref={splitContainerRef} className="flex-1 flex min-w-0">
              <MailSplitList
                folderTitle={folderTitle}
                activeFolder={activeFolder}
                activeLabelId={activeLabelId}
                labels={labels}
                messages={messageList}
                selectedMessageId={selectedMessageId}
                unreadFilter={unreadFilter}
                searchQuery={searchQuery}
                hasMore={hasMoreMessages}
                width={splitWidth}
                onClearLabel={() => setActiveLabelId(null)}
                onEmptyFolder={emptyFolder}
                onUnreadFilterChange={setUnreadFilter}
                onSearchChange={setSearchQuery}
                onSelectMessage={selectMessage}
                onLoadMore={() => setPageLimit((p) => p + 50)}
              />

              {/* Resizable split divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize message list"
                aria-valuenow={splitWidth}
                aria-valuemin={280}
                aria-valuemax={680}
                tabIndex={0}
                onPointerDown={handleSplitResizeStart}
                onDoubleClick={() => {
                  setSplitWidth(390);
                  try {
                    localStorage.setItem("mail_split_width", "390");
                  } catch {
                    // ignore
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    const delta = e.key === "ArrowRight" ? 16 : -16;
                    const next = Math.min(680, Math.max(280, splitWidth + delta));
                    setSplitWidth(next);
                    try {
                      localStorage.setItem("mail_split_width", String(next));
                    } catch {
                      // ignore
                    }
                  }
                }}
                title="Drag to resize (double-click to reset)"
                className="group hidden lg:flex w-px bg-border relative items-center justify-center shrink-0 cursor-col-resize select-none focus-visible:outline-none"
              >
                {/* Invisible wider hit target for easy grabbing */}
                <div className="absolute inset-y-0 -left-1.5 -right-1.5 z-10" />
                <div
                  className={cn(
                    "relative z-20 w-1.5 h-6 rounded-full border border-background transition-colors",
                    isResizingSplit
                      ? "bg-primary scale-y-110"
                      : "bg-border group-hover:bg-muted-foreground/70"
                  )}
                />
              </div>

              {/* Right Reading Pane */}
              <div
                className={cn(
                  "flex-1 min-w-0",
                  !selectedMessageId ? "hidden lg:flex" : "flex",
                  isResizingSplit && "pointer-events-none"
                )}
              >
                {selectedMessageId && threadQuery.data ? (
                  <div className="w-full h-full">
                    <MailReader
                      thread={threadQuery.data.thread}
                      activeMessage={threadQuery.data.message}
                      labels={labels}
                      mailboxes={mailboxes}
                      showBackButton
                      onBack={() => setSelectedMessageId(null)}
                      onMutated={refreshAll}
                      onForward={(msg) => {
                        setComposeDefaults({
                          subject: `Fwd: ${msg.subject}`,
                          body: `\n\n---------- Forwarded message ---------\nFrom: ${msg.fromAddress}\nSubject: ${msg.subject}\n\n${msg.textBody}`,
                        });
                        setComposeOpen(true);
                      }}
                    />
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground text-sm gap-2">
                    <EnvelopeSimple className="h-10 w-10 opacity-20" />
                    <span>Select a conversation to read</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ================= GMAIL LIST VIEW ================= */
            <div className="flex-1 flex flex-col min-w-0 bg-background">
              {selectedMessageId && threadQuery.data ? (
                <MailReader
                  thread={threadQuery.data.thread}
                  activeMessage={threadQuery.data.message}
                  labels={labels}
                  mailboxes={mailboxes}
                  showBackButton
                  alwaysShowBack
                  onBack={() => setSelectedMessageId(null)}
                  onMutated={refreshAll}
                  onForward={(msg) => {
                    setComposeDefaults({
                      subject: `Fwd: ${msg.subject}`,
                      body: `\n\n---------- Forwarded message ---------\nFrom: ${msg.fromAddress}\nSubject: ${msg.subject}\n\n${msg.textBody}`,
                    });
                    setComposeOpen(true);
                  }}
                />
              ) : (
                <MailListView
                  folderTitle={folderTitle}
                  messages={messageList}
                  hasMore={hasMoreMessages}
                  onLoadMore={() => setPageLimit((p) => p + 50)}
                  checkedIds={checkedIds}
                  onCheckedChange={setCheckedIds}
                  onSelectMessage={selectMessage}
                  onToggleStar={toggleStar}
                  onBulk={handleBulk}
                />
              )}
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Gmail-style Docked Compose Window (lazy-loaded) */}
      <Suspense fallback={null}>
        {composeOpen && (
          <ComposeDialog
            open={composeOpen}
            mailboxes={mailboxes}
            defaultMailboxId={activeMailbox?.id || ""}
            draftId={composeDefaults.draftId}
            initialTo={composeDefaults.to}
            initialSubject={composeDefaults.subject}
            initialBody={composeDefaults.body}
            onClose={() => setComposeOpen(false)}
            onSent={refreshAll}
          />
        )}

        {settingsOpen && (
          <SettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            mailboxes={mailboxes}
            labels={labels}
            domains={domains}
            routingRules={routingRules}
            provider={provider}
            hasAppSecret={bootstrapQuery.data?.hasAppSecret ?? true}
            onRefresh={refreshAll}
          />
        )}

        {accountDialogOpen && (
          <AccountDialog
            open={accountDialogOpen}
            onOpenChange={setAccountDialogOpen}
            isAdmin={user.role === "admin"}
            onSuccess={() => {
              queryClient.invalidateQueries();
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
