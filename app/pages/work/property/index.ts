import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/property";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* One property: its address, its access note, its recurring plans and its visits. It is for the office. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
