-- Keep original attachment keys, file metadata and previews intact.
ALTER TABLE "Attachment"
  DROP COLUMN "driveFileId",
  DROP COLUMN "driveFolderId",
  DROP COLUMN "driveNextAt";
