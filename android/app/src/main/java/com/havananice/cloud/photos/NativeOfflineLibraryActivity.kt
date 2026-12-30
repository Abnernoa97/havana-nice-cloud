package com.havananice.cloud

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import java.util.concurrent.Executors

/** Native, read-only cloud gallery. Catalog pages stay bounded; GridView
 * recycles visible tiles. No WebView, network media or arbitrary file reads. */
class NativeOfflineLibraryActivity : ComponentActivity() {
    private val worker=Executors.newSingleThreadExecutor()
    private val entryWorker=Executors.newSingleThreadExecutor()
    private val videoWorker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private var library:NativeOfflineLibrary?=null
    @Volatile private var generation=0L
    private var screen=0L
    @Volatile private var active=false
    private var loading=false
    private var more=false
    private var checking=false
    private var offset=0
    private var previewing=false
    private var previewSerial=0L
    private enum class Mode { PHOTOS, VIDEOS, FOLDERS }
    private var mode=Mode.FOLDERS
    private var folderKey:String?=null
    private var folderParent:String?=null
    private var folderName="HAVANA NICE"
    private var unplacedOnly=false
    private lateinit var root:LinearLayout
    private lateinit var title:TextView
    private lateinit var status:TextView
    private lateinit var grid:GridView
    private lateinit var preview:ImageView
    private lateinit var back:Button
    private lateinit var tabs:LinearLayout
    private lateinit var cloud:Button
    private lateinit var syncPanel:LinearLayout
    private lateinit var syncButton:Button
    private lateinit var syncInfo:TextView
    private var syncAction=false
    private var progressMarker:String?=null
    private var videoState:NativeOriginalScheduler.Status?=null
    private var videoKnown=false
    private var videoChecking=false
    private var videoAction=false
    private var videoLastPoll=0L
    private var videoMarker:String?=null
    private var videoRefreshing=false
    private fun resetVideoStatus(){
        videoState=null;videoKnown=false;videoChecking=false;videoAction=false
        videoLastPoll=0L;videoMarker=null;videoRefreshing=false
    }
    private lateinit var adapter:Tiles
    private val rows=ArrayList<Tile>()
    private val cache=object:LruCache<NativePhotoIdentity,Bitmap>(16*1024*1024){
        override fun sizeOf(key:NativePhotoIdentity,value:Bitmap)=value.allocationByteCount
    }
    private val pending=HashSet<NativePhotoIdentity>()
    private val misses=HashSet<NativePhotoIdentity>()
    private val covers=object:LruCache<String,Bitmap>(8*1024*1024){
        override fun sizeOf(key:String,value:Bitmap)=value.allocationByteCount
    }
    private val coverPending=HashSet<String>()
    private val coverMisses=HashSet<String>()
    private sealed interface Tile {
        data class Folder(val data:NativeOfflineHierarchy.Folder):Tile
        data class Photo(val id:NativePhotoIdentity):Tile
        data class Video(val media:NativeOriginalMedia,val registered:Boolean):Tile
        object Unplaced:Tile
    }
    private data class Page(val rows:List<Tile>,val nextOffset:Int,val more:Boolean,
                            val folder:NativeOfflineHierarchy.Folder?=null)

    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        if(!NativePhotoQueueFeature.ENABLED){finish();return}
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setBackgroundColor(Color.WHITE)}
        val header=LinearLayout(this).apply{gravity=Gravity.CENTER_VERTICAL;setPadding(dp(8),dp(8),dp(12),dp(4))}
        back=Button(this).apply{text="‹";contentDescription="Volver";setOnClickListener{goBack()};styleButton(this)}
        header.addView(back,LinearLayout.LayoutParams(dp(48),dp(48)))
        title=TextView(this).apply{text="HAVANA NICE";textSize=24f;gravity=Gravity.CENTER_VERTICAL;setTextColor(INK);maxLines=1;ellipsize=android.text.TextUtils.TruncateAt.END}
        header.addView(title,LinearLayout.LayoutParams(0,dp(48),1f).apply{gravity=Gravity.CENTER_VERTICAL})
        cloud=Button(this).apply{
            text="Nube";contentDescription="Abrir operaciones en la nube"
            styleButton(this);visibility=View.GONE
            setOnClickListener{if(connected()){setResult(RESULT_OK);finish()}}
        }
        header.addView(cloud,LinearLayout.LayoutParams(dp(76),dp(48)))
        root.addView(header)
        status=TextView(this).apply{textSize=13f;setTextColor(MUTED);setPadding(dp(16),dp(4),dp(16),dp(8))}
        root.addView(status)
        syncPanel=LinearLayout(this).apply{
            orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL
            visibility=View.GONE;setPadding(dp(12),0,dp(8),0)
            setBackgroundColor(Color.rgb(245,247,245))
        }
        syncInfo=TextView(this).apply{textSize=12f;setTextColor(MUTED);gravity=Gravity.CENTER_VERTICAL}
        syncPanel.addView(syncInfo,LinearLayout.LayoutParams(0,dp(52),1f))
        syncButton=Button(this).apply{
            text="Sincronizar fotos";styleButton(this);setOnClickListener{toggleSync()}
        }
        syncPanel.addView(syncButton,LinearLayout.LayoutParams(-2,dp(52)))
        root.addView(syncPanel)
        adapter=Tiles()
        grid=GridView(this).apply{
            numColumns=3;horizontalSpacing=dp(6);verticalSpacing=dp(10)
            stretchMode=GridView.STRETCH_COLUMN_WIDTH
            setPadding(dp(12),0,dp(12),dp(12));clipToPadding=false
            adapter=this@NativeOfflineLibraryActivity.adapter
            onItemClickListener=android.widget.AdapterView.OnItemClickListener{_,_,position,_->activate(rows.getOrNull(position))}
            setOnScrollListener(object:AbsListView.OnScrollListener{
                override fun onScrollStateChanged(view:AbsListView?,state:Int){}
                override fun onScroll(view:AbsListView?,first:Int,visible:Int,total:Int){
                    if(!previewing&&visible>0&&first+visible>=total-6&&more&&!loading)loadNext()
                }
            })
        }
        root.addView(grid,LinearLayout.LayoutParams(-1,0,1f))
        preview=ImageView(this).apply{scaleType=ImageView.ScaleType.FIT_CENTER;visibility=View.GONE;contentDescription="Fotografía local"}
        root.addView(preview,LinearLayout.LayoutParams(-1,0,1f))
        tabs=LinearLayout(this).apply{gravity=Gravity.CENTER;setPadding(dp(6),dp(4),dp(6),dp(8))}
        listOf(Mode.FOLDERS to "Carpetas",Mode.PHOTOS to "Fotos",Mode.VIDEOS to "Videos").forEach{(m,label)->
            tabs.addView(Button(this).apply{text=label;styleButton(this);setOnClickListener{select(m)}},
                LinearLayout.LayoutParams(0,dp(48),1f))
        }
        root.addView(tabs)
        setContentView(root)
        onBackPressedDispatcher.addCallback(this,object:OnBackPressedCallback(true){
            override fun handleOnBackPressed(){goBack()}
        })
        clear("Verificando archivos guardados…")
    }
    private fun styleButton(button:Button){button.isAllCaps=false;button.setTextColor(INK);button.setBackgroundColor(Color.TRANSPARENT)}
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private fun rounded(color:Int)=GradientDrawable().apply{setColor(color);cornerRadius=dp(12).toFloat()}
    private fun valid(ticket:Long)=active&&generation==ticket&&!isFinishing&&!isDestroyed
    override fun onResume(){
        super.onResume()
        if(!::grid.isInitialized||isFinishing)return
        active=true;syncAction=false;resetVideoStatus();val ticket=++generation
        val retained=library
        // Hide every private pixel until the original proof is checked again.
        // A warm resume must not parse the entire committed catalog again.
        root.visibility=if(retained!=null)View.INVISIBLE else View.VISIBLE
        entryWorker.execute{
            val reuse=retained?.current()==true
            val opened=if(reuse)retained else NativeOfflineLibrary.open(applicationContext)
            val allowed=opened?.current()==true&&
                (reuse||retained?.deviceOwned()!=true||opened?.let{retained?.acceptsReplacement(it)}==true)
            val online=connected()
            val sync=if(allowed)opened?.syncTicket()?.let(NativePhotoQueueController::deviceStatus)else null
            main.post{
                if(!valid(ticket)){
                    if(opened!==retained)opened?.close()
                    return@post
                }
                if(!allowed||opened==null){
                    if(opened!==retained)opened?.close()
                    if(connected()&&retained?.deviceOwned()!=true){clear("");finish()}else deny()
                    root.visibility=View.VISIBLE
                    return@post
                }
                if(reuse&&library===retained){
                    // The same grid, scroll position and bounded bitmap cache
                    // remain resident. Interrupted visible loads may resume.
                    if(previewing&&preview.drawable==null){
                        previewing=false;preview.visibility=View.GONE
                        grid.visibility=View.VISIBLE;tabs.visibility=View.VISIBLE;status.text=localLabel()
                    }
                    root.visibility=View.VISIBLE
                    refreshVisibleTiles()
                    if(rows.isEmpty()&&more)loadNext()
                }else{
                    retained?.close()
                    library=opened
                    openPage()
                    root.visibility=View.VISIBLE
                }
                cloud.visibility=if(online&&opened.deviceOwned())View.VISIBLE else View.GONE
                renderSync(opened,online,sync)
                main.postDelayed(poll,500)
            }
        }
    }
    private fun refreshVisibleTiles(){
        for(i in 0 until grid.childCount){
            val cell=grid.getChildAt(i) as? LinearLayout?:continue
            val img=cell.getChildAt(0) as? ImageView?:continue
            when(val key=img.tag){
                is NativePhotoIdentity->if(img.drawable==null)requestThumb(key)
                is String->if(covers.get(key)==null)requestCover(key)
            }
        }
    }
    private fun connected()=runCatching{NativeOfflineNetwork(applicationContext).connectionIdentity()!=null}.getOrDefault(false)
    private fun localLabel()=if(library?.deviceOwned()==true)"Almacenamiento local" else "Sin conexión"
    private fun renderSync(session:NativeOfflineLibrary,online:Boolean,state:org.json.JSONObject?){
        syncPanel.visibility=if(session.deviceOwned())View.VISIBLE else View.GONE
        if(!session.deviceOwned())return
        if(mode==Mode.VIDEOS){renderVideoSync(online);requestVideoStatus(session);return}
        val running=state?.optString("state")=="running"
        val pausing=running&&state?.optBoolean("pauseRequested")==true
        syncButton.text=if(pausing)"Pausando…" else if(running)"Pausar" else "Sincronizar fotos"
        syncButton.isEnabled=!syncAction&&!pausing&&(running||online)
        val overview=state?.optJSONObject("overview")
        val total=overview?.optInt("photoCount",0)?:0
        val thumbnails=overview?.optInt("thumbnailsReady",0)?:0
        val previews=overview?.optInt("previewsReady",0)?:0
        val counts=if(total>0)"Miniaturas $thumbnails/$total · Vistas $previews/$total" else null
        syncInfo.text=when{
            pausing->"Finalizando operación en curso…"
            running&&counts==null->"Preparando sincronización…"
            running->counts.orEmpty()
            state?.optString("state")=="complete"->"Fotos sincronizadas"+(counts?.let{" · $it"}?:"")
            state?.optString("state") in setOf("paused","partial","busy")->"Sincronización pausada"+(counts?.let{" · $it"}?:"")
            !online->"Sin conexión · copias locales"
            else->"Copias en el dispositivo"
        }
        // The overview is physically confirmed, not a guessed download count.
        // Existing thumbnails stay resident; retry only previously absent or
        // incomplete visible covers when new receipts have arrived.
        val marker=state?.let{
            "${it.optString("runId")}:${it.optString("state")}:${it.optInt("confirmed")}:${it.optInt("qualityConfirmed")}:$thumbnails:$previews"
        }
        if(marker!=null&&marker!=progressMarker){
            progressMarker=marker
            misses.clear();coverMisses.clear()
            covers.evictAll()
            if(!previewing)refreshVisibleTiles()
        }
    }
    private fun renderVideoSync(online:Boolean){
        val state=videoState
        val running=state?.active()==true
        val counts=state?.takeIf{it.planned}?.let{"Videos guardados ${it.ready}/${it.total}"}
        syncButton.text=if(running)"Pausar videos" else "Sincronizar videos"
        syncButton.isEnabled=videoKnown&&!videoAction&&(running||online)
        syncInfo.text=when{
            videoAction->"Procesando…"
            !videoKnown->"Verificando copias de video…"
            state?.state in setOf("ENQUEUED","BLOCKED")->"Videos en cola · Wi-Fi"
            running->counts?:"Preparando videos…"
            state?.state=="SUCCEEDED"->counts?:"Videos sincronizados"
            state?.state=="CANCELLED"->"Videos pausados"
            state?.state=="FAILED"->"Sincronización incompleta"
            !online->"Sin conexión · copias locales"
            else->"Videos en el dispositivo"
        }
    }
    private fun requestVideoStatus(session:NativeOfflineLibrary,force:Boolean=false){
        if(!active||mode!=Mode.VIDEOS||!session.deviceOwned()||videoChecking||videoAction)return
        val now=android.os.SystemClock.elapsedRealtime()
        if(!force&&now-videoLastPoll<1500)return
        videoChecking=true;videoLastPoll=now
        val ticket=generation
        videoWorker.execute{
            val state=runCatching{
                if(session.current())NativeOriginalScheduler.deviceStatus(applicationContext,null).takeIf{session.current()}else null
            }.getOrNull()
            main.post{
                if(!valid(ticket)||library!==session)return@post
                videoChecking=false
                if(mode!=Mode.VIDEOS)return@post
                videoState=state;videoKnown=state!=null
                renderVideoSync(connected())
                val marker=state?.let{"${it.id}:${it.state}:${it.ready}:${it.total}:${it.planned}"}
                if(marker!=null&&marker!=videoMarker&&!loading&&!videoRefreshing){
                    if(refreshVideoRows(session))videoMarker=marker
                }
            }
        }
    }
    private fun refreshVideoRows(session:NativeOfflineLibrary):Boolean{
        if(rows.size>4096||previewing)return false
        val limit=maxOf(PAGE_SIZE,rows.size)
        val anchor=(rows.getOrNull(grid.firstVisiblePosition) as? Tile.Video)?.media?.storageId()
        val top=grid.getChildAt(0)?.top?:0
        val ticket=generation;val pageScreen=screen
        videoRefreshing=true
        worker.execute{
            val page=session.videoPrefix(limit)
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||pageScreen!=screen||library!==session||mode!=Mode.VIDEOS)return@post
                videoRefreshing=false
                if(!allowed){replaceInvalid(session);return@post}
                if(page==null){videoMarker=null;return@post}
                val next=page.rows.map{Tile.Video(it,true)}
                offset=next.size;more=page.more
                if(next!=rows){
                    rows.clear();rows.addAll(next)
                    status.text=if(rows.isEmpty())"Sin archivos disponibles localmente" else localLabel()
                    adapter.notifyDataSetChanged()
                    val index=rows.indexOfFirst{(it as? Tile.Video)?.media?.storageId()==anchor}
                    if(anchor!=null&&index>=0)grid.setSelectionFromTop(index,top)
                }
            }
        }
        return true
    }
    private fun toggleVideoSync(){
        val session=library?:return
        if(videoAction||!videoKnown||!session.deviceOwned())return
        videoAction=true;renderVideoSync(connected())
        val ticket=generation
        videoWorker.execute{
            val ok=runCatching{
                if(!session.current())false else {
                    val state=NativeOriginalScheduler.deviceStatus(applicationContext,null)
                    val id=state.id
                    if(state.active()&&id!=null)NativeOriginalScheduler.pauseDeviceSync(applicationContext,id)
                    else connected()&&NativeOriginalScheduler.enqueueDeviceSync(applicationContext)!=null
                }
            }.getOrDefault(false)
            main.post{
                if(!valid(ticket)||library!==session)return@post
                videoAction=false
                if(!ok)Toast.makeText(this,"Sincronización de videos no disponible.",Toast.LENGTH_SHORT).show()
                if(mode==Mode.VIDEOS)requestVideoStatus(session,true)
            }
        }
    }
    private fun toggleSync(){
        if(mode==Mode.VIDEOS){toggleVideoSync();return}
        val session=library?:return
        if(syncAction||!session.deviceOwned())return
        syncAction=true;syncButton.isEnabled=false
        val ticket=generation
        entryWorker.execute{
            val ok=runCatching{
                if(!session.current())false else {
                    val existing=session.syncTicket()
                    if(existing!=null&&NativePhotoQueueController.deviceStatus(existing)?.optString("state")=="running")
                        NativePhotoQueueController.pauseDevice(existing)
                    else if(connected())NativePhotoQueueController.startDevice(applicationContext,java.util.UUID.randomUUID().toString(),false)
                    else false
                }
            }.getOrDefault(false)
            main.post{
                if(!valid(ticket))return@post
                syncAction=false
                if(!ok)Toast.makeText(this,"Sincronización no disponible. Reintenta cuando termine la operación actual.",Toast.LENGTH_SHORT).show()
                main.removeCallbacks(poll);main.post(poll)
            }
        }
    }
    /** A freshly committed snapshot invalidates the old proof. Hide private
     * pixels, invalidate queued callbacks and parse only the new snapshot,
     * preserving the current tab. Revocation/account switch stays denied. */
    private fun replaceInvalid(session:NativeOfflineLibrary){
        if(library!==session||!active)return
        if(!session.deviceOwned()){
            if(connected()){clear("");finish()}else deny()
            return
        }
        root.visibility=View.INVISIBLE
        val ticket=++generation
        checking=true
        main.removeCallbacks(poll)
        entryWorker.execute{
            val opened=NativeOfflineLibrary.open(applicationContext)
            val accepted=opened?.let(session::acceptsReplacement)==true
            val online=connected()
            val sync=if(accepted)opened?.syncTicket()?.let(NativePhotoQueueController::deviceStatus)else null
            main.post{
                if(!valid(ticket)){opened?.close();return@post}
                checking=false;syncAction=false;resetVideoStatus()
                if(!accepted||opened==null){opened?.close();deny();root.visibility=View.VISIBLE;return@post}
                session.close();library=opened
                // If the selected folder was removed, the normal page logic
                // falls back to the photo index, never a stale folder.
                progressMarker=null
                openPage()
                cloud.visibility=if(online)View.VISIBLE else View.GONE
                renderSync(opened,online,sync)
                root.visibility=View.VISIBLE
                main.postDelayed(poll,500)
            }
        }
    }
    private val poll=object:Runnable{
        override fun run(){
            if(!active)return
            val session=library?:return
            if(!checking){
                checking=true;val ticket=generation
                entryWorker.execute{
                    val online=connected();val allowed=session.current()
                    val sync=if(allowed)session.syncTicket()?.let(NativePhotoQueueController::deviceStatus)else null
                    main.post{
                        if(!valid(ticket))return@post
                        checking=false
                        if(online&&!session.deviceOwned()){clear("");finish()}
                        else if(!allowed)replaceInvalid(session)
                        else{
                            cloud.visibility=if(online&&session.deviceOwned())View.VISIBLE else View.GONE
                            renderSync(session,online,sync)
                        }
                    }
                }
            }
            main.postDelayed(this,500)
        }
    }
    private fun clear(message:String){
        screen++;loading=false;videoRefreshing=false;videoMarker=null;more=false;offset=0;rows.clear();pending.clear();misses.clear();cache.evictAll();covers.evictAll();coverPending.clear();coverMisses.clear()
        previewing=false;preview.setImageDrawable(null);preview.visibility=View.GONE;tabs.visibility=View.VISIBLE
        grid.visibility=View.VISIBLE;adapter.notifyDataSetChanged()
        status.text=message
        for(i in 0 until tabs.childCount)tabs.getChildAt(i).isEnabled=library!=null
    }
    private fun deny(){
        library?.close();library=null;generation++;checking=false;main.removeCallbacks(poll)
        cloud.visibility=View.GONE;syncPanel.visibility=View.GONE;syncAction=false;progressMarker=null;resetVideoStatus()
        clear("Biblioteca no disponible. Conecta Internet para verificar tu sesión.")
    }
    private fun select(m:Mode){
        if(library==null)return
        if(mode==m&&!previewing&&folderKey==null&&!unplacedOnly)return
        mode=m;folderKey=null;folderParent=null;folderName="HAVANA NICE";unplacedOnly=false
        openPage()
        val session=library?:return
        if(session.deviceOwned()){
            if(m==Mode.VIDEOS){
                videoKnown=false;renderVideoSync(connected());requestVideoStatus(session,true)
            }else{
                syncButton.text="Sincronizar fotos";syncButton.isEnabled=false
                syncInfo.text="Verificando copias…"
                main.removeCallbacks(poll);main.post(poll)
            }
        }
    }
    private fun enter(key:String?,name:String,unplaced:Boolean=false){
        folderKey=key;folderName=name;unplacedOnly=unplaced
        if(key==null)folderParent=null
        openPage()
    }
    private fun openPage(){
        clear(localLabel())
        title.text=if(mode==Mode.FOLDERS)folderName else if(mode==Mode.PHOTOS)"Fotos" else "Videos"
        more=true
        loadNext()
    }
    private fun loadNext(){
        val session=library?:return
        if(!active||loading||videoRefreshing||!more||previewing)return
        loading=true
        val ticket=generation;val pageScreen=screen;val start=offset
        val selected=mode;val key=folderKey;val orphan=unplacedOnly
        worker.execute{
            if(!active||generation!=ticket)return@execute
            val page=runCatching{
                when(selected){
                    Mode.PHOTOS->{
                        val ids=session.page(start,PAGE_SIZE)?:return@runCatching null
                        Page(ids.map{Tile.Photo(it)},start+ids.size,session.page(start+ids.size,1)?.isNotEmpty()==true)
                    }
                    Mode.VIDEOS->session.videoPage(start,PAGE_SIZE)?.let{p->
                        Page(p.rows.map{Tile.Video(it,true)},start+p.rows.size,p.more)
                    }
                    Mode.FOLDERS->session.folderViewPage(key,orphan,start,PAGE_SIZE)?.let{p->
                        val items=ArrayList<Tile>()
                        if(key==null&&!orphan&&start==0&&p.hasUnplaced)items.add(Tile.Unplaced)
                        p.rows.forEach{when(it){
                            is NativeOfflineLibrary.FolderItem.Child->items.add(Tile.Folder(it.folder))
                            is NativeOfflineLibrary.FolderItem.Photo->items.add(Tile.Photo(it.id))
                            is NativeOfflineLibrary.FolderItem.Video->items.add(Tile.Video(it.media,it.registered))
                        }}
                        Page(items,start+p.rows.size,p.more,p.folder)
                    }
                }
            }.getOrNull()
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||pageScreen!=screen||library!==session)return@post
                loading=false
                if(!allowed){replaceInvalid(session);return@post}
                if(page==null){
                    more=false
                    // A legacy snapshot may have no attested folder tree.
                    if(selected==Mode.FOLDERS){mode=Mode.PHOTOS;folderKey=null;unplacedOnly=false;openPage()}
                    else status.text="Archivos no disponibles"
                    return@post
                }
                if(page.folder!=null){folderParent=page.folder.parentKey;folderName=page.folder.name;title.text=folderName}
                rows.addAll(page.rows);offset=page.nextOffset;more=page.more
                status.text=if(rows.isEmpty())"Sin archivos disponibles localmente" else localLabel()
                adapter.notifyDataSetChanged()
            }
        }
    }
    private fun activate(tile:Tile?){
        if(library==null||previewing)return
        when(tile){
            is Tile.Folder->enter(tile.data.key,tile.data.name)
            is Tile.Photo->showPhoto(tile.id)
            is Tile.Video->if(tile.registered)openVideo(tile.media.storageId())else
                Toast.makeText(this,"Video sin copia local",Toast.LENGTH_SHORT).show()
            Tile.Unplaced->enter(null,"Archivos sin carpeta",true)
            null->Unit
        }
    }
    private fun goBack(){
        if(previewing){previewSerial++;previewing=false;preview.setImageDrawable(null);preview.visibility=View.GONE;grid.visibility=View.VISIBLE;tabs.visibility=View.VISIBLE;status.text=localLabel();return}
        if(mode==Mode.FOLDERS&&(folderKey!=null||unplacedOnly)){
            enter(if(unplacedOnly)null else folderParent,"HAVANA NICE");return
        }
        if(mode!=Mode.FOLDERS){select(Mode.FOLDERS);return}
        if(!moveTaskToBack(true))finish()
    }
    private inner class Tiles:BaseAdapter(){
        override fun getCount()=rows.size
        override fun getItem(position:Int)=rows[position]
        override fun getItemId(position:Int)=position.toLong()
        override fun getView(position:Int,convertView:View?,parent:ViewGroup):View{
            val box=(convertView as? LinearLayout)?:LinearLayout(this@NativeOfflineLibraryActivity).apply{
                orientation=LinearLayout.VERTICAL
                addView(ImageView(context).apply{scaleType=ImageView.ScaleType.CENTER_CROP;clipToOutline=true},
                    LinearLayout.LayoutParams(-1,dp(96)))
                addView(TextView(context).apply{textSize=13f;setTextColor(INK);maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END},
                    LinearLayout.LayoutParams(-1,dp(36)))
            }
            val icon=box.getChildAt(0) as ImageView;val label=box.getChildAt(1) as TextView
            val tile=getItem(position)
            icon.setImageDrawable(null);icon.background=rounded(TILE);icon.tag=null
            val width=((grid.width-grid.paddingLeft-grid.paddingRight-dp(12))/3).coerceAtLeast(dp(64))
            icon.layoutParams.height=width
            label.text="";label.visibility=View.VISIBLE
            box.contentDescription=null; box.setOnClickListener{activate(tile)}
            when(tile){
                is Tile.Photo->{
                    label.visibility=View.GONE
                    box.contentDescription=if(mode==Mode.FOLDERS)"Abrir fotografía de carpeta" else "Abrir fotografía "+(position+1)
                    icon.tag=tile.id
                    val bitmap=cache.get(tile.id)
                    if(bitmap!=null)icon.setImageBitmap(bitmap)else requestThumb(tile.id)
                }
                is Tile.Folder->{
                    label.text=tile.data.name;box.contentDescription="Abrir carpeta: "+tile.data.name
                    icon.tag=tile.data.key
                    val cover=covers.get(tile.data.key)
                    if(cover!=null)icon.setImageBitmap(cover)else{
                        icon.setImageResource(android.R.drawable.ic_menu_agenda)
                        requestCover(tile.data.key)
                    }
                }
                is Tile.Video->{label.text=tile.media.displayName+if(tile.registered)"" else " · Sin copia local";box.contentDescription="Abrir video local: "+tile.media.displayName;icon.setImageResource(android.R.drawable.ic_media_play)}
                Tile.Unplaced->{label.text="Archivos sin carpeta";box.contentDescription="Abrir archivos sin carpeta";icon.setImageResource(android.R.drawable.ic_menu_agenda)}
            }
            return box
        }
    }
    private fun requestThumb(id:NativePhotoIdentity){
        val session=library?:return
        if(id in misses||pending.size>=24||!pending.add(id))return
        val ticket=generation;val viewScreen=screen
        worker.execute{
            if(!active||generation!=ticket)return@execute
            val bmp=decode(session.read(id)?.second,256)
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||viewScreen!=screen||library!==session||!allowed){bmp?.recycle();return@post}
                // Missing thumbnails are remembered until this screen changes.
                pending.remove(id)
                if(bmp!=null)cache.put(id,bmp) else misses.add(id)
                for(i in 0 until grid.childCount){
                    val cell=grid.getChildAt(i) as? LinearLayout?:continue
                    val img=cell.getChildAt(0) as? ImageView?:continue
                    val visibleId=img.tag as? NativePhotoIdentity?:continue
                    if(visibleId==id&&bmp!=null)img.setImageBitmap(bmp)
                    else if(img.drawable==null)requestThumb(visibleId)
                }
            }
        }
    }
    private fun requestCover(key:String){
        val session=library?:return
        if(key in coverMisses||coverPending.size>=12||!coverPending.add(key))return
        val ticket=generation;val viewScreen=screen
        worker.execute{
            if(!active||generation!=ticket)return@execute
            val images=session.folderCoverIds(key).mapNotNull{decode(session.read(it)?.second,128)}
            val bitmap=if(images.isEmpty())null else runCatching{
                Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888).also{result->
                    val canvas=android.graphics.Canvas(result);canvas.drawColor(TILE)
                    val paint=android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG)
                    images.forEachIndexed{index,image->
                        val size=if(images.size==1)256 else 127
                        val left=(index%2)*129;val top=(index/2)*129
                        val side=minOf(image.width,image.height)
                        val sx=(image.width-side)/2;val sy=(image.height-side)/2
                        canvas.drawBitmap(image,android.graphics.Rect(sx,sy,sx+side,sy+side),
                            android.graphics.Rect(left,top,left+size,top+size),paint)
                    }
                }
            }.getOrNull()
            images.forEach{it.recycle()}
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||viewScreen!=screen||library!==session||!allowed){bitmap?.recycle();return@post}
                coverPending.remove(key)
                if(bitmap!=null)covers.put(key,bitmap)else coverMisses.add(key)
                for(i in 0 until grid.childCount){
                    val cell=grid.getChildAt(i) as? LinearLayout?:continue
                    val img=cell.getChildAt(0) as? ImageView?:continue
                    val visibleKey=img.tag as? String?:continue
                    if(visibleKey==key&&bitmap!=null)img.setImageBitmap(bitmap)
                    else if(covers.get(visibleKey)==null)requestCover(visibleKey)
                }
            }
        }
    }
    private fun showPhoto(id:NativePhotoIdentity){
        val session=library?:return
        val ticket=generation;val viewScreen=screen
        val serial=++previewSerial
        previewing=true;grid.visibility=View.GONE;preview.visibility=View.VISIBLE;tabs.visibility=View.GONE
        status.text="Abriendo copia local…"
        worker.execute{
            val full=decode(session.read(id.copy(kind="preview"))?.second,1600)
            val image=full?:decode(session.read(id)?.second,256)
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||viewScreen!=screen||serial!=previewSerial||!previewing||library!==session||!allowed){image?.recycle();return@post}
                preview.setImageBitmap(image)
                status.text=if(image==null)"Fotografía sin copia local" else if(full==null)"Miniatura local" else localLabel()
            }
        }
    }
    private fun openVideo(id:String){
        val session=library?:return
        val ticket=generation;val viewScreen=screen
        worker.execute{
            val token=NativeOriginalPlayback.authorizeOfflineVideo(applicationContext,session,id)
            val allowed=session.current()
            main.post{
                if(!valid(ticket)||viewScreen!=screen||library!==session||!allowed){token?.let(NativeOriginalPlayback::discard);return@post}
                if(token==null){Toast.makeText(this,"Video sin copia local verificada",Toast.LENGTH_SHORT).show();return@post}
                if(runCatching{startActivity(Intent(this,NativeVideoActivity::class.java).putExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,token))}.isFailure)
                    NativeOriginalPlayback.discard(token)
            }
        }
    }
    override fun onPause(){
        active=false;generation++;main.removeCallbacksAndMessages(null);checking=false;resetVideoStatus()
        // FLAG_SECURE remains set and contents are hidden immediately.
        // The resident session is neither shown nor trusted while paused.
        if(::root.isInitialized)root.visibility=View.INVISIBLE
        pending.clear();coverPending.clear();loading=false
        super.onPause()
    }
    override fun onDestroy(){
        library?.close();library=null
        worker.shutdownNow();entryWorker.shutdownNow();videoWorker.shutdownNow()
        super.onDestroy()
    }
    companion object{
        private const val PAGE_SIZE=48
        private val INK=Color.rgb(32,36,34)
        private val MUTED=Color.rgb(105,110,107)
        private val TILE=Color.rgb(239,241,239)
        private fun decode(bytes:ByteArray?,maxSide:Int):Bitmap?=runCatching{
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

