import { useRef, useState } from "react";
import { Camera, Check, SignOut, Moon, Plus, Gear, Sun } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { SenderAvatar } from "@/components/ui/sender-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getStoredUserAvatar,
  resizeImageToDataUrl,
  setStoredUserAvatar,
} from "@/lib/avatar";
import type { User } from "@/lib/api";

interface AccountMenuProps {
  user: User;
  accounts: (User & { active: boolean })[];
  darkMode: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenAddAccount: () => void;
  onSwitchAccount: (userId: string) => void;
  onLogout: () => void;
}

export function AccountMenu({
  user,
  accounts,
  darkMode,
  onToggleTheme,
  onOpenSettings,
  onOpenAddAccount,
  onSwitchAccount,
  onLogout,
}: AccountMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(() =>
    getStoredUserAvatar(user.id)
  );

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 128);
      setStoredUserAvatar(user.id, dataUrl);
      setAvatarSrc(dataUrl);
      toast.success("Profile photo updated");
    } catch {
      toast.error("Could not load image");
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarChange}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full focus:outline-none cursor-pointer">
            <SenderAvatar
              name={user.name}
              email={user.email}
              src={avatarSrc}
              className="h-7 w-7 text-[11px]"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 rounded-xl p-1.5">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <SenderAvatar
              name={user.name}
              email={user.email}
              src={avatarSrc}
              className="h-9 w-9 text-xs"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold truncate">{user.name}</span>
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                  {user.role === "admin" ? "Admin" : "User"}
                </Badge>
              </div>
              <div className="text-xs text-muted-foreground truncate">
                {user.email}
              </div>
            </div>
          </div>

          <DropdownMenuItem onClick={() => fileRef.current?.click()}>
            <Camera className="h-4 w-4" />
            Change profile photo
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
            Accounts
          </div>
          {accounts.map((acc) => (
            <DropdownMenuItem
              key={acc.id}
              onClick={() => {
                if (!acc.active) onSwitchAccount(acc.id);
              }}
              className="py-1.5"
            >
              <SenderAvatar
                name={acc.name}
                email={acc.email}
                src={getStoredUserAvatar(acc.id)}
                className="h-6 w-6 text-[10px]"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">{acc.name}</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {acc.email}
                </div>
              </div>
              {acc.active && (
                <span className="h-4 w-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={onOpenAddAccount}>
            <Plus className="h-4 w-4" />
            Add account
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuItem onClick={onOpenSettings}>
            <Gear className="h-4 w-4" />
            Settings & Domains
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onToggleTheme}>
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {darkMode ? "Light mode" : "Dark mode"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onLogout}>
            <SignOut className="h-4 w-4" />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
