-- AlterTable
ALTER TABLE "interview_sessions" ADD COLUMN     "deleted_at" TIMESTAMPTZ;

-- CreateIndex
CREATE INDEX "interview_sessions_user_id_deleted_at_idx" ON "interview_sessions"("user_id", "deleted_at");
