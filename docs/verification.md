# Local verification

The Windows build used Node 22.21.1 and embedded PostgreSQL 17 on loopback. All messages were synthetic. No Foundryy production service was contacted.

| Check | Result |
|---|---|
| Prisma schema generation and deployment | Passed all six migrations, including fresh disposable databases |
| ESLint and TypeScript | Passed |
| Optimized Next.js build | Passed |
| Package audit | Zero reported vulnerabilities at verification time |
| Automated integration suite | Thirteen passed, zero failed, zero skipped |
| Hiring status | All six choices saved on a temporary application. Reload, filtering, mobile edits, review flags and admin history passed. |
| Chrome desktop and 390-pixel mobile layout | Sign-in, list, search, profile, document preview, email inspection and processing log passed |
| Additional Chrome checks | Sorting, pagination, role filter and CSV download passed |
| New local email during an open session | Application appeared automatically after processing |
| Restart | Local PostgreSQL and app processes restarted with the existing data and checkpoint |
| Standalone backend | With the web server stopped, the compiled API on port 4310 handled sign-in, application lists, profiles, grouped skills, OpenAPI, previews and downloads. |
| Standalone frontend | Next.js built with its own packages and no root dependency directory. Browser checks passed through the API proxy. |

A repeat browser delivery exposed an early lease expiry with a non-UTC PostgreSQL server. Migration 003 stores the lease and availability times as timezone-aware timestamps. The suite now checks that another claimant cannot acquire an active job and that future retries wait. The affected synthetic message was retried successfully.

The final local inbox contained 29 applications, including two additional synthetic skills examples. Twenty-two messages processed successfully and seven source jobs had partial results. No jobs remained failed.

After the folder split, a checksum over the 29 applications, their candidate data, 29 source emails and four attachments matched the pre-move checksum. The Windows install used locally cached Prisma engines matching the locked package versions after a download stalled.

Three authenticated resume downloads matched the original email attachments byte for byte. Unauthenticated requests returned 401. The tests also cover conditional S3 request parameters, retries, distinct resume versions, grouped skills, education dates and position-specific ordering.

## Outstanding external verification

The local TLS server exercised ImapFlow with IDLE, disconnects, read-only fetch and polling fallback. It does not establish the live Titan account's endpoint, capabilities or access policy. S3, IAM, Bedrock/Nova, Lightsail, Route 53 and Nginx/PM2 deployment still require authorized test infrastructure. See the [staging checklist](staging.md).
