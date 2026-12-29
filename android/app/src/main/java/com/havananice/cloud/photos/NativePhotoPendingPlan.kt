package com.havananice.cloud

/** Pure selection. Exact provider/account/key/revision/kind receipts only.
 * Missing verified files, even with a receipt, remain pending.
 */
internal object NativePhotoPendingPlan {
    const val MAX_CATALOG_ITEMS = 200_000
    data class Row(val accountId:String?, val key:String, val revision:String,
        val mime:String, val trashed:Boolean, val source:NativePhotoSourcePolicy.Metadata=NativePhotoSourcePolicy.Metadata())
    data class Plan(val photos:Int, val thumbnailsReady:Int, val previewsReady:Int,
        val storedBytes:Long, val pending:List<NativePhotoIdentity>, val rows:Map<String,Row>,
        val catalogSha:String?=null) {
        private val pendingSet by lazy { pending.toHashSet() }
        fun isPending(identity:NativePhotoIdentity)=identity in pendingSet
    }

    fun select(rows:List<Row>, verified:Map<NativePhotoIdentity,Long>):Plan {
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
        var thumbs=0
        var previews=0
        var bytes=0L
        for (kind in listOf("thumbnail","preview")) {
            for (row in photos) {
                val identity=NativePhotoIdentity(checkNotNull(row.accountId),row.key,row.revision,kind)
                val ready=verified[identity]
                if (ready == null || ready !in 1..NativePhotoFiles.MAX_IMAGE_BYTES) pending.add(identity)
                else {
                    if (kind=="thumbnail") thumbs++ else previews++
                    bytes+=ready
                }
            }
        }
        return Plan(photos.size,thumbs,previews,bytes,pending,photos.associateBy { it.key })
    }
}
