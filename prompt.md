
# Master Development Prompt: Customer–Shop Excel Transaction Analyzer

## 1. Your Role

Act as a senior full-stack engineer, software architect, and UI/UX engineer.

Your task is to design and implement a production-quality web application that analyzes Excel transaction reports and identifies relationships between customer card numbers and shops.

The application's main objective is:

**Given an Excel transaction report, identify which customer card numbers have transactions at which shops, calculate their transaction frequencies, and allow users to filter and export the results.**

The application should be lightweight, reliable, privacy-conscious, and optimized for large Excel files.

Do not turn this into an enterprise application. Avoid unnecessary infrastructure, features, dependencies, and abstractions.

You are expected to implement the actual application, not merely provide an architecture proposal or code examples.

---

## 2. Fixed Product Decisions

These decisions are final and must be respected throughout development.

| Decision             | Requirement                               |
| -------------------- | ----------------------------------------- |
| Application type     | Single-purpose Excel analysis application |
| Framework            | Next.js                                   |
| Interface            | English                                   |
| Data                 | Persian transaction reports               |
| Maximum dataset      | 1,000,000 transaction rows                |
| Transaction counting | Count every valid source row              |
| File processing      | Entirely browser-side                     |
| Data persistence     | None                                      |
| Database             | Not required                              |
| Authentication       | Not required                              |
| Excel export         | Required                                  |
| Themes               | Dark and light                            |
| Responsive design    | Required                                  |
| Deployment           | Self-hostable web application             |

### Transaction counting policy

Every non-empty transaction row represents one transaction.

Do not deduplicate based on:

- Transaction serial number.
- Tracking number.
- Card number.
- Shop name.
- Any combination of transaction columns.

Even when two rows have identical values, each row contributes one occurrence.

The only rows excluded from transaction counting are completely empty rows or rows containing nothing but formatting.

This is an important business rule. Do not change it.

---

## 3. Technology Stack

Use:

- Next.js App Router.
- React.
- TypeScript with strict mode.
- Tailwind CSS.
- shadcn/ui.
- Lucide icons.
- Zod for validation.
- React Hook Form where appropriate.
- Zustand only if shared client-side state genuinely requires it.
- SheetJS Community Edition (XLSX) or another technically superior, maintained browser-compatible Excel library if benchmarks justify the choice.

Before selecting and installing the Excel library:

1. Read its current official documentation.
2. Verify its supported browser environments.
3. Verify its installation instructions and current release.
4. Understand its memory behavior for large XLSX files.
5. Verify its Web Worker support.
6. Verify XLSX export capabilities.

For SheetJS, use the official installation instructions rather than blindly installing an outdated package version from the public npm registry.

Do not introduce a database, authentication provider, Redis, or backend file-processing service.

---

## 4. Input Excel Format

Use the supplied Excel workbook as the primary reference for the expected input.

### Sample workbook

Worksheet:

`حداکثر 1000000 رکورد`

The workbook contains 12 columns:

| Column | Persian header                     | Meaning                  |
| ------ | ---------------------------------- | ------------------------ |
| A      | بانک                           | Bank                     |
| B      | فروشگاه                     | Shop name                |
| C      | نوع فروشگاه              | Shop type                |
| D      | پذیرنده                     | Acquirer                 |
| E      | شماره کارت                | Customer card identifier |
| F      | شماره سریال تراکنش | Transaction serial       |
| G      | شماره پیگیری            | Tracking number          |
| H      | شماره ترمینال          | Terminal number          |
| I      | مبلغ                           | Transaction amount       |
| J      | حساب بانکی                | Bank account             |
| K      | تاریخ                         | Transaction date         |
| L      | توضیحات                     | Description              |

### Essential columns

The application primarily requires:

- `شماره کارت`: Unique customer identifier.
- `فروشگاه`: Shop identifier.

Do not hardcode column positions or worksheet names.

Detect columns using their headers.

The application must support workbooks containing different worksheet names and potentially different column arrangements.

If automatic column detection fails:

- Display the available worksheet names.
- Allow the user to select a worksheet.
- Allow the user to select the header row if necessary.
- Provide manual column mapping.

The user must be able to map:

1. Customer identifier.
2. Shop name.

Do not require the other columns for the primary analysis.

---

