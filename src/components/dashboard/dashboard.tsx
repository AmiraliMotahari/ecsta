"use client";

import { useMemo, useState } from "react";
import { RotateCcwIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerDetailDialog } from "@/components/customer-details/customer-detail-dialog";
import { ExportButtons } from "@/components/export/export-buttons";
import { FilterBar } from "@/components/filters/filter-bar";
import { ProcessingStatus } from "@/components/dashboard/processing-status";
import { ResultsTable } from "@/components/results/results-table";
import { ShopCrossShopping } from "@/components/shop-analysis/shop-cross-shopping";
import { StatCards } from "@/components/statistics/stat-cards";
import { MappingDialog } from "@/components/upload/mapping-dialog";
import { UploadZone } from "@/components/upload/upload-zone";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useAnalysisFilters } from "@/hooks/use-analysis-filters";
import { useExcelAnalysis } from "@/hooks/use-excel-analysis";
import { useExport } from "@/hooks/use-export";
import { useTheme } from "@/hooks/use-theme";
import { activeFiltersSnapshot } from "@/lib/excel/filtering";
import { buildCustomerIndex } from "@/lib/excel/customers";
import { exportFileName } from "@/lib/excel/export";
import type { CustomerDetail } from "@/lib/excel/types";

export function Dashboard() {
  const analysis = useExcelAnalysis();
  const { state } = analysis;
  const { exportState, runExport } = useExport();
  const { theme, toggleTheme } = useTheme();
  const [detailCard, setDetailCard] = useState<string | null>(null);

  const result = state.result;
  const pairs = useMemo(() => result?.pairs ?? [], [result]);
  const filters = useAnalysisFilters(pairs);

  const customerIndex = useMemo(() => buildCustomerIndex(pairs), [pairs]);
  const shopNameByKey = useMemo(() => new Map((result?.shops ?? []).map((s) => [s.key, s.name])), [result]);
  const detail: CustomerDetail | null = detailCard ? (customerIndex.get(detailCard) ?? null) : null;

  const processing = state.status === "processing";
  const hasResults = state.status === "ready" && result !== null;

  function exportResults(exportType: "filtered" | "all") {
    if (!result) return;
    const chosen = exportType === "filtered" ? filters.sorted : result.pairs;
    runExport({
      pairs: chosen,
      stats: result.stats,
      exportType,
      ...(exportType === "filtered"
        ? { activeFilters: activeFiltersSnapshot(filters.filters, shopNameByKey) }
        : {}),
      sourceFileName: result.fileName,
      sourceSheetName: result.sheetName,
      fileName: exportFileName(exportType),
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Customer–Shop Transaction Analyzer</h1>
          <p className="text-sm text-muted-foreground">
            Analyze an Excel transaction report: customer card ↔ shop frequencies. Everything runs locally in your browser — nothing is uploaded or stored.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="outline" disabled={!hasResults && !processing}><RotateCcwIcon data-icon="inline-start" />Reset</Button>} />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset analysis?</AlertDialogTitle>
                <AlertDialogDescription>
                  This clears the imported workbook and all derived customer data from memory and cancels any running work. You can upload another workbook afterwards.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => { analysis.reset(); setDetailCard(null); }}>Reset</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Import workbook</CardTitle>
        </CardHeader>
        <CardContent>
          <UploadZone
            onFile={(f) => void analysis.startFile(f)}
            disabled={processing}
            fileName={state.fileName}
            fileSizeBytes={state.fileSizeBytes}
            processing={processing}
          />
        </CardContent>
      </Card>

      {processing && <ProcessingStatus progress={state.progress} onCancel={analysis.cancel} />}

      {state.status === "failed" && state.error && (
        <Alert variant="destructive">
          <AlertTitle>Processing failed{state.errorCode ? ` (${state.errorCode})` : ""}</AlertTitle>
          <AlertDescription>
            {state.error} No transaction data was uploaded; you can fix the file and try again.
          </AlertDescription>
        </Alert>
      )}

      <MappingDialog
        open={state.status === "needs-mapping"}
        detection={state.detection}
        sheetNames={state.sheetNames}
        errorMessage={state.error}
        onConfirm={analysis.confirmMapping}
        onSelectSheet={analysis.selectSheet}
      />

      {hasResults && result && (
        <>
          <section aria-label="Dataset statistics">
            <StatCards stats={result.stats} />
            <p className="mt-2 text-xs text-muted-foreground">
              Worksheet <span dir="auto">{result.sheetName}</span> · source <span dir="auto">{result.fileName}</span> · header row {result.headerRow + 1} ·
              rows with valid card {result.stats.rowsWithValidCard.toLocaleString()} · missing shop {result.stats.rowsWithMissingShop.toLocaleString()} ·
              unique pairs {result.stats.uniquePairs.toLocaleString()}
            </p>
          </section>

          <Card>
            <CardContent className="pt-4">
              <FilterBar
                shops={result.shops}
                shopKeys={filters.shopKeys}
                cardQuery={filters.cardQuery}
                onToggleShop={filters.toggleShop}
                onClearShops={() => filters.setShopKeys([])}
                onCardQueryChange={filters.setCardQuery}
                minTransactions={filters.minTransactions}
                onMinTransactionsChange={filters.setMinTransactions}
                onClearAll={filters.clearAllFilters}
                matchingCombinations={filters.info.matchingCombinations}
                matchingUniqueCustomers={filters.info.matchingUniqueCustomers}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">Customer–Shop Results</CardTitle>
              <ExportButtons
                onExportFiltered={() => exportResults("filtered")}
                onExportAll={() => exportResults("all")}
                disabled={!hasResults}
                exportState={exportState}
                filteredCount={filters.totalFiltered}
                totalCount={pairs.length}
              />
            </CardHeader>
            <CardContent>
              <ResultsTable
                items={filters.pageItems}
                sort={filters.sort}
                onToggleSort={filters.toggleSort}
                onOpenCustomer={(card) => setDetailCard(card)}
                page={filters.page}
                pageCount={filters.pageCount}
                pageSize={filters.pageSize}
                totalFiltered={filters.totalFiltered}
                onPageChange={filters.setPage}
                onPageSizeChange={filters.setPageSize}
              />
            </CardContent>
          </Card>

          <ShopCrossShopping
            pairs={pairs}
            shops={result.shops}
            customerIndex={customerIndex}
            onOpenCustomer={(card) => setDetailCard(card)}
            sourceFileName={result.fileName}
            sourceSheetName={result.sheetName}
          />

          <CustomerDetailDialog
            detail={detail}
            open={detailCard !== null}
            onOpenChange={(o) => { if (!o) setDetailCard(null); }}
            filteredShopKeys={new Set(filters.shopKeys)}
          />
        </>
      )}
    </div>
  );
}
