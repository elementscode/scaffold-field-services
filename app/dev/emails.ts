import { Request } from "@elements/app";
import * as email from "@elements/email";
import InvoiceEmail from "#app/emails/invoice";
import ResetEmail from "#app/emails/reset";
import { requireOffice } from "#app/shared/guard";

/*
 * A preview of each email the app sends, with sample values, so an email
 * is looked at in a browser before any is sent. index.ts routes them at
 * /dev/emails/<name> on a local machine only, and each asks for the office
 * role.
 */

export function invoice(req: Request) {
  requireOffice();

  return new InvoiceEmail({
    layout: email.layoutData(),
    data: {
      to: "accounts@example.com",
      name: "Ada Example",
      subject: "Invoice INV-0042 from Field Services",
      summary: "Invoice INV-0042 from Field Services is for $425.00, due Jan 22, 2027.",
      token: "sample",
      invoiceId: "0195f3a0-0000-7000-8000-000000000001",
      idempotencyKey: "invoice:sample",
    },
    url: "/pay/sample",
  });
}

export function reset(req: Request) {
  requireOffice();

  return new ResetEmail({
    layout: email.layoutData(),
    data: {
      to: "ada@example.com",
      name: "Ada Example",
      subject: "Reset your password",
      token: "sample",
      minutes: 60,
      userId: "0195f3a0-0000-7000-8000-000000000002",
      resetId: "0195f3a0-0000-7000-8000-000000000003",
    },
    url: "/password/reset/sample",
  });
}
