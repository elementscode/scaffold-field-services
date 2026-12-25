import { Request, Response, redirect } from "@elements/app";
import load from "@elements/auth-password/pages/sign-up";
import { shellFor } from "#app/shared/shell";
import html from "./template";

/*
 * The sign-up page of the password package. Sign-up is closed in
 * config.jsoc, so the page takes one account: the owner's, from a person
 * who opens /signup#setup=<OWNER_SETUP_SECRET> while no user holds one of
 * the roles config.jsoc lists as firstUserRoles. That account gets those
 * roles. On every other visit the page says sign-up is closed.
 */
export default function route(req: Request, res: Response) {
  const data = load(req, res);

  // A person who is already signed in goes on to where a sign in ends.
  if (data.signedIn) {
    redirect("/signin/continue");

    return;
  }

  return new html({
    shell: shellFor(req),
    data,
  });
}
