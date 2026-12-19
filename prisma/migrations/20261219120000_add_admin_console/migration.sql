-- CreateTable
CREATE TABLE "llm_usage_logs" (
    "id" SERIAL NOT NULL,
    "provider" VARCHAR(20),
    "model" VARCHAR(100),
    "purpose" VARCHAR(50) NOT NULL,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "latency_ms" INTEGER NOT NULL,
    "success" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "llm_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_question_bank_items" (
    "id" SERIAL NOT NULL,
    "public_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "content_hash" VARCHAR(64) NOT NULL,
    "domain" "question_domain" NOT NULL,
    "difficulty" "question_difficulty" NOT NULL,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "system_question_bank_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "llm_usage_logs_created_at_idx" ON "llm_usage_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "llm_usage_logs_purpose_created_at_idx" ON "llm_usage_logs"("purpose", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "system_question_bank_items_public_id_key" ON "system_question_bank_items"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "system_question_bank_items_content_hash_key" ON "system_question_bank_items"("content_hash");

-- CreateIndex
CREATE INDEX "system_question_bank_items_domain_difficulty_idx" ON "system_question_bank_items"("domain", "difficulty");

-- CreateIndex
CREATE INDEX "system_question_bank_items_created_at_idx" ON "system_question_bank_items"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "system_question_bank_items" ADD CONSTRAINT "system_question_bank_items_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

