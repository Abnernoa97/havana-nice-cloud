package com.havananice.cloud

/** Pure selection. Exact provider/account/key/revision/kind receipts only.
 * Missing verified files, even with a receipt, remain pending.
 */
internal object NativePhotoPendingPlan {
    const val MAX_CATALOG_ITEMS = 200_000
    private const val THUMBNAIL_BURST=64
    private const val PREVIEW_BURST=8
    const val MAX_QUALITY_UPGRADES=8
    data class Row(val accountId:String?, val key:String, val revision:String,
        val mime:String, val trashed:Boolean, val source:NativePhotoSourcePolicy.Metadata=NativePhotoSourcePolicy.Metadata(),
        val offlineVideo:NativeOriginalMedia?=null,
        val offlineFolderKey:String?=null,val offlineFolderKnown:Boolean=true)
    data class Plan(val photos:Int, val thumbnailsReady:Int, val previewsReady:Int,
        val storedBytes:Long, val pending:List<NativePhotoIdentity>, val rows:Map<String,Row>,
        val catalogSha:String?=null,
        val upgrades:Map<NativePhotoIdentity,NativePhotoSourcePolicy.PreviewUpgrade> = emptyMap()) {
        private val pendingSet by lazy { pending.toHashSet() }
        fun isPending(identity:NativePhotoIdentity)=identity in pendingSet
    }

    fun select(rows:List<Row>, verified:Map<NativePhotoIdentity,Long>,
               previewDigests:Map<NativePhotoIdentity,String> = emptyMap(),
               qualityAllowed:((Row,NativePhotoIdentity,NativePhotoSourcePolicy.PreviewUpgrade)->Boolean)? = {_,_,_->true}):Plan {
        require(rows.size <= MAX_CATALOG_ITEMS)
        val keys=HashSet<String>()
        val photos=ArrayList<Row>()
        for (row in rows) {
            require(row.key.isNotBlank() && keys.add(row.key))
            if (!row.mime.startsWith("image/") || row.trashed) continue
            require(NativePhotoIdentity(row.accountId.orEmpty(),row.key,row.revision,"thumbnail").valid())
            photos.add(row)
        }
        val pending=ArrayList<NativePhotoIdentity>()
        val pendingThumbnails=ArrayList<NativePhotoIdentity>()
        val pendingPreviews=ArrayList<NativePhotoIdentity>()
        var thumbs=0
        var previews=0
        var bytes=0L
        for (kind in listOf("thumbnail","preview")) {
            for (row in photos) {
                val identity=NativePhotoIdentity(checkNotNull(row.accountId),row.key,row.revision,kind)
                val ready=verified[identity]
                if (ready == null || ready !in 1..NativePhotoFiles.MAX_IMAGE_BYTES) {
                    if(kind=="thumbnail")pendingThumbnails.add(identity) else pendingPreviews.add(identity)
                }
                else {
                    if (kind=="thumbnail") thumbs++ else previews++
                    bytes+=ready
                }
            }
        }
        // Small catalog retains the previous order. Large libraries no longer
        // have to finish every thumbnail before one photo preview is attempted.
        // On resume take a bounded first tranche with verified thumbnails;
        // every other preview follows its thumbnail task in the same run.
        // The physical plan still contains exactly the same identities.
        if(photos.size<=THUMBNAIL_BURST) {
            pending.addAll(pendingThumbnails)
            pending.addAll(pendingPreviews)
        } else {
            val missingThumbnails=pendingThumbnails.mapTo(HashSet()){it.mediaKey}
            val waiting=HashMap<String,NativePhotoIdentity>()
            val eligible=ArrayDeque<NativePhotoIdentity>()
            for(preview in pendingPreviews) {
                if(preview.mediaKey in missingThumbnails)waiting[preview.mediaKey]=preview
                else eligible.addLast(preview)
            }
            fun previewsBurst() {
                repeat(minOf(PREVIEW_BURST,eligible.size)){pending.add(eligible.removeFirst())}
            }
            previewsBurst()
            var offset=0
            while(offset<pendingThumbnails.size) {
                val end=minOf(offset+THUMBNAIL_BURST,pendingThumbnails.size)
                while(offset<end) {
                    val thumb=pendingThumbnails[offset++]
                    pending.add(thumb)
                    waiting.remove(thumb.mediaKey)?.let{eligible.addLast(it)}
                }
                previewsBurst()
            }
            check(waiting.isEmpty())
            while(eligible.isNotEmpty())pending.add(eligible.removeFirst())
        }
        // Optional work is not a missing copy. Select only physically verified
        // small previews with a distinct authenticated display descriptor.
        val upgrades=LinkedHashMap<NativePhotoIdentity,NativePhotoSourcePolicy.PreviewUpgrade>()
        if(qualityAllowed!=null)for(row in photos) {
            if(upgrades.size>=MAX_QUALITY_UPGRADES)break
            val small=row.source.thumbnail?:continue
            if(row.source.display==null)continue
            val identity=NativePhotoIdentity(checkNotNull(row.accountId),row.key,row.revision,"preview")
            if(previewDigests[identity]!=small.sha256||verified[identity]!=small.size||
                small.sha256==null||small.size==null)continue
            val upgrade=NativePhotoSourcePolicy.previewUpgrade(row,identity)?:continue
            if(upgrade.from.sha==previewDigests[identity]&&upgrade.from.bytes==verified[identity]&&
                qualityAllowed(row,identity,upgrade))
                upgrades[identity]=upgrade
        }
        return Plan(photos.size,thumbs,previews,bytes,pending,photos.associateBy { it.key },upgrades=upgrades)
    }
}
