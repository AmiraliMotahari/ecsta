"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AnalysisStats } from "@/lib/excel/types";

const nf = new Intl.NumberFormat("en-US");

function StatCard({ title, value, hint }: { title: string; value: number; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tabular-nums">{nf.format(value)}</div>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export function StatCards({ stats }: { stats: AnalysisStats }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <StatCard title="Total transactions" value={stats.totalRows} hint="non-empty rows" />
      <StatCard title="Unique customers" value={stats.uniqueCards} hint="valid card IDs" />
      <StatCard title="Unique shops" value={stats.uniqueShops} />
      <StatCard title="Customers with multiple transactions" value={stats.customersWithMultipleTransactions} />
      <StatCard title="Customers at multiple shops" value={stats.customersAtMultipleShops} />
      <StatCard title="Transactions without usable card" value={stats.rowsWithMissingCard} hint="still counted in totals" />
    </div>
  );
}
