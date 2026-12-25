/**
 * The code every process of the app runs: the web server, which imports this
 * folder at the top of index.ts, and the job and test workers, which start
 * from it. services.ts starts the database and email. packages.ts sets up
 * every package the app installs.
 */
import "./services";
import "./packages";
