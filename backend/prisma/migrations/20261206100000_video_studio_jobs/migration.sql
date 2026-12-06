CREATE TABLE "video_studio_jobs" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "plan_hash" VARCHAR(64) NOT NULL,
  "plan" JSONB NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "mode" VARCHAR(16) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'submitting',
  "worker_id" VARCHAR(100),
  "progress" INTEGER NOT NULL DEFAULT 0,
  "duration_seconds" DOUBLE PRECISION,
  "byte_length" INTEGER,
  "sha256" VARCHAR(64),
  "error_code" VARCHAR(80),
  "expires_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "video_studio_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_studio_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_studio_jobs_progress_check" CHECK ("progress" BETWEEN 0 AND 100),
  CONSTRAINT "video_studio_jobs_status_check" CHECK ("status" IN ('submitting','queued','rendering','ready','failed','cancelled')),
  CONSTRAINT "video_studio_jobs_mode_check" CHECK ("mode" IN ('catalog','ai'))
);
CREATE UNIQUE INDEX "video_studio_jobs_user_id_request_id_key" ON "video_studio_jobs"("user_id", "request_id");
CREATE INDEX "video_studio_jobs_user_id_created_at_idx" ON "video_studio_jobs"("user_id", "created_at");
CREATE INDEX "video_studio_jobs_status_updated_at_idx" ON "video_studio_jobs"("status", "updated_at");
