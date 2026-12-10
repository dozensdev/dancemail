import * as React from "react";
import { ArrowRight, CircleNotch, Lock, ShieldCheck } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const ENTER =
  "animate-in fade-in slide-in-from-bottom-4 duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] fill-mode-both motion-reduce:animate-none";

const stagger = (index: number, step = 60): React.CSSProperties => ({
  animationDelay: `${index * step}ms`,
});

const DancemailWordmark = ({ className }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 920 160"
    fill="none"
    role="img"
    aria-label="Dancemail"
    className={className}
  >
    <g fill="currentColor">
      <path d="M36 22H84A58 58 0 0 1 84 138H36C28 138 28 120 42 120H84A40 40 0 0 0 84 40H42C28 40 28 22 36 22Z" />
      <path d="M36 22C26 24 16 38 16 48C16 56 21 62 28 68L65 95C72 100 81 100 88 95L114 76L104 62L79 80C76 82 73 82 70 80L38 53C32 49 29 44 32 36C34 30 36 26 36 22Z" />
      <path d="M36 138C26 136 16 122 16 112C16 104 21 98 27 93L37 89L49 101L34 117C30 121 30 126 33 132C34 135 36 137 36 138Z" />
    </g>
    <text
      x="156"
      y="134"
      fill="currentColor"
      fontFamily="'Geist', 'Inter', 'Helvetica Neue', Arial, sans-serif"
      fontSize="152"
      fontWeight="600"
      letterSpacing="-4.5"
    >
      ancemail
    </text>
  </svg>
);

const GRAIN_TILE_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='128' height='128' viewBox='0 0 128 128'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='128' height='128' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

const GrainyBannerBackdrop = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    {/* Layered static mesh gradient matching README banner palette (zero JS/animation cost) */}
    <div
      className="absolute inset-0"
      style={{
        backgroundColor: "#08080a",
        backgroundImage: [
          "radial-gradient(85% 75% at 28% 36%, rgba(240, 62, 26, 0.88) 0%, rgba(212, 42, 14, 0.42) 42%, transparent 74%)",
          "radial-gradient(75% 70% at 88% 24%, rgba(202, 180, 248, 0.78) 0%, rgba(146, 122, 204, 0.32) 46%, transparent 76%)",
          "radial-gradient(70% 65% at 72% 82%, rgba(10, 10, 14, 0.96) 0%, rgba(10, 10, 14, 0.7) 52%, transparent 82%)",
          "radial-gradient(60% 55% at 10% 92%, rgba(178, 160, 198, 0.28) 0%, transparent 65%)",
        ].join(", "),
      }}
    />
    {/* Subtle bottom vignette for crisp quote contrast */}
    <div
      className="absolute inset-0"
      style={{
        background:
          "linear-gradient(to bottom, rgba(8,8,10,0.28) 0%, transparent 32%, rgba(8,8,10,0.72) 100%)",
      }}
    />
    {/* Static tiled SVG noise (composited once, 0 CPU/GPU animation loops) */}
    <div
      className="absolute inset-0 opacity-35 mix-blend-overlay"
      style={{
        backgroundImage: GRAIN_TILE_SVG,
        backgroundRepeat: "repeat",
        backgroundSize: "128px 128px",
      }}
    />
  </div>
);

