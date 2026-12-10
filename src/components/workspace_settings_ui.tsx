import { useState } from "react";
import {
  EnvelopeSimple,
  GitFork,
  PaperPlaneTilt,
  Globe,
  Tag,
  X,
  DotsThree,
  Plus,
  Trash,
  PencilSimple,
  CaretRight,
  CheckCircle,
  ArrowCircleUp,
  ArrowsClockwise,
  Lock,
  Warning,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SelectBox } from "@/components/ui/select-box";
import { Textarea } from "@/components/ui/textarea";
import { SecuritySettingsCard } from "@/components/security-settings-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  apiFetch,
  type DomainItem,
  type LabelItem,
  type Mailbox,
  type ProviderConfig,
  type RoutingRuleItem,
} from "@/lib/api";
import { cn, getInitials, LABEL_COLOR_MAP } from "@/lib/utils";

interface WorkspaceSettingsUIProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mailboxes: Mailbox[];
  labels: LabelItem[];
  domains: DomainItem[];
  routingRules: RoutingRuleItem[];
  provider: ProviderConfig | null;
  hasAppSecret?: boolean;
  onRefresh: () => void;
}

type SettingsTab = "mail" | "route" | "out" | "dns" | "lab" | "sec" | "upd";

const NAV_ITEMS: { id: SettingsTab; label: string; icon: typeof EnvelopeSimple }[] = [
  { id: "mail", label: "Mailboxes", icon: EnvelopeSimple },
  { id: "route", label: "Routing rules", icon: GitFork },
  { id: "out", label: "Outbound", icon: PaperPlaneTilt },
  { id: "dns", label: "Domains & DNS", icon: Globe },
  { id: "lab", label: "Labels", icon: Tag },
  { id: "sec", label: "Security", icon: Lock },
  { id: "upd", label: "Updates", icon: ArrowCircleUp },
];

