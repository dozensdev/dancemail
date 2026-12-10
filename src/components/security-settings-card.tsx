import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";

export function SecuritySettingsCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated (other sessions signed out)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-[14px] border bg-card shadow-xs">
        <form onSubmit={handleSubmit}>
          <div className="px-5 pt-5">
            <div className="text-sm font-semibold leading-none">Change password</div>
            <div className="mt-1.5 text-sm text-muted-foreground">
              Update your account password. Other active sessions will be signed out.
            </div>
          </div>

          <div className="space-y-3.5 px-5 pb-5 pt-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="sec-cur-pwd" className="text-sm font-medium leading-none">
                Current password
              </label>
              <Input
                id="sec-cur-pwd"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor="sec-new-pwd" className="text-sm font-medium leading-none">
                  New password
                </label>
                <Input
                  id="sec-new-pwd"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={10}
                  placeholder="Min. 10 characters"
                  required
                  autoComplete="new-password"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="sec-conf-pwd" className="text-sm font-medium leading-none">
                  Confirm password
                </label>
                <Input
                  id="sec-conf-pwd"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={10}
                  required
                  autoComplete="new-password"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end border-t bg-muted/40 px-5 py-3">
            <Button type="submit" size="sm" disabled={busy}>
              Update password
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
