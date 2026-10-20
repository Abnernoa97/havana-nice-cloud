package com.havananice.cloud.nativegallerylab

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog

/*
 * Values transcribed from src/style.css on main at
 * cb3b651b644125f92738a805983b382f6877795d:
 * .galleryAlbumsRoot, .galleryInsideAlbum, .albumCover, .albumMeta, .bottomDock.
 * Dedicated UI fixture, NOT a replacement for the official app.
 */
private object GalleryTokens {
    val background = Color(0xFFF7F8FA)   // --galaxy-bg
    val blue = Color(0xFF145F9B)         // --galaxy-blue
    val blueStrong = Color(0xFF0F5B96)   // --galaxy-blue-strong
    val muted = Color(0xFF8B929A)        // --galaxy-muted
    val emptyCover = Color(0xFFE9EDF1)
    val dock = Color(0xFFF1EADF)         // beige palette, .bottomDock override
    val dockText = Color(0xFF26211D)
    val dockBorder = Color(0xFFDED4C7)
    val white = Color(0xFFFFFAF3)
}

@Composable
internal fun NativeGalleryLab() {
    var currentId by rememberSaveable { mutableStateOf(DemoCatalog.ROOT) }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var menuOpen by rememberSaveable { mutableStateOf(false) }
    var columnCount by rememberSaveable { mutableIntStateOf(3) }
    var demoDialog by rememberSaveable { mutableStateOf<String?>(null) }

    val inRoot = currentId == DemoCatalog.ROOT
    val currentName = if (inRoot) "Álbumes" else DemoCatalog.byId(currentId)?.title.orEmpty()
    val visibleFolders = remember(currentId, query) {
        DemoCatalog.children(currentId).filter { it.title.contains(query, ignoreCase = true) }
    }

    fun closeOrBack() {
        when {
            demoDialog != null -> demoDialog = null
            menuOpen -> menuOpen = false
            searchOpen -> { searchOpen = false; query = "" }
            !inRoot -> {
                currentId = DemoCatalog.byId(currentId)?.parentId ?: DemoCatalog.ROOT
                query = ""
            }
        }
    }
    BackHandler(enabled = !inRoot || menuOpen || searchOpen || demoDialog != null) {
        closeOrBack()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GalleryTokens.background)
            .windowInsetsPadding(WindowInsets.systemBars),
    ) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(modifier = Modifier.fillMaxSize()) {
                GalleryHeader(
                    title = currentName,
                    root = inRoot,
                    query = query,
                    searchOpen = searchOpen,
                    onQuery = { query = it },
                    onBack = { closeOrBack() },
                    onSearch = { searchOpen = !searchOpen; menuOpen = false; query = "" },
                    onMenu = { menuOpen = !menuOpen; searchOpen = false; query = "" },
                )

                LazyVerticalGrid(
                    columns = GridCells.Fixed(columnCount),
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .padding(
                            start = if (inRoot) 18.dp else if (columnCount == 3) 10.dp else 8.dp,
                            end = if (inRoot) 18.dp else if (columnCount == 3) 10.dp else 8.dp,
                        ),
                    contentPadding = PaddingValues(top = if (inRoot) 2.dp else 0.dp, bottom = 20.dp),
                    horizontalArrangement = Arrangement.spacedBy(
                        if (inRoot && columnCount == 3) 12.dp
                        else if (!inRoot && columnCount == 3) 8.dp
                        else 7.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(
                        if (inRoot) 22.dp else 17.dp,
                    ),
                ) {
                    items(visibleFolders, key = { it.id }) { folder ->
                        AlbumTile(
                            album = folder,
                            isRoot = inRoot,
                            onClick = {
                                currentId = folder.id
                                query = ""
                                searchOpen = false
                                menuOpen = false
                                columnCount = 3
                            },
                        )
                    }
                }
            }

            if (menuOpen) {
                GalleryViewPopup(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(top = if (inRoot) 64.dp else 53.dp, end = 18.dp),
                    currentColumns = columnCount,
                    onSelect = { columnCount = it; menuOpen = false },
                )
            }
        }
        BottomDock(
            onProfile = { demoDialog = "PERFIL" },
            onPlus = { demoDialog = "CREAR O SUBIR" },
            onAi = { demoDialog = "IA" },
        )
    }

    if (demoDialog != null) {
        Dialog(onDismissRequest = { demoDialog = null }) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color.White)
                    .padding(22.dp),
            ) {
                Text(demoDialog.orEmpty(), color = GalleryTokens.blue, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(10.dp))
                Text(
                    "Prototipo aislado: esta sección no se conecta a la nube, las sesiones ni a los archivos reales.",
                    fontSize = 13.sp,
                    color = Color(0xFF526170),
                )
                Spacer(Modifier.height(18.dp))
                Text(
                    "CERRAR",
                    modifier = Modifier.align(Alignment.End).clickable { demoDialog = null }.padding(10.dp),
                    color = GalleryTokens.blue,
                    fontSize = 13.sp,
                )
            }
        }
    }
}

