package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeOfflineHierarchyTest {
    private fun f(key:String,parent:String?=null,order:Double?=null,name:String=key)=
        NativeOfflineHierarchy.Folder(key,name,parent,order)
    private fun m(key:String,parent:String?=null,known:Boolean=true)=
        NativeOfflineHierarchy.Placement(key,parent,known)

    @Test fun exactIdentityManualOrderAndBoundedPages(){
        val tree=checkNotNull(NativeOfflineHierarchy.build(
            listOf(f("a",order=2.0),f("b",order=0.0),f("c",order=2.0,name="Before A"),
                f("d",order=Double.NaN),f("nested","a",name="Same"),f("nested2","b",name="Same")),
            listOf(m("root"),m("a1","a"),m("n1","nested"),m("b1","b"),m("orphan","absent"),m("bad",known=false))))
        assertEquals(listOf("b","a"),tree.children(null,0,2)!!.rows.map{it.key})
        assertTrue(tree.children(null,0,2)!!.more)
        assertEquals(listOf("c","d"),tree.children(null,2,2)!!.rows.map{it.key})
        assertFalse(tree.children(null,2,2)!!.more)
        assertEquals(listOf("nested"),tree.children("a",0,12)!!.rows.map{it.key})
        assertEquals(listOf("a1"),tree.media("a",0,12)!!.rows)
        assertEquals(listOf("n1"),tree.media("nested",0,12)!!.rows)
        assertEquals(listOf("root"),tree.media(null,0,12)!!.rows)
        assertEquals(listOf("orphan","bad"),tree.unplaced(0,12)!!.rows)
        assertNull(tree.children("absent",0,12));assertNull(tree.media("absent",0,12))
        assertNull(tree.children(null,-1,12));assertNull(tree.children(null,0,65))
        assertTrue(tree.children(null,Int.MAX_VALUE,12)!!.rows.isEmpty())
    }

    @Test fun mixedPagesDoNotDuplicateOrLoseEntries(){
        val tree=checkNotNull(NativeOfflineHierarchy.build(listOf(f("a"),f("b"),f("c","a")),
            listOf(m("root"),m("other"),m("inside","a"),m("lost","absent"))))
        assertEquals(listOf(NativeOfflineHierarchy.Entry.Child(f("a")),NativeOfflineHierarchy.Entry.Child(f("b")),
            NativeOfflineHierarchy.Entry.Media("root")),tree.entries(null,false,0,3)!!.rows)
        assertTrue(tree.entries(null,false,0,3)!!.more)
        assertEquals(listOf(NativeOfflineHierarchy.Entry.Media("other")),tree.entries(null,false,3,3)!!.rows)
        assertFalse(tree.entries(null,false,3,3)!!.more)
        assertEquals(listOf(NativeOfflineHierarchy.Entry.Child(f("c","a")),NativeOfflineHierarchy.Entry.Media("inside")),
            tree.entries("a",false,0,12)!!.rows)
        assertTrue(tree.hasUnplaced())
        assertEquals(listOf(NativeOfflineHierarchy.Entry.Media("lost")),tree.entries(null,true,0,12)!!.rows)
        assertNull(tree.entries("a",true,0,12));assertNull(tree.entries("absent",false,0,12))
        assertNull(tree.entries(null,false,0,65))
    }

    @Test fun malformedFoldersNeverBecomeRootOrRepaired(){
        for(folders in listOf(listOf(f("x"),f("x")),listOf(f("x","missing")),
            listOf(f("x","x")),listOf(f("x","y"),f("y","x")),listOf(f("ok"),f("x","y"),f("y","x")),
            listOf(null),listOf(f(" ")),listOf(f("x",name="")))){
            assertNull(NativeOfflineHierarchy.build(folders,emptyList()))
        }
        assertNull(NativeOfflineHierarchy.build(listOf(f("a")),listOf(m("dup","a"),m("dup"))))
    }

    @Test fun deepTreeIsIterativeAndDoesNotMixSiblings(){
        val folders=(0 until 10000).map{f("f"+it,if(it==0)null else "f"+(it-1))}
        val tree=checkNotNull(NativeOfflineHierarchy.build(folders,listOf(m("last","f9999"))))
        assertEquals("f0",tree.children(null,0,1)!!.rows.single().key)
        assertEquals("f9999",tree.children("f9998",0,1)!!.rows.single().key)
        assertEquals(listOf("last"),tree.media("f9999",0,1)!!.rows)
        assertTrue(tree.media("f0",0,1)!!.rows.isEmpty())
    }

    @Test fun emptyTreeRetainsTrueRootAndQuarantinesMissingFolderReferences(){
        val tree=checkNotNull(NativeOfflineHierarchy.build(emptyList(),listOf(m("r"),m("lost","x"))))
        assertEquals(listOf("r"),tree.media(null,0,12)!!.rows)
        assertEquals(listOf("lost"),tree.unplaced(0,12)!!.rows)
        assertTrue(tree.children(null,0,12)!!.rows.isEmpty())
    }
}
