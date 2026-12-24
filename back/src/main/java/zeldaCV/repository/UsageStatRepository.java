package zeldaCV.repository;

import java.time.LocalDate;
import java.util.List;

import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

/**
 * Daily usage counters (table usage_stat, created by Flyway). Plain SQL on purpose: the table is
 * only ever incremented and summed, an entity would add nothing.
 */
@Repository
public class UsageStatRepository {

    @PersistenceContext
    private EntityManager entityManager;

    /**
     * Adds one to the counter of that day. A counter that does not exist yet is created, unless the
     * day already has maxCountersPerDay different counters.
     */
    @Transactional
    public void increment(LocalDate day, String category, String name, int maxCountersPerDay) {
        int updated = entityManager.createNativeQuery(
                "UPDATE usage_stat SET hits = hits + 1 WHERE day = :day AND category = :category AND name = :name")
                .setParameter("day", day.toString())
                .setParameter("category", category)
                .setParameter("name", name)
                .executeUpdate();
        if (updated > 0) {
            return;
        }

        Number counters = (Number) entityManager.createNativeQuery("SELECT COUNT(*) FROM usage_stat WHERE day = :day")
                .setParameter("day", day.toString())
                .getSingleResult();
        if (counters.intValue() >= maxCountersPerDay) {
            return;
        }

        // ON DUPLICATE KEY: two visitors may create the same counter at the same time
        entityManager.createNativeQuery(
                "INSERT INTO usage_stat (day, category, name, hits) VALUES (:day, :category, :name, 1) "
                        + "ON DUPLICATE KEY UPDATE hits = hits + 1")
                .setParameter("day", day.toString())
                .setParameter("category", category)
                .setParameter("name", name)
                .executeUpdate();
    }

    /**
     * Same as increment(), but the limit of new counters is counted inside the category: used for
     * the counters the server creates itself, which must not take the room of the others.
     */
    @Transactional
    public void incrementInCategory(LocalDate day, String category, String name, int maxCountersOfCategoryPerDay) {
        int updated = entityManager.createNativeQuery(
                "UPDATE usage_stat SET hits = hits + 1 WHERE day = :day AND category = :category AND name = :name")
                .setParameter("day", day.toString())
                .setParameter("category", category)
                .setParameter("name", name)
                .executeUpdate();
        if (updated > 0) {
            return;
        }
        Number counters = (Number) entityManager.createNativeQuery(
                "SELECT COUNT(*) FROM usage_stat WHERE day = :day AND category = :category")
                .setParameter("day", day.toString())
                .setParameter("category", category)
                .getSingleResult();
        if (counters.intValue() >= maxCountersOfCategoryPerDay) {
            return;
        }
        entityManager.createNativeQuery(
                "INSERT INTO usage_stat (day, category, name, hits) VALUES (:day, :category, :name, 1) "
                        + "ON DUPLICATE KEY UPDATE hits = hits + 1")
                .setParameter("day", day.toString())
                .setParameter("category", category)
                .setParameter("name", name)
                .executeUpdate();
    }

    /** Rows of [category, name, total hits] since that day, most frequent first inside each category. */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<Object[]> totalsSince(LocalDate from) {
        return entityManager.createNativeQuery(
                "SELECT category, name, SUM(hits) AS total FROM usage_stat WHERE day >= :from "
                        + "GROUP BY category, name ORDER BY category, total DESC, name")
                .setParameter("from", from.toString())
                .getResultList();
    }

    /** Rows of [day as yyyy-MM-dd, category, total hits] since that day, for the given category. */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<Object[]> dailySince(LocalDate from, String category) {
        return entityManager.createNativeQuery(
                "SELECT CAST(day AS CHAR), category, SUM(hits) FROM usage_stat "
                        + "WHERE day >= :from AND category = :category GROUP BY day, category ORDER BY day")
                .setParameter("from", from.toString())
                .setParameter("category", category)
                .getResultList();
    }

    @Transactional
    public int deleteBefore(LocalDate limit) {
        return entityManager.createNativeQuery("DELETE FROM usage_stat WHERE day < :limit")
                .setParameter("limit", limit.toString())
                .executeUpdate();
    }
}
