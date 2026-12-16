# Applicant intake API v1

The API root is `/api/v1`. After sign-in, open [Swagger UI](http://127.0.0.1:3000/api/v1/docs/) or [OpenAPI JSON](http://127.0.0.1:3000/api/v1/docs/json). Interactive documentation shares the login cookie.

The [standalone backend](../backend/README.md) serves these routes directly on `http://127.0.0.1:4310`. The standalone frontend proxies them from port 3000.

Send JSON for writes with a body. Use the same origin as the UI. The API checks browser origins, uses an HTTP-only signed SameSite Strict session lasting eight hours and applies a login rate limit. HTTPS origins receive Secure cookies. Rotating the signing secret invalidates outstanding sessions.

| Method | Relative route | Behavior |
|---|---|---|
| POST | `/login` | Supply email and password. Sets admin session. |
| POST | `/logout` | Clears the browser cookie. |
| GET | `/overview` | Totals, UTC today, jobs grouped by state and role choices |
| GET | `/applications` | Search, filter, sort and paginate profiles |
| GET | `/applications/{id}` | Candidate, related roles, files, jobs, errors and edits |
| PATCH | `/applications/{id}` | Edit the hiring stage, role or candidate fields. Send reviewed as true to clear review flags. |
| PATCH | `/candidates/{id}` | Edit candidate fields across linked applications |
| GET | `/emails/{id}` | Metadata, text-only body, extracted fields and attachments. Add raw=1 to download EML. |
| GET | `/attachments/{id}` | Authenticated binary download. Add preview=1 for JSON containing text and issue. |
| GET | `/jobs` | List jobs, attempts, source references and errors |
| POST | `/jobs/{id}/retry` | Requeue a partial or failed job with retained source. Competing retries return 409. |
| GET | `/sync/status` | Mode, folder, latest sync time, error, pending request and admin identity |
| POST | `/sync/trigger` | Set the listener's persistent sync request |
| GET | `/events` | SSE invalidations with refresh data, initial refresh and heartbeat |

Lists return `{items, total}`. Common query fields are `page` (one-based), `size` (1–100), `q` (up to 120 characters) and `status`. Job states are Pending, Processing, Processed, Partial and Failed. The UI labels Partial as Needs review. Applications have Processed and Partial states.

The dashboard's Status column uses the application’s `stage`. Valid stages in sort order are New, Reviewing, Shortlisted, Interview, Hired and Rejected. Use `?stage=Interview` to filter or send `{"stage":"Interview"}` to PATCH an application. Each role has its own stage. Changing it preserves the processing status, review flags and job history.

Applications also accept `role`, `today=1`, `dir=asc|desc` and `sort` set to name, email, role, education, passoutYear, skills, duration, receivedAt, stage or status. Missing years sort last in either direction. The default is newest first. Selecting a role defaults to sort=match. Supply criteria as a comma-separated list of up to 30 skills. Results include criteria and each row’s matched skills. Application search covers role, name, email, phone, education, college, experience and skills. Jobs search covers sender and subject.

For example, send the following JSON to PATCH an application. Only include changed fields. Send null to clear a field.

```json
{
  "phone": "+1 202 555 0119",
  "role": "Frontend Developer",
  "reviewed": true
}
```

Candidate fields are name, email, phone, education, college, passoutYear, skills, experience, duration and links. Email must be valid when supplied. Values are strings or null. For skills, clients may also submit an object with all five categories as comma-separated strings. Use an empty string for an empty category.

```json
{
  "skills": {
    "Frontend": "React, TypeScript",
    "Backend": "Node.js",
    "Database": "PostgreSQL",
    "Production": "AWS",
    "Other": ""
  }
}
```

Application lists and details include `candidate.skillList` and `candidate.skillGroups` for display, along with the original `candidate.skills` string. The backend owns the category and alias rules. Edit history includes actor, timestamp and changes. Errors use `{"error":{"code":409,"message":"Conflicting record"}}` with HTTP status codes including 400, 401, 403, 404, 409, 429 and 500.

For Super Admin integration, replace the standalone login guard with the host application's verified Super Admin check, populate the audit actor from the authenticated principal, and retain the same origin for cookies, file downloads and EventSource. Refetch lists and the open profile on each event, including the initial connection. No applicant data is transmitted in SSE payloads.