export interface Login03Props {
  appName?: string;
  needsSetup: boolean;
  name: string;
  email: string;
  mailboxAddress: string;
  password: string;
  loading: boolean;
  onNameChange: (v: string) => void;
  onEmailChange: (v: string) => void;
  onMailboxAddressChange: (v: string) => void;
  onPasswordChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function Login03({
  appName = "Dancemail",
  needsSetup,
  name,
  email,
  mailboxAddress,
  password,
  loading,
  onNameChange,
  onEmailChange,
  onMailboxAddressChange,
  onPasswordChange,
  onSubmit,
}: Login03Props) {
  return (
    <section
      data-slot="login"
      className="relative min-h-svh overflow-hidden bg-background lg:grid lg:grid-cols-2"
    >
      <aside
        data-slot="login-aside"
        className="relative hidden h-full flex-col overflow-hidden border-e border-border bg-[#08080a] p-10 text-white lg:flex"
      >
        <GrainyBannerBackdrop />

        <div className={cn(ENTER, "relative z-10 flex items-center")}>
          <DancemailWordmark className="h-5 w-auto text-white" />
        </div>

        <figure
          style={stagger(4)}
          className={cn(ENTER, "relative z-10 mt-auto flex flex-col gap-3")}
        >
          <blockquote className="font-serif text-2xl leading-[1.25] tracking-tight text-white md:text-3xl">
            Own your domain, your inbox, and{" "}
            <span className="italic text-white">every byte of your mail</span>.
            Edge-hosted on Cloudflare, built to stay yours.
          </blockquote>
          <figcaption className="flex items-center gap-2 text-xs uppercase text-white/70">
            <span>{appName}</span>
            <span aria-hidden className="text-white/30">
              |
            </span>
            <span>Cloudflare Workers + D1</span>
          </figcaption>
        </figure>
      </aside>

      <div
        data-slot="login-main"
        className="relative flex min-h-svh flex-col justify-center px-6 py-10 sm:px-8 lg:min-h-0"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 opacity-60"
        >
          <div
            className="absolute end-0 top-0 h-320 w-140 -translate-y-88 rounded-full"
            style={{
              background:
                "radial-gradient(68.54% 68.72% at 55.02% 31.46%, color-mix(in oklch, var(--foreground) 6%, transparent) 0, color-mix(in oklch, var(--foreground) 2%, transparent) 50%, color-mix(in oklch, var(--foreground) 1%, transparent) 80%)",
            }}
          />
          <div
            className="absolute end-0 top-0 h-320 w-60 translate-x-[5%] -translate-y-1/2 rounded-full"
            style={{
              background:
                "radial-gradient(50% 50% at 50% 50%, color-mix(in oklch, var(--foreground) 4%, transparent) 0, color-mix(in oklch, var(--foreground) 1%, transparent) 80%, transparent 100%)",
            }}
          />
        </div>

        <div
          data-slot="login-panel"
          className="relative z-10 mx-auto w-full space-y-6 sm:max-w-sm"
        >
          <div className={cn(ENTER, "flex items-center lg:hidden")}>
            <DancemailWordmark className="h-5 w-auto text-foreground" />
          </div>

          <div data-slot="login-header" className="flex flex-col gap-2">
            <h1
              style={stagger(1)}
              className={cn(
                ENTER,
                "font-serif text-4xl font-medium tracking-tight sm:text-5xl"
              )}
            >
              {needsSetup ? "Create inbox." : "Welcome back."}
            </h1>
            <p
              style={stagger(2)}
              className={cn(ENTER, "text-sm text-muted-foreground")}
            >
              {needsSetup
                ? "Initial server setup — create your admin account and primary mailbox."
                : `Sign in to your ${appName} workspace.`}
            </p>
          </div>

          <form
            onSubmit={onSubmit}
            style={stagger(3)}
            className={cn(ENTER, "space-y-4")}
          >
            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="text-xs font-medium text-foreground">
                  Full name
                </label>
                <Input
                  id="auth-name"
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => onNameChange(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-xs font-medium text-foreground">
                {needsSetup ? "Admin login email" : "Email"}
              </label>
              <Input
                id="auth-email"
                type="email"
                placeholder="you@yourdomain.com"
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="auth-mailbox" className="text-xs font-medium text-foreground">
                  Primary mailbox address{" "}
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </label>
                <Input
                  id="auth-mailbox"
                  type="email"
                  placeholder="hello@yourdomain.com"
                  value={mailboxAddress}
                  onChange={(e) => onMailboxAddressChange(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-medium text-foreground">
                Password
              </label>
              <div className="relative">
                <Input
                  id="auth-password"
                  type="password"
                  placeholder={needsSetup ? "Min. 10 characters" : "••••••••"}
                  value={password}
                  onChange={(e) => onPasswordChange(e.target.value)}
                  required
                  minLength={needsSetup ? 10 : 1}
                  autoComplete={needsSetup ? "new-password" : "current-password"}
                />
                <Lock className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-2.5" />
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full gap-2" disabled={loading}>
              {loading ? (
                <CircleNotch aria-hidden className="size-4 animate-spin" />
              ) : null}
              {loading
                ? "Please wait…"
                : needsSetup
                  ? "Create Admin & Inbox"
                  : "Sign in"}
              {!loading && <ArrowRight className="size-4" />}
            </Button>
          </form>

          <div
            style={stagger(4)}
            className={cn(
              ENTER,
              "flex items-center gap-2 text-xs text-muted-foreground pt-1"
            )}
          >
            <ShieldCheck className="size-3.5 shrink-0" />
            <span>
              PBKDF2-SHA256 auth · AES-256-GCM encrypted keys · D1 edge storage
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default Login03;
