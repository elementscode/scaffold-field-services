import { Request, Response } from "@elements/app";
import load from "@elements/accounting-ledger/pages/books-check";
import { shellFor } from "#app/shared/shell";
import html from "./template";

export default function route(req: Request, res: Response) {
  return new html({
    shell: shellFor(req),
    data: { ...load(req, res), title: "Books Check" },
  });
}
