<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Bank statement PDFs are parsed in the browser by fixed per-bank parsers in `src/lib/extratos/parsers.ts` (no AI); add a new bank by adding a Parser there and validating totals against a real PDF — keeps output deterministic and never invented.
- Parsers never alter read values; uncertainties go to `duvida` on the line or `avisos` on the statement, and `conferir()` checks running balance against printed balances.
- Banco do Brasil histories use the detected history column and ordered cell fragments, continuing across page headers but stopping at unmatched monetary rows and table endings; keep real extracted-line fixtures to prevent cross-transaction associations.
- Access is per collaborator: RLS on empresas/extratos/lancamentos scopes to `created_by` on empresas (extratos/lancamentos check ownership via their parent empresa) — each signed-in user only sees companies they created.
- Excel export is generated client-side with SheetJS (`src/lib/extratos/excel.ts`).
- Reconciliation and accounting TXT rules are browser-safe pure functions in `src/lib/extratos/conciliacao.ts`, with concrete rule tests in `src/test/conciliacao.test.ts` — deterministic matching never consumes duplicate candidates automatically.
- Company accounting catalogs use owner-scoped RLS through their parent company; reconciliation snapshots are stored on the statement — permissions stay aligned with existing collaborator isolation.
- Accounting exports use Windows-1252 bytes and CRLF, rejecting unsupported text instead of silently changing it — matches the provided legacy import sample without inventing data.
- Bradesco OCR uses sparse text segmentation; include the full printed total-row height when reading balances, and retain extracted word fixtures for regression tests — prevents row cropping from discarding printed totals.
- Bank OFX files are only used to cross-check the PDF (date + value + direction, `src/lib/extratos/ofx.ts`); missing lines are inserted only when the user clicks, flagged with `duvida` — PDF stays the source of record.
- Client financial spreadsheets (payments/receipts) go straight to the accounting TXT via `src/lib/extratos/planilha.ts` (tests in `src/test/planilha.test.ts`): wrapped report rows are merged, names compare ignoring spaces/accents, column layout is saved per company — lets each client keep its own spreadsheet format.
