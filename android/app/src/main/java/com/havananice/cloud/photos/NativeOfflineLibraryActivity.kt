package com.havananice.cloud

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.GridLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import java.util.concurrent.Executors

/** Read-only Android gallery candidate. No WebView, no public export, no
 * provider/HTTP or files outside the authenticated NativeOfflineLibrary. */
class NativeOfflineLibraryActivity : ComponentActivity() {
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private var library:NativeOfflineLibrary?=null
    private var generation=0L
    private var active=false
    private var loading=false
    private var accessCheckPending=false
    private var offset=0
    private enum class Mode { PHOTOS, VIDEOS, FOLDERS }
    private var mode=Mode.PHOTOS
    private var folderKey:String?=null
    private var unplacedOnly=false
    private lateinit var foldersTab:Button
    private lateinit var root:LinearLayout
    private lateinit var status:TextView
    private lateinit var content:LinearLayout
    private lateinit var previous:Button
    private lateinit var next:Button
    private lateinit var back:Button
    private lateinit var photosTab:Button
    private lateinit var videosTab:Button

    private data class Cell(val id:NativePhotoIdentity,val bitmap:Bitmap?)
    private data class Page(val cells:List<Cell>,val more:Boolean)
    private data class Preview(val bitmap:Bitmap?,val isPreview:Boolean)

    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        if(!NativePhotoQueueFeature.ENABLED){finish();return}
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        root=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(245,247,249));setPadding(dp(12),dp(12),dp(12),dp(8))
        }
        root.addView(TextView(this).apply {
            text="Biblioteca sin conexión";textSize=23f;setTextColor(Color.rgb(30,43,52))
            setPadding(dp(4),dp(8),dp(4),dp(8))
        })
        val tabs=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
        photosTab=Button(this).apply{text="Fotos";setOnClickListener{switchMode(Mode.PHOTOS)}}
        videosTab=Button(this).apply{text="Videos";setOnClickListener{switchMode(Mode.VIDEOS)}}
        foldersTab=Button(this).apply{text="Carpetas";setOnClickListener{switchMode(Mode.FOLDERS)}}
        for(button in listOf(photosTab,videosTab,foldersTab))tabs.addView(button,LinearLayout.LayoutParams(0,dp(48),1f))
        root.addView(tabs)
        status=TextView(this).apply {textSize=15f;setTextColor(Color.rgb(45,67,82));setPadding(dp(4),dp(4),dp(4),dp(8))}
        root.addView(status)
        content=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL}
        root.addView(content,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1f))
        val controls=LinearLayout(this).apply {orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
        back=Button(this).apply {text="Cerrar";setOnClickListener{finish()}}
        previous=Button(this).apply {text="Anterior";setOnClickListener{if(!loading&&offset>0)loadSelectedPage(offset-PAGE_SIZE)}}
        next=Button(this).apply {text="Siguiente";setOnClickListener{if(!loading)loadSelectedPage(offset+PAGE_SIZE)}}
        for(button in listOf(back,previous,next))controls.addView(button,LinearLayout.LayoutParams(0,dp(48),1f))
        root.addView(controls)
        setContentView(root)
        clearSurface("Verificando biblioteca…")
    }

    override fun onResume() {
        super.onResume()
        if(!::root.isInitialized||isFinishing)return
        active=true;generation++
        val ticket=generation
        clearSurface("Verificando biblioteca…")
        worker.execute {
            val opened=NativeOfflineLibrary.open(applicationContext)
            val valid=opened?.current()==true
            main.post {
                if(!isCurrent(ticket)){opened?.close();return@post}
                if(!valid||opened==null){opened?.close();deny();return@post}
                library=opened
                loadSelectedPage(offset)
                main.postDelayed(accessPoll,500)
            }
        }
    }

    private fun isCurrent(ticket:Long)=active&&ticket==generation&&!isFinishing&&!isDestroyed
    private val accessPoll=object:Runnable{
        override fun run() {
            val session=library?:return
            if(!active)return
            if(!accessCheckPending){
                accessCheckPending=true
                val ticket=generation
                worker.execute {
                    val allowed=session.current()
                    main.post {
                        if(!isCurrent(ticket))return@post
                        accessCheckPending=false
                        if(!allowed)deny()
                    }
                }
            }
            main.postDelayed(this,500)
        }
    }

    private fun deny(){
        library?.close();library=null;generation++
        main.removeCallbacks(accessPoll);accessCheckPending=false
        clearSurface("Biblioteca no disponible. Vuelve a abrirla cuando tengas autorización local.")
    }

    private fun clearSurface(message:String){
        content.removeAllViews()
        status.text=message
        previous.isEnabled=false;next.isEnabled=false
        photosTab.isEnabled=false;videosTab.isEnabled=false;foldersTab.isEnabled=false
        back.text="Cerrar";back.setOnClickListener{finish()}
        loading=false
    }

    private fun enableTabs(){
        photosTab.isEnabled=mode!=Mode.PHOTOS
        videosTab.isEnabled=mode!=Mode.VIDEOS
        foldersTab.isEnabled=mode!=Mode.FOLDERS
    }

    private fun switchMode(selected:Mode){
        if(!active||loading||library==null||mode==selected)return
        mode=selected;offset=0;folderKey=null;unplacedOnly=false
        loadSelectedPage(0)
    }

    private fun loadSelectedPage(start:Int){
        when(mode){
            Mode.PHOTOS->loadPage(start)
            Mode.VIDEOS->loadVideoPage(start)
            Mode.FOLDERS->loadFolderPage(start)
        }
    }

    private fun enterFolder(key:String?,unplaced:Boolean=false){
        if(!active||loading||library==null)return
        folderKey=key;unplacedOnly=unplaced
        loadFolderPage(0)
    }

    private fun loadFolderPage(start:Int){
        val session=library?:return
        if(!active||loading)return
        val ticket=generation
        val key=folderKey
        val unplaced=unplacedOnly
        clearSurface("Verificando carpetas locales…");loading=true
        worker.execute {
            val page=session.folderViewPage(key,unplaced,start,PAGE_SIZE)
            val bitmaps=page?.rows.orEmpty().filterIsInstance<NativeOfflineLibrary.FolderItem.Photo>()
                .associate{it.id to decode(session.read(it.id)?.second,256)}
            val valid=session.current()
            main.post {
                if(!isCurrent(ticket)||library!==session||!valid){
                    bitmaps.values.forEach{it?.recycle()}
                    if(isCurrent(ticket)&&library===session)deny()
                    return@post
                }
                loading=false
                if(page==null){
                    if(key!=null||unplaced){enterFolder(null);return@post}
                    status.text="No hay una jerarquía local verificada. Fotos y videos siguen disponibles."
                    enableTabs();return@post
                }
                offset=start
                status.text=if(unplaced)"Archivos sin carpeta disponible"
                    else page.folder?.name?:"Carpetas"
                val scroll=ScrollView(this)
                val list=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
                fun addButton(label:String,description:String,action:()->Unit){
                    list.addView(Button(this).apply{
                        text=label;contentDescription=description;setOnClickListener{action()}
                    },LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT))
                }
                if(key==null&&!unplaced&&start==0&&page.hasUnplaced)
                    addButton("Archivos sin carpeta disponible","Abrir archivos sin carpeta"){enterFolder(null,true)}
                for(item in page.rows)when(item){
                    is NativeOfflineLibrary.FolderItem.Child->addButton(item.folder.name,"Abrir carpeta: "+item.folder.name){
                        enterFolder(item.folder.key)
                    }
                    is NativeOfflineLibrary.FolderItem.Photo->{
                        val box=LinearLayout(this).apply{
                            orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL
                            contentDescription="Abrir fotografía de carpeta"
                            setOnClickListener{loadPreview(item.id)}
                        }
                        box.addView(ImageView(this).apply{
                            scaleType=ImageView.ScaleType.CENTER_CROP
                            setBackgroundColor(Color.rgb(229,235,239))
                            bitmaps[item.id]?.let{setImageBitmap(it)}
                        },LinearLayout.LayoutParams(dp(80),dp(80)))
                        box.addView(TextView(this).apply{
                            text=if(bitmaps[item.id]!=null)"Fotografía local" else "Sin miniatura local"
                            setPadding(dp(12),0,dp(4),0)
                        })
                        list.addView(box)
                    }
                    is NativeOfflineLibrary.FolderItem.Video->{
                        if(item.registered)addButton(item.media.displayName,"Abrir video local: "+item.media.displayName){
                            openLocalVideo(session,item.media.storageId())
                        } else list.addView(TextView(this).apply{
                            text=item.media.displayName+" · Sin copia local";setPadding(dp(8),dp(12),dp(8),dp(12))
                        })
                    }
                }
                if(page.rows.isEmpty())list.addView(TextView(this).apply{text="No hay archivos en esta carpeta."})
                scroll.addView(list)
                content.addView(scroll,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT))
                previous.isEnabled=offset>0;next.isEnabled=page.more
                if(key!=null||unplaced){
                    back.text="Subir";back.setOnClickListener{enterFolder(page.folder?.parentKey)}
                }
                enableTabs()
            }
        }
    }

    private fun loadVideoPage(start:Int){
        val session=library?:return
        if(!active||loading)return
        val ticket=generation
        clearSurface("Buscando copias de video registradas…");loading=true
        worker.execute {
            val page=session.videoPage(start,PAGE_SIZE)
            main.post {
                if(!isCurrent(ticket)||library!==session)return@post
                if(page==null){deny();return@post}
                loading=false
                // A receipt can expire while paging. Do not strand the user
                // on an empty later page.
                if(start>0&&page.rows.isEmpty()){loadVideoPage(0);return@post}
                offset=start
                content.removeAllViews()
                status.text=if(page.rows.isEmpty())"No hay copias de video registradas en este catálogo."
                    else "Videos con copia registrada · se verifica al abrir"
                val scroll=ScrollView(this)
                val list=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
                for(media in page.rows){
                    list.addView(Button(this).apply {
                        text=media.displayName
                        contentDescription="Abrir video local: "+media.displayName
                        setOnClickListener{openLocalVideo(session,media.storageId())}
                    },LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT))
                }
                scroll.addView(list)
                content.addView(scroll,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT))
                previous.isEnabled=offset>0;next.isEnabled=page.more
                enableTabs()
            }
        }
    }

    private fun openLocalVideo(session:NativeOfflineLibrary,id:String){
        if(!active||loading||library!==session)return
        val ticket=generation
        clearSurface("Verificando el archivo de video…");loading=true
        worker.execute {
            val token=NativeOriginalPlayback.authorizeOfflineVideo(applicationContext,session,id)
            val valid=session.current()
            main.post {
                if(!isCurrent(ticket)||library!==session){
                    token?.let(NativeOriginalPlayback::discard);return@post
                }
                if(!valid){token?.let(NativeOriginalPlayback::discard);deny();return@post}
                loading=false
                if(token==null){
                    status.text="La copia de video no está disponible o no se pudo verificar."
                    back.text="Volver";back.setOnClickListener{loadSelectedPage(offset)}
                    enableTabs();return@post
                }
                val launched=runCatching {
                    startActivity(Intent(this,NativeVideoActivity::class.java)
                        .putExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,token))
                }.isSuccess
                if(!launched){
                    NativeOriginalPlayback.discard(token)
                    status.text="No se pudo abrir el reproductor local."
                    back.text="Volver";back.setOnClickListener{loadSelectedPage(offset)}
                    enableTabs()
                }
            }
        }
    }

    private fun loadPage(start:Int){
        val session=library?:return
        if(!active||loading)return
        val ticket=generation
        clearSurface("Verificando copias locales…");loading=true
        worker.execute {
            val page=runCatching {
                val ids=session.page(start,PAGE_SIZE)?:return@runCatching null
                val cells=ids.map{ id -> Cell(id,decode(session.read(id)?.second,256)) }
                val more=session.page(start+ids.size,1)?.isNotEmpty()==true
                if(!session.current()){cells.forEach{it.bitmap?.recycle()};null}
                else Page(cells,more)
            }.getOrNull()
            main.post {
                if(!isCurrent(ticket)||library!==session){
                    page?.cells?.forEach{it.bitmap?.recycle()};return@post
                }
                if(page==null){deny();return@post}
                offset=start;loading=false;showPage(page)
            }
        }
    }

    private fun showPage(page:Page){
        content.removeAllViews()
        status.text=if(page.cells.isEmpty())"No hay fotografías en este catálogo."
            else "Fotos del catálogo: ${offset+1}–${offset+page.cells.size}"
        val scroll=ScrollView(this)
        val grid=GridLayout(this).apply {columnCount=3;rowCount=(page.cells.size+2)/3}
        val cellWidth=((resources.displayMetrics.widthPixels-dp(24))/3).coerceAtLeast(dp(64))
        page.cells.forEachIndexed{index,cell->
            val box=LinearLayout(this).apply{
                orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
                setPadding(dp(2),dp(2),dp(2),dp(2))
                contentDescription="Abrir fotografía ${offset+index+1}"
                setOnClickListener{loadPreview(cell.id)}
            }
            val photo=ImageView(this).apply {
                scaleType=ImageView.ScaleType.CENTER_CROP
                setBackgroundColor(Color.rgb(229,235,239))
                if(cell.bitmap!=null)setImageBitmap(cell.bitmap)
            }
            box.addView(photo,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,cellWidth-dp(4)))
            if(cell.bitmap==null)box.addView(TextView(this).apply{text="Sin miniatura";gravity=Gravity.CENTER})
            grid.addView(box,GridLayout.LayoutParams().apply{width=cellWidth;height=ViewGroup.LayoutParams.WRAP_CONTENT})
        }
        scroll.addView(grid)
        content.addView(scroll,LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT))
        previous.isEnabled=offset>0;next.isEnabled=page.more
        enableTabs()
    }

    private fun loadPreview(id:NativePhotoIdentity){
        val session=library?:return
        if(!active||loading)return
        val ticket=generation
        clearSurface("Abriendo copia local…");loading=true
        worker.execute {
            val high=decode(session.read(id.copy(kind="preview"))?.second,1600)
            val image=high?:decode(session.read(id)?.second,256)
            val result=if(session.current())Preview(image,high!=null) else {image?.recycle();null}
            main.post {
                if(!isCurrent(ticket)||library!==session){result?.bitmap?.recycle();return@post}
                if(result==null){deny();return@post}
                content.removeAllViews()
                status.text=when{
                    result.bitmap==null->"Esta fotografía no tiene una copia local disponible."
                    result.isPreview->"Vista guardada · resolución según la copia"
                    else->"Miniatura local · fotografía completa no disponible"
                }
                if(result.bitmap!=null)content.addView(ImageView(this).apply{
                    scaleType=ImageView.ScaleType.FIT_CENTER;setImageBitmap(result.bitmap)
                    contentDescription="Fotografía local"
                },LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT))
                loading=false
                back.text="Volver";back.setOnClickListener{loadSelectedPage(offset)}
                enableTabs()
            }
        }
    }

    override fun onPause(){
        active=false;generation++;main.removeCallbacksAndMessages(null)
        accessCheckPending=false
        library?.close();library=null
        if(::content.isInitialized)clearSurface("Biblioteca pausada")
        super.onPause()
    }

    override fun onDestroy(){
        worker.shutdownNow();super.onDestroy()
    }

    private fun dp(value:Int)=(value*resources.displayMetrics.density).toInt()
    companion object {
        private const val PAGE_SIZE=12
        /** Decode bounded dimensions rather than allocate original-resolution
         * bitmaps for each tile. Null/corrupt/oversize remains a local miss. */
        private fun decode(bytes:ByteArray?,maxSide:Int):Bitmap?=runCatching {
            if(bytes==null||bytes.isEmpty())return null
            val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
            BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
            if(bounds.outWidth !in 1..20000||bounds.outHeight !in 1..20000)return null
            var sample=1
            while(maxOf(bounds.outWidth,bounds.outHeight)/sample>maxSide)sample*=2
            BitmapFactory.decodeByteArray(bytes,0,bytes.size,BitmapFactory.Options().apply{inSampleSize=sample})
        }.getOrNull()
    }
}
