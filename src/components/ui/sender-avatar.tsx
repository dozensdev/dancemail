import { useState } from "react";
import { getAvatarTone } from "@/lib/avatar";
import { cn, getInitials } from "@/lib/utils";

interface SenderAvatarProps {
  name: string;
  email: string;
  src?: string | null;
  className?: string;
}

export function SenderAvatar({ name, email, src, className }: SenderAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImg = Boolean(src) && !imgFailed;
  const tone = getAvatarTone(email || name);

  return (
    <div
      className={cn(
        "relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border text-[11px] font-semibold select-none",
        !showImg && tone,
        className
      )}
    >
      {showImg ? (
        <img
          src={src!}
          alt={name || email}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        getInitials(name, email)
      )}
    </div>
  );
}
