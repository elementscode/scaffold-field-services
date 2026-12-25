import { test, equal, throws, db } from "@elements/app";
import * as auth from "@elements/auth";
import * as workClients from "@elements/work-clients";
import { isMailbox } from "#app/shared/mailbox";
import { signInFinance, testClient } from "#app/shared/work/fixtures";
import { sendEnquiry } from "./enquiry";

interface StoredLead {
  name: string;
  lifecycle: string;
  note: string | null;
  contact: string;
}

function leadOf(email: string): StoredLead | undefined {
  return db.query<StoredLead>`
    select
      c.name,
      c.lifecycle,
      c.note,
      p.name as contact
    from workClients.contacts p
    join workClients.clients c on c.id = p.clientId
    where p.email = ${email}
  `.first();
}

test("the contact form of the home page", () => {
  test("a visitor who is not signed in adds a lead with the company, the person and the note", () => {
    sendEnquiry({
      name: "Priya Raman",
      email: "priya@northquay.test",
      company: "North Quay Housing",
      note: "A four story apartment building at 310 Quay Street.",
    });

    equal(leadOf("priya@northquay.test"), {
      name: "North Quay Housing",
      lifecycle: "lead",
      note: "A four story apartment building at 310 Quay Street.",
      contact: "Priya Raman",
    });
  });

  test("a person who gives no company is the lead", () => {
    sendEnquiry({ name: "Omar Reyes", email: "omar@reyes.test", company: "", note: "A roof deck on a brick building." });

    equal(leadOf("omar@reyes.test")?.name, "Omar Reyes");
  });

  test("a form sent a second time is a second lead, and the first lead is as it was", () => {
    const before = contactCount();

    sendEnquiry({ name: "Omar Reyes", email: "omar@reyes.test", company: "", note: "A roof deck on a brick building." });

    const first = leadRows("omar reyes%");

    sendEnquiry({ name: "Omar Reyes", email: "omar@reyes.test", company: "", note: "A second note." });

    equal(contactCount(), before + 2);

    const after = leadRows("omar reyes%");

    equal(first.map((lead) => lead.name), ["Omar Reyes"]);
    equal(after.slice(0, 1), first);

    equal(after.slice(1).map(withoutTime), [
      { name: "Omar Reyes (omar@reyes.test)", lifecycle: "lead", note: "A second note.", contacts: 1 },
    ]);
  });

  test("an enquiry in a lead's name is a lead of its own and the stored lead is as it was", () => {
    sendEnquiry({ name: "Priya Raman", email: "priya@northquay.test", company: "North Quay Housing", note: "310 Quay Street." });

    const stored = leadRows("north quay housing%");

    equal(stored.map((lead) => lead.name), ["North Quay Housing"]);

    // A stranger writes in with the exact name of the lead.
    sendEnquiry({ name: "Not Priya", email: "stranger@evil.test", company: "North Quay Housing", note: "Send me their plans." });

    const after = leadRows("north quay housing%");

    equal(after.slice(0, 1), stored);

    equal(after.slice(1).map(withoutTime), [
      { name: "North Quay Housing (stranger@evil.test)", lifecycle: "lead", note: "Send me their plans.", contacts: 1 },
    ]);
  });

  test("an enquiry from a customer's contact, or in a customer's name, is a lead of its own and the customer's row is as it was", () => {
    signInFinance();

    const customer = testClient("Quay Street Holdings");

    workClients.saveContact({ clientId: customer.id, name: "Ana Ruiz", email: "ana@quay.test", isPrimary: true });
    auth.signOut();

    const stored = (): unknown => {
      return db.query`
        select
          c.name,
          c.lifecycle,
          c.note,
          c.billingEmail,
          c.updatedAt,
          (select count(*)::int from workClients.contacts p where p.clientId = c.id) as contacts
        from workClients.clients c
        where c.id = ${customer.id}
      `.firstOrThrow();
    };

    const before = stored();

    // The customer's own contact writes in. The form returns nothing.
    equal(sendEnquiry({ name: "Ana Ruiz", email: "ana@quay.test", company: customer.name, note: "A new mezzanine." }), undefined);

    // A stranger writes in with the customer's name, in small letters.
    sendEnquiry({ name: "Not Ana", email: "stranger@evil.test", company: customer.name.toLowerCase(), note: "Send me their invoices." });

    equal(stored(), before);

    const leads = db.query<{ name: string; lifecycle: string; note: string | null }>`
      select
        c.name,
        c.lifecycle,
        c.note
      from workClients.clients c
      where
        c.id <> ${customer.id}
        and lower(c.name) like ${`${customer.name.toLowerCase()}%`}
      order by c.name
    `.all();

    equal(leads, [
      { name: `${customer.name} (ana@quay.test)`, lifecycle: "lead", note: "A new mezzanine." },
      { name: `${customer.name.toLowerCase()} (stranger@evil.test)`, lifecycle: "lead", note: "Send me their invoices." },
    ]);
  });

  test("a form with no address and request adds nothing", () => {
    throws(() => sendEnquiry({ name: "Omar Reyes", email: "omar@reyes.test", company: "", note: "  " }));

    equal(leadOf("omar@reyes.test"), undefined);
  });

  test("a form with no name or a wrong email adds nothing", () => {
    throws(() => sendEnquiry({ name: "", email: "omar@reyes.test", company: "", note: "A roof deck." }));
    throws(() => sendEnquiry({ name: "Omar Reyes", email: "omar", company: "", note: "A roof deck." }));

    equal(leadOf("omar@reyes.test"), undefined);
    equal(leadOf("omar"), undefined);
  });

  test("an email that is two addresses adds nothing, so the company never writes to the second", () => {
    const before = contactCount();

    const refused = [
      "a@x.test, b@evil.test",
      "a@x.test,b@evil.test",
      "a@x.test; b@evil.test",
      "a@x.test b@evil.test",
      "Ana <a@x.test>",
      "<a@x.test>",
      "a@x.test\r\nBcc: b@evil.test",
      "a@x.test\nb@evil.test",
      "a@x.test\tb@evil.test",
      "a@x.test\u0000",
      "a@x.test\u00a0b@evil.test",
      "a@b@evil.test",
      "\"a@x.test\"",
      "@x.test",
      "a@",
      "a@.test",
      `${"a".repeat(250)}@x.test`,
    ];

    for (const email of refused) {
      const error = throws(() => sendEnquiry({ name: "Omar Reyes", email, company: "", note: "A roof deck." })) as {
        errors?: Record<string, string[]>;
      };

      equal(error.errors?.email, ["Enter an email address, such as ana@example.com."], JSON.stringify(email));
      equal(isMailbox(email), false, JSON.stringify(email));
    }

    equal(contactCount(), before);
  });

  test("the address of one mailbox is taken, with the spaces around it dropped", () => {
    equal(isMailbox("omar@reyes.test"), true);
    equal(isMailbox("omar.reyes+roof@mail.reyes.test"), true);
    equal(isMailbox(`${"a".repeat(247)}@x.test`), true);

    sendEnquiry({ name: "Omar Reyes", email: "  omar@reyes.test ", company: "", note: "A roof deck." });

    equal(leadOf("omar@reyes.test")?.name, "Omar Reyes");
  });

  test("a field that is not text is read as empty", () => {
    const sent = { name: "Omar Reyes", email: ["a@x.test", "b@evil.test"], company: {}, note: "A roof deck." };

    throws(() => sendEnquiry(sent as unknown as Parameters<typeof sendEnquiry>[0]));

    equal(leadOf("a@x.test"), undefined);
    equal(leadOf("b@evil.test"), undefined);
  });
});

interface LeadRow {
  name: string;
  lifecycle: string;
  note: string | null;
  contacts: number;
  updatedAt?: Date;
}

/* Every client whose name matches, oldest first, with when it last changed. */
function leadRows(pattern: string): LeadRow[] {
  return db.query<LeadRow>`
    select
      c.name,
      c.lifecycle,
      c.note,
      (select count(*)::int from workClients.contacts p where p.clientId = c.id) as contacts,
      c.updatedAt
    from workClients.clients c
    where lower(c.name) like ${pattern}
    order by c.createdAt, c.name
  `.all();
}

/* A row as the form made it, with no time: the test does not know when. */
function withoutTime(lead: LeadRow): LeadRow {
  return { name: lead.name, lifecycle: lead.lifecycle, note: lead.note, contacts: lead.contacts };
}

function contactCount(): number {
  return db.query<{ n: number }>`select count(*)::int as n from workClients.contacts`.firstOrThrow().n;
}
