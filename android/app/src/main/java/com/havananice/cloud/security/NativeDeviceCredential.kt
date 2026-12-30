package com.havananice.cloud

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The existing server-issued device credential, never an offline identity proof.
 * A durable empty record is a revocation, distinct from first migration.
 * Shared by the origin-scoped bridge and explicit native enrollment.
 */
internal object NativeDeviceCredential {
    private const val ALIAS = "hn_cloud_device_credential_v1"
    private fun prefs(context: Context) = context.getSharedPreferences(ALIAS, Context.MODE_PRIVATE)
    private fun key(create: Boolean): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        check(create)
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
        }.generateKey()
    }
    data class State(val initialized: Boolean, val token: String?)
    fun read(context: Context): State {
        val value = prefs(context).getString("credential", null) ?: return State(false, null)
        if (value.isEmpty()) return State(true, null)
        val bytes = Base64.decode(value, Base64.NO_WRAP)
        check(bytes.size in 29..2048)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        val token = cipher.doFinal(bytes.copyOfRange(12, bytes.size)).toString(Charsets.UTF_8)
        check(valid(token))
        return State(true, token)
    }
    /** Opaque revision of the encrypted credential record. No token is
     * returned, decrypted or persisted by this comparison. */
    fun recordWitness(context: Context): String? =
        prefs(context).getString("credential",null)?.takeIf{it.isNotEmpty()}
            ?.let{NativeOfflineFiles.sha256(it.toByteArray(Charsets.UTF_8))}
    fun valid(token: String): Boolean = token.length in 1..1024 &&
        token.matches(Regex("d1\\.[0-9]+\\.[a-fA-F0-9-]{36}\\.[A-Za-z0-9_-]+"))
    /** Changes even when an already empty credential is revoked. An
     * in-flight first enrollment cannot overwrite a concurrent revocation. */
    fun revision(context:Context):String=prefs(context).getString("revision",null)
        ?:recordWitness(context)?:"uninitialized"
    @Synchronized
    fun installFirst(context:Context,token:String,expectedRevision:String,current:()->Boolean):Boolean {
        if(revision(context)!=expectedRevision||!prefs(context).getString("credential",null).isNullOrEmpty()||!current())return false
        save(context,token)
        return true
    }
    @Synchronized
    fun save(context: Context, token: String) {
        require(valid(token))
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key(true))
        check(cipher.iv.size == 12)
        val value = Base64.encodeToString(cipher.iv + cipher.doFinal(token.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        check(prefs(context).edit().putString("credential", value).putString("revision",java.util.UUID.randomUUID().toString()).commit())
    }
    @Synchronized
    fun revoke(context: Context) {
        check(prefs(context).edit().putString("credential", "").putString("revision",java.util.UUID.randomUUID().toString()).commit())
    }
}

