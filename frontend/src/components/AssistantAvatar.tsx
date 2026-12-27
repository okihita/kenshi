import { cn } from "cn";
import { Icon } from "./icons";
import { MessageAvatar } from "./shadcn/message";

/**
 * The grounded assistant's avatar, built on shadcn's MessageAvatar primitive
 * so the same tile appears in the thread, panel header, /ask header and the
 * report assistant drawer.
 */
export default function AssistantAvatar({
  size = "md",
  error = false,
  className,
}: {
  size?: "sm" | "md";
  error?: boolean;
  className?: string;
}) {
  return (
    <MessageAvatar
      aria-hidden="true"
      className={cn(
        "self-start rounded-md",
        size === "sm" ? "h-7 w-7 min-w-7" : "h-8 w-8 min-w-8",
        error ? "bg-rust-soft text-rust-ink" : "bg-forest text-lime",
        className,
      )}
    >
      <Icon name={error ? "alert" : "sparkles"} className={size === "sm" ? "size-3.5" : "size-4"} />
    </MessageAvatar>
  );
}
