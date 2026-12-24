package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase

/** Schema only. NativePhotoStore remains the single SQLiteOpenHelper and transaction owner. */
internal object NativePhotoSchema {
    fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE photo_copies (
                id TEXT PRIMARY KEY NOT NULL,
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                revision TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('thumbnail','preview')),
                mime TEXT NOT NULL,
                bytes INTEGER NOT NULL CHECK(bytes > 0),
                sha256 TEXT NOT NULL,
                file_name TEXT NOT NULL UNIQUE,
                verified_at INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX photo_identity ON photo_copies(account_id,media_key,kind)")
        createRepairQueue(db)
        createRepairPolicy(db)
        addPhotoQuota(db)
        createOriginalInventory(db)
        NativeOriginalSchema.migrate(db)
        NativeOriginalSchema.migrateGuard(db)
        NativeOriginalSchema.migratePlayback(db)
        NativeOriginalSchema.migrateCompressed(db)
        createPhotoCatalog(db)
        widenPhotoQuota(db, true)
    }

    private fun createRepairQueue(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE photo_repairs (
                id TEXT PRIMARY KEY NOT NULL,
                ticket TEXT NOT NULL,
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                revision TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('thumbnail','preview')),
                bytes INTEGER NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            )
        """.trimIndent())
    }

    private fun createRepairPolicy(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE photo_repair_policy (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)))")
        // Preserve v2 behavior; new jobs still require an authenticated web opt-in.
        db.execSQL("INSERT INTO photo_repair_policy (id,enabled) VALUES (1,1)")
    }

    private fun addPhotoQuota(db: SQLiteDatabase) {
        db.execSQL("ALTER TABLE photo_repair_policy ADD COLUMN max_photo_bytes INTEGER NOT NULL DEFAULT 134217728 CHECK(max_photo_bytes IN (33554432,67108864,134217728))")
    }

    private fun widenPhotoQuota(db: SQLiteDatabase, fresh: Boolean = false) {
        db.execSQL("CREATE TABLE photo_repair_policy_next (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), max_photo_bytes INTEGER NOT NULL DEFAULT 2147483648 CHECK(max_photo_bytes IN (33554432,67108864,134217728,536870912,2147483648,5368709120,10737418240)))")
        db.execSQL("INSERT INTO photo_repair_policy_next (id,enabled,max_photo_bytes) SELECT id,enabled," +
            (if (fresh) "2147483648" else "max_photo_bytes") + " FROM photo_repair_policy")
        db.execSQL("DROP TABLE photo_repair_policy")
        db.execSQL("ALTER TABLE photo_repair_policy_next RENAME TO photo_repair_policy")
    }

    /** Additive receipt schema for selected originals, in the existing DB.
     * Separate table permits large original sizes without loosening photo rules.
     * No original files are admitted until authorization/reservation is wired. */
    private fun createOriginalInventory(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE original_copies (
                id TEXT PRIMARY KEY NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('video','audio')),
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                remote_id TEXT NOT NULL,
                revision TEXT NOT NULL,
                mime TEXT NOT NULL,
                bytes INTEGER NOT NULL CHECK(bytes > 0),
                source_sha256 TEXT,
                sha256 TEXT NOT NULL CHECK(length(sha256)=64),
                file_name TEXT NOT NULL UNIQUE,
                verified_at INTEGER NOT NULL,
                CHECK(source_sha256 IS NULL OR source_sha256=sha256),
                CHECK((kind='video' AND mime LIKE 'video/%') OR
                    (kind='audio' AND mime IN ('audio/mpeg','audio/mp4') AND bytes<=3000000000))
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX original_identity ON original_copies(kind,account_id,media_key,revision)")
    }

    private fun createPhotoCatalog(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE photo_catalog (
                id INTEGER PRIMARY KEY CHECK(id=1),
                etag TEXT NOT NULL,
                sha256 TEXT NOT NULL CHECK(length(sha256)=64),
                parts INTEGER NOT NULL CHECK(parts > 0),
                saved_at INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE photo_catalog_parts (
                part INTEGER PRIMARY KEY NOT NULL,
                payload BLOB NOT NULL
            )
        """.trimIndent())
    }

    fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        require(oldVersion in 1..10 && newVersion == 11) {
            "Missing native offline inventory migration $oldVersion -> $newVersion"
        }
        if (oldVersion == 1) createRepairQueue(db)
        if (oldVersion <= 2) createRepairPolicy(db)
        if (oldVersion <= 3) addPhotoQuota(db)
        if (oldVersion <= 4) createOriginalInventory(db)
        if (oldVersion <= 5) NativeOriginalSchema.migrate(db)
        if (oldVersion <= 6) NativeOriginalSchema.migrateGuard(db)
        if (oldVersion <= 7) NativeOriginalSchema.migratePlayback(db)
        if (oldVersion <= 8) NativeOriginalSchema.migrateCompressed(db)
        if (oldVersion <= 9) createPhotoCatalog(db)
        widenPhotoQuota(db)
    }
}
