package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase

/** Called only by the inventory under the existing SQLite owner monitor. No independent scheduler or storage owner. */
internal class NativeOriginalCleanup(private val originalPaths: NativeOriginalFilePaths) {
    /** Remove receipts first; expired/failed-to-delete bytes are never playable.
     * Only exact known private filenames are deleted, not Drive or Media3. */
    fun pruneCopies(db: SQLiteDatabase, now: Long) {
        val expired = db.query("original_copies", arrayOf("id","kind","file_name"),
            "expires_at<=?", arrayOf(now.toString()), null, null, null, "64").use { cursor ->
            buildList { while (cursor.moveToNext()) add(Triple(cursor.getString(0),cursor.getString(1),cursor.getString(2))) }
        }
        for ((id, kind, name) in expired) {
            if (db.delete("original_copies","id=? AND expires_at<=?",arrayOf(id,now.toString())) == 1) {
                val type = if (kind == "video") NativeOfflineFiles.Kind.VIDEO else NativeOfflineFiles.Kind.AUDIO
                runCatching { originalPaths.resolve(type,name)?.delete() }
            }
        }
    }

    fun reclaimOriginalOrphans(db: SQLiteDatabase, now: Long) {
        val referenced = db.query("original_copies",arrayOf("file_name"),null,null,null,null,null).use {
            buildSet { while (it.moveToNext()) add(it.getString(0)) }
        }
        var removed = 0
        for (kind in listOf(NativeOfflineFiles.Kind.VIDEO,NativeOfflineFiles.Kind.AUDIO)) {
            val dir = originalPaths.directory(kind)
            for (file in dir.listFiles().orEmpty()) {
                if (removed >= 32) return
                if (!NativeOriginalPolicy.reclaimable(file.name,kind,referenced,file.lastModified(),now)) continue
                if (!file.isFile || java.nio.file.Files.isSymbolicLink(file.toPath()) ||
                    file.canonicalFile.parentFile != dir.canonicalFile) continue
                if (file.delete()) removed++
            }
        }
    }

    /** Called only after durable revocation, under the existing owner monitor. */
    fun deleteRevokedBodies(): Boolean {
        var ok = true
        for (kind in listOf(NativeOfflineFiles.Kind.VIDEO,NativeOfflineFiles.Kind.AUDIO)) {
            val dir = originalPaths.directory(kind)
            val files = dir.listFiles() ?: if (!dir.exists()) continue else { ok = false; continue }
            for (file in files) {
                val valid = originalPaths.resolve(kind,file.name) ?: continue
                if (!valid.delete()) ok = false
            }
        }
        return ok
    }
}