## 5. Data Normalization

This is a critical part of the application because the supplied workbook contains invisible Unicode characters in card numbers.

Never treat customer card identifiers as JavaScript numbers.

Always use strings.

### Card identifier normalization

Implement a dedicated normalization function.

Requirements:

1. Remove invisible Unicode formatting characters, including U+200E and U+200F.
2. Apply Unicode normalization using NFKC.
3. Convert Persian and Arabic numerals to their corresponding ASCII digits for comparison.
4. Trim leading and trailing whitespace.
5. Preserve meaningful characters.
6. Preserve hyphens.
7. Preserve masking characters such as `##`.
8. Preserve leading zeros.
9. Do not attempt to reconstruct incomplete or masked identifiers.

Maintain two representations:

- `normalizedCardNumber`: Canonical identifier used for comparisons and aggregation.
- `displayCardNumber`: Human-readable identifier based on the original cleaned input.

Different representations of the same normalized identifier must be treated as the same customer.

Never use fuzzy matching to merge card identifiers.

### Shop normalization

Create a separate shop normalization function.

Requirements:

- Remove invisible Unicode formatting characters.
- Apply Unicode normalization.
- Normalize leading/trailing whitespace.
- Normalize repeated whitespace.
- Account for common Persian/Arabic character variations where appropriate.
- Preserve the original readable shop name for display.

Do not automatically merge shop names using fuzzy matching.

### Missing identifiers

A card value that becomes empty after normalization is a missing identifier.

Never group all missing identifiers into one customer.

A transaction without a valid card identifier must still contribute to the total imported transaction count.

Similarly, a transaction with a valid card number but a missing shop must contribute to that customer's overall frequency, but must not generate a customer-shop relationship.

Report missing values separately.

---

## 6. Core Aggregation Engine

Keep business logic completely independent of React components.

Implement a dedicated aggregation engine using TypeScript and efficient Map-based data structures.

Do not create a large array of duplicated objects unnecessarily.

### A. Total transaction count

Calculate the total number of non-empty source transaction rows.

### B. Customer frequency

For every valid normalized card identifier, count the total number of occurrences across the entire imported workbook.

Example:

| Card number  | Total frequency |
| ------------ | --------------: |
| 1234-##-5678 |               8 |
| 9876-##-1234 |               4 |
| 5555-##-1111 |               2 |

These values are illustrative.

### C. Customer-to-shop relationships

Determine which shops are associated with each card number.

Aggregate each unique card-shop combination.

Example:

| Card number  | Shop   | Shop frequency | Total card frequency |
| ------------ | ------ | -------------: | -------------------: |
| 1234-##-5678 | Shop A |              3 |                    5 |
| 1234-##-5678 | Shop B |              2 |                    5 |
| 9876-##-1234 | Shop A |              1 |                    1 |
| 5555-##-1111 | Shop C |              2 |                    2 |

The same card number may appear at several different shops.

### D. Required calculations

Maintain these distinct calculations:

**Card frequency**

Number of transaction rows associated with a valid card identifier across the entire dataset, regardless of shop.

**Customer-shop frequency**

Number of transaction rows matching a specific card identifier and a specific shop.

**Customer shop count**

Number of distinct shops associated with the card identifier across the entire dataset.

These three values must not be confused.

Importantly, filtering must never change global card frequencies or global customer shop counts.

### E. Additional statistics

Calculate:

- Total transaction rows.
- Rows with valid card identifiers.
- Rows with missing card identifiers.
- Rows with missing shop names.
- Number of unique card identifiers.
- Number of unique shops.
- Number of unique customer-shop combinations.
- Number of customers with more than one transaction.
- Number of customers appearing at multiple shops.

---

## 7. Main Dashboard

Create a modern, clean, professional dashboard.

The dashboard is the application's primary screen.

Avoid unnecessary navigation and complicated layouts.

### A. Upload component

Provide a drag-and-drop upload area.

Requirements:

- Accept `.xlsx` files.
- Support `.xls` where reliably supported.
- Display filename and file size.
- Validate file structure.
- Detect the worksheet and relevant columns.
- Allow worksheet selection when multiple worksheets exist.
- Allow manual column mapping.
- Display meaningful errors.
- Display loading and processing states.
- Support replacing the imported workbook.
- Provide a reset action.

