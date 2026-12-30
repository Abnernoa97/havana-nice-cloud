package com.havananice.cloud

import java.util.Locale

/** Immutable identity of an explicitly selected ORIGINAL from a fresh,
 * authenticated catalog. Construction validates metadata, not authorization.
 * No route, credential or filesystem path is accepted from the catalog. */
internal data class NativeOriginalMedia private constructor(
    val kind: NativeOfflineFiles.Kind,
    val accountId: String,
    val mediaKey: String,
    val remoteId: String,
    val revision: String,
    val mime: String,
    val bytes: Long,
    val sourceSha: String?,
    val displayName: String,
) {
    fun storageId(): String {
        val fields = listOf(kind.name, accountId, mediaKey, remoteId, revision, mime,
            bytes.toString(), sourceSha.orEmpty())
        return NativeOfflineFiles.sha256(fields.joinToString("") {
            it.length.toString() + ":" + it
        }.toByteArray(Charsets.UTF_8))
    }

    companion object {
        private fun validField(value: String) = value.isNotBlank() &&
            value.length <= 512 && value.none { it.isISOControl() } && value != "null"

        /** Standalone video identity from the exact, locally attested bootstrap.
         * Reuse canonical original identity; never synthesize a video revision
         * from the photo planner's fallback. Audio has a separate catalog. */
        fun fromOfflineVideoCatalog(accountId:String?,mediaKey:String?,remoteId:String?,
                                    modified:String?,uploaded:String?,name:String?,mime:String?,
                                    bytes:Long?,sha:String?,trashed:Boolean):NativeOriginalMedia? {
            fun field(value:String?)=value?.takeUnless{it.isBlank()||it=="null"}
            val revision=field(modified)?:field(uploaded)?:return null
            return fromCatalog(NativeOfflineFiles.Kind.VIDEO,field(accountId).orEmpty(),
                field(mediaKey).orEmpty(),field(remoteId).orEmpty(),revision,
                field(name).orEmpty(),field(mime).orEmpty(),bytes?:return null,field(sha),trashed)
        }

        /** Video revision = driveModifiedAt or uploadedAt; audio = uploadedAt.
         * No synthetic revision for originals. Audio uses the existing 3 GB
         * admission policy. Missing remote SHA is explicit, never fabricated. */
        fun fromCatalog(kind: NativeOfflineFiles.Kind, accountId: String, mediaKey: String,
                        remoteId: String, revision: String, name: String, mime: String,
                        bytes: Long, sourceSha: String?, trashed: Boolean): NativeOriginalMedia? {
            if (trashed || bytes <= 0 ||
                !listOf(accountId, mediaKey, remoteId, revision, name).all(::validField)) return null
            val canonicalMime = when (kind) {
                NativeOfflineFiles.Kind.PHOTO -> return null
                NativeOfflineFiles.Kind.VIDEO -> mime.trim().lowercase(Locale.ROOT)
                    .takeIf { it.matches(Regex("video/[a-z0-9.+-]{1,80}")) } ?: return null
                NativeOfflineFiles.Kind.AUDIO -> NativeAudioPolicy.canonicalMime(name, bytes, mime) ?: return null
            }
            val digest = sourceSha?.lowercase(Locale.ROOT)
            if (digest != null && !NativeOfflineFiles.validDigest(digest)) return null
            return NativeOriginalMedia(kind, accountId, mediaKey, remoteId, revision,
                canonicalMime, bytes, digest, name)
        }
    }
}