export function WorkspaceSettingsUI({
  open,
  onOpenChange,
  mailboxes,
  labels,
  domains,
  routingRules,
  provider,
  hasAppSecret = true,
  onRefresh,
}: WorkspaceSettingsUIProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("mail");
  const [busy, setBusy] = useState(false);

  // Mailboxes
  const [displayName, setDisplayName] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [editingSigBox, setEditingSigBox] = useState<Mailbox | null>(null);
  const [signatureDraft, setSignatureDraft] = useState("");

  // Routing rules
  const [ruleDomainId, setRuleDomainId] = useState(domains[0]?.id ?? "");
  const [ruleMatchType, setRuleMatchType] = useState<"exact" | "prefix" | "catch_all">(
    "catch_all"
  );
  const [ruleMatchValue, setRuleMatchValue] = useState("*");
  const [ruleAction, setRuleAction] = useState<"store" | "forward" | "reject">("store");
  const [ruleTargetMailboxId, setRuleTargetMailboxId] = useState(
    mailboxes[0]?.id ?? ""
  );
  const [ruleForwardTo, setRuleForwardTo] = useState("");

  // Outbound
  const [selectedProvider, setSelectedProvider] = useState<
    "resend" | "brevo" | "webhook" | "console"
  >(provider?.provider ?? "resend");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState(provider?.webhookUrl ?? "");

  // Domains & Labels
  const [newDomain, setNewDomain] = useState("");
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState<
    "blue" | "teal" | "orange" | "green" | "pink" | "purple" | "red" | "slate"
  >("blue");

  // Updates
  const [updateInfo, setUpdateInfo] = useState<{
    currentVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    releaseUrl: string;
    repo: string;
    canTriggerUpdate: boolean;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? "Mailboxes";
  const workspaceInitial = (mailboxes[0]?.displayName || "W").slice(0, 1).toUpperCase();
  const workspaceTitle = mailboxes[0]?.displayName || "Workspace";

  async function handleAddMailbox(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/settings/mailboxes", {
        method: "POST",
        body: JSON.stringify({ address: emailInput, displayName }),
      });
      setDisplayName("");
      setEmailInput("");
      toast.success("Mailbox added");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add mailbox");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSignature() {
    if (!editingSigBox) return;
    setBusy(true);
    try {
      await apiFetch(`/api/settings/mailboxes/${editingSigBox.id}`, {
        method: "PATCH",
        body: JSON.stringify({ signature: signatureDraft }),
      });
      setEditingSigBox(null);
      toast.success("Signature saved");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save signature");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMailbox(id: string) {
    try {
      await apiFetch(`/api/settings/mailboxes/${id}`, { method: "DELETE" });
      toast.success("Mailbox deleted");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  }

  async function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    const domId = ruleDomainId || domains[0]?.id;
    if (!domId) {
      toast.error("Add a domain first");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/settings/routing-rules", {
        method: "POST",
        body: JSON.stringify({
          domainId: domId,
          matchType: ruleMatchType,
          matchValue: ruleMatchType === "catch_all" ? "*" : ruleMatchValue,
          action: ruleAction,
          targetMailboxId:
            ruleAction === "store" ? ruleTargetMailboxId || mailboxes[0]?.id : null,
          forwardTo: ruleAction === "forward" ? ruleForwardTo : null,
          rejectReason: ruleAction === "reject" ? "Rejected by routing rule" : null,
        }),
      });
      setRuleMatchValue("");
      setRuleForwardTo("");
      toast.success("Rule added");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add rule");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRule(id: string) {
    try {
      await apiFetch(`/api/settings/routing-rules/${id}`, { method: "DELETE" });
      toast.success("Rule removed");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/settings/provider", {
        method: "PUT",
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey: apiKey || undefined,
          webhookUrl: webhookUrl || undefined,
          isActive: true,
        }),
      });
      setApiKey("");
      toast.success("Outbound provider saved");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save provider");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/settings/domains", {
        method: "POST",
        body: JSON.stringify({ domain: newDomain }),
      });
      setNewDomain("");
      toast.success("Domain added");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddLabel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/settings/labels", {
        method: "POST",
        body: JSON.stringify({ name: newLabelName, color: newLabelColor }),
      });
      setNewLabelName("");
      toast.success("Label created");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLabel(id: string) {
    try {
      await apiFetch(`/api/settings/labels/${id}`, { method: "DELETE" });
      toast.success("Label deleted");
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function handleCheckUpdates() {
    setCheckingUpdate(true);
    try {
      const res = await apiFetch<{
        currentVersion: string;
        latestVersion: string;
        updateAvailable: boolean;
        releaseUrl: string;
        repo: string;
        canTriggerUpdate: boolean;
      }>("/api/settings/update-status");
      setUpdateInfo(res);
      if (res.updateAvailable) {
        toast.info(`New version v${res.latestVersion} available`);
      } else {
        toast.success(`Up to date (v${res.currentVersion})`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update check failed");
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleApplyUpdate() {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        "/api/settings/update-apply",
        { method: "POST" }
      );
      toast.success(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update rollout failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[900px] h-[min(600px,88dvh)] p-0 gap-0 overflow-hidden rounded-[14px] flex flex-col md:flex-row [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">Workspace Settings</DialogTitle>

        {/* Left Sidebar (aa.tsx style) */}
        <aside className="flex shrink-0 flex-row items-center gap-1 overflow-x-auto border-b bg-muted/20 p-3 md:w-[220px] md:flex-col md:items-stretch md:border-b-0 md:border-r">
          <div className="hidden items-center gap-2.5 px-2 pb-3 pt-1 md:flex">
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">
              {workspaceInitial}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-tight">
                {workspaceTitle}
              </div>
              <div className="text-xs text-muted-foreground">Workspace</div>
            </div>
          </div>

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors cursor-pointer md:w-full",
                  selected
                    ? "bg-secondary font-medium text-foreground"
                    : "text-foreground/85 hover:bg-secondary/60"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    selected ? "text-foreground" : "text-muted-foreground"
                  )}
                />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="hidden flex-1 md:block" />
        </aside>

        {/* Right Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Breadcrumb Bar */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b pl-5 pr-4">
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <span>Settings</span>
              <CaretRight className="h-3.5 w-3.5" />
              <span className="font-normal text-foreground">{activeLabel}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </header>

          {/* Scrollable Body */}
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3 md:p-5">
            {/* ================= MAILBOXES ================= */}
            {activeTab === "mail" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <div className="px-5 pt-5">
                    <div className="text-sm font-semibold leading-none">Mailboxes</div>
                    <div className="mt-1.5 text-sm text-muted-foreground">
                      Mail sent to these addresses is stored in Cloudflare D1.
                    </div>
                  </div>
                  <div className="pt-4">
                    {mailboxes.map((box, index) => (
                      <div key={box.id}>
                        <div
                          className={cn(
                            "flex items-center gap-3 px-5 py-3",
                            index > 0 && "border-t"
                          )}
                        >
                          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-medium">
                            {getInitials(box.displayName, box.address)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-sm font-medium">
                              <span className="truncate">{box.displayName}</span>
                              {box.isDefault && (
                                <Badge variant="outline" className="text-[11px] h-[22px]">
                                  Default
                                </Badge>
                              )}
                            </div>
                            <div className="truncate text-[13px] text-muted-foreground">
                              {box.address}
                            </div>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingSigBox(
                                editingSigBox?.id === box.id ? null : box
                              );
                              setSignatureDraft(box.signature || "");
                            }}
                          >
                            Signature
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <DotsThree className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditingSigBox(box);
                                  setSignatureDraft(box.signature || "");
                                }}
                              >
                                <PencilSimple className="h-3.5 w-3.5" />
                                Edit signature
                              </DropdownMenuItem>
                              {!box.isDefault && (
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={() => handleDeleteMailbox(box.id)}
                                >
                                  <Trash className="h-3.5 w-3.5" />
                                  Delete
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>

                        {editingSigBox?.id === box.id && (
                          <div className="border-t bg-muted/25 px-5 py-3.5 space-y-2.5">
                            <Textarea
                              value={signatureDraft}
                              onChange={(e) => setSignatureDraft(e.target.value)}
                              placeholder="Email signature appended to new messages..."
                              className="min-h-[72px] text-xs bg-background"
                            />
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingSigBox(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={handleSaveSignature}
                              >
                                Save signature
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <form onSubmit={handleAddMailbox}>
                    <div className="px-5 pt-5">
                      <div className="text-sm font-semibold leading-none">
                        Add mailbox
                      </div>
                      <div className="mt-1.5 text-sm text-muted-foreground">
                        Create another address that delivers to this workspace.
                      </div>
                    </div>
                    <div className="px-5 pb-5 pt-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-2">
                          <label htmlFor="ws-mb-name" className="text-sm font-medium leading-none">
                            Display name
                          </label>
                          <Input
                            id="ws-mb-name"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="Support"
                            required
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <label htmlFor="ws-mb-email" className="text-sm font-medium leading-none">
                            Email address
                          </label>
                          <Input
                            id="ws-mb-email"
                            type="email"
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                            placeholder="support@dozens.dev"
                            required
                          />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-5 py-3">
                      <small className="text-[13px] text-muted-foreground">
                        Addresses must use a configured domain.
                      </small>
                      <Button type="submit" size="sm" disabled={busy}>
                        <Plus className="h-4 w-4" />
                        Add mailbox
                      </Button>
                    </div>
                  </form>
                </div>
              </section>
            )}

            {/* ================= ROUTING RULES ================= */}
            {activeTab === "route" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <div className="px-5 pt-5">
                    <div className="text-sm font-semibold leading-none">
                      Routing rules
                    </div>
                    <div className="mt-1.5 text-sm text-muted-foreground">
                      Match exact addresses, prefixes, or catch-all to store, forward, or
                      reject.
                    </div>
                  </div>
                  <div className="overflow-x-auto pt-4">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="h-10 px-5 font-medium">Match</th>
                          <th className="h-10 px-5 font-medium">Action</th>
                          <th className="h-10 px-5 text-right font-medium">Remove</th>
                        </tr>
                      </thead>
                      <tbody>
                        {routingRules.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="px-5 py-6 text-center text-xs text-muted-foreground"
                            >
                              No custom routing rules yet. Direct mailbox addresses route
                              automatically.
                            </td>
                          </tr>
                        ) : (
                          routingRules.map((rule, idx) => {
                            const dom = domains.find((d) => d.id === rule.domainId);
                            const mb = mailboxes.find(
                              (m) => m.id === rule.targetMailboxId
                            );
                            return (
                              <tr
                                key={rule.id}
                                className={cn(
                                  "hover:bg-muted/40",
                                  idx < routingRules.length - 1 && "border-b"
                                )}
                              >
                                <td className="px-5 py-3 align-middle">
                                  <div className="font-medium">
                                    {rule.matchType === "catch_all"
                                      ? `*@${dom?.domain || "domain"}`
                                      : rule.matchValue}
                                  </div>
                                  <div className="font-mono text-xs text-muted-foreground">
                                    {rule.matchType}
                                  </div>
                                </td>
                                <td className="px-5 py-3 align-middle">
                                  <div className="flex items-center gap-2">
                                    <Badge variant="outline">{rule.action}</Badge>
                                    <span className="text-[13px] text-muted-foreground">
                                      {rule.action === "store" &&
                                        (mb?.address || "mailbox")}
                                      {rule.action === "forward" && rule.forwardTo}
                                      {rule.action === "reject" && "SMTP reject"}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-5 py-3 text-right align-middle">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="text-muted-foreground hover:text-destructive"
                                    onClick={() => handleDeleteRule(rule.id)}
                                  >
                                    <Trash className="h-4 w-4" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <form onSubmit={handleAddRule}>
                    <div className="px-5 pt-5">
                      <div className="text-sm font-semibold leading-none">
                        Add routing rule
                      </div>
                    </div>
                    <div className="space-y-3 px-5 pb-5 pt-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <SelectBox
                          value={ruleDomainId || domains[0]?.id || ""}
                          onChange={(e) => setRuleDomainId(e.target.value)}
                        >
                          {domains.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.domain}
                            </option>
                          ))}
                        </SelectBox>
                        <SelectBox
                          value={ruleMatchType}
                          onChange={(e) =>
                            setRuleMatchType(e.target.value as typeof ruleMatchType)
                          }
                        >
                          <option value="catch_all">Catch-all (*@domain)</option>
                          <option value="exact">Exact address</option>
                          <option value="prefix">Address prefix</option>
                        </SelectBox>
                      </div>

                      {ruleMatchType !== "catch_all" && (
                        <Input
                          placeholder={
                            ruleMatchType === "exact" ? "alerts@dozens.dev" : "noreply+"
                          }
                          value={ruleMatchValue}
                          onChange={(e) => setRuleMatchValue(e.target.value)}
                          required
                        />
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <SelectBox
                          value={ruleAction}
                          onChange={(e) =>
                            setRuleAction(e.target.value as typeof ruleAction)
                          }
                        >
                          <option value="store">Store in mailbox</option>
                          <option value="forward">Forward to external email</option>
                          <option value="reject">Reject message</option>
                        </SelectBox>
                        {ruleAction === "store" && (
                          <SelectBox
                            value={ruleTargetMailboxId || mailboxes[0]?.id || ""}
                            onChange={(e) => setRuleTargetMailboxId(e.target.value)}
                          >
                            {mailboxes.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.address}
                              </option>
                            ))}
                          </SelectBox>
                        )}
                        {ruleAction === "forward" && (
                          <Input
                            type="email"
                            placeholder="forward@gmail.com"
                            value={ruleForwardTo}
                            onChange={(e) => setRuleForwardTo(e.target.value)}
                            required
                          />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end border-t bg-muted/40 px-5 py-3">
                      <Button type="submit" size="sm" disabled={busy}>
                        <Plus className="h-4 w-4" />
                        Add rule
                      </Button>
                    </div>
                  </form>
                </div>
              </section>
            )}

            {/* ================= OUTBOUND ================= */}
            {activeTab === "out" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <form onSubmit={handleSaveProvider}>
                    <div className="px-5 pt-5">
                      <div className="text-sm font-semibold leading-none">Outbound</div>
                      <div className="mt-1.5 text-sm text-muted-foreground">
                        Choose how replies and new messages are delivered. Keys are
                        encrypted with AES-256-GCM in D1.
                      </div>
                    </div>
                    <div className="flex flex-col gap-4 px-5 pb-5 pt-4">
                      {!hasAppSecret && (
                        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                          <Warning className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                          <div className="leading-relaxed">
                            <span className="font-semibold text-amber-100">
                              APP_SECRET is not set.
                            </span>{" "}
                            Provider keys are encrypted with an auto-generated D1 secret.
                            Set <code className="font-mono">APP_SECRET</code> in Cloudflare
                            Worker Secrets for separate key isolation.
                          </div>
                        </div>
                      )}
                      <div className="flex flex-col gap-2">
                        <label htmlFor="ws-out-provider" className="text-sm font-medium leading-none">
                          Provider
                        </label>
                        <SelectBox
                          id="ws-out-provider"
                          value={selectedProvider}
                          onChange={(e) =>
                            setSelectedProvider(
                              e.target.value as "resend" | "brevo" | "webhook" | "console"
                            )
                          }
                        >
                          <option value="resend">Resend (3,000 emails/mo free)</option>
                          <option value="brevo">Brevo (300 emails/day free)</option>
                          <option value="webhook">Custom HTTPS Webhook</option>
                          <option value="console">Local Console (Dev only)</option>
                        </SelectBox>
                      </div>

                      {(selectedProvider === "resend" || selectedProvider === "brevo") && (
                        <div className="flex flex-col gap-2">
                          <label htmlFor="ws-out-key" className="text-sm font-medium leading-none flex items-center justify-between">
                            <span>API key</span>
                            {provider?.hasApiKey && (
                              <span className="text-xs text-emerald-500 flex items-center gap-1 font-normal">
                                <CheckCircle className="h-3.5 w-3.5" /> Saved
                              </span>
                            )}
                          </label>
                          <div className="flex gap-2">
                            <Input
                              id="ws-out-key"
                              type={showKey ? "text" : "password"}
                              value={apiKey}
                              onChange={(e) => setApiKey(e.target.value)}
                              placeholder={
                                provider?.hasApiKey
                                  ? "Leave blank to keep existing key"
                                  : "re_xxxxxxxxx"
                              }
                              className="font-mono text-xs"
                            />
                            <Button
                              variant="outline"
                              type="button"
                              onClick={() => setShowKey((s) => !s)}
                            >
                              {showKey ? "Hide" : "Reveal"}
                            </Button>
                          </div>
                        </div>
                      )}

                      {selectedProvider === "webhook" && (
                        <div className="flex flex-col gap-3">
                          <div className="flex flex-col gap-2">
                            <label htmlFor="ws-out-webhook" className="text-sm font-medium leading-none">
                              HTTPS Webhook URL
                            </label>
                            <Input
                              id="ws-out-webhook"
                              type="url"
                              value={webhookUrl}
                              onChange={(e) => setWebhookUrl(e.target.value)}
                              placeholder="https://relay.example.com/send"
                            />
                          </div>
                          <div className="flex flex-col gap-2">
                            <label htmlFor="ws-out-token" className="text-sm font-medium leading-none">
                              Bearer token (optional)
                            </label>
                            <Input
                              id="ws-out-token"
                              type="password"
                              value={apiKey}
                              onChange={(e) => setApiKey(e.target.value)}
                              placeholder="Optional secret"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-3 border-t bg-muted/40 px-5 py-3">
                      <Button type="submit" size="sm" disabled={busy}>
                        Save provider
                      </Button>
                    </div>
                  </form>
                </div>
              </section>
            )}

            {/* ================= DOMAINS & DNS ================= */}
            {activeTab === "dns" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <div className="px-5 pt-5">
                    <div className="text-sm font-semibold leading-none">
                      Domains & DNS
                    </div>
                    <div className="mt-1.5 text-sm text-muted-foreground">
                      Receive mail free via Cloudflare Email Routing and send via Resend
                      or Brevo.
                    </div>
                  </div>
                  <div className="space-y-4 px-5 pb-5 pt-4">
                    {domains.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                        No domains configured yet.
                      </div>
                    ) : (
                      <div className="rounded-lg border divide-y">
                        {domains.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between px-4 py-2.5 text-sm"
                          >
                            <span className="font-medium">{d.domain}</span>
                            <Badge variant="outline">Configured</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <form
                    onSubmit={handleAddDomain}
                    className="flex items-center justify-between gap-3 border-t bg-muted/40 px-5 py-3"
                  >
                    <Input
                      placeholder="yourdomain.com"
                      value={newDomain}
                      onChange={(e) => setNewDomain(e.target.value)}
                      className="h-8 bg-background text-xs"
                      required
                    />
                    <Button type="submit" size="sm" disabled={busy}>
                      <Plus className="h-4 w-4" />
                      Add domain
                    </Button>
                  </form>
                </div>
              </section>
            )}

            {/* ================= LABELS ================= */}
            {activeTab === "lab" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <div className="px-5 pt-5">
                    <div className="text-sm font-semibold leading-none">Labels</div>
                    <div className="mt-1.5 text-sm text-muted-foreground">
                      Organize conversations with color-coded tags.
                    </div>
                  </div>
                  <div className="pt-4">
                    {labels.map((l, idx) => (
                      <div
                        key={l.id}
                        className={cn(
                          "flex items-center justify-between px-5 py-3 text-sm",
                          idx > 0 && "border-t"
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "h-2.5 w-2.5 rounded-full",
                              LABEL_COLOR_MAP[l.color] || "bg-zinc-500"
                            )}
                          />
                          <span className="font-medium">{l.name}</span>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeleteLabel(l.id)}
                        >
                          <Trash className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleAddLabel}
                    className="flex flex-col gap-3 border-t bg-muted/40 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-1 items-center gap-3">
                      <Input
                        placeholder="New label name"
                        value={newLabelName}
                        onChange={(e) => setNewLabelName(e.target.value)}
                        className="h-8 bg-background text-xs max-w-[240px]"
                        required
                      />
                      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Label color">
                        {(
                          [
                            "blue",
                            "teal",
                            "orange",
                            "green",
                            "pink",
                            "purple",
                            "red",
                            "slate",
                          ] as const
                        ).map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setNewLabelColor(c)}
                            title={c}
                            className={cn(
                              "h-4 w-4 rounded-full transition-transform cursor-pointer",
                              LABEL_COLOR_MAP[c],
                              newLabelColor === c
                                ? "ring-2 ring-foreground ring-offset-2 ring-offset-background scale-110"
                                : "opacity-65 hover:opacity-100"
                            )}
                          />
                        ))}
                      </div>
                    </div>
                    <Button type="submit" size="sm" disabled={busy}>
                      <Plus className="h-4 w-4" />
                      Add label
                    </Button>
                  </form>
                </div>
              </section>
            )}

            {/* ================= SECURITY ================= */}
            {activeTab === "sec" && <SecuritySettingsCard />}

            {/* ================= UPDATES ================= */}
            {activeTab === "upd" && (
              <section className="flex flex-col gap-4">
                <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
                  <div className="px-5 pt-5">
                    <div className="text-sm font-semibold leading-none">
                      App Updates
                    </div>
                    <div className="mt-1.5 text-sm text-muted-foreground">
                      Check for new releases and roll out updates to all users via
                      Cloudflare Workers.
                    </div>
                  </div>

                  <div className="space-y-4 px-5 pb-5 pt-4">
                    <div className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
                      <div>
                        <div className="font-medium">
                          Current version:{" "}
                          <span className="font-mono">
                            v{updateInfo?.currentVersion ?? "1.0.0"}
                          </span>
                        </div>
                        {updateInfo && (
                          <div className="text-xs text-muted-foreground mt-0.5">
                            Latest release: v{updateInfo.latestVersion} (
                            {updateInfo.repo})
                          </div>
                        )}
                      </div>
                      {updateInfo && (
                        <Badge
                          variant={updateInfo.updateAvailable ? "default" : "outline"}
                        >
                          {updateInfo.updateAvailable ? "Update available" : "Up to date"}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t bg-muted/40 px-5 py-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={checkingUpdate}
                      onClick={handleCheckUpdates}
                    >
                      <ArrowsClockwise
                        className={cn("h-4 w-4", checkingUpdate && "animate-spin")}
                      />
                      Check for updates
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || !updateInfo?.canTriggerUpdate}
                      onClick={handleApplyUpdate}
                    >
                      <ArrowCircleUp className="h-4 w-4" />
                      Roll out update
                    </Button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
