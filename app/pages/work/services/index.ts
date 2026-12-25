import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/services";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* The price list. The office reads it, finance sees its prices, and the owner changes it. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
