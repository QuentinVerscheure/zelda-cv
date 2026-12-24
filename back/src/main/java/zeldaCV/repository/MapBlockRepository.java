package zeldaCV.repository;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import zeldaCV.util.MapGrid.Block;

/**
 * Stored answers of the map data API (table map_block, created by Flyway). Plain SQL on purpose:
 * the rows are big binary values read and written whole, an entity would add nothing.
 */
@Repository
public class MapBlockRepository {

    private static final DateTimeFormatter SQL_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** A block the scheduled task has to download, and the size of what is stored for it (0 = nothing). */
    public record Pending(Block block, int storedElements) {
    }

    @PersistenceContext
    private EntityManager entityManager;

    /** Declares a block as wanted; does nothing when it is already known. */
    @Transactional
    public void want(Block block) {
        entityManager.createNativeQuery("INSERT IGNORE INTO map_block (block_x, block_y) VALUES (:x, :y)")
                .setParameter("x", block.x())
                .setParameter("y", block.y())
                .executeUpdate();
    }

    /**
     * The next block to download: first the blocks never stored, then the ones stored before
     * `refreshBefore`. Among them, the one never attempted (NULL sorts first), then the one that has
     * waited the longest since its last attempt.
     */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Optional<Pending> nextToFetch(LocalDateTime refreshBefore) {
        List<Object[]> rows = entityManager.createNativeQuery(
                "SELECT block_x, block_y, element_count FROM map_block "
                        + "WHERE data IS NULL OR fetched_at < :limit "
                        + "ORDER BY (data IS NOT NULL), COALESCE(last_attempt_at, fetched_at), block_x, block_y "
                        + "LIMIT 1")
                .setParameter("limit", SQL_TIME.format(refreshBefore))
                .getResultList();
        return rows.stream().findFirst().map(row -> new Pending(
                new Block(((Number) row[0]).intValue(), ((Number) row[1]).intValue()),
                ((Number) row[2]).intValue()));
    }

    @Transactional
    public void store(Block block, byte[] gzippedJson, int elements, LocalDateTime now) {
        entityManager.createNativeQuery(
                "UPDATE map_block SET data = :data, element_count = :elements, fetched_at = :now, last_attempt_at = :now "
                        + "WHERE block_x = :x AND block_y = :y")
                .setParameter("data", gzippedJson)
                .setParameter("elements", elements)
                .setParameter("now", SQL_TIME.format(now))
                .setParameter("x", block.x())
                .setParameter("y", block.y())
                .executeUpdate();
    }

    /** A download failed: what is stored stays, the block goes back to the end of the queue. */
    @Transactional
    public void markAttempt(Block block, LocalDateTime now) {
        entityManager.createNativeQuery("UPDATE map_block SET last_attempt_at = :now WHERE block_x = :x AND block_y = :y")
                .setParameter("now", SQL_TIME.format(now))
                .setParameter("x", block.x())
                .setParameter("y", block.y())
                .executeUpdate();
    }

    /** The stored answer (gzip-compressed JSON), if any. */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Optional<byte[]> find(Block block) {
        List<Object> rows = entityManager.createNativeQuery(
                "SELECT data FROM map_block WHERE block_x = :x AND block_y = :y AND data IS NOT NULL")
                .setParameter("x", block.x())
                .setParameter("y", block.y())
                .getResultList();
        return rows.stream().findFirst().map(MapBlockRepository::bytes);
    }

    /** Every block the server knows: true when its data is stored, false when it is still to download. */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public java.util.Map<Block, Boolean> knownBlocks() {
        List<Object[]> rows = entityManager.createNativeQuery("SELECT block_x, block_y, (data IS NOT NULL) FROM map_block").getResultList();
        java.util.Map<Block, Boolean> known = new java.util.HashMap<>();
        for (Object[] row : rows) {
            known.put(new Block(((Number) row[0]).intValue(), ((Number) row[1]).intValue()), ((Number) row[2]).intValue() != 0);
        }
        return known;
    }

    /** [wanted blocks, stored blocks, stored bytes, oldest download as text or null]. */
    @Transactional(readOnly = true)
    public Object[] summary() {
        return (Object[]) entityManager.createNativeQuery(
                "SELECT COUNT(*), COALESCE(SUM(data IS NOT NULL), 0), COALESCE(SUM(LENGTH(data)), 0), CAST(MIN(fetched_at) AS CHAR) FROM map_block")
                .getSingleResult();
    }

    private static byte[] bytes(Object value) {
        if (value instanceof byte[] array) {
            return array;
        }
        if (value instanceof java.sql.Blob blob) {
            try {
                return blob.getBytes(1, (int) blob.length());
            } catch (java.sql.SQLException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new IllegalStateException("unexpected type for map_block.data: " + value.getClass());
    }
}
