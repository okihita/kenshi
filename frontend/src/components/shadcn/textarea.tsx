import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[44px] w-full rounded-lg border border-line-strong bg-card px-3 py-2.5 text-[13.5px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] transition-colors outline-none placeholder:text-muted/60 focus-visible:border-forest/50 focus-visible:ring-2 focus-visible:ring-forest/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-rust aria-invalid:ring-2 aria-invalid:ring-rust/20",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
