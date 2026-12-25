import config from "#config";
import { db, test, equal, throws } from "@elements/app";
import * as auth from "@elements/auth";
import { canSignUp, signUp } from "@elements/auth-password";
import { isPublic } from "#app/shared/routes";
import { testUser } from "#app/shared/work/fixtures";

/*
 * The owner's account, on a database with no user, which is what a deploy
 * starts with: the demo users are rows of a development migration. Each
 * test removes them first, and the test's changes are undone when it ends.
 *
 * Sign-up is closed, so the one account the page creates is the owner's,
 * for the person who sends the owner setup secret.
 */

const SETUP = config.authPassword.ownerSetupSecret;
const OWNER = { email: "owner@example.com", name: "The Owner", password: "a long enough password" };
const STRANGER = { email: "stranger@example.com", name: "A Stranger", password: "another long password" };
const OWNER_ROLES = ["staff", "office", "finance", "owner"].sort();

function users(): number {
  return db.query<{ users: number }>`select count(*)::int as users from auth.users`.firstOrThrow().users;
}

function statusOf(call: () => unknown): number | undefined {
  return (throws(call) as Error & { statusCode?: number }).statusCode;
}

test("sign up", () => {
  test("the page is open to a person who is not signed in", () => {
    equal(isPublic("/signup"), true);
  });

  test("the owner setup secret of the environment's env file is set and is not empty", () => {
    equal(typeof SETUP, "string");
    equal(SETUP.length > 0, true);
  });

  test("with no user, the person who sends the setup secret creates the account that is the owner", () => {
    db.query`delete from auth.users`;

    equal(users(), 0);
    equal(canSignUp(SETUP), true);

    const owner = signUp({ ...OWNER, setup: SETUP });

    equal(users(), 1);
    equal([...auth.findUser(owner.id)!.roles].sort(), OWNER_ROLES);
  });

  test("with no user, a stranger who is first is refused and no account is created", () => {
    db.query`delete from auth.users`;

    equal(canSignUp(), false);
    equal(canSignUp(""), false);
    equal(canSignUp("a guess"), false);

    equal(statusOf(() => signUp(STRANGER)), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: "" })), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: "a guess" })), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: `${SETUP} ` })), 403);
    equal(users(), 0);
  });

  test("the owner with the secret becomes the owner after other users exist, and they keep their roles", () => {
    db.query`delete from auth.users`;

    const client = testUser({ email: "client@example.com", name: "A Client", roles: ["client"] });

    equal(statusOf(() => signUp(STRANGER)), 403);

    const owner = signUp({ ...OWNER, setup: SETUP });

    equal([...auth.findUser(owner.id)!.roles].sort(), OWNER_ROLES);
    equal(auth.findUser(client.id)!.roles, ["client"]);
    equal(users(), 2);
  });

  test("after the owner's account, sign-up is closed and the secret adds nobody", () => {
    db.query`delete from auth.users`;
    signUp({ ...OWNER, setup: SETUP });

    equal(canSignUp(), false);
    equal(canSignUp(SETUP), false);
    equal(statusOf(() => signUp(STRANGER)), 403);
    equal(statusOf(() => signUp({ ...STRANGER, setup: SETUP })), 403);
    equal(users(), 1);
    equal(auth.listUsers().map((user) => user.email), [OWNER.email]);
  });
});
