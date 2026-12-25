/**
 * Brings up the database and email, so `db.query`, `db.tx()` and `email()`
 * work in a job and in a test the same way they do in a request.
 */
import { Services } from "@elements/app";
import config from "#config";

Services.start(config);
