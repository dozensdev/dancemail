export interface User {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
}

export interface Mailbox {
  id: string;
  userId: string;
  domainId: string | null;
  address: string;
  displayName: string;
  signature: string;
  isDefault: boolean;
}

export interface LabelItem {
  id: string;
  userId: string;
  name: string;
  color: string;
}

export interface DomainItem {
  id: string;
  domain: string;
  verified: boolean;
}

export interface RoutingRuleItem {
  id: string;
  domainId: string;
  matchType: "exact" | "prefix" | "catch_all";
  matchValue: string;
  action: "store" | "forward" | "reject";
  targetMailboxId: string | null;
  forwardTo: string | null;
  rejectReason: string | null;
  enabled: boolean;
}

export interface ProviderConfig {
  id: string;
  provider: "resend" | "brevo" | "webhook" | "console";
  webhookUrl: string;
  isActive: boolean;
  hasApiKey: boolean;
  updatedAt: number;
}

export interface EmailAddressObj {
  address: string;
  name: string;
}

export interface MessageSummary {
  id: string;
  mailboxId: string;
  threadId: string;
  folder: "inbox" | "sent" | "drafts" | "archive" | "spam" | "trash";
  direction: "inbound" | "outbound";
  fromAddress: string;
  fromName: string;
  toAddresses: EmailAddressObj[];
  subject: string;
  snippet: string;
  isRead: boolean;
  isStarred: boolean;
  isMuted: boolean;
  snoozedUntil?: number | null;
  hasAttachments: boolean;
  createdAt: number;
  labels: { id: string; name: string; color: string }[];
}

export interface AttachmentMeta {
  id: string;
  messageId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentId: string | null;
}

export interface ThreadMessage extends MessageSummary {
  messageIdHeader: string | null;
  inReplyTo: string | null;
  replyTo: string | null;
  ccAddresses: EmailAddressObj[];
  bccAddresses: EmailAddressObj[];
  textBody: string;
  htmlBody: string;
  rawHeaders: string;
  attachments: AttachmentMeta[];
}

export interface MessageCounts {
  folders: Record<string, number>;
  unreadInbox: number;
  starred: number;
  snoozed?: number;
  labels: Record<string, number>;
}

export async function apiFetch<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  if (import.meta.env.VITE_DEMO_MODE === "true") {
    const { handleDemoRequest } = await import("./demo-mock");
    return handleDemoRequest<T>(url, options);
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Request failed (${res.status})`);
  }
  return (await res.json().catch(() => ({}))) as T;
}
