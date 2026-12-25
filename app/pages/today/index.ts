import { Request, Response } from "@elements/app";
import { isFinance, requireOffice } from "#app/shared/guard";
import { shellFor } from "#app/shared/shell";
import { today } from "#app/shared/work/invoicing";
import html from "./template";
import { todayData } from "./today";

export default function route(req: Request, res: Response) {
  requireOffice();

  return new html({
    shell: shellFor(req),
    data: todayData(today(), isFinance()),
  });
}
