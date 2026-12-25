import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/crews";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* The crews and their members. The office reads them, and the owner changes them. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
