import { useState } from "react";
import { UserPlus, SignIn } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface AccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
  onSuccess: () => void;
}

export function AccountDialog({
  open,
  onOpenChange,
  isAdmin,
  onSuccess,
}: AccountDialogProps) {
  const [mode, setMode] = useState<"login" | "create">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mailboxAddress, setMailboxAddress] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "create") {
        await apiFetch("/api/auth/create-user", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            password,
            mailboxAddress: mailboxAddress.trim() || undefined,
          }),
        });
        toast.success("Account created. Sign in below to switch to it.");
        setMode("login");
        setName("");
        setMailboxAddress("");
        setPassword("");
        return;
      } else {
        await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        toast.success("Signed in and switched account");
      }
      setName("");
      setEmail("");
      setMailboxAddress("");
      setPassword("");
      onOpenChange(false);
      onSuccess();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[400px] rounded-[14px]">
        <DialogHeader>
          <DialogTitle className="text-base">
            {mode === "login" ? "Add existing account" : "Create workspace user"}
          </DialogTitle>
        </DialogHeader>

        {isAdmin && (
          <div className="grid grid-cols-2 rounded-md border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={cn(
                "py-1.5 rounded-sm font-medium transition-colors cursor-pointer",
                mode === "login"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setMode("create")}
              className={cn(
                "py-1.5 rounded-sm font-medium transition-colors cursor-pointer",
                mode === "create"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Create user
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "create" && (
            <div className="space-y-1.5">
              <label htmlFor="acc-name" className="text-xs font-medium">
                Name
              </label>
              <Input
                id="acc-name"
                placeholder="Alex Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="acc-email" className="text-xs font-medium">
              Email
            </label>
            <Input
              id="acc-email"
              type="email"
              placeholder="alex@yourdomain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          {mode === "create" && (
            <div className="space-y-1.5">
              <label htmlFor="acc-mailbox" className="text-xs font-medium">
                Mailbox address{" "}
                <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <Input
                id="acc-mailbox"
                type="email"
                placeholder="alex@dozens.dev"
                value={mailboxAddress}
                onChange={(e) => setMailboxAddress(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="acc-password" className="text-xs font-medium">
              Password
            </label>
            <Input
              id="acc-password"
              type="password"
              placeholder={mode === "create" ? "Min. 10 characters" : "••••••••"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "create" ? 10 : 1}
              required
            />
          </div>

          <Button type="submit" className="w-full" disabled={busy}>
            {mode === "create" ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <SignIn className="h-4 w-4" />
            )}
            {busy
              ? "Please wait..."
              : mode === "create"
                ? "Create & Switch"
                : "Sign in & Switch"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
