-- CreateTable
CREATE TABLE "trace_requests" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "trip_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "place_name" VARCHAR(160) NOT NULL,
    "about" VARCHAR(10) NOT NULL,
    "note" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMP(3),

    CONSTRAINT "trace_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trace_requests_trip_id_place_id_idx" ON "trace_requests"("trip_id", "place_id");

-- CreateIndex
CREATE INDEX "trace_requests_answered_at_idx" ON "trace_requests"("answered_at");

-- AddForeignKey
ALTER TABLE "trace_requests" ADD CONSTRAINT "trace_requests_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trip_profiles"("trip_id") ON DELETE CASCADE ON UPDATE CASCADE;
