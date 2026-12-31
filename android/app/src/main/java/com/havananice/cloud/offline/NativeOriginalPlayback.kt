package com.havananice.cloud

import android.content.Context
import java.util.UUID

/** A single-use process-local capability. WebView sees only receipt IDs; the
 * non-exported player receives a random grant, never a supplied filesystem path.
 * Losing the process requires reopening through the authenticated bridge. */
internal object NativeOriginalPlayback {
    /** Losing connectivity cannot invalidate an already authenticated private
     * body by itself. Re-entering a validated network after observed offline,
     * or switching networks, requires a fresh remote authorization. */
    internal class ConnectionWindow(private val initial: String?) {
        private var offlineSeen=initial==null
        private var ended=false
        @Synchronized fun allows(current:String?):Boolean {
            if(ended)return false
            if(current==null){
                offlineSeen=true
                return true
            }
            if(offlineSeen||current!=initial){
                ended=true
                return false
            }
            return true
        }
    }

    class OfflineVideo(val admission:NativeOfflineLibrary.VideoAdmission,val snapshot:NativeOriginalInventory.OfflinePlayback) {
        @Volatile private var ended=false
        fun allows(check:()->Boolean):Boolean {
            if(ended)return false
            val valid=runCatching(check).getOrDefault(false)
            if(!valid)ended=true
            return valid&&!ended
        }
    }

    data class Grant(val copy: NativeOriginalInventory.Playback, val connection: String?, val issued: Long, val network: NativeOfflineNetwork,
                     val offlineVideo:OfflineVideo?=null) {
        val connectionWindow=ConnectionWindow(connection)
    }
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

    /** Device-owned player handoff, also used by the installed original gallery.
     * No cookie alone, no HTTP, no arbitrary ID outside the attested catalog.
     * The bridge must independently enforce trusted origin and revocation barriers. */
    fun authorizeOfflineVideo(context:Context,library:NativeOfflineLibrary,id:String):String?=runCatching {
        if(!NativePhotoQueueFeature.ENABLED)return null
        val admission=library.videoAdmission(id)?:return null
        val inventory=NativePhotoStore.get(context).originals
        val snapshot=inventory.offlinePlayback(admission.media,admission.binding){library.current()&&admission.current()}?:return null
        val grant=Grant(snapshot.copy,null,android.os.SystemClock.elapsedRealtime(),NativeOfflineNetwork(context),
            OfflineVideo(admission,snapshot))
        if(!library.current()||!allowed(context,grant))return null
        synchronized(this) {
            val token=UUID.randomUUID().toString()
            pending=token to grant
            token
        }
    }.getOrNull()

    /** Cancel only this unused handoff, never a different pending grant. */
    @Synchronized
    fun discard(token:String) {
        if(pending?.first==token)pending=null
    }

    @Synchronized
    fun consume(token: String): Grant? {
        val entry = pending ?: return null
        if (entry.first != token) return null
        pending = null
        return entry.second.takeIf { android.os.SystemClock.elapsedRealtime() - it.issued in 0..30_000L }
    }

    /** Expiry, logout, revocation and an unvalidated new network close the
     * player. An already granted file may continue on loss of connectivity
     * with the same session, epoch, expiry and body. Reopen revalidates online. */
    fun allowed(context: Context, grant: Grant): Boolean {
        val standalone=grant.offlineVideo
        if(standalone!=null)return standalone.allows {
            val admission=standalone.admission
            val snapshot=standalone.snapshot
            grant.copy==snapshot.copy&&grant.copy.binding==admission.binding&&
                grant.copy.media.storageId()==admission.media.storageId()&&
                admission.current()&&(admission.deviceOwned||grant.connectionWindow.allows(grant.network.connectionIdentity()))&&
                NativePhotoStore.get(context).originals.offlinePlaybackCurrent(snapshot)&&admission.current()
        }
        val network = grant.network
        val cookie = network.sessionCookie() ?: return false
        val copy = grant.copy
        return copy.expires > System.currentTimeMillis() &&
            NativeOriginalSelection.fingerprint(cookie) == copy.binding &&
            NativePhotoStore.get(context).originals.playbackEpoch == copy.epoch &&
            grant.connectionWindow.allows(network.connectionIdentity()) &&
            copy.file.isFile && copy.file.length() == copy.bodyBytes
    }
}

