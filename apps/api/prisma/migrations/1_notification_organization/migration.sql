-- Notifications now belong to an organization, so they can be scoped like everything else.
-- The app never created any before this, and an old row has no organization to give it.
DELETE FROM "notifications";

-- DropIndex
DROP INDEX IF EXISTS "notifications_user_id_read_idx";

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "organization_id" UUID NOT NULL;

-- CreateIndex
CREATE INDEX "notifications_organization_id_user_id_read_idx" ON "notifications"("organization_id", "user_id", "read");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
