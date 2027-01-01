package com.havananice.cloud

/** Pure shared-volume admission math; subtraction avoids overflow. */
internal object NativeOriginalPolicy {
    const val MIB = 1024L * 1024
    const val GIB = 1024L * MIB
    const val DEFAULT_QUOTA = 2L * GIB
    const val DEFAULT_HOURS = 48
    const val LEASE_MS = 24L * 60 * 60 * 1000
    const val PERMANENT_EXPIRY = 253402300799999L
    fun receiptExpiry(now:Long,hours:Int,compressed:Boolean,permanent:Boolean):Long =
        if(compressed||permanent) PERMANENT_EXPIRY else expiresAt(now,hours)
    fun validQuota(bytes: Long): Boolean = bytes in setOf(512L * MIB, DEFAULT_QUOTA, 5L * GIB)
    fun validHours(hours: Int): Boolean = hours in setOf(24, 48, 72)

    /** Only recognized private, aged, unreferenced original/temp names. */
    fun reclaimable(name: String, kind: NativeOfflineFiles.Kind, referenced: Set<String>,
                    modified: Long, now: Long): Boolean {
        if (kind == NativeOfflineFiles.Kind.PHOTO || name in referenced ||
            modified <= 0 || now < LEASE_MS || modified > now - LEASE_MS) return false
        return name.matches(Regex("[a-f0-9-]{36}\\.(?:tmp|" + kind.extension + ")"))
    }

    /** Unparseable matching rows are inconclusive, not proof of revocation. */
    fun revoked(id: String, key: String, catalog: Map<String,String?>): Boolean =
        !catalog.containsKey(key) || catalog[key]?.let { it != id } == true
    const val MAINTENANCE_BATCH_KEYS = 64
    data class MaintenanceRow(val key: String, val present: Boolean, val identity: String?)
    data class MaintenanceBatch(val revision: String, val rows: List<MaintenanceRow>)

    /** All requested keys must be accounted for at one revision. No full-catalog
     * fallback; an incomplete or changed response aborts before revocation. */
    fun maintenanceCatalog(
        keys: List<String>,
        readBatch: (List<String>, String?) -> MaintenanceBatch
    ): Map<String,String?> {
        var revision: String? = null
        val confirmed = linkedMapOf<String,String?>()
        for (batch in keys.distinct().chunked(MAINTENANCE_BATCH_KEYS)) {
            val snapshot = readBatch(batch,revision)
            if (!snapshot.revision.matches(Regex("[A-Za-z0-9_-]{1,128}")) ||
                (revision != null && snapshot.revision != revision) ||
                snapshot.rows.size != batch.size ||
                snapshot.rows.map { it.key }.toSet() != batch.toSet() ||
                snapshot.rows.any { !it.present && it.identity != null })
                throw java.io.IOException("maintenance_unconfirmed")
            for (row in snapshot.rows) if (row.present) confirmed[row.key] = row.identity
            revision = snapshot.revision
        }
        return confirmed
    }
    fun expiresAt(now: Long, hours: Int): Long {
        require(validHours(hours) && now >= 0 && now <= Long.MAX_VALUE - 72L * 3600000)
        return now + hours * 3600000L
    }
    fun fits(used: Long, reserved: Long, incoming: Long, quota: Long,
             free: Long, otherReservations: Long): Boolean {
        if (!validQuota(quota) || used < 0 || reserved < 0 || incoming <= 0 ||
            otherReservations < 0 || free < NativePhotoFiles.FREE_RESERVE_BYTES ||
            used > quota || reserved > quota - used) return false
        if (incoming > quota - used - reserved) return false
        val available = free - NativePhotoFiles.FREE_RESERVE_BYTES
        if (otherReservations > available || reserved > available - otherReservations) return false
        return incoming <= available - otherReservations - reserved
    }
}
