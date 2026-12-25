import { Request, Response } from "@elements/app";
import load from "@elements/work-jobs/pages/board";
import { requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/* The schedule board: the jobs of a day by crew, or of a week by day. It is for the office. */
export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: load(req, res),
  });
}