@Composable
private fun GalleryHeader(
    title: String,
    root: Boolean,
    query: String,
    searchOpen: Boolean,
    onQuery: (String) -> Unit,
    onBack: () -> Unit,
    onSearch: () -> Unit,
    onMenu: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(
                start = if (root) 18.dp else 14.dp,
                end = if (root) 18.dp else 14.dp,
                top = if (root) 13.dp else 10.dp,
                bottom = if (root) 15.dp else 10.dp,
            ),
    ) {
        Row(
            Modifier.fillMaxWidth().height(if (root) 62.dp else 52.dp),
            verticalAlignment = if (root) Alignment.Bottom else Alignment.CenterVertically,
        ) {
            if (!root) {
                Box(Modifier.width(35.dp).height(40.dp).clickable(onClick = onBack), contentAlignment = Alignment.Center) {
                    Canvas(Modifier.size(27.dp)) {
                        val stroke = 1.8.dp.toPx()
                        drawLine(GalleryTokens.blue, Offset(size.width * .63f, size.height * .19f),
                            Offset(size.width * .31f, size.height * .5f), stroke, cap = StrokeCap.Round)
                        drawLine(GalleryTokens.blue, Offset(size.width * .31f, size.height * .5f),
                            Offset(size.width * .63f, size.height * .81f), stroke, cap = StrokeCap.Round)
                    }
                }
                Spacer(Modifier.width(5.dp))
            }

            Text(
                title,
                modifier = Modifier.weight(1f).padding(bottom = if (root) 2.dp else 0.dp),
                color = GalleryTokens.blue,
                fontSize = if (root) 34.sp else 27.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = if (root) (-1.6).sp else (-0.95).sp,
                lineHeight = if (root) 34.sp else 28.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            GalleryIconButton(
                description = "Buscar",
                size = if (root) 40.dp else 38.dp,
                onClick = onSearch,
            ) {
                Canvas(Modifier.size(if (root) 24.dp else 23.dp)) {
                    val stroke = 1.65.dp.toPx()
                    drawCircle(
                        color = GalleryTokens.blueStrong,
                        radius = size.minDimension * .275f,
                        center = Offset(size.width * .43f, size.height * .43f),
                        style = Stroke(width = stroke),
                    )
                    drawLine(
                        GalleryTokens.blueStrong,
                        Offset(size.width * .63f, size.height * .63f),
                        Offset(size.width * .88f, size.height * .88f),
                        stroke,
                        cap = StrokeCap.Round,
                    )
                }
            }
            GalleryIconButton(
                description = "Opciones de vista",
                size = if (root) 40.dp else 38.dp,
                onClick = onMenu,
            ) {
                Text("⋮", fontSize = 28.sp, lineHeight = 30.sp, color = GalleryTokens.blueStrong)
            }
        }

        if (searchOpen) {
            Spacer(Modifier.height(if (root) 14.dp else 8.dp))
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color(0xFFECEFF3))
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                BasicTextField(
                    value = query,
                    onValueChange = onQuery,
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    textStyle = androidx.compose.ui.text.TextStyle(color = Color(0xFF202833), fontSize = 15.sp),
                    decorationBox = { inner ->
                        Box {
                            if (query.isEmpty()) Text("Buscar álbum", fontSize = 15.sp, color = Color(0xFF8D97A4))
                            inner()
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun GalleryIconButton(
    description: String,
    size: androidx.compose.ui.unit.Dp,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    Box(
        Modifier.size(size).clip(CircleShape).clickable(onClick = onClick).semantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) { content() }
}

@Composable
private fun GalleryViewPopup(
    modifier: Modifier,
    currentColumns: Int,
    onSelect: (Int) -> Unit,
) {
    Column(
        modifier.width(176.dp).shadow(9.dp, RoundedCornerShape(22.dp))
            .clip(RoundedCornerShape(22.dp)).background(Color.White).padding(vertical = 6.dp),
    ) {
        listOf(2 to "Grandes", 3 to "Medianas", 4 to "Pequeñas").forEach { (columns, name) ->
            Row(
                Modifier.fillMaxWidth().height(46.dp)
                    .background(if (columns == currentColumns) Color(0xFFF3F7FB) else Color.White)
                    .clickable { onSelect(columns) }.padding(horizontal = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(name, modifier = Modifier.weight(1f), fontSize = 14.sp,
                    color = if (columns == currentColumns) GalleryTokens.blue else Color(0xFF263746))
                if (columns == currentColumns) Text("✓", fontSize = 15.sp, color = GalleryTokens.blue)
            }
        }
    }
}

@Composable
private fun AlbumTile(album: DemoAlbum, isRoot: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .975f else 1f, label = "album-touch")

    Column(
        modifier = Modifier.fillMaxWidth().clickable(
            interactionSource = interaction,
            indication = null,
            onClick = onClick,
        ).semantics { contentDescription = "Abrir álbum " + album.title },
    ) {
        AlbumCover(
            count = album.coverCount.coerceIn(1, 4),
            seed = album.seed,
            radius = if (isRoot) 22.dp else 16.dp,
            modifier = Modifier.fillMaxWidth().aspectRatio(1f).scale(scale),
        )
        Spacer(Modifier.height(if (isRoot) 8.dp else 7.dp))
        Text(
            album.title,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
            color = GalleryTokens.blue,
            fontSize = if (isRoot) 14.sp else 12.5.sp,
            fontWeight = FontWeight.Medium,
            letterSpacing = (-.2).sp,
            lineHeight = if (isRoot) 16.sp else 15.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            album.itemCount.toString(),
            modifier = Modifier.padding(horizontal = 2.dp),
            color = GalleryTokens.muted,
            fontSize = if (isRoot) 11.sp else 10.sp,
            lineHeight = 12.sp,
        )
    }
}

@Composable
private fun AlbumCover(count: Int, seed: Int, radius: androidx.compose.ui.unit.Dp, modifier: Modifier = Modifier) {
    val gap = 1.dp
    Box(modifier.clip(RoundedCornerShape(radius)).background(GalleryTokens.emptyCover)) {
        when (count) {
            1 -> MockImage(seed, Modifier.fillMaxSize())
            2 -> Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                MockImage(seed, Modifier.weight(1f).fillMaxHeight())
                MockImage(seed + 1, Modifier.weight(1f).fillMaxHeight())
            }
            3 -> Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                MockImage(seed, Modifier.weight(1f).fillMaxHeight())
                Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(gap)) {
                    MockImage(seed + 1, Modifier.fillMaxWidth().weight(1f))
                    MockImage(seed + 2, Modifier.fillMaxWidth().weight(1f))
                }
            }
            else -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(gap)) {
                Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    MockImage(seed, Modifier.fillMaxHeight().weight(1f))
                    MockImage(seed + 1, Modifier.fillMaxHeight().weight(1f))
                }
                Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    MockImage(seed + 2, Modifier.fillMaxHeight().weight(1f))
                    MockImage(seed + 3, Modifier.fillMaxHeight().weight(1f))
                }
            }
        }
    }
}

