package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase
import java.util.UUID

/** Additive schema migrations, invoked only by the existing NativePhotoStore owner. */
internal object NativeOriginalSchema {
    // Additive metadata only; photo tables and existing receipts unchanged.
    fun migrateCompressed(db: SQLiteDatabase) {
        db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_mime TEXT")
        db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_bytes INTEGER")
        db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_sha256 TEXT")
    }
    fun migratePlayback(db: SQLiteDatabase) {
        db.execSQL("ALTER TABLE original_copies ADD COLUMN session_binding TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE original_copies ADD COLUMN display_name TEXT NOT NULL DEFAULT ''")
        // Unpublished pre-v8 originals have no session proof. Expire them,
        // retaining photo tables and all remote source data.
        db.execSQL("UPDATE original_copies SET expires_at=0 WHERE session_binding=''")
        db.execSQL("CREATE INDEX original_session ON original_copies(session_binding,kind,expires_at)")
    }
    fun migrateGuard(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE original_guard(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT NOT NULL)")
        db.execSQL("INSERT INTO original_guard(id,generation) VALUES (1,?)", arrayOf(UUID.randomUUID().toString()))
        // v6 was an unpublished candidate: stale leases cannot authorize v7.
        db.delete("original_leases", null, null)
    }
    fun migrate(db: SQLiteDatabase) {
        db.execSQL("ALTER TABLE original_copies ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0")
        db.execSQL("""
            CREATE TABLE original_policy(
                kind TEXT PRIMARY KEY CHECK(kind IN ('video','audio')),
                max_bytes INTEGER NOT NULL CHECK(max_bytes IN (536870912,2147483648,5368709120)),
                retention_hours INTEGER NOT NULL CHECK(retention_hours IN (24,48,72))
            )
        """.trimIndent())
        db.execSQL("INSERT INTO original_policy VALUES ('video',2147483648,48),('audio',2147483648,48)")
        db.execSQL("""
            CREATE TABLE original_leases(
                id TEXT PRIMARY KEY NOT NULL,
                ticket TEXT NOT NULL UNIQUE,
                kind TEXT NOT NULL CHECK(kind IN ('video','audio')),
                bytes INTEGER NOT NULL CHECK(bytes>0),
                deadline INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX original_expiry ON original_copies(expires_at)")
    }
}
