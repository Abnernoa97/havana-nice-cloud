package com.havananice.cloud

import android.util.JsonReader
import android.util.JsonToken
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.io.InputStreamReader
import java.io.SequenceInputStream
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.Enumeration

/** Read-only Android planner over the committed catalog and verified receipts.
 * Stream catalog chunks; never materialize a second JSON catalog or fetch it.
 * This is a point-in-time plan: the future writer must revalidate each task.
 */
internal object NativePhotoPlanner {
    private fun text(reader:JsonReader):String? = when(reader.peek()) {
        JsonToken.NULL -> { reader.nextNull(); null }
        JsonToken.STRING -> reader.nextString()
        else -> error("catalog_field_type")
    }
    private fun number(reader:JsonReader):Long? = when(reader.peek()){
        JsonToken.NULL->{reader.nextNull();null}
        JsonToken.NUMBER->reader.nextString().toLongOrNull()
        else->{reader.skipValue();null}
    }
    private fun derivative(reader:JsonReader):NativePhotoSourcePolicy.Derivative?{
        if(reader.peek()!=JsonToken.BEGIN_OBJECT){reader.skipValue();return null}
        var id:String?=null
        var hash:String?=null
        var sha:String?=null
        var size:Long?=null
        var width:Int?=null
        var height:Int?=null
        val seen=HashSet<String>()
        reader.beginObject()
        while(reader.hasNext()){
            val name=reader.nextName()
            require(seen.add(name))
            when(name){
                "remoteId"->id=text(reader)
                "remoteHash"->hash=text(reader)
                "sha256"->sha=text(reader)
                "size"->size=number(reader)
                "width"->width=number(reader)?.takeIf{it in 1..1600}?.toInt()
                "height"->height=number(reader)?.takeIf{it in 1..1600}?.toInt()
                else->reader.skipValue()
            }
        }
        reader.endObject()
        return NativePhotoSourcePolicy.Derivative(id,hash,size,sha,width,height)
    }
    private fun row(reader:JsonReader,includeOfflineVideo:Boolean,includeFolders:Boolean):NativePhotoPendingPlan.Row {
        var account:String?=null
        var key:String?=null
        var mime:String?=null
        var displayName:String?=null
        var folderKey:String?=null
        var folderKnown=true
        var uploaded:String?=null
        var modified:String?=null
        var trashed=false
        var driveTrashed=false
        var source=NativePhotoSourcePolicy.Metadata()
        val seen=HashSet<String>()
        reader.beginObject()
        while(reader.hasNext()) {
            val name=reader.nextName()
            require(seen.add(name))
            when(name) {
                "accountId" -> account=text(reader)
                "key" -> key=text(reader)
                "mimeType" -> mime=text(reader)
                "name" -> if(includeOfflineVideo)displayName=text(reader) else reader.skipValue()
                "folderKey" -> if(!includeFolders)reader.skipValue() else when(reader.peek()){
                    JsonToken.NULL,JsonToken.STRING->folderKey=text(reader)
                    else->{reader.skipValue();folderKnown=false}
                }
                "uploadedAt" -> uploaded=text(reader)
                "driveModifiedAt" -> modified=text(reader)
                "trashedAt" -> trashed=!text(reader).isNullOrEmpty()
                "driveTrashed" -> driveTrashed=if(reader.peek()==JsonToken.NULL){reader.nextNull();false}else reader.nextBoolean()
                "storageProvider" -> source=source.copy(provider=text(reader))
                "remoteId" -> source=source.copy(remoteId=text(reader))
                "remoteHash" -> source=source.copy(remoteHash=text(reader))
                "size" -> source=source.copy(size=number(reader))
                "sha256Checksum" -> source=source.copy(originalSha=text(reader))
                "drimeThumbnail" -> source=source.copy(thumbnail=derivative(reader))
                "drimeDisplayPreview" -> source=source.copy(display=derivative(reader))
                else -> reader.skipValue()
            }
        }
        reader.endObject()
        val offlineVideo=if(includeOfflineVideo)NativeOriginalMedia.fromOfflineVideoCatalog(
            account,key,source.remoteId,modified,uploaded,displayName,mime,source.size,
            source.originalSha,trashed||driveTrashed) else null
        return NativePhotoPendingPlan.Row(account,checkNotNull(key),modified?.takeIf{it.isNotEmpty()}
            ?:uploaded?.takeIf{it.isNotEmpty()}?:"1",checkNotNull(mime),trashed||driveTrashed,
            source.copy(driveRevision=modified),offlineVideo,folderKey,folderKnown)
    }
    private fun count(reader:JsonReader):Int {
        var count=0
        reader.beginArray()
        while(reader.hasNext()){
            check(count<NativePhotoPendingPlan.MAX_CATALOG_ITEMS)
            reader.skipValue();count++
        }
        reader.endArray()
        return count
    }
    // Optional projection only. A malformed folder is recorded as null so
    // the tree can fail closed without breaking the flat photo/video library.
    private fun folder(reader:JsonReader):NativeOfflineHierarchy.Folder? {
        if(reader.peek()!=JsonToken.BEGIN_OBJECT){reader.skipValue();return null}
        var key:String?=null
        var name:String?=null
        var parent:String?=null
        var order:Double?=null
        var valid=true
        val seen=HashSet<String>()
        fun optionalText():String?=when(reader.peek()){
            JsonToken.STRING,JsonToken.NULL->text(reader)
            else->{reader.skipValue();valid=false;null}
        }
        reader.beginObject()
        while(reader.hasNext()){
            val field=reader.nextName()
            if(!seen.add(field))valid=false
            when(field){
                "key"->key=optionalText()
                "name"->name=optionalText()
                "parentKey"->parent=optionalText()
                "sortOrder"->order=if(reader.peek()==JsonToken.NUMBER)reader.nextString().toDoubleOrNull()
                    ?.takeIf{it.isFinite()} else {reader.skipValue();null}
                else->reader.skipValue()
            }
        }
        reader.endObject()
        if(!valid||!seen.contains("parentKey"))return null
        return NativeOfflineHierarchy.Folder(key?:return null,name?:return null,parent,order)
    }

