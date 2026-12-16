ALTER TABLE "Candidate" ADD COLUMN "passoutYear" VARCHAR(4);
ALTER TABLE "Application" ADD COLUMN "submittedSkills" TEXT;
UPDATE "Application" a SET "submittedSkills" = (
 SELECT e.extracted->>'skills' FROM "Email" e
 WHERE e."applicationId"=a.id AND e.extracted->>'skills' IS NOT NULL
 ORDER BY e."receivedAt" DESC, e.id ASC LIMIT 1
);
ALTER TABLE "Attachment" ADD COLUMN "driveFileId" TEXT, ADD COLUMN "driveFolderId" TEXT,
 ADD COLUMN "driveNextAt" TIMESTAMPTZ(3);
