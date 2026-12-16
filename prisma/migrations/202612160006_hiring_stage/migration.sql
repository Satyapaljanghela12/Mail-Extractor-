CREATE TYPE "HiringStage" AS ENUM ('New', 'Reviewing', 'Shortlisted', 'Interview', 'Hired', 'Rejected');

ALTER TABLE "Application" ADD COLUMN "stage" "HiringStage" NOT NULL DEFAULT 'New';
