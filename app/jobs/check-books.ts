import { Job } from "@elements/app";
import * as ledger from "@elements/accounting-ledger";

/**
 * Checks the books once a day. The ledger's verify() tests every rule of
 * the books against the stored rows and writes nothing. A check that fails
 * is written to the job log with the rows that break it, and the Books
 * Check page shows the same report to a person with the finance role.
 */
export class CheckBooksJob extends Job {
  run() {
    const report = ledger.verify();

    for (const check of report.checks) {
      if (!check.ok) {
        console.error(`books check failed: ${check.id} (${check.title}), ${check.failures} rows: ${check.ids.join(", ")}`);
      }
    }
  }
}