    private data class Integrity(val revision:String?,val consistent:Boolean,val accounts:Int,val folders:Int,val items:Int)
    private fun integrity(reader:JsonReader):Integrity{
        var revision:String?=null
        var consistent=false
        var accounts=-1
        var folders=-1
        var items=-1
        val seen=HashSet<String>()
        reader.beginObject()
        while(reader.hasNext()){
            val name=reader.nextName()
            require(seen.add(name))
            when(name){
                "revision"->revision=text(reader)
                "consistent"->consistent=reader.nextBoolean()
                "accounts"->accounts=reader.nextInt()
                "folders"->folders=reader.nextInt()
                "items"->items=reader.nextInt()
                else->reader.skipValue()
            }
        }
        reader.endObject()
        return Integrity(revision,consistent,accounts,folders,items)
    }
    // Preserve the original overload, including existing trailing-lambda calls.
    internal fun catalogRows(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean):List<NativePhotoPendingPlan.Row> =
        catalogRows(store,catalog,current,includeOfflineVideo=false)

    internal fun catalogRows(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean,
                             includeOfflineVideo:Boolean):List<NativePhotoPendingPlan.Row> =
        readCatalog(store,catalog,current,includeOfflineVideo,includeFolders=false).rows

    internal data class CatalogProjection(val rows:List<NativePhotoPendingPlan.Row>,val folders:List<NativeOfflineHierarchy.Folder?>)
    internal fun catalogRowsWithFolders(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean,
                                       includeOfflineVideo:Boolean):CatalogProjection =
        readCatalog(store,catalog,current,includeOfflineVideo,includeFolders=true)

    private fun readCatalog(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean,
                            includeOfflineVideo:Boolean,includeFolders:Boolean):CatalogProjection {
        val projection=readCatalogParts(catalog,current,includeOfflineVideo,includeFolders,store::photoCatalogPart)
        check(current() && store.photoCatalog()==catalog)
        return projection
    }

    /** Use the exact production parser and attestation on staged bytes, before
     * changing the sole committed native catalog. */
    internal fun validateIncoming(catalog:NativePhotoStore.PhotoCatalog,parts:List<ByteArray>,
                                  current:()->Boolean):Boolean=runCatching {
        check(parts.size==catalog.parts)
        readCatalogParts(catalog,current,includeOfflineVideo=false,includeFolders=false){parts.getOrNull(it)}
        current()
    }.getOrDefault(false)

