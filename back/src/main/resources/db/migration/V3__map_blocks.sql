-- Real world map: raw OpenStreetMap answers kept for the most visited zones.
-- One row per block of the world grid (zeldaCV.util.MapGrid). The row exists as soon as the block is
-- wanted; `data` (the gzip-compressed JSON answer, kept whole) is filled by the scheduled task of
-- MapBlockService. Nothing coming from a visitor is ever written here.
CREATE TABLE map_block (
    block_x INT NOT NULL,
    block_y INT NOT NULL,
    data MEDIUMBLOB NULL,
    element_count INT NOT NULL DEFAULT 0,
    fetched_at DATETIME NULL,
    last_attempt_at DATETIME NULL,
    PRIMARY KEY (block_x, block_y)
);
