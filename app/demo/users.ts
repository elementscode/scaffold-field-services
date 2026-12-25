import * as auth from "@elements/auth";
import * as authPassword from "@elements/auth-password";

/*
 * The demo users. The sign-in page lists them on a card, and one click
 * signs in as one. Their rows come from the development migration in
 * app/migrations whose name ends demo-company.migration.sql, which
 * app/demo/generate.ts writes from this list. To change the demo users,
 * edit the list and regenerate the migration: the top of
 * app/demo/generate.ts says how.
 *
 * Roles are sets a user must hold in full. Everyone who works at the
 * company holds "staff", and a crew member holds it alone. Today, the
 * customers and the contacts also need "office", the invoices and books
 * pages need "finance", and the users and email pages need "owner". The
 * last demo user holds only "client": she signs in to the portal, and the
 * demo migration links her to one of the company's customers.
 */

/** One demo user and what the card says about them. */
export interface DemoUser {
  name: string;
  email: string;
  roles: string[];

  /** The word on the card's badge, such as "Owner". */
  label: string;
}

/** The email of the demo user who is a customer. */
export const DEMO_CLIENT_EMAIL = "helen@brooks.test";

/** Every demo user signs in with this password. */
export const DEMO_PASSWORD = "demo-password";

export const DEMO_USERS: DemoUser[] = [
  {
    name: "Marisol Vega",
    email: "marisol@fieldservice.test",
    roles: ["staff", "office", "finance", "owner"],
    label: "Owner",
  },
  {
    name: "Tobias Reed",
    email: "tobias@fieldservice.test",
    roles: ["staff", "office"],
    label: "Office",
  },
  {
    name: "Priyanka Shah",
    email: "priyanka@fieldservice.test",
    roles: ["staff", "office", "finance"],
    label: "Finance",
  },
  {
    name: "Andre Mills",
    email: "andre@fieldservice.test",
    roles: ["staff"],
    label: "Crew",
  },
  {
    name: "Kenji Sato",
    email: "kenji@fieldservice.test",
    roles: ["staff"],
    label: "Crew",
  },
  {
    name: "Helen Brooks",
    email: DEMO_CLIENT_EMAIL,
    roles: ["client"],
    label: "Customer",
  },
];

/** What the sign-in page draws of the demo: the users of its card and their password. */
export interface DemoCard {
  users: DemoUser[];

  /** "" when the card is not drawn. */
  password: string;
}

/**
 * The demo card of the sign-in page. It has the demo users and their
 * password only when the app runs as a demo (`demo.enabled` of config.jsoc)
 * on a machine that is not a deploy machine (`isDeployMachine()`). Anywhere
 * else it has no user and no password, so the page a deployed app sends
 * holds no demo name, email or password.
 */
export function demoCard(enabled: boolean, deployMachine: boolean): DemoCard {
  if (!enabled || deployMachine) {
    return { users: [], password: "" };
  }

  return { users: DEMO_USERS, password: DEMO_PASSWORD };
}

/**
 * Creates each demo user that does not exist yet, with the demo password.
 * app/demo/generate.ts calls it before it saves the rows as a migration.
 *
 * @server
 */
export function ensureDemoUsers(): void {
  for (const demo of DEMO_USERS) {
    if (!auth.findUserByEmail(demo.email)) {
      const user = auth.createUser({ email: demo.email, name: demo.name, roles: demo.roles });

      authPassword.setPassword(user.id, DEMO_PASSWORD);
    }
  }
}
