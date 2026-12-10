import { useState } from "react";
import { toast } from "sonner";
import { Login03 } from "@/components/ui/login-03";
import { apiFetch, type User } from "@/lib/api";

interface AuthScreenProps {
  appName: string;
  needsSetup: boolean;
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({
  appName,
  needsSetup,
  onAuthenticated,
}: AuthScreenProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mailboxAddress, setMailboxAddress] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (needsSetup) {
        const res = await apiFetch<{ user: User }>("/api/auth/setup", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            password,
            mailboxAddress: mailboxAddress.trim() || undefined,
          }),
        });
        toast.success("Admin mailbox created");
        onAuthenticated(res.user);
      } else {
        const res = await apiFetch<{ user: User }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Login03
      appName={appName}
      needsSetup={needsSetup}
      name={name}
      email={email}
      mailboxAddress={mailboxAddress}
      password={password}
      loading={loading}
      onNameChange={setName}
      onEmailChange={setEmail}
      onMailboxAddressChange={setMailboxAddress}
      onPasswordChange={setPassword}
      onSubmit={handleSubmit}
    />
  );
}
