import { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  Archive,
  WarningOctagon,
  Trash,
  Star,
  EnvelopeOpen,
  ArrowBendUpLeft,
  ArrowBendDoubleUpLeft,
  ArrowBendUpRight,
  DotsThreeVertical,
  ArrowLeft,
  Paperclip,
  DownloadSimple,
  Tag,
  CircleNotch,
  ShieldWarning,
  Code,
  ArrowUUpLeft,
  Clock,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SenderAvatar } from "@/components/ui/sender-avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  apiFetch,
  type LabelItem,
  type Mailbox,
  type ThreadMessage,
} from "@/lib/api";
import {
  cn,
  formatBytes,
  formatFullDate,
  LABEL_COLOR_MAP,
} from "@/lib/utils";

interface MailReaderProps {
  thread: ThreadMessage[];
  activeMessage: ThreadMessage;
  labels: LabelItem[];
  mailboxes: Mailbox[];
  showBackButton?: boolean;
  alwaysShowBack?: boolean;
  onBack?: () => void;
  onMutated: () => void;
  onForward: (msg: ThreadMessage) => void;
}

const REMOTE_URL_RE = /^\s*(?:https?:)?\/\//i;
const CSS_URL_RE = /url\(\s*(['"]?)(?!data:|#)(?:[^)'"\\]|\\.)+\1\s*\)/gi;

function isRemoteSrc(val: string | null): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("cid:") || trimmed.startsWith("#")) {
    return false;
  }
  return REMOTE_URL_RE.test(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
}

function EmailHtmlFrame({
  html,
  allowRemoteImages,
}: {
  html: string;
  allowRemoteImages: boolean;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(40);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const update = () => setIsDark(root.classList.contains("dark"));
    update();
    const obs = new MutationObserver(update);
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const csp = `default-src 'none'; img-src ${allowRemoteImages ? "data: https: http:" : "data:"}; style-src 'unsafe-inline'; font-src data:;`;
  // Keep color-scheme unset on iframe root so Chromium keeps the iframe canvas truly transparent over bg-card
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="${csp}" /><base target="_blank" rel="noopener noreferrer" /><style>html,body{margin:0;padding:0;background:transparent;color:${isDark ? "#e4e4e7" : "#18181b"};font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;overflow-wrap:anywhere;}p:first-child{margin-top:0;}p:last-child{margin-bottom:0;}a{color:#3b82f6;text-decoration:underline;}img{max-width:100%;height:auto;}pre,code{white-space:pre-wrap;max-width:100%;}table{max-width:100%;}blockquote{margin:0.75em 0;padding-left:0.75em;border-left:2px solid ${isDark ? "#3f3f46" : "#d4d4d8"};opacity:0.85;}</style></head><body>${html}</body></html>`;

  const syncHeight = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const h = Math.max(
      doc.documentElement?.scrollHeight ?? 0,
      doc.body?.scrollHeight ?? 0
    );
    if (h > 0) setHeight(Math.max(28, h + 6));
  };

  return (
    <iframe
      ref={iframeRef}
      title="Email content"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={srcDoc}
      onLoad={syncHeight}
      scrolling="no"
      className="w-full border-0 block bg-transparent overflow-hidden"
      style={{ height: `${height}px`, colorScheme: "normal" }}
    />
  );
}

export function MailReader({
  thread,
  activeMessage,
  labels,
  mailboxes,
  showBackButton,
  alwaysShowBack = false,
  onBack,
  onMutated,
  onForward,
}: MailReaderProps) {
  const [replyText, setReplyText] = useState("");
  const replyAllModeRef = useRef(false);
  const [sending, setSending] = useState(false);
  const [allowRemoteImages, setAllowRemoteImages] = useState(false);
  const [headersModalOpen, setHeadersModalOpen] = useState(false);

  const latest = thread[thread.length - 1] ?? activeMessage;
  const senderDisplay = latest.fromName || latest.fromAddress;

  const unsubscribeUrl = (() => {
    try {
      const headers = JSON.parse(latest.rawHeaders || "{}") as Record<string, string>;
      const raw = Object.entries(headers).find(
        ([k]) => k.toLowerCase() === "list-unsubscribe"
      )?.[1];
      if (!raw) return null;
      const match = raw.match(/<(https:\/\/[^>]+)>/i) || raw.match(/(https:\/\/[^\s,>]+)/i);
      return match?.[1] ?? null;
    } catch {
      return null;
    }
  })();

  function snoozePreset(preset: "later" | "tomorrow" | "week" | "clear") {
    if (preset === "clear") {
      updateMessage(activeMessage.id, { snoozedUntil: null, folder: "inbox" }, "Moved to inbox");
      return;
    }
    const now = new Date();
    let until: number;
    if (preset === "later") {
      until = now.getTime() + 4 * 60 * 60 * 1000;
    } else if (preset === "tomorrow") {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      until = d.getTime();
    } else {
      const d = new Date(now);
      d.setDate(d.getDate() + 7);
      d.setHours(9, 0, 0, 0);
      until = d.getTime();
    }
    updateMessage(
      activeMessage.id,
      { snoozedUntil: until, folder: "archive" },
      "Snoozed"
    );
  }

  async function updateMessage(
    id: string,
    payload: Record<string, unknown>,
    successMsg?: string,
    undoFolder?: string
  ) {
    try {
      await apiFetch(`/api/messages/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (successMsg) {
        if (undoFolder) {
          toast.success(successMsg, {
            action: {
              label: "Undo",
              onClick: () => updateMessage(id, { folder: undoFolder }),
            },
          });
        } else {
          toast.success(successMsg);
        }
      }
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function handleDelete() {
    try {
      await apiFetch(`/api/messages/${activeMessage.id}`, { method: "DELETE" });
      toast.success(
        activeMessage.folder === "trash" ? "Deleted permanently" : "Moved to Trash"
      );
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleQuickReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSending(true);
    try {
      const mailbox =
        mailboxes.find((m) => m.id === latest.mailboxId) ?? mailboxes[0];
      const toSet = new Set<string>([latest.replyTo || latest.fromAddress]);
      if (replyAllModeRef.current) {
        for (const t of latest.toAddresses) {
          if (t.address && t.address !== mailbox?.address) toSet.add(t.address);
        }
        for (const c of latest.ccAddresses) {
          if (c.address && c.address !== mailbox?.address) toSet.add(c.address);
        }
      }

      const subject = latest.subject.toLowerCase().startsWith("re:")
        ? latest.subject
        : `Re: ${latest.subject}`;

      const res = await apiFetch<{ ok: boolean; warning?: string }>(
        "/api/messages/send",
        {
          method: "POST",
          body: JSON.stringify({
            mailboxId: mailbox.id,
            to: Array.from(toSet),
            subject,
            textBody: replyText,
            inReplyTo: latest.messageIdHeader,
            threadId: latest.threadId,
          }),
        }
      );
      setReplyText("");
      if (res.warning) toast.info(res.warning);
      else toast.success("Reply sent");
      onMutated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reply failed");
    } finally {
      setSending(false);
    }
  }

  function sanitizeHtml(raw: string): { html: string; blockedRemote: boolean } {
    let blockedRemote = false;
    const clean = DOMPurify.sanitize(raw, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: [
        "script",
        "iframe",
        "object",
        "embed",
        "form",
        "style",
        "link",
        "meta",
        "base",
        "input",
      ],
      FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
    });

    const doc = new DOMParser().parseFromString(clean, "text/html");
    // Strip hardcoded text color when no background is set so emails adapt to dark mode
    for (const el of Array.from(doc.body.querySelectorAll<HTMLElement>("[style]"))) {
      if (el.style.color && !el.style.backgroundColor && !el.style.background) {
        el.style.removeProperty("color");
      }
      if (!allowRemoteImages) {
        const styleAttr = el.getAttribute("style") || "";
        if (CSS_URL_RE.test(styleAttr)) {
          blockedRemote = true;
          CSS_URL_RE.lastIndex = 0;
          el.setAttribute("style", styleAttr.replace(CSS_URL_RE, "none"));
        }
      }
    }
    if (!allowRemoteImages) {
      for (const el of Array.from(
        doc.querySelectorAll("img, source, video, audio, image, use")
      )) {
        for (const attr of ["src", "srcset", "poster", "data-src", "href", "xlink:href"]) {
          const val = el.getAttribute(attr);
          if (!val) continue;
          const hasRemote =
            attr === "srcset"
              ? val.split(",").some((part) => isRemoteSrc(part.trim().split(/\s+/)[0]))
              : isRemoteSrc(val);
          if (hasRemote) {
            blockedRemote = true;
            el.removeAttribute(attr);
            if (el.tagName.toLowerCase() === "img") {
              el.setAttribute(
                "alt",
                el.getAttribute("alt") || "[Remote image blocked]"
              );
              el.setAttribute(
                "style",
                "display:inline-block;padding:2px 6px;border:1px dashed currentColor;border-radius:4px;font-size:11px;opacity:0.65;"
              );
            }
          }
        }
      }
    }
    return { html: doc.body.innerHTML, blockedRemote };
  }

  return (
    <div className="flex flex-col h-full bg-card">
      {/* Top Action Toolbar (h-12 matching template) */}
      <div className="h-12 px-3 border-b flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1">
          {(showBackButton || alwaysShowBack) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              className={cn("mr-1 gap-1.5 px-2", !alwaysShowBack && "lg:hidden")}
              title="Back to list (Esc)"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </Button>
          )}

          {activeMessage.folder === "archive" || activeMessage.folder === "trash" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() =>
                    updateMessage(
                      activeMessage.id,
                      { folder: "inbox" },
                      "Moved to inbox",
                      activeMessage.folder
                    )
                  }
                >
                  <ArrowUUpLeft className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Move to inbox</TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() =>
                    updateMessage(
                      activeMessage.id,
                      { folder: "archive" },
                      "Archived",
                      activeMessage.folder
                    )
                  }
                >
                  <Archive className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Archive</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() =>
                  updateMessage(
                    activeMessage.id,
                    { folder: "spam" },
                    "Moved to junk",
                    activeMessage.folder
                  )
                }
              >
                <WarningOctagon className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move to junk</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={handleDelete}>
                <Trash className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {activeMessage.folder === "trash" ? "Delete forever" : "Move to trash"}
            </TooltipContent>
          </Tooltip>

          <Separator orientation="vertical" className="h-5 mx-1.5" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() =>
                  updateMessage(activeMessage.id, {
                    isStarred: !activeMessage.isStarred,
                  })
                }
              >
                <Star
                  weight={activeMessage.isStarred ? "fill" : "regular"}
                  className={cn(
                    "h-4 w-4",
                    activeMessage.isStarred && "text-amber-400"
                  )}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Star</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() =>
                  updateMessage(
                    activeMessage.id,
                    { isRead: !activeMessage.isRead },
                    activeMessage.isRead ? "Marked unread" : "Marked read"
                  )
                }
              >
                <EnvelopeOpen className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {activeMessage.isRead ? "Mark as unread" : "Mark as read"}
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" title="Snooze">
                <Clock className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => snoozePreset("later")}>
                Later today (4 hours)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => snoozePreset("tomorrow")}>
                Tomorrow (9:00 AM)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => snoozePreset("week")}>
                Next week (9:00 AM)
              </DropdownMenuItem>
              {activeMessage.snoozedUntil && (
                <DropdownMenuItem onClick={() => snoozePreset("clear")}>
                  Unsnooze to Inbox
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" title="Labels">
                <Tag className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {labels.map((lbl) => {
                const active = activeMessage.labels?.some((l) => l.id === lbl.id);
                return (
                  <DropdownMenuItem
                    key={lbl.id}
                    onClick={() =>
                      updateMessage(
                        activeMessage.id,
                        active
                          ? { removeLabelId: lbl.id }
                          : { addLabelId: lbl.id }
                      )
                    }
                  >
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        LABEL_COLOR_MAP[lbl.color] || "bg-zinc-500"
                      )}
                    />
                    <span className="flex-1">{lbl.name}</span>
                    {active && <span className="text-xs text-primary">✓</span>}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  replyAllModeRef.current = false;
                  document.getElementById("inline-reply-box")?.focus();
                }}
              >
                <ArrowBendUpLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reply</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  replyAllModeRef.current = true;
                  document.getElementById("inline-reply-box")?.focus();
                }}
              >
                <ArrowBendDoubleUpLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reply all</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onForward(latest)}
              >
                <ArrowBendUpRight className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Forward</TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <DotsThreeVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() =>
                  updateMessage(activeMessage.id, { folder: "inbox" }, "Moved to Inbox")
                }
              >
                Move to Inbox
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setHeadersModalOpen(true)}>
                <Code className="h-3.5 w-3.5" />
                View headers
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a
                  href={`/api/messages/${latest.id}/export.eml`}
                  download
                >
                  <DownloadSimple className="h-3.5 w-3.5" />
                  Download .eml
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleDelete}>
                Delete message
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Thread Messages */}
      <div className="flex-1 overflow-y-auto divide-y">
        {thread.map((msg) => (
          <div key={msg.id} className="p-6 space-y-6">
            <div className="space-y-4">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                {msg.subject}
              </h1>

              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <SenderAvatar
                    name={msg.fromName}
                    email={msg.fromAddress}
                    className="h-9 w-9 text-xs"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">
                        {msg.fromName || msg.fromAddress}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {msg.fromAddress}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {msg.replyTo
                        ? `Reply-To: ${msg.replyTo}`
                        : `To: ${msg.toAddresses.map((t) => t.address).join(", ") || "me"}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {unsubscribeUrl && (
                    <a
                      href={unsubscribeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    >
                      Unsubscribe
                    </a>
                  )}
                  <div className="text-xs text-muted-foreground whitespace-nowrap">
                    {formatFullDate(msg.createdAt)}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-5">
              {msg.labels?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {msg.labels.map((l) => (
                    <Badge
                      key={l.id}
                      variant="secondary"
                      className="rounded-full px-2.5 py-0.5 gap-1.5 font-medium text-[11px]"
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          LABEL_COLOR_MAP[l.color] || "bg-zinc-500"
                        )}
                      />
                      {l.name}
                    </Badge>
                  ))}
                </div>
              )}

              {/* Email Body */}
              <div className="text-sm leading-7 text-foreground">
                {msg.htmlBody ? (
                  (() => {
                    const sanitized = sanitizeHtml(msg.htmlBody);
                    return (
                      <div className="space-y-3">
                        {sanitized.blockedRemote && (
                          <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                            <span className="flex items-center gap-2 text-muted-foreground">
                              <ShieldWarning className="h-3.5 w-3.5 shrink-0" />
                              Remote images blocked to protect your privacy.
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs shrink-0"
                              onClick={() => setAllowRemoteImages(true)}
                            >
                              Load images
                            </Button>
                          </div>
                        )}
                        <EmailHtmlFrame
                          html={sanitized.html}
                          allowRemoteImages={allowRemoteImages}
                        />
                      </div>
                    );
                  })()
                ) : (
                  <div className="whitespace-pre-wrap break-words font-sans">
                    {msg.textBody || "(Empty message)"}
                  </div>
                )}
              </div>

              {/* Attachments */}
              {msg.attachments?.length > 0 && (
                <div className="pt-4 border-t space-y-2">
                  <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5" />
                    {msg.attachments.length} attachment
                    {msg.attachments.length > 1 ? "s" : ""}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {msg.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={`/api/messages/${msg.id}/attachments/${att.id}`}
                        download={att.filename}
                        className="flex items-center gap-2 rounded-lg border bg-muted/40 hover:bg-muted px-3 py-1.5 text-xs transition-colors"
                      >
                        <span className="font-medium truncate max-w-[180px]">
                          {att.filename}
                        </span>
                        <span className="text-muted-foreground">
                          {formatBytes(att.sizeBytes)}
                        </span>
                        <DownloadSimple className="h-3.5 w-3.5 text-muted-foreground" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Unified Bottom Inline Reply Box (exact template style) */}
      <form
        onSubmit={handleQuickReply}
        className="p-3 border-t bg-card shrink-0"
      >
        <div className="rounded-xl border bg-background/50 p-3 space-y-2 focus-within:ring-1 focus-within:ring-ring">
          <Textarea
            id="inline-reply-box"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleQuickReply(e);
              }
            }}
            placeholder={`Reply to ${senderDisplay}…`}
            className="min-h-[60px] max-h-40 resize-none border-0 shadow-none focus-visible:ring-0 p-0 bg-transparent"
          />
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                ⌘ Enter to send
              </span>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                <Switch
                  checked={activeMessage.isMuted}
                  onCheckedChange={(checked) =>
                    updateMessage(activeMessage.id, { isMuted: checked })
                  }
                />
                <span className="hidden sm:inline">Mute</span>
              </label>
            </div>

            <Button type="submit" size="sm" className="h-8 px-4" disabled={sending || !replyText.trim()}>
              {sending && <CircleNotch className="h-3.5 w-3.5 animate-spin" />}
              Send
            </Button>
          </div>
        </div>
      </form>

      {/* Raw Headers Inspector */}
      <Dialog open={headersModalOpen} onOpenChange={setHeadersModalOpen}>
        <DialogContent className="max-w-xl max-h-[80dvh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Message Headers</DialogTitle>
          </DialogHeader>
          <pre className="flex-1 overflow-auto rounded-md border bg-muted/40 p-3 text-xs font-mono leading-relaxed whitespace-pre-wrap break-all">
            {(() => {
              try {
                return JSON.stringify(JSON.parse(latest.rawHeaders || "{}"), null, 2);
              } catch {
                return latest.rawHeaders || "{}";
              }
            })()}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
