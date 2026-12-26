"use client";

import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shadcn/command";
import { accountTypeLabel } from "@/lib/labels";
import type { Account } from "@/lib/api";

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"];

/**
 * Searchable account selector built on shadcn Popover + Command (cmdk).
 * Filters by account code, name, and Indonesian type label, grouped by type.
 */
export function AccountCombobox({
  id,
  value,
  onValueChange,
  accounts,
  placeholder = "Pilih akun…",
  searchPlaceholder = "Cari kode, nama, atau tipe akun…",
  ariaLabel,
  className,
  disabled = false,
}: {
  id?: string;
  value: string;
  onValueChange: (code: string) => void;
  accounts: Account[];
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  const selected = useMemo(
    () => accounts.find((a) => a.code === value) ?? null,
    [accounts, value],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, Account[]>();
    for (const acc of accounts) {
      const key = acc.type || "other";
      const list = map.get(key) ?? [];
      list.push(acc);
      map.set(key, list);
    }
    const keys = [
      ...TYPE_ORDER.filter((t) => map.has(t)),
      ...[...map.keys()].filter((t) => !TYPE_ORDER.includes(t)),
    ];
    return keys.map((type) => ({
      type,
      label: accountTypeLabel(type),
      items: map.get(type) ?? [],
    }));
  }, [accounts]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cx(
            "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-line-strong bg-card px-3 text-left text-[13px] text-ink shadow-[0_1px_2px_rgba(13,33,55,0.04)] transition-colors hover:border-forest/45 focus-visible:border-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/25 disabled:cursor-not-allowed disabled:opacity-60",
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            {selected ? (
              <>
                <span className="font-mono text-[11.5px] text-muted">{selected.code}</span>
                <span className="mx-1.5 text-muted/60">—</span>
                <span>{selected.name}</span>
              </>
            ) : (
              <span className="text-muted">{placeholder}</span>
            )}
          </span>
          <Icon
            name="chevron-down"
            className={cx(
              "h-4 w-4 shrink-0 text-muted transition-transform",
              open && "rotate-180",
            )}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[280px] max-w-[380px]">
        <Command>
          <CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
          <CommandList id={listId} className="max-h-[260px] overflow-y-auto p-1.5">
            <CommandEmpty className="py-6 text-center text-[12px] text-muted">
              Akun tidak ditemukan.
            </CommandEmpty>
            {grouped.map((group) => (
              <CommandGroup key={group.type} heading={group.label}>
                {group.items.map((acc) => {
                  const isActive = acc.code === value;
                  return (
                    <CommandItem
                      key={acc.code}
                      value={`${acc.code} ${acc.name} ${group.label}`}
                      onSelect={() => {
                        onValueChange(acc.code);
                        setOpen(false);
                      }}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px]"
                    >
                      <span className="w-[52px] shrink-0 font-mono text-[11px] text-muted">
                        {acc.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-ink">{acc.name}</span>
                      <Icon
                        name="check"
                        className={cx(
                          "h-3.5 w-3.5 shrink-0 text-forest",
                          isActive ? "opacity-100" : "opacity-0",
                        )}
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
