# How the Phase 3 dashboard works

Suppose Alice owns a project called Storefront. She sends one synthetic RangeError from the dashboard. Bob has his own account and knows the Storefront public key. He can submit another example, but he cannot read the first one or change Alice's settings.

## Two different kinds of access

**Authentication** answers “Who is signed in?” Express accepts an email address and password. The server normalizes the email, generates a random salt and uses Node's scrypt function to derive a password hash. The salt makes identical passwords produce different stored values. A deliberately expensive hash raises the cost of guessing passwords. Async scrypt still consumes memory, so the API limits registration and login to 15 combined attempts per minute per client IP. Behind the local Vite proxy, users share this limit.

A successful login creates a **server-side session**. The browser gets an unpredictable token in an HttpOnly, SameSite=Strict cookie scoped to the dashboard API. MongoDB keeps a SHA-256 digest of the token. Logout deletes the corresponding session. Sessions expire after 12 hours and a MongoDB TTL index removes old records in the background. Because cleanup may lag, the server checks expiry on each request. Storing sessions costs a database lookup but makes revocation straightforward.

**Authorization** answers “May this account access Storefront?” Express middleware checks the requested project ID and the signed-in owner's ID together. Both an unknown project and a project owned by someone else return 404. The browser never chooses the owner when it creates a project.

The dashboard uses a same-origin proxy, requires the X-BugReplay-Dashboard header and rejects cross-site browser requests. The header is a request forgery defense. Only the session establishes identity. In production mode the cookie requires HTTPS. Keep this development setup on loopback until deployment hardening.

## From error to chart

1. The browser posts a versioned synthetic event to `/api/v1/events` with the project's public ingestion key. The test button uses the same write endpoint as the demo.
2. The API resolves the key to a project in MongoDB. The strict Zod contract checks the payload. No dashboard cookie is needed to write.
3. A **compound unique index** on project ID and event ID protects retries. Repeating an ID within a project returns the existing result. A new event ID with the same error message still creates another record.
4. When Alice opens the project, the server verifies ownership before querying events. MongoDB's **aggregation pipeline** selects matching records and counts them by UTC receipt day. The API fills days without events with zeros.
5. TanStack Query caches the report using the project ID, environment and release. Sending a test event invalidates the report so the browser fetches a new one. For external uploads, click Refresh. Recharts loads on demand and presents the seven daily counts.

The chart covers today and the previous six UTC dates. The latest 50 matching events can include older records. Expand a row to compare the browser occurrence time with the server receipt time. Each row is an occurrence. Phase 4 will decide when multiple occurrences belong to one issue.

## Dashboard endpoints

All paths below are relative to `/api/v1/dashboard`. The client uses JSON and sends `X-BugReplay-Dashboard: 1`.

| Method | Path | Behavior |
| --- | --- | --- |
| POST | /register or /login | Establish a session using email and password |
| GET | /me | Return the signed-in email |
| POST | /logout | Revoke the current session |
| GET or POST | /projects | List owned projects or create one with a name |
| PATCH | /projects/:id | Rename the project |
| POST | /projects/:id/rotate | Generate a replacement public key |
| GET | /projects/:id/events | Fetch trends and rows with optional environment and release filters |

## Limits and further reading

One account owns each project. There is no email verification, account recovery, team sharing or deletion flow. The dashboard reads only synthetic test data by convention. Public writers can supply arbitrary strings that meet the schema, so keep using test data. The login limiter is process-local and does not cover ingestion.

See the OWASP guides to [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [cross-site request forgery prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
