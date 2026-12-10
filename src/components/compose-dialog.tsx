import { useState, useRef, useEffect } from "react";
import {
  ArrowsInSimple,
  ArrowsOutSimple,
  X,
  Paperclip,
  PaperPlaneTilt,
  Trash,
  CircleNotch,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, type Mailbox } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";

interface ComposeAttachment {
  filename: string;
  contentType: string;
  contentBase64: string;
  sizeBytes: number;
}

interface ComposeDialogProps {
  open: boolean;
  mailboxes: Mailbox[];
  defaultMailboxId: string;
  draftId?: string;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  onClose: () => void;
  onSent: () => void;
}

export function ComposeDialog({
  open,
  mailboxes,
  defaultMailboxId,
  draftId,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  onClose,
  onSent,
}: ComposeDialogProps) {
  const activeMb = mailboxes.find((m) => m.id === defaultMailboxId) ?? mailboxes[0];
  const signatureBlock =
    !draftId && !initialBody && activeMb?.signature?.trim()
      ? `\n\n--\n${activeMb.signature.trim()}`
      : "";

  const [mailboxId, setMailboxId] = useState(defaultMailboxId);
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody + signatureBlock);
  const [attachments, setAttachments] = useState<ComposeAttachment[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const [contacts, setContacts] = useState<{ email: string; name: string }[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const lastToken = to.split(/[,;\s]+/).pop()?.trim() ?? "";

  useEffect(() => {
    if (!open || !showSuggestions) return;
    let active = true;
    const timer = setTimeout(() => {
      apiFetch<{ contacts: { email: string; name: string }[] }>(
        `/api/messages/contacts?q=${encodeURIComponent(lastToken)}`
      )
        .then((res) => {
          if (active) setContacts(res.contacts);
        })
        .catch(() => {});
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, showSuggestions, lastToken]);

  function applyContact(email: string) {
    const parts = to.split(",");
    parts[parts.length - 1] = ` ${email}`;
    setTo(`${parts.join(",").replace(/^[\s,]+/, "")}, `);
    setShowSuggestions(false);
  }

  if (!open) return null;

  function parseEmails(raw: string): string[] {
    return raw
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes("@"));
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    const valid = files.filter((file) => {
      if (file.size > 4.5 * 1024 * 1024) {
        toast.error(`${file.name} exceeds 4.5 MB attachment limit`);
        return false;
      }
      return true;
    });
    const encoded = await Promise.all(
      valid.map(async (file) => {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        return {
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          contentBase64: btoa(binary),
          sizeBytes: file.size,
        };
      })
    );
    if (encoded.length > 0) {
      setAttachments((prev) => [...prev, ...encoded]);
    }
  }

  async function handleSend(isDraft = false) {
    const toList = parseEmails(to);
    if (!isDraft && toList.length === 0) {
      toast.error("Please enter at least one valid recipient email");
      return;
    }
    setSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; warning?: string }>(
        "/api/messages/send",
        {
          method: "POST",
          body: JSON.stringify({
            mailboxId: mailboxId || mailboxes[0]?.id,
            to: toList.length ? toList : ["draft@localhost"],
            cc: parseEmails(cc),
            bcc: parseEmails(bcc),
            subject: subject.trim(),
            textBody: body,
            isDraft,
            draftId,
            attachments: isDraft ? undefined : attachments,
          }),
        }
      );
      if (isDraft) {
        toast.success("Draft saved");
      } else if (res.warning) {
        toast.info(res.warning);
      } else {
        toast.success("Message sent");
      }
      onSent();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={cn(
        "fixed z-50 border bg-background shadow-2xl flex flex-col overflow-hidden transition-all",
        expanded
          ? "inset-0 sm:inset-6 sm:rounded-xl"
          : minimized
            ? "bottom-0 right-2 sm:right-6 w-72 sm:w-80 h-11 rounded-t-xl"
            : "inset-0 sm:inset-auto sm:bottom-0 sm:right-6 sm:w-[540px] sm:h-[520px] sm:rounded-t-xl"
      )}
    >
      {/* Header bar (Gmail style) */}
      <div
        role="button"
        tabIndex={0}
        className="flex items-center justify-between px-4 h-11 bg-muted/60 border-b shrink-0 cursor-pointer select-none"
        onClick={() => minimized && setMinimized(false)}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && minimized) setMinimized(false);
        }}
      >
        <span className="text-sm font-medium truncate">
          {subject.trim() || "New Message"}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setMinimized(!minimized)}
            title="Minimize"
          >
            <ArrowsInSimple className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              setMinimized(false);
              setExpanded(!expanded);
            }}
            title="Expand"
          >
            <ArrowsOutSimple className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onClose}
            title="Close"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {!minimized && (
        <>
          <div className="px-4 py-1.5 border-b flex items-center gap-2 text-xs">
            <span className="text-muted-foreground w-11 shrink-0">From</span>
            <select
              aria-label="From mailbox"
              value={mailboxId || mailboxes[0]?.id || ""}
              onChange={(e) => setMailboxId(e.target.value)}
              className="flex-1 bg-transparent text-sm focus:outline-none py-1"
            >
              {mailboxes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName} &lt;{m.address}&gt;
                </option>
              ))}
            </select>
          </div>

          <div className="relative px-4 py-1 border-b flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-11 shrink-0">To</span>
            <Input
              value={to}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              onChange={(e) => {
                setTo(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="recipient@example.com"
              className="border-0 shadow-none focus-visible:ring-0 px-0 h-8"
            />
            <button
              type="button"
              onClick={() => setShowCcBcc(!showCcBcc)}
              className="text-xs text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
            >
              Cc/Bcc
            </button>

            {showSuggestions && contacts.length > 0 && (
              <div className="absolute left-14 right-4 top-10 z-50 rounded-lg border bg-popover p-1 shadow-md max-h-44 overflow-y-auto">
                {contacts.map((ct) => (
                  <button
                    key={ct.email}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyContact(ct.email);
                    }}
                    className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs hover:bg-accent cursor-pointer"
                  >
                    <span className="font-medium truncate">
                      {ct.name || ct.email}
                    </span>
                    {ct.name && (
                      <span className="text-muted-foreground truncate ml-2">
                        {ct.email}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showCcBcc && (
            <>
              <div className="px-4 py-1 border-b flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-11 shrink-0">Cc</span>
                <Input
                  value={cc}
                  onChange={(e) => setCc(e.target.value)}
                  placeholder="cc@example.com"
                  className="border-0 shadow-none focus-visible:ring-0 px-0 h-8"
                />
              </div>
              <div className="px-4 py-1 border-b flex items-center gap-2">
                <span className="text-xs text-muted-foreground w-11 shrink-0">Bcc</span>
                <Input
                  value={bcc}
                  onChange={(e) => setBcc(e.target.value)}
                  placeholder="bcc@example.com"
                  className="border-0 shadow-none focus-visible:ring-0 px-0 h-8"
                />
              </div>
            </>
          )}

          <div className="px-4 py-1 border-b flex items-center gap-2">
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="border-0 shadow-none focus-visible:ring-0 px-0 h-8 font-medium"
            />
          </div>

          <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3">
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message..."
              className="flex-1 resize-none border-0 shadow-none focus-visible:ring-0 p-0 text-sm leading-relaxed"
            />

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2 border-t">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.filename}-${att.sizeBytes}`}
                    className="flex items-center gap-1.5 rounded-md border bg-muted/50 px-2.5 py-1 text-xs"
                  >
                    <span className="truncate max-w-[160px]">{att.filename}</span>
                    <span className="text-muted-foreground">
                      ({formatBytes(att.sizeBytes)})
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${att.filename}`}
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-muted-foreground hover:text-destructive ml-1 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer toolbar */}
          <div className="px-4 py-2.5 border-t flex items-center justify-between bg-background shrink-0">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleSend(false)}
                disabled={sending}
                className="rounded-full px-5"
              >
                {sending ? (
                  <CircleNotch className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PaperPlaneTilt className="h-3.5 w-3.5" />
                )}
                Send
              </Button>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => fileRef.current?.click()}
                title="Attach files"
              >
                <Paperclip className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleSend(true)}
                disabled={sending}
                className="text-xs text-muted-foreground"
              >
                Save draft
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={onClose}
                title="Discard"
              >
                <Trash className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
