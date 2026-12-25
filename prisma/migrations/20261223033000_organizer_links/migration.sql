-- CreateTable
CREATE TABLE "YoungPublicationLink" (
    "sourceId" TEXT NOT NULL,
    "organizationSourceId" TEXT,
    "evidence" TEXT NOT NULL,

    CONSTRAINT "YoungPublicationLink_pkey" PRIMARY KEY ("sourceId")
);

-- CreateTable
CREATE TABLE "CampusPlace" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "CampusPlace_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "YoungOrganizationPlace" (
    "organizationSourceId" TEXT NOT NULL,
    "placeKey" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "evidence" TEXT NOT NULL,

    CONSTRAINT "YoungOrganizationPlace_pkey" PRIMARY KEY ("organizationSourceId","placeKey","detail")
);

-- CreateIndex
CREATE INDEX "YoungPublicationLink_organizationSourceId_idx" ON "YoungPublicationLink"("organizationSourceId");

-- CreateIndex
CREATE INDEX "YoungOrganizationPlace_placeKey_idx" ON "YoungOrganizationPlace"("placeKey");

-- AddForeignKey
ALTER TABLE "YoungPublicationLink" ADD CONSTRAINT "YoungPublicationLink_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "PublicationSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YoungPublicationLink" ADD CONSTRAINT "YoungPublicationLink_organizationSourceId_fkey" FOREIGN KEY ("organizationSourceId") REFERENCES "YoungOrganization"("sourceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YoungOrganizationPlace" ADD CONSTRAINT "YoungOrganizationPlace_organizationSourceId_fkey" FOREIGN KEY ("organizationSourceId") REFERENCES "YoungOrganization"("sourceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YoungOrganizationPlace" ADD CONSTRAINT "YoungOrganizationPlace_placeKey_fkey" FOREIGN KEY ("placeKey") REFERENCES "CampusPlace"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
        GRANT SELECT ON "YoungPublicationLink", "CampusPlace", "YoungOrganizationPlace" TO life_ustc_runtime;
    END IF;
END $$;
