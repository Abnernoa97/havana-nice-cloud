package com.havananice.cloud

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.ValueCallback
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts

/** Owns only document selection and pending folder/callback state. MainActivity owns origin authorization. */
internal class NativeDocumentPickers(
    private val activity: MainActivity,
    private val notifyWebStatus: () -> Unit,
) {
    private var pendingFolderKey: String? = null
    private var pendingFolderName: String = "RAÍZ"
    // Retain the legacy HTML chooser for older web deployments.
    private var pendingNativeAudioFolderKey: String? = null
    private var pendingNativeAudioFolderName: String = "AUDIO"
    private val nativeAudioPicker = activity.registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isEmpty()) return@registerForActivityResult
        val granted = uris.distinct().filter { uri ->
            uri.scheme == "content" && runCatching {
                activity.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                true
            }.getOrDefault(false)
        }
        val added = UploadStore.enqueueBatch(activity, granted, pendingNativeAudioFolderKey,
            pendingNativeAudioFolderName, category = "audio")
        if (added > 0) {
            UploadScheduler.enqueue(activity)
            notifyWebStatus()
        }
        if (added < uris.distinct().size) Toast.makeText(activity,
            "AUDIO: solo MP3 o M4A válidos de hasta 3 GB, con permiso de lectura.", Toast.LENGTH_LONG).show()
    }

    private var pendingAudioFileCallback: ValueCallback<Array<Uri>>? = null

    private val audioPicker = activity.registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        val callback = pendingAudioFileCallback
        pendingAudioFileCallback = null
        if (callback == null) return@registerForActivityResult

        // SAF results can come from third-party providers: return only
        // content:// documents with a confirmed .mp3 or .m4a display name.
        val safeUri = uri?.takeIf { it.scheme == "content" }?.takeIf { document ->
            runCatching {
                activity.contentResolver.query(
                    document,
                    arrayOf(OpenableColumns.DISPLAY_NAME),
                    null, null, null,
                )?.use { cursor ->
                    val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    cursor.moveToFirst() && index >= 0 &&
                        cursor.getString(index)?.let { name ->
                            name.endsWith(".mp3", ignoreCase = true) || name.endsWith(".m4a", ignoreCase = true)
                        } == true
                } == true
            }.getOrDefault(false)
        }
        callback.onReceiveValue(safeUri?.let { arrayOf(it) })
    }

    private val picker = activity.registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isEmpty()) return@registerForActivityResult

        uris.forEach { uri ->
            runCatching {
                activity.contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
        }

        val added = UploadStore.enqueueBatch(
            activity,
            uris,
            pendingFolderKey,
            pendingFolderName,
        )

        if (added > 0) {
            UploadScheduler.enqueue(activity)
            notifyWebStatus()
        }
    }

    fun restore(savedInstanceState: Bundle?) {
        pendingFolderKey = savedInstanceState?.getString("galleryFolderKey")
        pendingFolderName = savedInstanceState?.getString("galleryFolderName") ?: "RAÍZ"
        pendingNativeAudioFolderKey = savedInstanceState?.getString("nativeAudioFolderKey")
        pendingNativeAudioFolderName = savedInstanceState?.getString("nativeAudioFolderName") ?: "AUDIO"
    }

    fun save(outState: Bundle) {
        outState.putString("galleryFolderKey", pendingFolderKey)
        outState.putString("galleryFolderName", pendingFolderName)
        outState.putString("nativeAudioFolderKey", pendingNativeAudioFolderKey)
        outState.putString("nativeAudioFolderName", pendingNativeAudioFolderName)
    }

    fun chooseLegacyAudio(filePathCallback: ValueCallback<Array<Uri>>) {
        pendingAudioFileCallback?.onReceiveValue(null)
        pendingAudioFileCallback = filePathCallback
        runCatching { audioPicker.launch(arrayOf("audio/*")) }
            .onFailure {
                pendingAudioFileCallback = null
                filePathCallback.onReceiveValue(null)
            }
    }

    fun cancelLegacyAudioCallback() {
        pendingAudioFileCallback?.onReceiveValue(null)
        pendingAudioFileCallback = null
    }

    fun openNativePicker(folderKey: String?, folderName: String) {
        pendingFolderKey = folderKey
        pendingFolderName = folderName
        runCatching { picker.launch(arrayOf("image/*", "video/*")) }.onFailure {
            Toast.makeText(activity, "No se pudo abrir el selector de galería.", Toast.LENGTH_LONG).show()
        }
    }

    fun openNativeAudioPicker(folderKey: String?, folderName: String) {
        pendingNativeAudioFolderKey = folderKey
        pendingNativeAudioFolderName = folderName
        runCatching { nativeAudioPicker.launch(arrayOf("audio/*")) }.onFailure {
            Toast.makeText(activity, "No se pudo abrir el selector de AUDIO.", Toast.LENGTH_LONG).show()
        }
    }
}
