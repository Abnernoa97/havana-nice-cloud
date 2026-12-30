package com.havananice.cloud

import android.content.Context

/** Candidate native read-only photo library; no WebView renderer, bridge,
 * remote request, arbitrary filesystem path or photo mutation. A future
 * native UI must discard displayed data when this session becomes invalid. */
internal class NativeOfflineLibrary private constructor(
    private val app:Context,
    private val store:NativePhotoStore,
    private val catalog:NativePhotoStore.PhotoCatalog,
    private val proof:NativeOfflineAccess.ReaderProof,
    private val rows:List<NativePhotoIdentity>,
    private val videos:Map<String,NativeOriginalMedia>,
    private val hierarchy:NativeOfflineHierarchy?
) {
    private val photosByKey=rows.associateBy{it.mediaKey}
    private val videosByKey=videos.values.associateBy{it.mediaKey}
    private val allowedIdentities=rows.toHashSet()
    @Volatile private var ended=false
    fun close(){ended=true}
    fun deviceOwned():Boolean=proof.deviceOwned
    // A new committed catalog may replace this session only for the same
    // device credential. An account change is not an ordinary refresh.
    fun acceptsReplacement(other:NativeOfflineLibrary):Boolean =
        proof.deviceOwned&&other.proof.deviceOwned&&
            proof.credentialWitness==other.proof.credentialWitness&&other.current()
    fun syncTicket():String? =
        if(proof.deviceOwned&&current())NativePhotoQueueController.deviceTicketFor(proof.credentialWitness) else null
    fun current():Boolean {
        if(ended)return false
        val valid=runCatching {
            proof==NativeOfflineAccess.readerProof(app)&&store.photoCatalog()==catalog&&
                proof.allows(catalog,NativeOfflineAccess.bindingForReader(app,proof),
                    NativeDeviceCredential.recordWitness(app),
                    NativeOfflineNetwork(app).connectionIdentity()==null,
                    NativeOfflinePreferences.read(app)?.enabled==true)
        }.getOrDefault(false)
        if(!valid)ended=true
        return valid&&!ended
    }
    /** Catalog identities, not an assertion that their bodies are saved. */
    fun page(offset:Int,limit:Int):List<NativePhotoIdentity>? {
        if(offset<0||limit !in 1..64||offset>rows.size||!current())return null
        val result=rows.subList(offset,minOf(rows.size,offset+limit)).toList()
        return result.takeIf{current()}
    }
    /** Bounded hierarchy projections only under this same current proof.
     * Null means unavailable/invalid; flat photo and video access is retained. */
    fun folderChildren(parent:String?,offset:Int,limit:Int):NativeOfflineHierarchy.Page<NativeOfflineHierarchy.Folder>? {
        if(!current())return null
        return hierarchy?.children(parent,offset,limit)?.takeIf{current()}
    }
    fun folderMediaKeys(parent:String?,offset:Int,limit:Int):NativeOfflineHierarchy.Page<String>? {
        if(!current())return null
        return hierarchy?.media(parent,offset,limit)?.takeIf{current()}
    }
    /** First four directly assigned, attested photo identities for a folder
     * cover. Bounded metadata only; each actual image still goes through read. */
    fun folderCoverIds(key:String):List<NativePhotoIdentity> {
        if(!current())return emptyList()
        val keys=hierarchy?.media(key,0,64)?.rows.orEmpty()
        return keys.mapNotNull(photosByKey::get).take(4).takeIf{current()}.orEmpty()
    }
    fun unplacedMediaKeys(offset:Int,limit:Int):NativeOfflineHierarchy.Page<String>? {
        if(!current())return null
        return hierarchy?.unplaced(offset,limit)?.takeIf{current()}
    }

    sealed interface FolderItem {
        data class Child(val folder:NativeOfflineHierarchy.Folder):FolderItem
        data class Photo(val id:NativePhotoIdentity):FolderItem
        data class Video(val media:NativeOriginalMedia,val registered:Boolean):FolderItem
    }
    data class FolderPage(val folder:NativeOfflineHierarchy.Folder?,val rows:List<FolderItem>,
        val more:Boolean,val hasUnplaced:Boolean)
    fun folderViewPage(parent:String?,unplacedOnly:Boolean,offset:Int,limit:Int):FolderPage?=runCatching {
        if(!current())return null
        val tree=hierarchy?:return null
        val entries=tree.entries(parent,unplacedOnly,offset,limit)?:return null
        val containsVideo=entries.rows.any{it is NativeOfflineHierarchy.Entry.Media&&videosByKey.containsKey(it.key)}
        val registered=if(containsVideo)store.originals.reconcileRows(proof.grant.binding)
            .asSequence().filter{it.kind==NativeOfflineFiles.Kind.VIDEO}.map{it.id}.toHashSet()
            else emptySet()
        val items=entries.rows.map{entry->
            when(entry){
                is NativeOfflineHierarchy.Entry.Child->FolderItem.Child(entry.folder)
                is NativeOfflineHierarchy.Entry.Media->{
                    val photo=photosByKey[entry.key]
                    if(photo!=null)FolderItem.Photo(photo)
                    else {val media=checkNotNull(videosByKey[entry.key]);FolderItem.Video(media,media.storageId() in registered)}
                }
            }
        }
        FolderPage(parent?.let(tree::folder),items,entries.more,tree.hasUnplaced()).takeIf{current()}
    }.getOrNull()

    data class VideoPage(val rows:List<NativeOriginalMedia>,val more:Boolean)
    /** List only unexpired, same-session receipts matching this exact
     * catalog. A registered receipt is NOT a verified playable body: full
     * integrity is checked at open, not by scanning every video on entry. */
    fun videoPage(offset:Int,limit:Int):VideoPage? =
        if(limit in 1..64)videoProjection(offset,limit)else null
    /** Rebuild only the already loaded prefix, without replacing the visible
     * gallery until the new local projection is ready. */
    fun videoPrefix(limit:Int):VideoPage? =
        if(limit in 1..4096)videoProjection(0,limit)else null
    private fun videoProjection(offset:Int,limit:Int):VideoPage?=runCatching {
        if(offset<0||!current())return null
        val registered=store.originals.reconcileRows(proof.grant.binding)
            .asSequence().filter{it.kind==NativeOfflineFiles.Kind.VIDEO}
            .map{it.id}.toHashSet()
        if(!current())return null
        val matches=videos.entries.asSequence().filter{it.key in registered}.map{it.value}
            .drop(offset).take(limit+1).toList()
        VideoPage(matches.take(limit),matches.size>limit).takeIf{current()}
    }.getOrNull()
    /** Exact attested video metadata only. Not a receipt or playback grant.
     * No audio admission from the photo/video bootstrap. */
    fun videoIdentity(id:String):NativeOriginalMedia? {
        if(!current()||!NativeOfflineFiles.validDigest(id))return null
        return videos[id]?.takeIf{current()}
    }
    /** A video handoff keeps its exact proof independently from the gallery
     * Activity lifecycle. It never outlives observed proof invalidation. A
     * gallery close on player launch is not a logout. Trusted native only. */
    internal class VideoAdmission(
        val media:NativeOriginalMedia,
        private val app:Context,
        private val catalog:NativePhotoStore.PhotoCatalog,
        private val proof:NativeOfflineAccess.ReaderProof
    ) {
        val binding:String get()=proof.grant.binding
        val deviceOwned:Boolean get()=proof.deviceOwned
        @Volatile private var ended=false
        fun current():Boolean {
            if(ended)return false
            val valid=runCatching {
                NativePhotoQueueFeature.ENABLED&&media.kind==NativeOfflineFiles.Kind.VIDEO&&
                    proof==NativeOfflineAccess.readerProof(app)&&NativePhotoStore.get(app).photoCatalog()==catalog&&
                    proof.allows(catalog,NativeOfflineAccess.bindingForReader(app,proof),
                        NativeDeviceCredential.recordWitness(app),
                        NativeOfflineNetwork(app).connectionIdentity()==null,
                        NativeOfflinePreferences.read(app)?.enabled==true)
            }.getOrDefault(false)
            if(!valid)ended=true
            return valid&&!ended
        }
    }
    fun videoAdmission(id:String):VideoAdmission? {
        val media=videoIdentity(id)?:return null
        val admission=VideoAdmission(media,app,catalog,proof)
        return admission.takeIf{current()&&it.current()}
    }
    /** Return only exact, physically verified, catalog-matched photo bytes.
     * Bounded by the existing image admission ceiling; no raw file escapes. */
    fun read(identity:NativePhotoIdentity):Pair<String,ByteArray>? {
        if(!current()||identity.kind !in setOf("thumbnail","preview")||
            identity.copy(kind="thumbnail") !in allowedIdentities)return null
        return runCatching {
            val opened=store.openChunkRead(identity)?:return null
            opened.third.use { input ->
                if(!current()||opened.second !in 1..NativePhotoFiles.MAX_IMAGE_BYTES)return null
                val bytes=ByteArray(opened.second.toInt())
                var offset=0
                while(offset<bytes.size){
                    val count=input.read(bytes,offset,minOf(65536,bytes.size-offset))
                    if(count<=0)return null
                    offset+=count
                }
                if(input.read()!=-1||!current())null else opened.first to bytes
            }
        }.getOrNull()
    }
    companion object {
        /** Cheap startup admission only: never reads a full catalog or body.
         * The Activity must still open/revalidate the exact catalog itself. */
        fun canOffer(context:Context):Boolean=runCatching {
            if(!NativePhotoQueueFeature.ENABLED)return false
            val app=context.applicationContext
            val proof=NativeOfflineAccess.readerProof(app)?:return false
            proof.allows(NativePhotoStore.get(app).photoCatalog(),
                NativeOfflineAccess.bindingForReader(app,proof),NativeDeviceCredential.recordWitness(app),
                NativeOfflineNetwork(app).connectionIdentity()==null,
                NativeOfflinePreferences.read(app)?.enabled==true)
        }.getOrDefault(false)

        /** Open only when no validated network exists. A matching/absent cookie
         * is not itself a grant; an opaque current credential record and exact
         * opt-in catalog proof must already have been admitted online. */
        fun open(context:Context):NativeOfflineLibrary?=runCatching {
            if(!NativePhotoQueueFeature.ENABLED)return null
            val app=context.applicationContext
            val store=NativePhotoStore.get(app)
            val catalog=store.photoCatalog()?:return null
            val proof=NativeOfflineAccess.readerProof(app)?:return null
            fun current()=proof==NativeOfflineAccess.readerProof(app)&&store.photoCatalog()==catalog&&
                proof.allows(catalog,NativeOfflineAccess.bindingForReader(app,proof),
                    NativeDeviceCredential.recordWitness(app),
                    NativeOfflineNetwork(app).connectionIdentity()==null,
                    NativeOfflinePreferences.read(app)?.enabled==true)
            if(!current()||NativeDeviceCredential.read(app).token==null||!current())return null
            // The planner calls its guard for every row. Batch the local
            // proof checks, then recheck before publishing ANY catalog data.
            var lastCheck=android.os.SystemClock.elapsedRealtime()
            var admitted=true
            fun parseCurrent():Boolean {
                val now=android.os.SystemClock.elapsedRealtime()
                if(admitted&&now-lastCheck>=100L){admitted=current();lastCheck=now}
                return admitted
            }
            val keys=HashSet<String>()
            val videos=LinkedHashMap<String,NativeOriginalMedia>()
            val projection=NativePhotoPlanner.catalogRowsWithFolders(store,catalog,::parseCurrent,includeOfflineVideo=true)
            val placements=ArrayList<NativeOfflineHierarchy.Placement>()
            val rows=projection.rows.mapNotNull{row->
                check(row.key.isNotBlank()&&keys.add(row.key)&&parseCurrent())
                row.offlineVideo?.let{check(videos.put(it.storageId(),it)==null)}
                if(row.offlineVideo!=null||(!row.trashed&&row.mime.startsWith("image/")))
                    placements.add(NativeOfflineHierarchy.Placement(row.key,row.offlineFolderKey,row.offlineFolderKnown))
                if(row.trashed||!row.mime.startsWith("image/"))null else
                    NativePhotoIdentity(row.accountId.orEmpty(),row.key,row.revision,"thumbnail")
                        .also{check(it.valid())}
            }
            val hierarchy=NativeOfflineHierarchy.build(projection.folders,placements)
            NativeOfflineLibrary(app,store,catalog,proof,rows,videos,hierarchy).takeIf{admitted&&current()}
        }.getOrNull()
    }
}