/**
 * Procedurally drawn, lightweight MOCK scenery, not copied or downloaded photos.
 * The real native-thumbnail pipeline is deliberately NOT part of Gallery 01.
 */
@Composable
private fun MockImage(seed: Int, modifier: Modifier) {
    val palettes = remember {
        listOf(
            listOf(Color(0xFF90B3C4), Color(0xFFD9C8A7), Color(0xFF6B8069)),
            listOf(Color(0xFFA0B0AF), Color(0xFFE9C6A8), Color(0xFF7D736C)),
            listOf(Color(0xFF6B97A3), Color(0xFFE6E2C9), Color(0xFF4B746D)),
            listOf(Color(0xFFB5A697), Color(0xFFEAD9B8), Color(0xFF738A83)),
            listOf(Color(0xFF83A9B4), Color(0xFFDFB7A5), Color(0xFF58666E)),
            listOf(Color(0xFFAEAE9C), Color(0xFFDFD4B9), Color(0xFF6A8277)),
        )
    }
    val p = palettes[Math.floorMod(seed, palettes.size)]
    Canvas(modifier) {
        drawRect(Brush.verticalGradient(listOf(p[0], p[1])))
        drawCircle(color = Color(0xFFFAE9CD).copy(alpha = .74f),
            radius = size.minDimension * .13f,
            center = Offset(size.width * .77f, size.height * .26f))
        val ridge = Path().apply {
            moveTo(0f, size.height * .68f)
            lineTo(size.width * .25f, size.height * (if (seed % 2 == 0) .43f else .54f))
            lineTo(size.width * .48f, size.height * .66f)
            lineTo(size.width * .7f, size.height * .49f)
            lineTo(size.width, size.height * .67f)
            lineTo(size.width, size.height)
            lineTo(0f, size.height)
            close()
        }
        drawPath(ridge, p[2].copy(alpha = .8f))
        drawRect(p[2].copy(alpha = .45f),
            topLeft = Offset(0f, size.height * .88f),
            size = androidx.compose.ui.geometry.Size(size.width, size.height * .12f))
    }
}

