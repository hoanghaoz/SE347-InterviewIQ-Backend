-- AlterTable
ALTER TABLE "llm_usage_logs" ADD COLUMN     "user_id" INTEGER;

-- CreateIndex
CREATE INDEX "llm_usage_logs_user_id_created_at_idx" ON "llm_usage_logs"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "llm_usage_logs" ADD CONSTRAINT "llm_usage_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

