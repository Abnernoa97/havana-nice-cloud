package com.havananice.cloud

import java.io.File

/** Physical original-copy paths and byte accounting; no database or mutation. */
internal class NativeOriginalFilePaths(filesDir: File) {
    private val root = File(filesDir, "hn_native_original_copies_v1")

    fun kindName(kind: NativeOfflineFiles.Kind): String {
        require(kind != NativeOfflineFiles.Kind.PHOTO)
        return kind.extension
    }
    fun directory(kind: NativeOfflineFiles.Kind) = File(root, kindName(kind))
    fun resolve(kind: NativeOfflineFiles.Kind, name: String): File? {
        if (!name.matches(Regex("[a-f0-9-]{36}\\." + kindName(kind)))) return null
        val dir = directory(kind)
        val file = File(dir, name)
        return file.takeIf { !java.nio.file.Files.isSymbolicLink(it.toPath()) &&
            it.canonicalFile.parentFile == dir.canonicalFile }
    }

    fun used(kind: NativeOfflineFiles.Kind): Long? {
        val dir = directory(kind)
        if (!dir.exists()) return 0L
        return dir.listFiles()?.filter { it.isFile }?.sumOf { it.length() }
    }
}
