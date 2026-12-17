# Intake architecture

The isolated deployment follows the supplied Lightsail design. The test host has its own DNS name, database and bucket prefix. Local development substitutes an EML folder and a private filesystem directory.

```mermaid
flowchart LR
  admin[Super Admin] -. DNS .-> dns[Route 53]
  admin -->|HTTPS| nginx
  titan[GoDaddy Titan] -->|TLS 993 • IDLE or scan| listener
  subgraph host[Lightsail test instance]
    nginx[Nginx] --> web[Next.js • PM2]
    nginx --> api[Fastify • PM2]
    api -->|SSE via Nginx| admin
    listener[ImapFlow listener • PM2]
    worker[Extraction worker • PM2]
  end
  listener -->|EML| s3[(Private S3)]
  listener -->|Checkpoint and pending job| db[(Lightsail PostgreSQL)]
  worker <-->|Claim and commit| db
  worker <-->|Source and attachments| s3
  worker <-->|Optional extraction| model[Groq, Grok or Amazon Bedrock]
  api <-->|Read, edit and LISTEN| db
  api -->|Authenticated reads| s3
  iam[IAM] -.-> worker
  iam -.-> listener
  iam -.-> api
```

## Resume storage

1. The listener stores the original EML privately under `<intake prefix>/<mailbox hash>/<message SHA-256>/original.eml`. This source includes the attachments and permits recovery after a mailbox interruption. Retention policies must account for both copies.
2. The worker reads that email and analyzes attachments in memory. Before the completion transaction it writes the original attachment bytes under the same prefix as `file-0`, `file-1` and so on. A new message hash gives each follow-up its own directory. Keys omit applicant names and addresses.
3. S3 writes request AES256 encryption and SHA-256 validation. The worker uses a [conditional PutObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html) for attachments. If a retry finds an existing key, it compares the file contents before continuing. A failed write prevents job completion.
4. PostgreSQL stores the candidate, application, email text, file key, filename, type, size and extracted preview text. Fastify checks the admin session before returning previews or files. The database contains personal data and should have equivalent protection and retention controls.

For staging set `STORAGE=s3`, `S3_BUCKET`, `AWS_REGION` and `INTAKE_PREFIX` on the listener, worker and API. Use the scoped permissions in [the IAM template](../deploy/iam.json). Switching adapters does not transfer existing files. Use a separate database for staging, or migrate and verify every referenced object before switching all processes together.

## Relationships

```mermaid
erDiagram
  Mailbox ||--o{ Email : captures
  Candidate ||--o{ Application : submits
  Application o|--o{ Email : groups
  Email ||--o{ Attachment : includes
  Email ||--o| Job : queues
  Job ||--o{ ProcessingError : logs
  Application ||--o{ Edit : records
  Mailbox {
    string id PK
    string epoch
    bigint cursor
    datetime lastSync
  }
  Email {
    string id PK
    string mailbox
    string epoch
    bigint uid
    string hash
    string key
    string applicationId FK
    json extracted
  }
  Candidate {
    string id PK
    string email UK
    string name
    string passoutYear
    string[] locked
  }
  Application {
    string id PK
    string candidateId FK
    string roleKey
    string submittedSkills
    datetime receivedAt
    HiringStage stage
    string status
    string[] flags
  }
  Attachment {
    string id PK
    string emailId FK
    string key UK
  }
  Job {
    string id PK
    string emailId FK
    string status
    datetime lease
    datetime availableAt
    string token
  }
  ProcessingError {
    string id PK
    string jobId FK
    string reason
  }
  Edit {
    string id PK
    string applicationId FK
    json changes
  }
```

Mailbox identity is a logical reference to a hashed account and folder. The database enforces unique mailbox/epoch/UID and mailbox/SHA-256 pairs, one job per email and one application per candidate/role key. The complete schema lives in [schema.prisma](../backend/prisma/schema.prisma).

## Processing and recovery

```mermaid
stateDiagram-v2
  [*] --> Pending: original stored and email committed
  Pending --> Processing: lock and claim
  Processing --> Processing: expired lease reclaimed
  Processing --> Pending: transient error, delayed retry
  Processing --> Processed: validated
  Processing --> Partial: missing data or review flag
  Processing --> Failed: attempts exhausted
  Partial --> Pending: manual retry
  Failed --> Pending: manual retry with retained EML
```

* The listener reads UIDs in order. A UIDVALIDITY change resets the cursor. Already captured hashes still deduplicate. A failed object write or database commit leaves the checkpoint behind that message. Repeating the same write uses the same object key.
* Workers use row locks with SKIP LOCKED and a five-minute lease. A claim token guards completion. PostgreSQL serializes matching by normalized email. Late workers cannot overwrite a newer claim. Queue times are timezone-aware.
* New roles create linked applications. Matching follow-ups keep each source and attachment version. A missing role gets a source-specific key. Ambiguous email addresses do not link by name. Uncertain cases need a human decision.
* Model failures keep deterministic results and schedule a bounded retry. Partial and failed jobs retain their error history. Marking a profile reviewed clears its application flags. It preserves the original extraction history and job status.
* Triggers issue NOTIFY on committed changes. SSE carries only an invalidation. Clients refetch on connect, focus and every 30 seconds to cover missed events.
