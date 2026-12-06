"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CustomerDetail } from "@/lib/excel/types";

const nf = new Intl.NumberFormat("en-US");

/** Full-dataset customer detail; never hides shops due to active filters. */
export function CustomerDetailDialog(props: {
  detail: CustomerDetail | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filteredShopKeys?: Set<string>;
}) {
  const d = props.detail;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Customer</DialogTitle>
          <DialogDescription>
            All shops from the full dataset, irrespective of active filters.
          </DialogDescription>
        </DialogHeader>
        {d && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <div className="text-xs text-muted-foreground">Card identifier</div>
              <div className="font-mono text-sm break-all" dir="auto">{d.displayCardNumber}</div>
            </div>
            <div className="flex gap-6 text-sm">
              <div><div className="text-xs text-muted-foreground">Total transactions</div><div className="font-semibold tabular-nums">{nf.format(d.totalCardFrequency)}</div></div>
              <div><div className="text-xs text-muted-foreground">Unique shops</div><div className="font-semibold tabular-nums">{nf.format(d.numberOfShops)}</div></div>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Shop</TableHead>
                    <TableHead className="text-right">Frequency</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.shops.map((s) => (
                    <TableRow key={s.shopKey} className={props.filteredShopKeys && !props.filteredShopKeys.has(s.shopKey) ? "opacity-60" : ""}>
                      <TableCell dir="auto">{s.shopName}</TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(s.shopFrequency)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
