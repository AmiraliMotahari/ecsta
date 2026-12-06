"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import type { SortDirection } from "@/lib/excel/sorting";

/** Sortable numeric table header; cycles desc -> asc -> default. */
export function SortableHead(props: {
  label: string;
  sortKey: string;
  sort: { key: string; direction: SortDirection } | null;
  onToggle: (k: string) => void;
  numeric?: boolean;
}) {
  const active = props.sort?.key === props.sortKey;
  return (
    <TableHead className={props.numeric ? "text-right" : undefined}>
      <button
        type="button"
        className={`inline-flex items-center gap-1 hover:text-foreground ${active ? "text-foreground" : ""}`}
        onClick={() => props.onToggle(props.sortKey)}
        aria-label={`Sort by ${props.label}`}
      >
        {props.label}
        {active ? (props.sort?.direction === "asc" ? <ArrowUpIcon className="size-3" /> : <ArrowDownIcon className="size-3" />) : null}
      </button>
    </TableHead>
  );
}
