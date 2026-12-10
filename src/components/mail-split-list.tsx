import {
  MagnifyingGlass,
  Paperclip,
  Star,
  Tray,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SenderAvatar } from "@/components/ui/sender-avatar";
import type { LabelItem, MessageSummary } from "@/lib/api";
import { cn, formatRelativeTime, LABEL_COLOR_MAP } from "@/lib/utils";

interface MailSplitListProps {
  folderTitle: string;
  activeFolder: string;
  activeLabelId: string | null;
  labels: LabelItem[];
  messages: MessageSummary[];
  selectedMessageId: string | null;
  unreadFilter: boolean;
  searchQuery: string;
  hasMore: boolean;
  width?: number;
  onClearLabel: () => void;
  onEmptyFolder: (folder: "trash" | "spam") => void;
  onUnreadFilterChange: (unread: boolean) => void;
  onSearchChange: (q: string) => void;
  onSelectMessage: (msg: MessageSummary) => void;
  onLoadMore: () => void;
}

export function MailSplitList({
  folderTitle,
  activeFolder,
  activeLabelId,
  labels,
  messages,
  selectedMessageId,
  unreadFilter,
  searchQuery,
  hasMore,
  width = 390,
  onClearLabel,
  onEmptyFolder,
  onUnreadFilterChange,
  onSearchChange,
  onSelectMessage,
  onLoadMore,
}: MailSplitListProps) {
  const activeLbl = activeLabelId
    ? labels.find((l) => l.id === activeLabelId)
    : null;
  const unreadCount = messages.filter((m) => !m.isRead).length;

  return (
    <div
      style={{ "--split-w": `${width}px` } as React.CSSProperties}
      className={cn(
        "flex flex-col bg-card shrink-0",
        selectedMessageId
          ? "hidden lg:flex lg:w-[var(--split-w)]"
          : "flex-1 lg:flex-none lg:w-[var(--split-w)]"
      )}
    >
      <div className="flex flex-col gap-3 border-b p-3 shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="ps-1 text-lg font-semibold tracking-tight truncate">
            {folderTitle}
          </h2>
          {activeLbl && (
            <button
              type="button"
              onClick={onClearLabel}
              aria-label={`Remove ${activeLbl.name} filter`}
              className="inline-flex h-6 items-center gap-1.5 rounded-md bg-muted px-2 text-xs font-medium hover:bg-muted/80 cursor-pointer"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  LABEL_COLOR_MAP[activeLbl.color] || "bg-zinc-500"
                )}
              />
              <span>{activeLbl.name}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {(activeFolder === "trash" || activeFolder === "spam") &&
            !activeLabelId &&
            messages.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                onClick={() => onEmptyFolder(activeFolder)}
              >
                Empty
              </Button>
            )}
          <span className="ms-auto text-xs text-muted-foreground tabular-nums">
            {unreadCount > 0 ? `${unreadCount} unread` : `${messages.length}`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <MagnifyingGlass className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              id="mail-search-input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search mail"
              className="pl-8 pr-7 h-8 rounded-md bg-transparent text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="inline-flex rounded-md border bg-muted/50 p-0.5 text-xs shrink-0">
            <button
              type="button"
              onClick={() => onUnreadFilterChange(false)}
              className={cn(
                "px-2.5 py-1 rounded-sm font-medium transition-colors cursor-pointer",
                !unreadFilter
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => onUnreadFilterChange(true)}
              className={cn(
                "px-2.5 py-1 rounded-sm font-medium transition-colors cursor-pointer",
                unreadFilter
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Unread
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {messages.length === 0 ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-6">
            <div className="h-10 w-10 rounded-xl bg-muted flex items-center justify-center mb-3 text-muted-foreground">
              <Tray className="h-5 w-5" />
            </div>
            <div className="text-sm font-semibold">
              {searchQuery ? "No matches" : "Nothing here"}
            </div>
            <p className="text-xs text-muted-foreground mt-1 max-w-[240px]">
              {searchQuery
                ? `No message in ${folderTitle} mentions "${searchQuery}".`
                : unreadFilter
                  ? "You are all caught up."
                  : `${folderTitle} is empty.`}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelected = selectedMessageId === msg.id;
            const senderLabel =
              msg.folder === "sent" || msg.folder === "drafts"
                ? `To: ${msg.toAddresses[0]?.address || "recipient"}`
                : msg.fromName || msg.fromAddress;
            const avatarEmail =
              msg.folder === "sent" || msg.folder === "drafts"
                ? msg.toAddresses[0]?.address || msg.fromAddress
                : msg.fromAddress;
            return (
              <button
                key={msg.id}
                type="button"
                onClick={() => onSelectMessage(msg)}
                className={cn(
                  "w-full text-left rounded-xl px-3 py-2.5 transition-colors flex items-start gap-2.5 cursor-pointer hover:bg-muted/70",
                  isSelected && "bg-accent hover:bg-accent"
                )}
              >
                <div className="relative mt-0.5 shrink-0">
                  <SenderAvatar
                    name={senderLabel}
                    email={avatarEmail}
                    className="h-8 w-8 text-[11px]"
                  />
                  {!msg.isRead && (
                    <span className="absolute -left-1 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full bg-blue-500 ring-2 ring-card" />
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate text-sm",
                        msg.isRead
                          ? "font-medium text-foreground/90"
                          : "font-semibold text-foreground"
                      )}
                    >
                      {senderLabel}
                    </span>
                    {msg.hasAttachments && (
                      <Paperclip className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                    )}
                    {msg.isStarred && (
                      <Star
                        weight="fill"
                        className="h-3.5 w-3.5 text-amber-400 shrink-0"
                      />
                    )}
                    <span className="text-[11px] text-muted-foreground/75 shrink-0 tabular-nums">
                      {formatRelativeTime(msg.createdAt)}
                    </span>
                  </div>

                  <div
                    className={cn(
                      "truncate text-xs",
                      msg.isRead
                        ? "font-normal text-muted-foreground"
                        : "font-medium text-foreground/80"
                    )}
                  >
                    {msg.subject}
                  </div>

                  <div className="truncate text-xs text-muted-foreground/65">
                    {msg.snippet || "(No preview)"}
                  </div>

                  {msg.labels?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {msg.labels.map((l) => (
                        <span
                          key={l.id}
                          className="inline-flex items-center gap-1 rounded-md px-1 text-[11px] text-muted-foreground"
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              LABEL_COLOR_MAP[l.color] || "bg-zinc-500"
                            )}
                          />
                          {l.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
        {hasMore && (
          <div className="pt-2 pb-1 flex justify-center">
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={onLoadMore}
            >
              Load more
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
