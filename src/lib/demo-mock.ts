import type {
  DomainItem,
  LabelItem,
  Mailbox,
  MessageCounts,
  ProviderConfig,
  RoutingRuleItem,
  ThreadMessage,
  User,
} from "./api";

const now = Date.now();
const min = 60_000;
const hr = 60 * min;
const day = 24 * hr;

const demoUsers: User[] = [
  {
    id: "user-demo-1",
    email: "alex@yourdomain.com",
    name: "Alex Rivera",
    role: "admin",
  },
  {
    id: "user-demo-2",
    email: "team@yourdomain.com",
    name: "Product Team",
    role: "user",
  },
];

let currentUserId: string | null = demoUsers[0].id;

let mailboxes: Mailbox[] = [
  {
    id: "mb-1",
    userId: "user-demo-1",
    domainId: "dom-1",
    address: "alex@yourdomain.com",
    displayName: "Alex Rivera",
    signature: "Best,\nAlex Rivera",
    isDefault: true,
  },
  {
    id: "mb-2",
    userId: "user-demo-1",
    domainId: "dom-1",
    address: "hello@yourdomain.com",
    displayName: "Dancemail Hello",
    signature: "Cheers,\nDancemail Team",
    isDefault: false,
  },
  {
    id: "mb-3",
    userId: "user-demo-2",
    domainId: "dom-2",
    address: "team@acme.studio",
    displayName: "Acme Studio",
    signature: "",
    isDefault: true,
  },
];

let domains: DomainItem[] = [
  { id: "dom-1", domain: "yourdomain.com", verified: true },
  { id: "dom-2", domain: "acme.studio", verified: true },
];

let routingRules: RoutingRuleItem[] = [
  {
    id: "rule-1",
    domainId: "dom-1",
    matchType: "exact",
    matchValue: "alex@yourdomain.com",
    action: "store",
    targetMailboxId: "mb-1",
    forwardTo: null,
    rejectReason: null,
    enabled: true,
  },
  {
    id: "rule-2",
    domainId: "dom-1",
    matchType: "catch_all",
    matchValue: "*",
    action: "store",
    targetMailboxId: "mb-2",
    forwardTo: null,
    rejectReason: null,
    enabled: true,
  },
];

let labels: LabelItem[] = [
  { id: "lbl-1", userId: "user-demo-1", name: "Work", color: "blue" },
  { id: "lbl-2", userId: "user-demo-1", name: "Finance", color: "green" },
  { id: "lbl-3", userId: "user-demo-1", name: "Urgent", color: "orange" },
  { id: "lbl-4", userId: "user-demo-2", name: "Design", color: "purple" },
];

let provider: ProviderConfig = {
  id: "prov-1",
  provider: "console",
  webhookUrl: "",
  isActive: true,
  hasApiKey: false,
  updatedAt: now - 2 * day,
};