@Composable
private fun BottomDock(onProfile: () -> Unit, onPlus: () -> Unit, onAi: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().height(72.dp)
            .background(GalleryTokens.dock)
            .border(width = .5.dp, color = GalleryTokens.dockBorder),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        DockSide("○", "PERFIL", onProfile, Modifier.weight(1f), 22)
        Box(Modifier.width(78.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
            Box(
                Modifier.size(54.dp).clip(CircleShape)
                    .background(GalleryTokens.dockText)
                    .clickable(onClick = onPlus),
                contentAlignment = Alignment.Center,
            ) {
                Text("+", color = GalleryTokens.white, fontSize = 32.sp,
                    fontWeight = FontWeight.Light, lineHeight = 34.sp)
            }
        }
        DockSide("✦", "IA", onAi, Modifier.weight(1f), 18)
    }
}

@Composable
private fun DockSide(symbol: String, label: String, onClick: () -> Unit, modifier: Modifier, iconSize: Int) {
    Column(
        modifier.fillMaxHeight().clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(symbol, fontSize = iconSize.sp, color = GalleryTokens.dockText, lineHeight = 24.sp)
        Spacer(Modifier.height(4.dp))
        Text(label, fontSize = 7.sp, letterSpacing = 1.sp,
            color = Color(0xFF6F6F6F), lineHeight = 9.sp)
    }
}
