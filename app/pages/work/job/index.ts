import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/job";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import { invoiceOfJobLine } from "#app/shared/work/invoicing";
import html from "./template";

/* One job: its facts, its schedule, its notes and its invoice. It is for the office. The package's page asks for the
   invoice of an invoiced job only for a person with the finance role. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res, {
      invoiceOfLine: (invoiceLineId) => invoiceOfJobLine(req.params.id, invoiceLineId),
    }),
  });
}
