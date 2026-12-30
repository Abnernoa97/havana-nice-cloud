package com.havananice.cloud

/** Read-only index of the exact attested folder tree. Folder keys, never
 * names, determine parentage and item placement; nothing is moved or repaired.
 * A malformed hierarchy disables folder navigation, not the flat library. */
internal class NativeOfflineHierarchy private constructor(
    private val byKey:Map<String,Folder>,
    private val childrenByParent:Map<String?,List<Folder>>,
    private val mediaByParent:Map<String?,List<String>>,
    private val unplaced:List<String>
) {
    data class Folder(val key:String,val name:String,val parentKey:String?,val sortOrder:Double?)
    data class Placement(val mediaKey:String,val folderKey:String?,val known:Boolean=true)
    data class Page<T>(val rows:List<T>,val more:Boolean)

    sealed interface Entry {
        data class Child(val folder:Folder):Entry
        data class Media(val key:String):Entry
    }
    fun hasUnplaced():Boolean=unplaced.isNotEmpty()
    /** One bounded page; folder order followed by direct media order. */
    fun entries(parent:String?,unplacedOnly:Boolean,offset:Int,limit:Int):Page<Entry>? {
        if(offset<0||limit !in 1..64||(parent!=null&&!byKey.containsKey(parent))||
            (unplacedOnly&&parent!=null))return null
        val children=if(unplacedOnly)emptyList() else childrenByParent[parent].orEmpty()
        val media=if(unplacedOnly)unplaced else mediaByParent[parent].orEmpty()
        val total=children.size+media.size
        val start=minOf(offset,total)
        val end=minOf(start+limit,total)
        val result=(start until end).map{index->
            if(index<children.size)Entry.Child(children[index])
            else Entry.Media(media[index-children.size])
        }
        return Page(result,end<total)
    }

    fun folder(key:String):Folder?=byKey[key]
    fun children(parent:String?,offset:Int,limit:Int):Page<Folder>? {
        if(parent!=null&&!byKey.containsKey(parent))return null
        return page(childrenByParent[parent].orEmpty(),offset,limit)
    }
    fun media(parent:String?,offset:Int,limit:Int):Page<String>? {
        if(parent!=null&&!byKey.containsKey(parent))return null
        return page(mediaByParent[parent].orEmpty(),offset,limit)
    }
    fun unplaced(offset:Int,limit:Int):Page<String>?=page(unplaced,offset,limit)

    companion object {
        private fun key(value:String)=value.isNotBlank()&&value.length<=512&&value.none{it.isISOControl()}
        private fun <T> page(rows:List<T>,offset:Int,limit:Int):Page<T>? {
            if(offset<0||limit !in 1..64)return null
            val start=minOf(offset,rows.size)
            val end=minOf(start+limit,rows.size)
            return Page(rows.subList(start,end).toList(),end<rows.size)
        }

        fun build(folders:List<Folder?>,placements:List<Placement>):NativeOfflineHierarchy? {
            if(folders.size>NativePhotoPendingPlan.MAX_CATALOG_ITEMS||
                placements.size>NativePhotoPendingPlan.MAX_CATALOG_ITEMS)return null
            val byKey=LinkedHashMap<String,Folder>()
            val children=LinkedHashMap<String?,MutableList<Folder>>()
            for(node in folders){
                if(node==null||!key(node.key)||node.name.isBlank()||node.name.length>2048||
                    node.name.any{it.isISOControl()}||node.parentKey==node.key||
                    (node.parentKey!=null&&!key(node.parentKey))||
                    byKey.put(node.key,node)!=null)return null
                children.getOrPut(node.parentKey){ArrayList()}.add(node)
            }
            if(byKey.values.any{it.parentKey!=null&&!byKey.containsKey(it.parentKey)})return null
            // Linear, iterative reachability catches cycles, including a
            // disconnected cycle, without recursion or quadratic ancestor scans.
            val queue=ArrayDeque<Folder>()
            queue.addAll(children[null].orEmpty())
            val reached=HashSet<String>()
            while(queue.isNotEmpty()){
                val item=queue.removeFirst()
                if(!reached.add(item.key))return null
                queue.addAll(children[item.key].orEmpty())
            }
            if(reached.size!=byKey.size)return null
            // Explicit manual positions precede absent/nonfinite positions.
            // Stable sort: catalog order already resolves equal positions/names
            // in the server/PWA, so no platform locale guess changes these ties.
            for(siblings in children.values)siblings.sortWith(compareBy{
                it.sortOrder?.takeIf(Double::isFinite)?:Double.POSITIVE_INFINITY
            })
            val byParent=LinkedHashMap<String?,MutableList<String>>()
            val orphaned=ArrayList<String>()
            val mediaKeys=HashSet<String>()
            for(item in placements){
                if(!key(item.mediaKey)||!mediaKeys.add(item.mediaKey))return null
                if(!item.known||(item.folderKey!=null&&!byKey.containsKey(item.folderKey)))orphaned.add(item.mediaKey)
                else byParent.getOrPut(item.folderKey){ArrayList()}.add(item.mediaKey)
            }
            return NativeOfflineHierarchy(byKey,children,byParent,orphaned)
        }
    }
}
