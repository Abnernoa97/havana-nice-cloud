package com.havananice.cloud

/** Pure shared-volume admission math; subtraction avoids overflow. */
internal object NativeOriginalPolicy {
    const val MIB = 1024L * 1024
    const val GIB = 1024L * MIB
    const val DEFAULT_QUOTA = 2L * GIB
    const val DEFAULT_HOURS = 48
    const val LEASE_MS = 24L * 60 * 60 * 1000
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
    /** Cheap positive confirmation for small video inventories. A null or
     * changed identity is NOT evidence for deleting a receipt: the existing
     * complete-catalog reconciliation owns all such decisions. Errors escape
     * without a full scan. Large inventories retain the original single read. */
    fun maintenanceCatalog(
        copies: List<Pair<String,String>>,
        readIdentity: (String) -> String?,
        readFull: () -> Map<String,String?>
    ): Map<String,String?> {
        val expected = copies.groupBy({ it.first }, { it.second })
        if (expected.size > 32 || expected.values.any { ids -> ids.distinct().size != 1 })
            return readFull()
        val confirmed = linkedMapOf<String,String?>()
        for ((key,ids) in expected) {
            val current = readIdentity(key)
            if (current == null || current != ids.first()) return readFull()
            confirmed[key] = current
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
