import { Request, Response } from "@elements/app";
import load from "@elements/accounting-ledger/pages/rules";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  // The page has the name its link in the menu has.
  return new html({
    shell: shellFor(req),
    data: { ...load(req, res), title: "Import Rules" },
  });
}
