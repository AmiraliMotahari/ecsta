"use client";

import { useMemo, useState } from "react";
import { ChevronsUpDownIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useExport } from "@/hooks/use-export";
import { shopAnalysisExportFileName } from "@/lib/excel/shop-analysis-export";
import { SortableHead } from "@/components/results/sortable-head";
import { sortStableNumeric, toggleSortState, type ColumnSort } from "@/lib/excel/sorting";
import {
  analyzeShop,
  buildShopCustomerIndex,
  DEFAULT_CUSTOMER_RANKING_METRIC,
  DEFAULT_SHOP_CUSTOMER_LIMIT,
  SHOP_CUSTOMER_LIMITS,
  type CustomerRankingMetric,
  type ShopCustomerLimit,
} from "@/lib/excel/shop-analysis";
import type { CustomerDetail, CustomerShopRecord, ShopInfo } from "@/lib/excel/types";

const nf = new Intl.NumberFormat("en-US");
const pct = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

const METRIC_ITEMS = [
  { label: "Frequency at selected shop", value: "shopFrequency" },
  { label: "Total transactions (all shops)", value: "totalCardFrequency" },
];

const LIMIT_ITEMS = [
  ...SHOP_CUSTOMER_LIMITS.map((n) => ({ label: String(n), value: String(n) })),
  { label: "All", value: "all" },
];

/**
 * Shop cross-shopping: pick ONE shop, rank its most frequent customers,
 * show what OTHER shops those customers buy from (aggregated + per-customer).
 * Full dataset, read-only, independent of active filters.
 */
