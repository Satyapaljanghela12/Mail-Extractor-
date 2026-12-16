-- Prisma wrote the legacy timestamps as UTC without zone information.
ALTER TABLE "Job"
 ALTER COLUMN "lease" TYPE TIMESTAMPTZ(3) USING "lease" AT TIME ZONE 'UTC',
 ALTER COLUMN "availableAt" TYPE TIMESTAMPTZ(3) USING "availableAt" AT TIME ZONE 'UTC';
