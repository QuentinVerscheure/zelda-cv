-- Anonymous usage statistics: one counter per day, category and name (e.g. 2026-12-24 / scene / sceneCV).
-- Only aggregated counts are stored: no IP address, no cookie, no visitor identifier.
-- Rows older than 25 months are purged by the backend (StatsService).

CREATE TABLE usage_stat (
    day      DATE        NOT NULL,
    category VARCHAR(20) NOT NULL,
    name     VARCHAR(60) NOT NULL,
    hits     INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (day, category, name)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