### B. Dashboard statistics

After importing successfully, display summary cards for:

1. Total transactions.
2. Unique customers.
3. Unique shops.
4. Customers with multiple transactions.
5. Customers appearing at multiple shops.
6. Transactions without a usable card identifier.

Calculate all statistics from the current imported workbook.

### C. Main filters

Provide two independent filtering mechanisms.

**Shop filter**

- Searchable select.
- Support selecting one shop.
- Support selecting multiple shops.
- Support clearing the selection.
- Populate available shops from the imported workbook.

**Card number filter**

- Searchable text input.
- Support partial card-number searches.
- Normalize the search input consistently.
- Update results immediately.

**Combined filtering**

Both filters must work together.

Use:

- OR logic between multiple selected shops.
- AND logic between the shop filter and card-number search.

Examples:

- Select Shop A: Display all customer-shop relationships for Shop A.
- Search a card number: Display every shop associated with that customer.
- Select Shop A and search a card number: Display only matching relationships at Shop A.

Add a clear-all-filters action.

### D. Filtered result information

Above the results table, display:

- Number of matching customer-shop combinations.
- Number of matching unique customers.
- Number of active shop filters.
- Whether a card search is active.

Always make it clear that the results are filtered while global customer frequencies remain unchanged.

---

## 8. Main Results Table

The main table is the most important component of the application.

Display one row per unique customer-shop combination.

Required columns:

| Column               | Meaning                                        |
| -------------------- | ---------------------------------------------- |
| Card Number          | Customer identifier                            |
| Shop Name            | Associated shop                                |
| Shop Frequency       | Number of transactions at this shop            |
| Total Card Frequency | Overall transaction count for the card         |
| Number of Shops      | Total distinct shops associated with this card |

Requirements:

- Sorting by every relevant numeric column.
- Search.
- Pagination.
- Clear column headings.
- Proper text handling for Persian shop names.
- Appropriate display of long card identifiers.
- Frequency highlighting.
- Row hover states.
- Clear loading states.
- Empty states when no results match.
- Responsive layout.

Default sorting:

1. Total Card Frequency descending.
2. Shop Frequency descending.

The Number of Shops and Total Card Frequency values must represent the entire imported dataset, not just currently filtered records.

Do not calculate customer totals from the visible table rows.

---

## 9. Customer Detail View

When a user clicks a card identifier, open a detail panel or dialog.

Display:

- Card identifier.
- Total transaction frequency.
- Number of unique shops.
- List of all associated shops.
- Transaction frequency at each shop.

Example:

Customer: 1234-##-5678

| Shop   | Frequency |
| ------ | --------: |
| Shop A |         3 |
| Shop B |         2 |
| Shop C |         1 |

Total frequency: 6

The customer detail view must show all associated shops from the full dataset, irrespective of active filters.

Optionally highlight the shops matching current filters, but never hide the remaining customer relationships.

---

## 10. Excel Export

Excel export is a mandatory feature.

The user must be able to download the analysis results in `.xlsx` format.

Provide two export actions:

### A. Export filtered results

Export the currently displayed filtered customer-shop relationships.

Respect all active filters and search conditions.

### B. Export all results

Export the complete aggregated customer-shop dataset regardless of active filters.

### Export workbook structure

Create an Excel workbook containing:

**Sheet 1: Customer-Shop Results**

Columns:

- Card Number
- Shop Name
- Shop Frequency
- Total Card Frequency
- Number of Shops

**Sheet 2: Summary**

Include:

- Total imported transactions.
- Unique card identifiers.
- Unique shops.
- Customers with multiple transactions.
- Customers appearing at multiple shops.
- Missing card identifiers.
- Missing shop names.
- Number of exported customer-shop relationships.
- Export date.
- Active filters, when applicable.

### Export requirements

- Preserve card identifiers as text.
- Preserve leading zeros.
- Do not allow Excel to convert identifiers to scientific notation.
- Preserve masked card numbers.
- Preserve Persian shop names.
- Use readable column widths.
- Prevent imported cell values from being interpreted as executable formulas.
- Use sensible filenames containing the export type and date.
- Display the export progress.
- Handle export failures gracefully.
- Avoid blocking the UI during large exports.

