package com.havananice.cloud

/** Account-scoped, bounded circuit breaker. File-specific absence or proof
 * rejection cannot suppress every later eligible row forever. Only one probe
 * per 64 skipped eligible identities, at most three unsuccessful probes per
 * lane episode. A successful probe opens the lane; cooldowns stay exact. */
internal class NativePhotoLaneGuard {
    private data class Lane(var missing:Int=0,var rejected:Int=0,var held:Boolean=false,
                            var skipped:Int=0,var probes:Int=0)
    private val lanes=HashMap<String,Lane>()
    fun held(key:String)=lanes[key]?.held==true
    fun anyHeld()=lanes.values.any{it.held}
    fun allow(key:String):Boolean {
        val lane=lanes[key]?:return true
        if(!lane.held)return true
        if(lane.probes>=3)return false
        if(++lane.skipped<64)return false
        lane.skipped=0;lane.probes++
        return true
    }
    fun success(key:String){lanes.remove(key)}
    fun missing(key:String){
        val lane=lanes.getOrPut(key){Lane()}
        lane.rejected=0
        if(++lane.missing>=16)lane.held=true
    }
    fun rejected(key:String){
        val lane=lanes.getOrPut(key){Lane()}
        lane.missing=0
        if(++lane.rejected>=3)lane.held=true
    }
}