let messages: ThreadMessage[] = [
  {
    id: "msg-1",
    mailboxId: "mb-1",
    threadId: "thr-1",
    folder: "inbox",
    direction: "inbound",
    fromAddress: "sarah@cloudflare.dev",
    fromName: "Sarah Chen",
    toAddresses: [{ address: "alex@yourdomain.com", name: "Alex Rivera" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: "sarah@cloudflare.dev",
    messageIdHeader: "<cf-edge-001@cloudflare.dev>",
    inReplyTo: null,
    subject: "Welcome to Dancemail — Edge Routing Active",
    snippet:
      "Your custom domain yourdomain.com is verified and routing mail directly through Cloudflare Workers + D1.",
    textBody:
      "Hi Alex,\n\nYour custom domain yourdomain.com is verified and routing mail directly through Cloudflare Workers + D1.\n\nTry replying, starring, snoozing, labeling, or dragging the split divider to resize panes.\n\nBest,\nSarah",
    htmlBody: `<p>Hi Alex,</p><p>Your custom domain <strong>yourdomain.com</strong> is verified and routing mail directly through <strong>Cloudflare Workers + D1</strong>.</p><ul><li>Zero external object storage required</li><li>Sandboxed HTML rendering with remote tracker protection</li><li>Instant multi-account switching &amp; search operators</li></ul><p>Best,<br/>Sarah</p>`,
    rawHeaders: "From: Sarah Chen <sarah@cloudflare.dev>\r\nTo: alex@yourdomain.com\r\nList-Unsubscribe: <mailto:unsub@cloudflare.dev>",
    isRead: false,
    isStarred: true,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: true,
    createdAt: now - 14 * min,
    labels: [{ id: "lbl-1", name: "Work", color: "blue" }],
    attachments: [
      {
        id: "att-1",
        messageId: "msg-1",
        filename: "dns-verification-guide.txt",
        contentType: "text/plain",
        sizeBytes: 2410,
        contentId: null,
      },
    ],
  },
  {
    id: "msg-3",
    mailboxId: "mb-1",
    threadId: "thr-3",
    folder: "inbox",
    direction: "inbound",
    fromAddress: "marcus@linear.app",
    fromName: "Marcus Vance",
    toAddresses: [{ address: "alex@yourdomain.com", name: "Alex Rivera" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: "marcus@linear.app",
    messageIdHeader: "<lin-309@linear.app>",
    inReplyTo: null,
    subject: "Re: Q4 launch checklist & domain cutover",
    snippet: "Looks clean on staging. Let's flip MX records tomorrow morning at 09:00 UTC.",
    textBody:
      "Looks clean on staging. Let's flip MX records tomorrow morning at 09:00 UTC.\n\nCan you confirm DKIM TXT is propagated?",
    htmlBody: `<p>Looks clean on staging. Let's flip MX records tomorrow morning at <strong>09:00 UTC</strong>.</p><p>Can you confirm DKIM TXT is propagated?</p>`,
    rawHeaders: "From: Marcus Vance <marcus@linear.app>\r\nTo: alex@yourdomain.com",
    isRead: true,
    isStarred: true,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 5 * hr,
    labels: [
      { id: "lbl-1", name: "Work", color: "blue" },
      { id: "lbl-3", name: "Urgent", color: "orange" },
    ],
    attachments: [],
  },
  {
    id: "msg-3b",
    mailboxId: "mb-1",
    threadId: "thr-3",
    folder: "sent",
    direction: "outbound",
    fromAddress: "alex@yourdomain.com",
    fromName: "Alex Rivera",
    toAddresses: [{ address: "marcus@linear.app", name: "Marcus Vance" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: null,
    messageIdHeader: "<dm-reply-3b@yourdomain.com>",
    inReplyTo: "<lin-309@linear.app>",
    subject: "Re: Q4 launch checklist & domain cutover",
    snippet: "Verified DKIM + SPF in Cloudflare DNS. Ready whenever you are.",
    textBody: "Verified DKIM + SPF in Cloudflare DNS. Ready whenever you are.",
    htmlBody: "",
    rawHeaders: "",
    isRead: true,
    isStarred: false,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 4 * hr,
    labels: [],
    attachments: [],
  },
  {
    id: "msg-4",
    mailboxId: "mb-2",
    threadId: "thr-4",
    folder: "inbox",
    direction: "inbound",
    fromAddress: "nina@vercel.com",
    fromName: "Nina Patel",
    toAddresses: [{ address: "hello@yourdomain.com", name: "Dancemail Hello" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: "nina@vercel.com",
    messageIdHeader: "<vrc-44@vercel.com>",
    inReplyTo: null,
    subject: "Design feedback on the new split view",
    snippet: "Love the dark contrast and resizable split pane. Much cleaner than standard webmail.",
    textBody: "Love the dark contrast and resizable split pane. Much cleaner than standard webmail.",
    htmlBody: "<p>Love the dark contrast and resizable split pane. Much cleaner than standard webmail.</p>",
    rawHeaders: "",
    isRead: true,
    isStarred: false,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 1 * day,
    labels: [],
    attachments: [],
  },
  {
    id: "msg-5",
    mailboxId: "mb-1",
    threadId: "thr-5",
    folder: "drafts",
    direction: "outbound",
    fromAddress: "alex@yourdomain.com",
    fromName: "Alex Rivera",
    toAddresses: [{ address: "design@figma.com", name: "Figma Design" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: null,
    messageIdHeader: "<draft-5@yourdomain.com>",
    inReplyTo: null,
    subject: "Release notes for v1.0.0",
    snippet: "Drafting announcement post for Dancemail v1.0.0...",
    textBody: "Hey team,\n\nHere is our draft for Dancemail v1.0.0 release notes...",
    htmlBody: "",
    rawHeaders: "",
    isRead: true,
    isStarred: false,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 2 * day,
    labels: [],
    attachments: [],
  },
  {
    id: "msg-6",
    mailboxId: "mb-1",
    threadId: "thr-6",
    folder: "archive",
    direction: "inbound",
    fromAddress: "noreply@github.com",
    fromName: "GitHub",
    toAddresses: [{ address: "alex@yourdomain.com", name: "Alex Rivera" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: null,
    messageIdHeader: "<gh-900@github.com>",
    inReplyTo: null,
    subject: "[dozensdev/dancemail] Repository created",
    snippet: "Your new repository dozensdev/dancemail is live and ready.",
    textBody: "Your new repository dozensdev/dancemail is live and ready.",
    htmlBody: "<p>Your new repository <strong>dozensdev/dancemail</strong> is live and ready.</p>",
    rawHeaders: "",
    isRead: true,
    isStarred: false,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 3 * day,
    labels: [],
    attachments: [],
  },
  {
    id: "msg-7",
    mailboxId: "mb-3",
    threadId: "thr-7",
    folder: "inbox",
    direction: "inbound",
    fromAddress: "client@northwind.io",
    fromName: "Northwind Ops",
    toAddresses: [{ address: "team@acme.studio", name: "Acme Studio" }],
    ccAddresses: [],
    bccAddresses: [],
    replyTo: "client@northwind.io",
    messageIdHeader: "<nw-12@northwind.io>",
    inReplyTo: null,
    subject: "Brand assets & icon delivery",
    snippet: "Uploaded the updated SVG icons and favicon bundle for review.",
    textBody: "Uploaded the updated SVG icons and favicon bundle for review.",
    htmlBody: "<p>Uploaded the updated SVG icons and favicon bundle for review.</p>",
    rawHeaders: "",
    isRead: false,
    isStarred: false,
    isMuted: false,
    snoozedUntil: null,
    hasAttachments: false,
    createdAt: now - 3 * hr,
    labels: [{ id: "lbl-4", name: "Design", color: "purple" }],
    attachments: [],
  },
];

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function getCurrentUser(): User | null {
  return demoUsers.find((u) => u.id === currentUserId) ?? null;
}

function getUserMailboxes(userId: string): Mailbox[] {
  return mailboxes.filter((m) => m.userId === userId);
}

function getUserMessages(userId: string): ThreadMessage[] {
  const mIds = new Set(getUserMailboxes(userId).map((m) => m.id));
  return messages.filter((m) => mIds.has(m.mailboxId));
}

function computeCounts(userId: string): MessageCounts {
  const userMsgs = getUserMessages(userId);
  const folders: Record<string, number> = {
    inbox: 0,
    sent: 0,
    drafts: 0,
    archive: 0,
    spam: 0,
    trash: 0,
  };
  let unreadInbox = 0;
  let starred = 0;
  let snoozed = 0;
  const labelCounts: Record<string, number> = {};

  for (const m of userMsgs) {
    if (m.snoozedUntil && m.snoozedUntil > Date.now()) {
      snoozed++;
      continue;
    }
    folders[m.folder] = (folders[m.folder] || 0) + 1;
    if (m.folder === "inbox" && !m.isRead) unreadInbox++;
    if (m.isStarred && m.folder !== "trash") starred++;
    for (const l of m.labels) {
      labelCounts[l.id] = (labelCounts[l.id] || 0) + 1;
    }
  }

  return { folders, unreadInbox, starred, snoozed, labels: labelCounts };
}

function parseBody(options?: RequestInit): Record<string, unknown> {
  if (!options?.body || typeof options.body !== "string") return {};
  try {
    return JSON.parse(options.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function handleDemoRequest<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const method = (options?.method || "GET").toUpperCase();
  const parsed = new URL(url, "http://demo.local");
  const path = parsed.pathname;
  const body = parseBody(options);
  const user = getCurrentUser();

  // -------- AUTH --------
  if (path === "/api/auth/status" && method === "GET") {
    return {
      appName: "Dancemail Demo",
      needsSetup: false,
      user,
    } as T;
  }

  if (path === "/api/auth/accounts" && method === "GET") {
    return {
      accounts: user
        ? demoUsers.map((u) => ({ ...u, active: u.id === currentUserId }))
        : [],
    } as T;
  }

  if (path === "/api/auth/login" && method === "POST") {
    const email = String(body.email || "").toLowerCase().trim();
    const found = demoUsers.find((u) => u.email.toLowerCase() === email) ?? demoUsers[0];
    currentUserId = found.id;
    return { user: found } as T;
  }

  if (path === "/api/auth/logout" && method === "POST") {
    currentUserId = null;
    return { ok: true } as T;
  }

  if (path === "/api/auth/switch" && method === "POST") {
    const targetId = String(body.userId || "");
    const found = demoUsers.find((u) => u.id === targetId);
    if (found) currentUserId = found.id;
    return { ok: true, user: found ?? user } as T;
  }

  if (path === "/api/auth/change-password" && method === "POST") {
    return { ok: true } as T;
  }

  if (path === "/api/auth/create-user" && method === "POST") {
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "Demo User").trim();
    const newUser: User = { id: uid("user"), email, name, role: "user" };
    demoUsers.push(newUser);
    const mbAddr = String(body.mailboxAddress || email).trim().toLowerCase();
    mailboxes.push({
      id: uid("mb"),
      userId: newUser.id,
      domainId: domains[0]?.id ?? null,
      address: mbAddr,
      displayName: name,
      signature: "",
      isDefault: true,
    });
    return { user: newUser } as T;
  }

  if (!user) throw new Error("Unauthorized");

  // -------- SETTINGS --------
  if (path === "/api/settings/bootstrap" && method === "GET") {
    return {
      mailboxes: getUserMailboxes(user.id),
      labels: labels.filter((l) => l.userId === user.id),
      domains: user.role === "admin" ? domains : [],
      routingRules: user.role === "admin" ? routingRules : [],
      hasAppSecret: true,
      provider,
    } as T;
  }

  if (path === "/api/settings/mailboxes" && method === "POST") {
    const mb: Mailbox = {
      id: uid("mb"),
      userId: user.id,
      domainId: domains[0]?.id ?? null,
      address: String(body.address || "").trim().toLowerCase(),
      displayName: String(body.displayName || "").trim(),
      signature: String(body.signature || ""),
      isDefault: getUserMailboxes(user.id).length === 0,
    };
    mailboxes.push(mb);
    return { mailbox: mb } as T;
  }

  if (path.startsWith("/api/settings/mailboxes/")) {
    const id = path.split("/").pop() || "";
    if (method === "PATCH") {
      mailboxes = mailboxes.map((m) =>
        m.id === id
          ? {
              ...m,
              displayName:
                typeof body.displayName === "string" ? body.displayName : m.displayName,
              signature:
                typeof body.signature === "string" ? body.signature : m.signature,
            }
          : m
      );
      return { ok: true } as T;
    }
    if (method === "DELETE") {
      mailboxes = mailboxes.filter((m) => m.id !== id);
      return { ok: true } as T;
    }
  }

  if (path === "/api/settings/domains" && method === "POST") {
    const dom: DomainItem = {
      id: uid("dom"),
      domain: String(body.domain || "").trim().toLowerCase(),
      verified: true,
    };
    domains.push(dom);
    return { domain: dom } as T;
  }

  if (path.startsWith("/api/settings/domains/") && method === "DELETE") {
    const id = path.split("/").pop() || "";
    domains = domains.filter((d) => d.id !== id);
    return { ok: true } as T;
  }

  if (path === "/api/settings/routing-rules" && method === "POST") {
    const rule: RoutingRuleItem = {
      id: uid("rule"),
      domainId: String(body.domainId || domains[0]?.id || ""),
      matchType: (body.matchType as RoutingRuleItem["matchType"]) || "exact",
      matchValue: String(body.matchValue || ""),
      action: (body.action as RoutingRuleItem["action"]) || "store",
      targetMailboxId: (body.targetMailboxId as string | null) ?? null,
      forwardTo: (body.forwardTo as string | null) ?? null,
      rejectReason: (body.rejectReason as string | null) ?? null,
      enabled: true,
    };
    routingRules.push(rule);
    return { rule } as T;
  }

  if (path.startsWith("/api/settings/routing-rules/") && method === "DELETE") {
    const id = path.split("/").pop() || "";
    routingRules = routingRules.filter((r) => r.id !== id);
    return { ok: true } as T;
  }

  if (path === "/api/settings/provider" && method === "PUT") {
    provider = {
      ...provider,
      provider: (body.provider as ProviderConfig["provider"]) || provider.provider,
      webhookUrl: String(body.webhookUrl ?? provider.webhookUrl),
      isActive: typeof body.isActive === "boolean" ? body.isActive : true,
      hasApiKey: Boolean(body.apiKey) || provider.hasApiKey,
      updatedAt: Date.now(),
    };
    return { ok: true } as T;
  }

  if (path === "/api/settings/labels" && method === "POST") {
    const lbl: LabelItem = {
      id: uid("lbl"),
      userId: user.id,
      name: String(body.name || "Label").trim(),
      color: String(body.color || "blue"),
    };
    labels.push(lbl);
    return { label: lbl } as T;
  }

  if (path.startsWith("/api/settings/labels/") && method === "DELETE") {
    const id = path.split("/").pop() || "";
    labels = labels.filter((l) => l.id !== id);
    messages = messages.map((m) => ({
      ...m,
      labels: m.labels.filter((l) => l.id !== id),
    }));
    return { ok: true } as T;
  }

  if (path === "/api/settings/updates" && method === "GET") {
    return {
      currentVersion: "1.0.0-demo",
      latestVersion: "1.0.0-demo",
      updateAvailable: false,
      repo: "dozensdev/dancemail",
      canTriggerUpdate: false,
    } as T;
  }

  // -------- MESSAGES --------
  if (path === "/api/messages/counts" && method === "GET") {
    return computeCounts(user.id) as T;
  }

  if (path === "/api/messages/contacts" && method === "GET") {
    const seen = new Map<string, { address: string; name: string }>();
    for (const m of getUserMessages(user.id)) {
      if (m.fromAddress && !seen.has(m.fromAddress)) {
        seen.set(m.fromAddress, { address: m.fromAddress, name: m.fromName });
      }
      for (const t of m.toAddresses) {
        if (t.address && !seen.has(t.address)) {
          seen.set(t.address, { address: t.address, name: t.name });
        }
      }
    }
    return { contacts: Array.from(seen.values()) } as T;
  }

  if (path === "/api/messages" && method === "GET") {
    const folder = parsed.searchParams.get("folder");
    const starred = parsed.searchParams.get("starred") === "1";
    const snoozed = parsed.searchParams.get("snoozed") === "1";
    const unread = parsed.searchParams.get("unread") === "1";
    const labelId = parsed.searchParams.get("labelId");
    const mailboxId = parsed.searchParams.get("mailboxId");
    const q = (parsed.searchParams.get("q") || "").trim().toLowerCase();

    let list = getUserMessages(user.id);
    if (mailboxId) list = list.filter((m) => m.mailboxId === mailboxId);
    if (snoozed) {
      list = list.filter((m) => m.snoozedUntil && m.snoozedUntil > Date.now());
    } else if (starred) {
      list = list.filter((m) => m.isStarred && m.folder !== "trash");
    } else if (labelId) {
      list = list.filter((m) => m.labels.some((l) => l.id === labelId));
    } else if (folder) {
      list = list.filter(
        (m) => m.folder === folder && !(m.snoozedUntil && m.snoozedUntil > Date.now())
      );
    }

    if (unread) list = list.filter((m) => !m.isRead);
    if (q) {
      for (const token of q.split(/\s+/).filter(Boolean)) {
        if (token.startsWith("from:")) {
          const val = token.slice(5);
          list = list.filter(
            (m) =>
              m.fromAddress.toLowerCase().includes(val) ||
              m.fromName.toLowerCase().includes(val)
          );
        } else if (token === "is:unread") {
          list = list.filter((m) => !m.isRead);
        } else if (token === "is:starred") {
          list = list.filter((m) => m.isStarred);
        } else if (token === "has:attachment") {
          list = list.filter((m) => m.hasAttachments);
        } else {
          list = list.filter(
            (m) =>
              m.subject.toLowerCase().includes(token) ||
              m.snippet.toLowerCase().includes(token) ||
              m.fromName.toLowerCase().includes(token) ||
              m.fromAddress.toLowerCase().includes(token)
          );
        }
      }
    }

    list = [...list].sort((a, b) => b.createdAt - a.createdAt);
    return { messages: list, hasMore: false } as T;
  }

  if (path === "/api/messages/send" && method === "POST") {
    const userMailboxes = getUserMailboxes(user.id);
    const mb =
      userMailboxes.find((m) => m.id === body.mailboxId) ?? userMailboxes[0];
    const toList = Array.isArray(body.to)
      ? body.to.map((addr) => ({ address: String(addr), name: "" }))
      : [];
    const isDraft = Boolean(body.isDraft);
    const textBody = String(body.textBody || "");
    const subject = String(body.subject || "(No Subject)");
    const newMsg: ThreadMessage = {
      id: typeof body.draftId === "string" && body.draftId ? body.draftId : uid("msg"),
      mailboxId: mb?.id ?? "mb-1",
      threadId: typeof body.threadId === "string" && body.threadId ? body.threadId : uid("thr"),
      folder: isDraft ? "drafts" : "sent",
      direction: "outbound",
      fromAddress: mb?.address ?? user.email,
      fromName: mb?.displayName ?? user.name,
      toAddresses: toList,
      ccAddresses: [],
      bccAddresses: [],
      replyTo: null,
      messageIdHeader: `<${uid("dm")}@yourdomain.com>`,
      inReplyTo: (body.inReplyTo as string | null) ?? null,
      subject,
      snippet: textBody.slice(0, 140),
      textBody,
      htmlBody: String(body.htmlBody || ""),
      rawHeaders: "",
      isRead: true,
      isStarred: false,
      isMuted: false,
      snoozedUntil: null,
      hasAttachments: false,
      createdAt: Date.now(),
      labels: [],
      attachments: [],
    };
    messages = [newMsg, ...messages.filter((m) => m.id !== newMsg.id)];
    return {
      ok: true,
      draftId: isDraft ? newMsg.id : undefined,
      warning: isDraft ? undefined : "Demo mode: message saved to Sent (not actually emailed).",
    } as T;
  }

  if (path === "/api/messages/bulk" && method === "POST") {
    const ids = new Set(Array.isArray(body.ids) ? body.ids.map(String) : []);
    const action = String(body.action || "");
    if (action === "delete") {
      messages = messages.filter((m) => !ids.has(m.id) || m.folder !== "trash");
      messages = messages.map((m) => (ids.has(m.id) ? { ...m, folder: "trash" } : m));
    } else {
      messages = messages.map((m) => {
        if (!ids.has(m.id)) return m;
        if (action === "markRead") return { ...m, isRead: true };
        if (action === "markUnread") return { ...m, isRead: false };
        if (action === "archive") return { ...m, folder: "archive" };
        if (action === "spam") return { ...m, folder: "spam" };
        if (action === "trash") return { ...m, folder: "trash" };
        return m;
      });
    }
    return { ok: true } as T;
  }

  if (path === "/api/messages/empty" && method === "POST") {
    const folder = String(body.folder || "");
    const userMbIds = new Set(getUserMailboxes(user.id).map((m) => m.id));
    messages = messages.filter((m) => !(userMbIds.has(m.mailboxId) && m.folder === folder));
    return { ok: true } as T;
  }

  if (path.startsWith("/api/messages/")) {
    const id = path.split("/")[3] || "";
    const found = messages.find((m) => m.id === id);
    if (!found) throw new Error("Message not found");

    if (method === "GET") {
      const thread = messages
        .filter((m) => m.threadId === found.threadId)
        .sort((a, b) => a.createdAt - b.createdAt);
      return { message: found, thread } as T;
    }

    if (method === "PATCH") {
      messages = messages.map((m) => {
        if (m.id !== id) return m;
        const nextLabels =
          typeof body.addLabelId === "string"
            ? [
                ...m.labels.filter((l) => l.id !== body.addLabelId),
                ...labels.filter((l) => l.id === body.addLabelId).map(({ id: lid, name, color }) => ({ id: lid, name, color })),
              ]
            : typeof body.removeLabelId === "string"
              ? m.labels.filter((l) => l.id !== body.removeLabelId)
              : m.labels;
        return {
          ...m,
          isRead: typeof body.isRead === "boolean" ? body.isRead : m.isRead,
          isStarred: typeof body.isStarred === "boolean" ? body.isStarred : m.isStarred,
          isMuted: typeof body.isMuted === "boolean" ? body.isMuted : m.isMuted,
          folder: (body.folder as ThreadMessage["folder"]) || m.folder,
          snoozedUntil:
            body.snoozedUntil !== undefined
              ? (body.snoozedUntil as number | null)
              : m.snoozedUntil,
          labels: nextLabels,
        };
      });
      return { ok: true } as T;
    }

    if (method === "DELETE") {
      if (found.folder === "trash") {
        messages = messages.filter((m) => m.id !== id);
      } else {
        messages = messages.map((m) => (m.id === id ? { ...m, folder: "trash" } : m));
      }
      return { ok: true } as T;
    }
  }

  return {} as T;
}
