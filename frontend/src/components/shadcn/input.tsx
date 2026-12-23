import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 rounded-lg border border-line-strong bg-card px-3 py-2 text-[13.5px] leading-relaxed text-ink shadow-[inset_0_1px_2px_rgba(13,33,55,0.05)] transition-colors outline-none placeholder:text-muted/60 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-[12.5px] file:font-medium file:text-ink focus-visible:border-forest/50 focus-visible:ring-2 focus-visible:ring-forest/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-rust aria-invalid:ring-2 aria-invalid:ring-rust/20",
        className
      )}
      {...props}
    />
  )
}

export { Input }