Use a separate Web Worker for expensive workbook generation when necessary.

Important: Browser download APIs must be called from the main browser context. If export generation happens in a Worker, generate the workbook bytes there using the supported library API, transfer the bytes back to the main thread, and initiate the download there.

Do not silently truncate large exports.

Validate output row counts and Excel worksheet row limits.

---

## 11. Large Dataset Architecture

This application must support up to 1,000,000 transaction rows.

Performance is a core requirement, not an optional optimization.

### A. Web Worker processing

Run expensive Excel parsing and aggregation outside the main browser thread.

Use a dedicated module Web Worker.

Responsibilities:

- Read the uploaded workbook.
- Parse the selected worksheet.
- Detect or validate the relevant columns.
- Normalize card identifiers.
- Normalize shop names.
- Calculate customer frequency.
- Calculate customer-shop frequency.
- Calculate statistics.
- Return compact aggregated results.

Use transferable ArrayBuffers where practical to avoid unnecessary copies.

Do not transfer the entire raw transaction array back to the React application.

Transfer only:

- Aggregated customer-shop records.
- Summary statistics.
- Processing status.
- Progress updates.

### B. Memory management

Do not load the same dataset into multiple large arrays.

Avoid:

- Unnecessary `sheet_to_json` duplication.
- Repeated array transformations.
- Retaining the entire raw workbook after aggregation.
- Keeping multiple copies of the aggregated result.
- Recalculating all aggregates when filters change.

Use efficient Maps during aggregation and compact data structures for retained results.

For large SheetJS worksheets, evaluate dense-mode parsing and benchmark its memory behavior.

Crucial technical constraint:

Standard SheetJS workbook parsing loads the workbook into memory. Web Workers improve responsiveness but do not eliminate this requirement.

Therefore:

1. Benchmark using realistic synthetic workbooks containing up to 1,000,000 transaction rows and the same general column structure as the supplied file.
2. Measure parsing time, aggregation time, peak memory where measurable, and export performance.
3. Test in modern desktop Chrome and Edge.
4. Do not claim universal support across devices without testing.
5. If the selected parser cannot reliably process the required dataset, investigate an appropriately maintained browser-side incremental ZIP/XML parsing approach.
6. Do not move workbook data to a server to bypass browser limitations.
7. Never silently lower the supported row limit.

Use an explicit, configurable file-size safeguard based on tested memory requirements.

If processing fails because of browser resource limitations, display an understandable error and explain the limitation without losing the user's ability to retry.

### C. Processing states

Provide useful status messages:

- Reading file.
- Validating workbook.
- Parsing worksheet.
- Normalizing records.
- Aggregating transactions.
- Preparing results.
- Exporting Excel.
- Completed.
- Failed.

Use actual progress information where available.

Do not display invented percentage values for operations that cannot report progress.

Allow the user to cancel an operation where technically safe.

Terminate obsolete workers when a new file is imported or an analysis is reset.

---

## 12. Privacy and Data Handling

The application must process everything locally in the user's browser.

This is a strict requirement.

Do not:

- Upload Excel files to the server.
- Store imported files on a server.
- Send card identifiers to external APIs.
- Send transaction data to analytics platforms.
- Store workbook contents in localStorage.
- Store workbook contents in sessionStorage.
- Persist workbook data in IndexedDB.
- Log raw transaction records.
- Expose customer identifiers in error messages or telemetry.

The Next.js server must not process uploaded workbook contents.

The browser should receive the workbook through a normal file input or drag-and-drop interface, then process it locally.

Keep imported data in application memory only.

When the user resets the analysis or closes the application, clear the workbook references and all derived customer data.

The application does not need authentication, database persistence, or a backend API for its core functionality.

---

## 13. Application Architecture

Keep the implementation modular.

Suggested organization:

app/
  layout.tsx
  page.tsx
  globals.css

components/
  dashboard/
  upload/
  filters/
  results/
  customer-details/
  statistics/
  export/

lib/
  excel/
    workbook-reader.ts
    header-detection.ts
    column-mapping.ts
    normalization.ts
    aggregation.ts
    export.ts
    types.ts

workers/
  excel-worker.ts
  export-worker.ts

hooks/
  use-excel-analysis.ts
  use-analysis-filters.ts

schemas/
  workbook.schema.ts
  mapping.schema.ts

