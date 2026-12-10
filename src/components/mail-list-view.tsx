import {
  Archive,
  WarningOctagon,
  Trash,
  Tray,
  Star,
  Paperclip,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SenderAvatar } from "@/components/ui/sender-avatar";
import type { MessageSummary } from "@/lib/api";
import { cn, formatRelativeTime } from "@/lib/utils";

interface MailListViewProps {
  folderTitle: string;
  messages: MessageSummary[];
  hasMore?: boolean;
  onLoadMore?: () => void;
  checkedIds: Set<string>;
  onCheckedChange: (next: Set<string>) => void;
  onSelectMessage: (msg: MessageSummary) => void;
  onToggleStar: (e: React.MouseEvent, msg: MessageSummary) => void;
  onBulk: (action: "read" | "unread" | "archive" | "trash" | "spam" | "delete") => void;
}

export function MailListView({
  folderTitle,
  messages,
  hasMore,
  onLoadMore,
  checkedIds,
  onCheckedChange,
  onSelectMessage,
  onToggleStar,
  onBulk,
}: MailListViewProps) {
  return (
    <>
      <div className="h-11 px-4 border-b flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Checkbox
            checked={messages.length > 0 && checkedIds.size === messages.length}
            onCheckedChange={(checked) => {
              if (checked) {
                onCheckedChange(new Set(messages.map((m) => m.id)));
              } else {
                onCheckedChange(new Set());
              }
            }}
          />

          {checkedIds.size > 0 ? (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => onBulk("archive")}>
                <Archive className="h-4 w-4" />
                Archive
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onBulk("spam")}>
                <WarningOctagon className="h-4 w-4" />
                Junk
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onBulk("trash")}>
                <Trash className="h-4 w-4" />
                Delete
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onBulk("read")}>
                Mark read
              </Button>
            </div>
          ) : (
            <span className="text-sm font-medium text-muted-foreground">
              {folderTitle}
            </span>
          )}
        </div>

        <div className="text-xs text-muted-foreground">
          {messages.length} message{messages.length === 1 ? "" : "s"}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y">
        {messages.length === 0 ? (
          <div className="h-56 flex flex-col items-center justify-center text-sm text-muted-foreground">
            <Tray className="h-8 w-8 mb-2 opacity-40" />
            <span>No messages found</span>
          </div>
        ) : (
          messages.map((msg) => {
            const checked = checkedIds.has(msg.id);
            return (
              <div
                key={msg.id}
                className={cn(
                  "flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/50",
                  !msg.isRead
                    ? "bg-card font-medium"
                    : "bg-muted/20 text-foreground/85"
                )}
              >
                <div className="flex items-center gap-2.5 shrink-0">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(val) => {
                      const next = new Set(checkedIds);
                      if (val) next.add(msg.id);
                      else next.delete(msg.id);
                      onCheckedChange(next);
                    }}
                  />
                  <button
                    type="button"
                    aria-label={msg.isStarred ? "Unstar message" : "Star message"}
                    onClick={(e) => onToggleStar(e, msg)}
                    className="text-muted-foreground hover:text-amber-500 cursor-pointer"
                  >
                    <Star
                      weight={msg.isStarred ? "fill" : "regular"}
                      className={cn(
                        "h-4 w-4",
                        msg.isStarred && "text-amber-400"
                      )}
                    />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectMessage(msg)}
                  className="flex flex-1 items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 w-48 shrink-0">
                    <SenderAvatar
                      name={msg.fromName || msg.fromAddress}
                      email={msg.fromAddress}
                      className="h-6 w-6 text-[10px]"
                    />
                    <span
                      className={cn(
                        "truncate",
                        !msg.isRead
                          ? "font-semibold text-foreground"
                          : "font-medium text-foreground/85"
                      )}
                    >
                      {msg.fromName || msg.fromAddress}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0 truncate">
                    <span
                      className={cn(
                        !msg.isRead
                          ? "font-medium text-foreground/85"
                          : "text-muted-foreground"
                      )}
                    >
                      {msg.subject}
                    </span>
                    <span className="text-muted-foreground/65 font-normal">
                      {" "}
                      — {msg.snippet}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {msg.hasAttachments && (
                      <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                    <span
                      className={cn(
                        "text-xs w-16 text-right tabular-nums",
                        !msg.isRead
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {formatRelativeTime(msg.createdAt)}
                    </span>
                  </div>
                </button>
              </div>
            );
          })
        )}
        {hasMore && onLoadMore && (
          <div className="p-3 flex justify-center">
            <Button variant="outline" size="sm" onClick={onLoadMore}>
              Load more
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
