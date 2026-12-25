import { Request, Response } from "@elements/app";
import config from "#config";
import type { Business } from "@elements/accounting-invoices/models";
import { currentViewer } from "#app/shared/viewer";
import { today } from "#app/shared/work/invoicing";
import { portalInvoice } from "#app/shared/work/portal";
import html from "./template";

/* One invoice of the signed-in customer. Another customer's invoice is a 404. */
export default function route(req: Request, res: Response) {
  const day = today();

  return new html({
    viewer: currentViewer(),
    invoice: portalInvoice(String(req.params.id ?? ""), day),
    business: config.accountingInvoices.business as Business,
    numberPrefix: config.accountingInvoices.numberPrefix,
    currency: config.accountingInvoices.currency,
    today: day,
  });
}
