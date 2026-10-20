package com.havananice.cloud.nativegallerylab

/**
 * Synthetic UI fixture only. Names, counts, and illustrated covers do NOT represent
 * the real Google Drive library. This lab never requests or accesses personal media.
 */
internal data class DemoAlbum(
    val id: String,
    val title: String,
    val parentId: String,
    val itemCount: Int,
    val coverCount: Int = 4,
    val seed: Int = 0,
)

internal object DemoCatalog {
    const val ROOT = "root"
    val folders = listOf(
        DemoAlbum("familia", "FAMILIA", ROOT, 28, 4, 1),
        DemoAlbum("havana", "HAVANA NICE", ROOT, 36, 4, 4),
        DemoAlbum("proyectos", "PROYECTOS", ROOT, 12, 4, 8),
        DemoAlbum("nubes", "NUBES", ROOT, 11, 4, 12),
        DemoAlbum("variados", "Variados", ROOT, 7, 2, 16),
        DemoAlbum("grabacion", "Grabación", ROOT, 3, 3, 19),
        DemoAlbum("zirandaro", "ZIRANDARO", "familia", 18, 4, 22),
        DemoAlbum("fotos", "Fotografías", "familia", 9, 4, 25),
        DemoAlbum("reuniones", "Reuniones", "familia", 8, 4, 28),
        DemoAlbum("album-01", "Álbum 01", "zirandaro", 12, 4, 31),
        DemoAlbum("album-02", "Álbum 02", "zirandaro", 8, 4, 34),
        DemoAlbum("album-03", "Álbum 03", "zirandaro", 14, 4, 37),
        DemoAlbum("album-04", "Álbum 04", "zirandaro", 5, 2, 40),
        DemoAlbum("album-05", "Álbum 05", "zirandaro", 7, 4, 43),
        DemoAlbum("album-06", "Álbum 06", "zirandaro", 6, 4, 46),
    )

    fun children(parentId: String): List<DemoAlbum> =
        folders.filter { it.parentId == parentId }

    fun byId(id: String): DemoAlbum? = folders.firstOrNull { it.id == id }
}