    private fun readCatalogParts(catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean,
                            includeOfflineVideo:Boolean,includeFolders:Boolean,part:(Int)->ByteArray?):CatalogProjection {
        require(catalog.parts in 1..512)
        val digest=MessageDigest.getInstance("SHA-256")
        val source=SequenceInputStream(object:Enumeration<InputStream>{
            var index=0
            override fun hasMoreElements()=index<catalog.parts
            override fun nextElement():InputStream {
                check(current())
                val bytes=checkNotNull(part(index++))
                require(bytes.size in 1..65536)
                return ByteArrayInputStream(bytes)
            }
        })
        val rows=ArrayList<NativePhotoPendingPlan.Row>()
        val folderRows=ArrayList<NativeOfflineHierarchy.Folder?>()
        var proof:Integrity?=null
        var accounts=-1
        var folders=-1
        var hasItems=false
        val seen=HashSet<String>()
        JsonReader(InputStreamReader(DigestInputStream(source,digest),Charsets.UTF_8)).use { reader ->
            reader.beginObject()
            while(reader.hasNext()){
                check(current())
                val name=reader.nextName()
                require(seen.add(name))
                when(name){
                    "accounts"->accounts=count(reader)
                    "folders"->if(!includeFolders)folders=count(reader) else {
                        reader.beginArray()
                        while(reader.hasNext()){
                            check(current()&&folderRows.size<NativePhotoPendingPlan.MAX_CATALOG_ITEMS)
                            folderRows.add(folder(reader))
                        }
                        reader.endArray()
                        folders=folderRows.size
                    }
                    "items"->{
                        hasItems=true
                        reader.beginArray()
                        while(reader.hasNext()){
                            check(current() && rows.size<NativePhotoPendingPlan.MAX_CATALOG_ITEMS)
                            rows.add(row(reader,includeOfflineVideo,includeFolders))
                        }
                        reader.endArray()
                    }
                    "catalogIntegrity"->proof=integrity(reader)
                    else->reader.skipValue()
                }
            }
            reader.endObject()
            check(reader.peek()==JsonToken.END_DOCUMENT)
        }
        val attestation=checkNotNull(proof)
        check(hasItems && accounts>=0 && folders>=0 && attestation.consistent &&
            attestation.revision?.let { "\"hn-catalog-$it\"" }==catalog.etag &&
            attestation.accounts==accounts && attestation.folders==folders && attestation.items==rows.size)
        check(digest.digest().joinToString(""){"%02x".format(it)}==catalog.sha)
        check(current())
        return CatalogProjection(rows,folderRows)
    }
    fun plan(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,current:()->Boolean):NativePhotoPendingPlan.Plan =
        plan(store,catalog,{_,_,_->true},current)

    fun plan(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,
             qualityAllowed:((NativePhotoPendingPlan.Row,NativePhotoIdentity,NativePhotoSourcePolicy.PreviewUpgrade)->Boolean)?,
             current:()->Boolean):NativePhotoPendingPlan.Plan{
        val rows=catalogRows(store,catalog,current)
        // Enumerate the physical verifier, not receipt-only metadata.
        val verified=HashMap<NativePhotoIdentity,Long>()
        val previewDigests=HashMap<NativePhotoIdentity,String>()
        var after=""
        var pages=0
        do {
            check(current() && ++pages<=12_501)
            val page=store.verifiedPhotoPage(after,32)
            page.rows.forEach{
                val identity=NativePhotoIdentity(it.accountId,it.key,it.revision,it.kind)
                if(identity.valid()) {
                    verified[identity]=it.bytes
                    if(identity.kind=="preview")previewDigests[identity]=it.sha256
                }
            }
            check(verified.size<=2*NativePhotoPendingPlan.MAX_CATALOG_ITEMS)
            if(page.done)break
            check(page.after>after)
            after=page.after
        }while(true)
        check(current() && store.photoCatalog()==catalog)
        return NativePhotoPendingPlan.select(rows,verified,previewDigests,qualityAllowed).copy(catalogSha=catalog.sha)
    }
}

