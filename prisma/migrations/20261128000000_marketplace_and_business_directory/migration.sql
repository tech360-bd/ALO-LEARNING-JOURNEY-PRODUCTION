-- Marketplace & Business Marketplace directory.
-- Adds 5 tables: MarketplaceProvider (global catalog), MarketplaceProject
-- (sub-company project grouping), MarketplaceProjectAccess (per-project
-- enablement), MarketplaceConnection (9-stage lifecycle), MarketplaceAuditLog.
--
-- FK strategy: companyId/projectId are plain VARCHAR FKs to MosCompany.id /
-- MarketplaceProject.id. ON DELETE CASCADE is declared explicitly here so
-- tenant deletion cascades to marketplace data (mirrors IntegrationManifest
-- "not yet modeled projectId" precedent — plain String, no Prisma relation).
--
-- Note: MarketplaceConnection.integrationId references Integration.id but is
-- NOT declared as a DB FK, because Integration is the canonical owner of the
-- connection and may be revoked independently. The app layer nulls
-- integrationId when the underlying Integration is revoked.

CREATE TABLE `MarketplaceProvider` (
    `id`                VARCHAR(191) NOT NULL,
    `slug`              VARCHAR(191) NOT NULL,
    `name`              VARCHAR(191) NOT NULL,
    `summary`           TEXT NULL,
    `website`           TEXT NOT NULL,
    `docsUrl`           TEXT NULL,
    `apiUrl`            TEXT NULL,
    `category`          VARCHAR(191) NOT NULL,
    `categories`        TEXT NOT NULL DEFAULT ('[]'),
    `subcategories`     TEXT NOT NULL DEFAULT ('[]'),
    `b2b`               BOOLEAN NOT NULL DEFAULT false,
    `b2c`               BOOLEAN NOT NULL DEFAULT false,
    `freeStatus`        VARCHAR(191) NOT NULL DEFAULT 'unverified',
    `freeFeatures`      TEXT NULL,
    `freeApi`           BOOLEAN NULL,
    `oauthSupported`    BOOLEAN NOT NULL DEFAULT false,
    `webhookSupported`  BOOLEAN NOT NULL DEFAULT false,
    `apiKeySupported`   BOOLEAN NOT NULL DEFAULT false,
    `sdkSupported`      BOOLEAN NOT NULL DEFAULT false,
    `integrationMethod` VARCHAR(191) NOT NULL DEFAULT 'manual',
    `pricingSource`     TEXT NULL,
    `lastVerifiedAt`    DATETIME(3) NULL,
    `verificationStatus` VARCHAR(191) NOT NULL DEFAULT 'unverified',
    `isLocalTool`       BOOLEAN NOT NULL DEFAULT false,
    `priority`          INTEGER NOT NULL DEFAULT 100,
    `isEnabled`         BOOLEAN NOT NULL DEFAULT true,
    `createdBy`         VARCHAR(191) NULL,
    `updatedBy`         VARCHAR(191) NULL,
    `createdAt`         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt`         DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `MarketplaceProvider_slug_key` (`slug`),
    INDEX `MarketplaceProvider_category_isEnabled_priority_idx` (`category`, `isEnabled`, `priority`),
    INDEX `MarketplaceProvider_freeStatus_idx` (`freeStatus`),
    INDEX `MarketplaceProvider_slug_idx` (`slug`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MarketplaceProject` (
    `id`              VARCHAR(191) NOT NULL,
    `companyId`       VARCHAR(191) NOT NULL,
    `product`         VARCHAR(191) NOT NULL DEFAULT 'marketingos',
    `name`            VARCHAR(191) NOT NULL,
    `enabledModules`  TEXT NOT NULL DEFAULT ('[]'),
    `policies`        TEXT NOT NULL DEFAULT ('{}'),
    `isActive`        BOOLEAN NOT NULL DEFAULT true,
    `createdAt`       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt`       DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `MarketplaceProject_companyId_product_name_key` (`companyId`, `product`, `name`),
    INDEX `MarketplaceProject_companyId_idx` (`companyId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MarketplaceProjectAccess` (
    `id`           VARCHAR(191) NOT NULL,
    `companyId`    VARCHAR(191) NOT NULL,
    `projectId`    VARCHAR(191) NOT NULL,
    `providerId`   VARCHAR(191) NOT NULL,
    `priority`     INTEGER NULL,
    `notes`        TEXT NULL,
    `enabled`      BOOLEAN NOT NULL DEFAULT true,
    `approvedBy`   VARCHAR(191) NULL,
    `createdAt`    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt`    DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `MarketplaceProjectAccess_projectId_providerId_key` (`projectId`, `providerId`),
    INDEX `MarketplaceProjectAccess_companyId_projectId_idx` (`companyId`, `projectId`),
    INDEX `MarketplaceProjectAccess_providerId_idx` (`providerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MarketplaceConnection` (
    `id`              VARCHAR(191) NOT NULL,
    `companyId`       VARCHAR(191) NOT NULL,
    `projectId`       VARCHAR(191) NOT NULL,
    `providerId`      VARCHAR(191) NOT NULL,
    `currentState`    VARCHAR(191) NOT NULL DEFAULT 'discovered',
    `integrationId`   VARCHAR(191) NULL,
    `authMethod`      VARCHAR(191) NOT NULL DEFAULT 'manual',
    `lastTestedAt`    DATETIME(3) NULL,
    `lastTestOutcome` VARCHAR(191) NULL,
    `lastTestError`   TEXT NULL,
    `errorLog`        TEXT NOT NULL DEFAULT ('[]'),
    `retryConfig`     TEXT NOT NULL DEFAULT ('{}'),
    `lastHealthCheck` DATETIME(3) NULL,
    `healthStatus`    VARCHAR(191) NOT NULL DEFAULT 'unknown',
    `createdBy`       VARCHAR(191) NULL,
    `updatedBy`       VARCHAR(191) NULL,
    `createdAt`       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt`       DATETIME(3) NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE INDEX `MarketplaceConnection_projectId_providerId_key` (`projectId`, `providerId`),
    INDEX `MarketplaceConnection_companyId_projectId_idx` (`companyId`, `projectId`),
    INDEX `MarketplaceConnection_currentState_idx` (`currentState`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `MarketplaceAuditLog` (
    `id`            VARCHAR(191) NOT NULL,
    `companyId`     VARCHAR(191) NULL,
    `projectId`     VARCHAR(191) NULL,
    `providerId`    VARCHAR(191) NULL,
    `connectionId`  VARCHAR(191) NULL,
    `action`        VARCHAR(191) NOT NULL,
    `outcome`       VARCHAR(191) NOT NULL DEFAULT 'success',
    `message`       TEXT NULL,
    `actorUserId`   VARCHAR(191) NULL,
    `actorRole`     VARCHAR(191) NULL,
    `createdAt`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (`id`),
    INDEX `MarketplaceAuditLog_companyId_projectId_createdAt_idx` (`companyId`, `projectId`, `createdAt`),
    INDEX `MarketplaceAuditLog_providerId_idx` (`providerId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- AddForeignKey
ALTER TABLE `MarketplaceProjectAccess` ADD CONSTRAINT `MarketplaceProjectAccess_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `MarketplaceProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceProjectAccess` ADD CONSTRAINT `MarketplaceProjectAccess_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `MarketplaceProvider`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceConnection` ADD CONSTRAINT `MarketplaceConnection_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `MarketplaceProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceConnection` ADD CONSTRAINT `MarketplaceConnection_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `MarketplaceProvider`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceAuditLog` ADD CONSTRAINT `MarketplaceAuditLog_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `MarketplaceProject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceAuditLog` ADD CONSTRAINT `MarketplaceAuditLog_providerId_fkey` FOREIGN KEY (`providerId`) REFERENCES `MarketplaceProvider`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MarketplaceAuditLog` ADD CONSTRAINT `MarketplaceAuditLog_connectionId_fkey` FOREIGN KEY (`connectionId`) REFERENCES `MarketplaceConnection`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
