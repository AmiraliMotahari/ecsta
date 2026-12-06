"use client";

import { useMemo, useState } from "react";
import { ChevronsUpDownIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ShopInfo } from "@/lib/excel/types";

/** Searchable multi-select shop filter (OR logic) + partial card search (AND). */
export function FilterBar(props: {
  shops: ShopInfo[];
  shopKeys: string[];
  cardQuery: string;
  onToggleShop: (key: string) => void;
  onClearShops: () => void;
  onCardQueryChange: (q: string) => void;
  minTransactions: number;
  onMinTransactionsChange: (n: number) => void;
  onClearAll: () => void;
  matchingCombinations: number;
  matchingUniqueCustomers: number;
  totalShopsSelectedNote?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => new Set(props.shopKeys), [props.shopKeys]);
  const selectedShops = props.shops.filter((s) => selected.has(s.key));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor="card-search">Card number search</label>
          <div className="relative">
            <Input
              id="card-search"
              value={props.cardQuery}
              onChange={(e) => props.onCardQueryChange(e.target.value)}
              placeholder="Partial card number…"
              dir="auto"
              className="pr-8"
              autoComplete="off"
            />
            {props.cardQuery && (
              <Button
                variant="ghost"
                size="icon-xs"
                className="absolute top-1/2 right-1 -translate-y-1/2"
                aria-label="Clear card search"
                onClick={() => props.onCardQueryChange("")}
              >
                <XIcon />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Partial match on normalized card ID · combines with shop filter</p>
        </div>

        <div className="flex w-full flex-col gap-1.5 sm:w-44 sm:flex-none">
          <label className="text-sm font-medium" htmlFor="min-transactions">Min transactions</label>
          <Input
            id="min-transactions"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            dir="ltr"
            value={props.minTransactions}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              props.onMinTransactionsChange(Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1);
            }}
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">Customer total on full dataset · applied before other filters</p>
        </div>

        <div className="flex flex-1 flex-col gap-1.5">
          <span className="text-sm font-medium" id="shop-filter-label">Shops</span>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger render={<Button variant="outline" className="w-full justify-between" aria-labelledby="shop-filter-label" />}>
              <span className="truncate" dir="auto">
                {props.shopKeys.length === 0
                  ? "All shops"
                  : `${props.shopKeys.length} shop${props.shopKeys.length === 1 ? "" : "s"} selected`}
              </span>
              <ChevronsUpDownIcon className="opacity-50" />
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0" align="start">
              <Command>
                <CommandInput placeholder="Search shops…" />
                <CommandList>
                  <CommandEmpty>No shops found.</CommandEmpty>
                  <CommandGroup>
                    {props.shops.map((s) => (
                      <CommandItem
                        key={s.key}
                        value={s.key}
                        keywords={[s.name]}
                        data-checked={selected.has(s.key)}
                        onSelect={() => props.onToggleShop(s.key)}
                      >
                        <span className="truncate" dir="auto">{s.name}</span>
                        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{s.transactionCount}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
              {props.shopKeys.length > 0 && (
                <div className="border-t p-1">
                  <Button variant="ghost" size="sm" className="w-full" onClick={props.onClearShops}>Clear shop selection</Button>
                </div>
              )}
            </PopoverContent>
          </Popover>
          {selectedShops.length > 0 && (
            <p className="text-xs text-muted-foreground truncate" dir="auto">
              {selectedShops.map((s) => s.name).join(" · ")}
            </p>
          )}
        </div>

        <Button variant="outline" onClick={props.onClearAll} disabled={props.shopKeys.length === 0 && props.cardQuery === "" && props.minTransactions <= 1}>
          Clear all filters
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground" role="status">
        <span><strong className="text-foreground tabular-nums">{props.matchingCombinations}</strong> matching customer-shop combinations</span>
        <span><strong className="text-foreground tabular-nums">{props.matchingUniqueCustomers}</strong> matching unique customers</span>
        <span><strong className="text-foreground tabular-nums">{props.shopKeys.length}</strong> active shop filters</span>
        <span>card search: {props.cardQuery.trim() ? <strong className="text-foreground" dir="auto">{props.cardQuery}</strong> : "inactive"}</span>
        <span className="text-xs">Global totals stay unchanged under filtering.</span>
      </div>
    </div>
  );
}