export function ShopCrossShopping(props: {
  pairs: readonly CustomerShopRecord[];
  shops: ShopInfo[];
  customerIndex: ReadonlyMap<string, CustomerDetail>;
  onOpenCustomer: (cardNumber: string) => void;
  sourceFileName?: string;
  sourceSheetName?: string;
}) {
  const [shopKey, setShopKey] = useState("");
  const [metric, setMetric] = useState<CustomerRankingMetric>(DEFAULT_CUSTOMER_RANKING_METRIC);
  const [limit, setLimit] = useState<string>(String(DEFAULT_SHOP_CUSTOMER_LIMIT));
  const [shopOpen, setShopOpen] = useState(false);
  const [sortA, setSortA] = useState<ColumnSort | null>(null);
  const [sortB, setSortB] = useState<ColumnSort | null>(null);
  const { exportState, runShopAnalysisExport } = useExport();

  const shopIndex = useMemo(() => buildShopCustomerIndex(props.pairs), [props.pairs]);
  // selection is honored only while the shop still exists in current data
  const selectedShop = (shopKey ? props.shops.find((s) => s.key === shopKey) : undefined) ?? null;

  const limitValue: ShopCustomerLimit = limit === "all" ? "all" : Number(limit);

  const analysis = useMemo(() => {
    if (!selectedShop) return null;
    return analyzeShop({
      shopKey: selectedShop.key,
      shopName: selectedShop.name,
      totalShopTransactions: selectedShop.transactionCount,
      shopPairs: shopIndex.get(selectedShop.key) ?? [],
      customerIndex: props.customerIndex,
      metric,
      limit: limitValue,
    });
  }, [selectedShop, shopIndex, props.customerIndex, metric, limitValue]);

  const sortedCustomers = useMemo(() => {
    const list = analysis?.customers ?? [];
    return sortA ? sortStableNumeric(list, sortA.key, sortA.direction) : list;
  }, [analysis, sortA]);

  const sortedOtherShops = useMemo(() => {
    const list = analysis?.otherShops ?? [];
    return sortB ? sortStableNumeric(list, sortB.key, sortB.direction) : list;
  }, [analysis, sortB]);

  const canExport = analysis !== null && analysis.analyzedCustomerCount > 0 && !exportState.exporting;

  function exportCrossShopping() {
    if (!analysis || analysis.analyzedCustomerCount === 0) return;
    runShopAnalysisExport({
      shopKey: analysis.shopKey,
      shopName: analysis.shopName,
      totalShopTransactions: analysis.totalShopTransactions,
      uniqueCustomers: analysis.uniqueCustomers,
      analyzedCustomerCount: analysis.analyzedCustomerCount,
      customersWithNoOtherShops: analysis.customersWithNoOtherShops,
      metric,
      limit: limitValue,
      customers: sortedCustomers,
      otherShops: sortedOtherShops,
      ...(props.sourceFileName ? { sourceFileName: props.sourceFileName } : {}),
      ...(props.sourceSheetName ? { sourceSheetName: props.sourceSheetName } : {}),
      fileName: shopAnalysisExportFileName(),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Shop cross-shopping</CardTitle>
        <CardDescription>
          Pick one shop, find its most frequent customers, and see which other shops they also buy from. Full dataset, unaffected by active filters.
        </CardDescription>
        <CardAction>
          <Button variant="outline" onClick={exportCrossShopping} disabled={!canExport}>
            {exportState.exporting ? "Exporting…" : "Export cross-shopping"}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <span className="text-sm font-medium" id="xshop-label">Shop</span>
            <Popover open={shopOpen} onOpenChange={setShopOpen}>
              <PopoverTrigger render={<Button variant="outline" className="w-full justify-between" aria-labelledby="xshop-label" />}>
                <span className="truncate" dir="auto">{selectedShop ? selectedShop.name : "Select a shop…"}</span>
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
                          data-checked={s.key === selectedShop?.key}
                          onSelect={() => { setShopKey(s.key); setShopOpen(false); setSortA(null); setSortB(null); }}
                        >
                          <span className="truncate" dir="auto">{s.name}</span>
                          <span className="ml-auto text-xs text-muted-foreground tabular-nums">{nf.format(s.transactionCount)}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex w-full flex-col gap-1.5 sm:w-56 sm:flex-none">
            <span className="text-sm font-medium" id="xshop-metric-label">Rank customers by</span>
            <Select value={metric} onValueChange={(v) => { setMetric(v === "totalCardFrequency" ? "totalCardFrequency" : "shopFrequency"); setSortA(null); setSortB(null); }} items={METRIC_ITEMS}>
              <SelectTrigger aria-labelledby="xshop-metric-label" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {METRIC_ITEMS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="flex w-full flex-col gap-1.5 sm:w-32 sm:flex-none">
            <span className="text-sm font-medium" id="xshop-limit-label">Top customers</span>
            <Select value={limit} onValueChange={(v) => { setLimit(v ?? String(DEFAULT_SHOP_CUSTOMER_LIMIT)); setSortA(null); setSortB(null); }} items={LIMIT_ITEMS}>
              <SelectTrigger aria-labelledby="xshop-limit-label" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {LIMIT_ITEMS.map((l) => (
                    <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {!selectedShop ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No shop selected</EmptyTitle>
              <EmptyDescription>Select a shop above to see its most frequent customers and where else they buy.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : analysis && analysis.analyzedCustomerCount === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No customers with valid card identifiers</EmptyTitle>
              <EmptyDescription>
                <span dir="auto">{analysis.shopName}</span> has no transactions with a valid card identifier, so no customers can be analyzed.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : analysis ? (
          <>
            <p className="text-sm text-muted-foreground" role="status">
              <strong className="text-foreground" dir="auto">{analysis.shopName}</strong>
              {" · "}{nf.format(analysis.totalShopTransactions)} total transactions at shop
              {" · "}{nf.format(analysis.uniqueCustomers)} customers with valid card
              {" · "}analyzing top {nf.format(analysis.analyzedCustomerCount)}
              {" · "}{nf.format(analysis.customersWithNoOtherShops)} only buy here
            </p>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section aria-labelledby="xshop-customers-heading" className="flex flex-col gap-2">
                <h3 id="xshop-customers-heading" className="text-sm font-medium">
                  Top customers at <span dir="auto">{analysis.shopName}</span>
                </h3>
                <div className="max-h-80 overflow-y-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Card Number</TableHead>
                        <SortableHead label="Freq at shop" sortKey="shopFrequency" sort={sortA} onToggle={(k) => setSortA((cur) => toggleSortState(cur, k))} numeric />
                        <SortableHead label="Total" sortKey="totalCardFrequency" sort={sortA} onToggle={(k) => setSortA((cur) => toggleSortState(cur, k))} numeric />
                        <SortableHead label="# shops" sortKey="numberOfShops" sort={sortA} onToggle={(k) => setSortA((cur) => toggleSortState(cur, k))} numeric />
                        <SortableHead label="Other shops" sortKey="otherShopCount" sort={sortA} onToggle={(k) => setSortA((cur) => toggleSortState(cur, k))} numeric />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedCustomers.map((c) => (
                        <TableRow key={c.cardNumber}>
                          <TableCell className="max-w-56">
                            <button
                              type="button"
                              className="font-mono text-sm underline-offset-2 hover:underline"
                              dir="auto"
                              onClick={() => props.onOpenCustomer(c.cardNumber)}
                              aria-label={`Open customer details for ${c.displayCardNumber}`}
                            >
                              <span className="block truncate">{c.displayCardNumber}</span>
                            </button>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{nf.format(c.shopFrequency)}</TableCell>
                          <TableCell className="text-right tabular-nums">{nf.format(c.totalCardFrequency)}</TableCell>
                          <TableCell className="text-right tabular-nums">{nf.format(c.numberOfShops)}</TableCell>
                          <TableCell className="text-right">
                            {c.otherShopCount === 0
                              ? <Badge variant="outline">no other shops</Badge>
                              : <span className="tabular-nums">{nf.format(c.otherShopCount)}</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <section aria-labelledby="xshop-others-heading" className="flex flex-col gap-2">
                <h3 id="xshop-others-heading" className="text-sm font-medium">Other shops these customers also buy from</h3>
                {analysis.otherShops.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No other shops</EmptyTitle>
                      <EmptyDescription>None of the analyzed customers buys at any other shop.</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="max-h-80 overflow-y-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Other shop</TableHead>
                          <SortableHead label="Customers" sortKey="customerCount" sort={sortB} onToggle={(k) => setSortB((cur) => toggleSortState(cur, k))} numeric />
                          <SortableHead label="Transactions" sortKey="totalShopFrequency" sort={sortB} onToggle={(k) => setSortB((cur) => toggleSortState(cur, k))} numeric />
                          <SortableHead label="Share" sortKey="shareOfAnalyzedCustomers" sort={sortB} onToggle={(k) => setSortB((cur) => toggleSortState(cur, k))} numeric />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedOtherShops.map((s) => (
                          <TableRow key={s.shopKey}>
                            <TableCell className="max-w-64" dir="auto"><span className="block truncate">{s.shopName}</span></TableCell>
                            <TableCell className="text-right tabular-nums">{nf.format(s.customerCount)}</TableCell>
                            <TableCell className="text-right tabular-nums">{nf.format(s.totalShopFrequency)}</TableCell>
                            <TableCell className="text-right tabular-nums">{pct.format(s.shareOfAnalyzedCustomers)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>
            </div>
          </>
        ) : null}
        {(exportState.phase === "completed" || exportState.phase === "failed") && exportState.message && (
          <p className="text-xs text-muted-foreground" role="status">{exportState.message}</p>
        )}
      </CardContent>
    </Card>
  );
}