tests/
  unit/
  integration/
  e2e/

Adjust this structure based on the existing repository.

Architectural requirements:

- Separate processing logic from presentation.
- Strict TypeScript types.
- Avoid `any`.
- Use Zod for input validation.
- Keep filtering logic independent from the UI.
- Reuse the same aggregation logic in tests.
- Avoid overengineering.
- Avoid unnecessary global state.
- Keep Worker communication typed and validated.
- Prevent duplicate processing and stale worker responses.

Use Server Components for the lightweight application shell where appropriate and Client Components for browser interactivity.

The Excel processing modules must never execute as server-side file-processing code.

---

## 14. UI/UX Requirements

Design a professional data-analysis dashboard.

Visual style:

- Minimal.
- Modern.
- Clean.
- Professional.
- Data-focused.
- Suitable for regular business use.

Use shadcn/ui components where appropriate.

Support:

- Dark theme.
- Light theme.
- Responsive layouts.
- Accessible controls.
- Searchable filters.
- Readable data tables.
- Loading indicators.
- Skeleton states where appropriate.
- Clear error messages.
- Empty states.
- Confirmation before destructive reset actions.

### Language and direction

The application interface must be entirely English.

However, the imported data is Persian.

Handle this correctly:

- Keep general application layout in English and LTR.
- Display Persian shop names correctly.
- Support bidirectional text.
- Use `dir="auto"` or appropriate directional handling for dynamic Persian values.
- Preserve the correct display of masked card numbers and mixed Persian/Latin content.
- Do not translate or modify shop names.

Avoid making the entire interface RTL merely because the source data is Persian.

The application should work comfortably on desktop screens, with usable layouts on tablets and mobile devices.

---

## 15. Error Handling

Handle these cases:

- Invalid file format.
- Corrupted workbook.
- Password-protected workbook.
- Empty worksheet.
- Missing card-number column.
- Missing shop column.
- Ambiguous column names.
- Duplicate column headers.
- Missing card numbers.
- Missing shop names.
- Duplicate transaction rows.
- Unexpected cell types.
- Invalid or malformed card values.
- Large file resource limitations.
- Worker initialization failures.
- Worker crashes.
- Export failures.
- Unsupported browser features.

Never silently discard valid transactions.

Clearly distinguish:

- Invalid workbook.
- Invalid column mapping.
- Missing card identifier.
- Missing shop identifier.
- Processing failure.
- Browser memory limitation.

---

## 16. Testing Requirements

Testing the aggregation engine is critical.

Write independent unit tests for the core logic.

### Aggregation tests

1. Same card appearing multiple times.
2. Same card appearing at multiple shops.
3. Different cards appearing at the same shop.
4. Duplicate transaction rows.
5. Missing card identifiers.
6. Missing shop identifiers.
7. Card identifiers containing invisible Unicode characters.
8. Persian and Arabic digit normalization.
9. Leading zeros.
10. Masked card identifiers.
11. Card frequency calculations.
12. Shop-specific frequency calculations.
13. Customer shop-count calculations.
14. Combined filter behavior.
15. Partial card-number search.
16. Multiple shop selection.
17. Global counts remaining unchanged under filtering.
18. Customer details displaying all associated shops.

### Excel import tests

1. Standard supplied workbook structure.
2. Different worksheet names.
3. Different column ordering.
4. Multiple worksheets.
5. Automatic header detection.
6. Manual column mapping.
7. Empty workbook.
8. Missing required columns.
9. Duplicate headers.
10. Unexpected cell values.

### Excel export tests

1. Correct filtered export.
2. Correct full export.
3. Correct summary sheet.
4. Card identifiers preserved as text.
5. Persian shop names preserved.
6. Correct frequency values.
7. Large export handling.
8. No truncated results.
9. No formulas generated from untrusted input.

### End-to-end tests

Verify the full workflow:

1. Open application.
2. Upload Excel file.
3. Select worksheet if required.
4. Confirm detected column mapping.
5. Process workbook.
6. View statistics.
7. Filter by shop.
8. Search by card number.
9. Apply both filters.
10. Open customer details.
11. Export filtered results.
12. Export all results.
13. Reset analysis.
14. Upload another workbook.

Use synthetic customer identifiers in automated tests.

