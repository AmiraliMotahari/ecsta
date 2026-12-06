"use client";

import { ArrowDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { NumericSortKey, SortState } from "@/lib/excel/sorting";
import type { CustomerShopRecord } from "@/lib/excel/types";
import { PAGE_SIZES } from "@/hooks/use-analysis-filters";

const nf = new Intl.NumberFormat("en-US");

function SortableHead(props: {
  label: string;
  sortKey: NumericSortKey;
  sort: SortState | null;
  onToggle: (k: NumericSortKey) => void;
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

export function ResultsTable(props: {
  items: CustomerShopRecord[];
  sort: SortState | null;
  onToggleSort: (k: NumericSortKey) => void;
  onOpenCustomer: (cardNumber: string) => void;
  loading?: boolean;
  page: number;
  pageCount: number;
  pageSize: number;
  totalFiltered: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (n: number) => void;
}) {
  const { items, sort } = props;

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Card Number</TableHead>
              <TableHead>Shop Name</TableHead>
              <SortableHead label="Shop Frequency" sortKey="shopFrequency" sort={sort} onToggle={props.onToggleSort} numeric />
              <SortableHead label="Total Card Frequency" sortKey="totalCardFrequency" sort={sort} onToggle={props.onToggleSort} numeric />
              <SortableHead label="Number of Shops" sortKey="numberOfShops" sort={sort} onToggle={props.onToggleSort} numeric />
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}><Skeleton className="h-4 w-full" /></TableCell>
                </TableRow>
              ))
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No matching results</EmptyTitle>
                      <EmptyDescription>No customer-shop combinations match the current filters. Try clearing filters.</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              items.map((p) => (
                <TableRow key={`${p.cardNumber}${p.shopKey}`} className={`hover:bg-muted/50 ${p.totalCardFrequency > 1 ? "" : ""}`}>
                  <TableCell className="max-w-56">
                    <button
                      type="button"
                      className="font-mono text-sm underline-offset-2 hover:underline"
                      dir="auto"
                      onClick={() => props.onOpenCustomer(p.cardNumber)}
                      aria-label={`Open customer details for ${p.displayCardNumber}`}
                    >
                      <span className="block truncate">{p.displayCardNumber}</span>
                    </button>
                  </TableCell>
                  <TableCell className="max-w-64" dir="auto">
                    <span className="block truncate">{p.shopName}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Badge variant={p.shopFrequency > 1 ? "secondary" : "outline"}>{nf.format(p.shopFrequency)}</Badge>
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${p.totalCardFrequency > 1 ? "font-semibold" : ""}`}>
                    {nf.format(p.totalCardFrequency)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{nf.format(p.numberOfShops)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{props.totalFiltered === 0 ? "0" : `${(props.page - 1) * props.pageSize + 1}–${Math.min(props.page * props.pageSize, props.totalFiltered)}`} of {nf.format(props.totalFiltered)}</span>
          <span>·</span>
          <span>Page {props.page} of {props.pageCount}</span>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(props.pageSize)} onValueChange={(v) => props.onPageSizeChange(Number(v))}>
            <SelectTrigger size="sm" aria-label="Page size" className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {PAGE_SIZES.map((n) => <SelectItem key={n} value={String(n)}>{n} / page</SelectItem>)}
              </SelectGroup>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" aria-label="First page" disabled={props.page <= 1} onClick={() => props.onPageChange(1)}><ChevronsLeftIcon /></Button>
            <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={props.page <= 1} onClick={() => props.onPageChange(props.page - 1)}><ChevronLeftIcon /></Button>
            <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={props.page >= props.pageCount} onClick={() => props.onPageChange(props.page + 1)}><ChevronRightIcon /></Button>
            <Button variant="outline" size="icon-sm" aria-label="Last page" disabled={props.page >= props.pageCount} onClick={() => props.onPageChange(props.pageCount)}><ChevronsRightIcon /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}
