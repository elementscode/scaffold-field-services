import { Request, Response } from "@elements/app";
import load from "@elements/work-clients/pages/contacts";
import { shellFor } from "#app/shared/shell";
import { CUSTOMER_WORDS } from "#app/shared/work/clients";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),
    data: load(req, res, { words: CUSTOMER_WORDS }),
  });
}