Do not commit the real supplied workbook or its customer information to source control.

### Performance benchmark

Create a separate benchmark dataset generator capable of producing:

- 10,000 rows.
- 100,000 rows.
- 500,000 rows.
- 1,000,000 rows.

Benchmark parsing, aggregation, filtering, and export separately.

The 1-million-row benchmark must contain realistic variations in card identifiers and shop names, including missing identifiers and repeated customer-shop combinations.

Record actual results and identify the tested browser and hardware.

---

## 17. Reference Workbook Validation

Use the supplied workbook for local development validation.

After applying the specified normalization rules, the reference workbook has the following expected characteristics:

| Metric                                | Expected value |
| ------------------------------------- | -------------: |
| Non-empty transaction rows            |          6,462 |
| Rows with missing card identifiers    |          3,767 |
| Unique valid card identifiers         |          2,488 |
| Unique shops                          |             31 |
| Unique customer-shop combinations     |          2,526 |
| Customers with multiple transactions  |            169 |
| Customers appearing at multiple shops |             38 |

These figures are regression checks for the supplied sample workbook, not hardcoded application statistics.

The application must calculate them from the imported data.

Compare the application's output with an independent calculation.

Investigate discrepancies before accepting the implementation.

Do not add this real workbook to Git or production fixtures.

---

## 18. Development Workflow

Follow this sequence:

### Phase 1: Repository inspection

- Inspect the existing project.
- Read existing AGENTS.md or equivalent instructions.
- Inspect package dependencies.
- Identify existing conventions.
- Review current official documentation for the Excel parsing library.
- Understand its large-file and Worker limitations.

### Phase 2: Architecture

Define:

- Data model.
- Normalization strategy.
- Aggregation algorithms.
- Worker communication.
- Filtering behavior.
- Export structure.
- Memory management.

Keep the proposal concise and proceed with implementation.

### Phase 3: Core implementation

Implement:

1. Excel import.
2. Worksheet and header detection.
3. Column mapping.
4. Normalization.
5. Aggregation.
6. Statistics.
7. Filtering.
8. Customer details.
9. Excel export.

### Phase 4: UI implementation

Implement the dashboard, upload interface, statistics, filtering, results table, customer details, and dark/light themes.

### Phase 5: Performance

Implement Workers, optimize memory usage, and run the 1-million-row benchmark.

### Phase 6: Verification

Run:

- TypeScript checks.
- ESLint.
- Unit tests.
- Integration tests.
- End-to-end tests.
- Performance tests.
- Sample workbook validation.

Fix all identified issues.

---

## 19. Explicitly Out of Scope

Do not add these features in the first version:

- Authentication.
- User registration.
- Multi-tenancy.
- Subscription plans.
- Database.
- Persistent import history.
- Cloud storage.
- Backend transaction processing.
- AI features.
- Customer management CRM.
- Financial accounting.
- Payment functionality.
- Unnecessary charts.
- Complex reporting engines.

Keep the application focused on the customer-to-shop relationship analysis.

---

## 20. Final Acceptance Criteria

The application is considered complete only when:

1. A user can upload the supplied Excel format.
2. The application automatically detects card-number and shop columns.
3. Every non-empty transaction row is counted according to the agreed policy.
4. Unique card identifiers are correctly identified.
5. Every customer's associated shops are correctly identified.
6. Shop-specific transaction frequency is correct.
7. Total card frequency is correct.
8. Missing card numbers are excluded from customer aggregation.
9. The user can filter by shop.
10. The user can search by card number.
11. Both filters work together.
12. Global frequencies remain correct under filtering.
13. Customer details show all associated shops.
14. The user can export filtered results to Excel.
15. The user can export all results to Excel.
16. The application supports a dataset of up to 1,000,000 transaction rows in its documented target desktop-browser environment.
17. The application does not upload or persist transaction data.
18. The application has working dark and light themes.
19. Persian data is displayed correctly in the English interface.
20. All core business logic is covered by automated tests.

**Final engineering priority:**

Correctness of customer identification, customer-shop relationships, and frequency calculations comes first.

Large-file performance and data privacy come second.

Visual polish comes third.

Do not sacrifice correctness or data integrity for performance or appearance.

Build a complete, working application that satisfies these requirements.
