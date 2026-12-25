-- The rows the users start with in every environment: the role names.
--
-- A user holds roles by name. app/shared/access.ts names the roles each part
-- of the app requires: everyone who works at the company holds staff, the
-- pages under /b also require office, the invoices and books require
-- finance, the users and email pages require owner, and a customer who signs
-- in to the portal holds client. The owner's account gets staff, office,
-- finance and owner (firstUserRoles in config.jsoc).
--
-- The auth package adds a role name with the first user who holds it. With
-- the five names added here, giving a user a role adds no row to auth.roles.

insert into auth.roles (
  name
) values (
  'client'
), (
  'finance'
), (
  'office'
), (
  'owner'
), (
  'staff'
)
on conflict (name) do nothing;
