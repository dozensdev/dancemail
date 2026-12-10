const BLOCKED_DNS_SUFFIXES = [
  "localhost",
  "local",
  "internal",
  "localtest.me",
  "lvh.me",
  "vcap.me",
  "nip.io",
  "sslip.io",
  "xip.io",
];

export function isPublicIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const ipv4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return false;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return false; // Link-local / metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return false; // Private 172.16.0.0/12
    if (a === 192 && b === 168) return false; // Private 192.168.0.0/16
    if (a >= 224) return false; // Multicast / reserved
    return true;
  }

  if (ip.includes(":")) {
    if (ip === "::" || ip === "::1") return false;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return false; // ULA fc00::/7
    if (
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb")
    ) {
      return false; // Link-local fe80::/10
    }
    if (ip.startsWith("::ffff:")) {
      return isPublicIpAddress(ip.slice(7));
    }
    return true;
  }

  return false;
}

/**
 * Validates that a URL is a public HTTPS endpoint (blocks localhost, private, CGNAT, and link-local IPs).
 */
export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;

    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;

    for (const suffix of BLOCKED_DNS_SUFFIXES) {
      if (host === suffix || host.endsWith(`.${suffix}`)) {
        return false;
      }
    }

    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
      return isPublicIpAddress(host);
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves A/AAAA records via Cloudflare DoH and rejects hostnames resolving to private/loopback/reserved IPs.
 */
export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<void> {
  if (!isSafePublicHttpsUrl(rawUrl)) {
    throw new Error("Webhook URL must be a public https:// URL");
  }

  const host = new URL(rawUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return;
  }

  const dnsResults = await Promise.all(
    (["A", "AAAA"] as const).map(async (type) => {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { Accept: "application/dns-json" } }
      );
      if (!res.ok) return [];
      const data = (await res.json().catch(() => null)) as {
        Answer?: { type: number; data: string }[];
      } | null;
      return (data?.Answer ?? [])
        .filter((ans) => (ans.type === 1 || ans.type === 28) && Boolean(ans.data))
        .map((ans) => ans.data);
    })
  );
  const ips = dnsResults.flat();

  if (ips.length === 0) {
    throw new Error("Webhook hostname did not resolve to a public IP address");
  }

  for (const ip of ips) {
    if (!isPublicIpAddress(ip)) {
      throw new Error("Webhook hostname resolves to a disallowed private or loopback IP");
    }
  }
}

/**
 * Lightweight server-side HTML sanitization before storing htmlBody in D1 (defense-in-depth).
 */
export function sanitizeStoredHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<\/?(?:iframe|object|embed|applet|base|meta|link)[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}
