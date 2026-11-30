package com.havananice.cloud

import android.content.Context
import java.util.UUID

/** A single-use process-local capability. WebView sees only receipt IDs; the
 * non-exported player receives a random grant, never a supplied filesystem path.
 * Losing the process requires reopening through the authenticated bridge. */
internal object NativeOriginalPlayback {
    data class Grant(val copy: NativeOriginalInventory.Playback, val connection: String?, val issued: Long, val network: NativeOfflineNetwork)
    private var pending: Pair<String,Grant>? = null

    fun authorize(context: Context, id: String): String? {
        val network = NativeOfflineNetwork(context)
        val session = network.sessionCookie() ?: return null
        val binding = NativeOriginalSelection.fingerprint(session)
        val inventory = NativePhotoStore.get(context).originals
        val copy = inventory.playback(id,binding) ?: return null
        val connection = network.connectionIdentity()
        if (connection != null) {
            val valid = { network.connectionIdentity() == connection && network.sessionCookie() == session }
            val auth = NativeOriginalAuthorization(network,false,valid)
            val snapshot = inventory.reconcileRows(binding)
            try {
                if (!auth.matchesCatalog(copy.media,binding)) {
                    if (valid()) inventory.revokeSnapshot(snapshot.filter { it.id == id })
                    return null
                }
            } catch (_: NativeOriginalUnauthorized) {
                if (valid()) inventory.revokeSnapshot(snapshot)
                return null
            } catch (_: Exception) { return null }
        }
        val grant = Grant(copy,connection,android.os.SystemClock.elapsedRealtime(),network)
        if (!allowed(context,grant)) return null
        return synchronized(this) {
            val token = UUID.randomUUID().toString()
            pending = token to grant
            token
        }
    }

    @Synchronized
    fun consume(token: String): Grant? {
        val entry = pending ?: return null
        if (entry.first != token) return null
        pending = null
        return entry.second.takeIf { android.os.SystemClock.elapsedRealtime() - it.issued in 0..30_000L }
    }

    /** Expiry, logout and a changed validated network close an active local
     * player. Reopen performs catalog revalidation on the recovered connection. */
    fun allowed(context: Context, grant: Grant): Boolean {
        val network = grant.network
        val cookie = network.sessionCookie() ?: return false
        val copy = grant.copy
        return copy.expires > System.currentTimeMillis() &&
            NativeOriginalSelection.fingerprint(cookie) == copy.binding &&
            NativePhotoStore.get(context).originals.playbackEpoch == copy.epoch &&
            network.connectionIdentity() == grant.connection &&
            copy.file.isFile && copy.file.length() == copy.media.bytes
    }
}
