-- ============================================================================
-- ALO EDUCATION — Additive migration for the master-prompt catalog registries.
-- Migration: 20261123000000_alo_master_catalog_registries
--
-- This migration is ADDITIVE ONLY. It creates new tables and indexes.
-- It does NOT alter, rename, or drop any existing table, column, or index.
-- It does NOT touch production data.
--
-- Mirrors the Prisma models appended at the bottom of prisma/schema.prisma.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `OrganisationDepartment` (
  `id`                  VARCHAR(191) NOT NULL,
  `companyId`           VARCHAR(191) NOT NULL,
  `catalogueId`         INT NOT NULL,
  `name`                VARCHAR(191) NOT NULL,
  `group`               VARCHAR(64) NOT NULL,
  `directorUserId`      VARCHAR(191) NULL,
  `aiManagerAgentId`    VARCHAR(191) NULL,
  `agentCountTarget`    INT NOT NULL DEFAULT 20,
  `employeeCountTarget` INT NOT NULL DEFAULT 20,
  `status`              VARCHAR(24) NOT NULL DEFAULT 'planned',
  `config`              TEXT NOT NULL,
  `createdAt`           DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`           DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `OrganisationDepartment_companyId_catalogueId_key` (`companyId`, `catalogueId`),
  KEY `OrganisationDepartment_companyId_group_idx` (`companyId`, `group`),
  KEY `OrganisationDepartment_companyId_status_idx` (`companyId`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SkillAssignment` (
  `id`              VARCHAR(191) NOT NULL,
  `companyId`       VARCHAR(191) NOT NULL,
  `skillId`         VARCHAR(96) NOT NULL,
  `skillName`       VARCHAR(128) NOT NULL,
  `proficiency`     VARCHAR(16) NOT NULL DEFAULT 'Beginner',
  `holderType`      VARCHAR(16) NOT NULL,
  `holderId`        VARCHAR(191) NOT NULL,
  `evaluationTest`  TEXT NULL,
  `evaluationScore` FLOAT NULL,
  `evidenceUrl`     VARCHAR(512) NULL,
  `assignedById`    VARCHAR(191) NULL,
  `status`          VARCHAR(16) NOT NULL DEFAULT 'active',
  `createdAt`       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`       DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `SkillAssignment_companyId_holderType_holderId_skillId_key` (`companyId`, `holderType`, `holderId`, `skillId`),
  KEY `SkillAssignment_companyId_skillId_idx` (`companyId`, `skillId`),
  KEY `SkillAssignment_companyId_holderType_holderId_idx` (`companyId`, `holderType`, `holderId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `IntegrationRecord` (
  `id`                 VARCHAR(191) NOT NULL,
  `companyId`          VARCHAR(191) NOT NULL,
  `catalogueId`        INT NOT NULL,
  `repoName`           VARCHAR(128) NOT NULL,
  `githubUrl`          VARCHAR(512) NOT NULL,
  `category`           VARCHAR(48) NOT NULL,
  `integrationStatus`  VARCHAR(16) NOT NULL DEFAULT 'candidate',
  `integrationMethod`  VARCHAR(32) NOT NULL,
  `licence`            VARCHAR(48) NOT NULL,
  `commercialUse`      VARCHAR(16) NOT NULL,
  `auditNotes`         TEXT NULL,
  `lastAuditedAt`      DATETIME(3) NULL,
  `installedAt`        DATETIME(3) NULL,
  `health`             VARCHAR(16) NOT NULL DEFAULT 'unknown',
  `createdAt`          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`          DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `IntegrationRecord_companyId_catalogueId_key` (`companyId`, `catalogueId`),
  KEY `IntegrationRecord_companyId_integrationStatus_idx` (`companyId`, `integrationStatus`),
  KEY `IntegrationRecord_companyId_category_idx` (`companyId`, `category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `MonitoredSite` (
  `id`            VARCHAR(191) NOT NULL,
  `companyId`     VARCHAR(191) NOT NULL,
  `label`         VARCHAR(128) NOT NULL,
  `url`           VARCHAR(512) NOT NULL,
  `siteType`      VARCHAR(24) NOT NULL DEFAULT 'public',
  `bearerToken`   VARCHAR(512) NULL,
  `crawlLinks`    INT NOT NULL DEFAULT 0,
  `timeoutMs`     INT NOT NULL DEFAULT 8000,
  `scheduleCron`  VARCHAR(64) NULL,
  `isEnabled`     BOOLEAN NOT NULL DEFAULT TRUE,
  `lastCheckedAt` DATETIME(3) NULL,
  `lastStatus`    VARCHAR(16) NULL,
  `createdAt`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt`     DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `MonitoredSite_companyId_isEnabled_idx` (`companyId`, `isEnabled`),
  KEY `MonitoredSite_scheduleCron_idx` (`scheduleCron`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `WebCheckResult` (
  `id`              VARCHAR(191) NOT NULL,
  `companyId`       VARCHAR(191) NOT NULL,
  `monitoredSiteId` VARCHAR(191) NULL,
  `url`             VARCHAR(512) NOT NULL,
  `checkedAt`       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `overallStatus`   VARCHAR(16) NOT NULL,
  `confidence`      FLOAT NOT NULL,
  `latencyMs`       INT NOT NULL,
  `itemsJson`       LONGTEXT NOT NULL,
  `evidenceJson`    LONGTEXT NOT NULL,
  `triggeredBy`     VARCHAR(16) NOT NULL DEFAULT 'manual',
  `createdAt`       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `WebCheckResult_companyId_url_checkedAt_idx` (`companyId`, `url`, `checkedAt`),
  KEY `WebCheckResult_monitoredSiteId_idx` (`monitoredSiteId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `WorkforceDailyMetric` (
  `id`                    VARCHAR(191) NOT NULL,
  `companyId`             VARCHAR(191) NOT NULL,
  `day`                   DATE NOT NULL,
  `totalEligible`         INT NOT NULL DEFAULT 0,
  `aiAssigned`            INT NOT NULL DEFAULT 0,
  `aiCompleted`           INT NOT NULL DEFAULT 0,
  `humanAssisted`         INT NOT NULL DEFAULT 0,
  `humanOnly`             INT NOT NULL DEFAULT 0,
  `failedTasks`           INT NOT NULL DEFAULT 0,
  `reworkCount`           INT NOT NULL DEFAULT 0,
  `approvalRate`          FLOAT NOT NULL DEFAULT 0,
  `avgCompletionMinutes`  FLOAT NOT NULL DEFAULT 0,
  `aiShare`               FLOAT NOT NULL DEFAULT 0,
  `computedAt`            DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `WorkforceDailyMetric_companyId_day_key` (`companyId`, `day`),
  KEY `WorkforceDailyMetric_companyId_day_idx` (`companyId`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
