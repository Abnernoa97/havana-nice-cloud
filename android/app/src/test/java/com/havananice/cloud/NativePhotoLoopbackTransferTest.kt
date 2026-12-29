package com.havananice.cloud

import java.io.File
import java.net.InetAddress
import java.net.Proxy
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.Assert.*
import org.junit.Test

/** Actual HTTP body streaming and Call.cancel on loopback only. No Cloud,
 * provider, credentials, Android storage or existing media. The same staging
 * routine used by NativePhotoTransfer must reject an incomplete body. */
class NativePhotoLoopbackTransferTest {
    private val bytes=ByteArray(96*1024){i->(i%251).toByte()}.apply {
        this[0]=(-1).toByte();this[1]=(-40).toByte()
        this[size-2]=(-1).toByte();this[size-1]=(-39).toByte()
    }
    private val expected=NativePhotoSourcePolicy.Expected(bytes.size.toLong(),NativePhotoFiles.sha256(bytes))
    private val client=OkHttpClient.Builder().proxy(Proxy.NO_PROXY).followRedirects(false)
        .retryOnConnectionFailure(false).callTimeout(10,TimeUnit.SECONDS).build()

    private fun withServer(write:(Socket)->Unit, test:(String)->Unit) {
        ServerSocket(0,1,InetAddress.getByName("127.0.0.1")).use { server ->
            server.soTimeout=10000
            val executor=Executors.newSingleThreadExecutor()
            val worker=executor.submit {
                server.accept().use { socket ->
                    socket.soTimeout=10000
                    val reader=socket.getInputStream().bufferedReader(Charsets.US_ASCII)
                    check(reader.readLine()=="GET /photo HTTP/1.1")
                    while(true){val line=checkNotNull(reader.readLine());if(line.isEmpty())break}
                    write(socket)
                }
            }
            try {
                test("http://127.0.0.1:${server.localPort}/photo")
                worker.get(12,TimeUnit.SECONDS)
            } finally {
                server.close()
                executor.shutdownNow()
            }
        }
    }

    private fun headers(socket:Socket) {
        socket.getOutputStream().write(("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\n"+
            "Content-Length: ${bytes.size}\r\nConnection: close\r\n\r\n").toByteArray(Charsets.US_ASCII))
    }
    private fun download(url:String,temp:File,stop:NativePhotoCancellation,
                         proof:NativePhotoSourcePolicy.Expected=expected,
                         reading:()->Boolean={true}):NativePhotoTransfer.Receipt {
        val call=client.newCall(Request.Builder().url(url).build())
        check(stop.attach(call))
        try {
            return call.execute().use { response ->
                check(response.code==200)
                val body=checkNotNull(response.body)
                NativePhotoTransfer.stage(temp,body.byteStream(),proof.bytes,body.contentLength(),
                    "image/jpeg",proof,{stop.running()&&reading()},{true})
            }
        } finally { stop.detach(call) }
    }

    @Test fun verifiedResponseStreamsIntoExactDigestAndFile() {
        withServer({socket->headers(socket);socket.getOutputStream().write(bytes)}) { url ->
            val temp=File.createTempFile("native-loopback",".tmp")
            try {
                val result=download(url,temp,NativePhotoCancellation())
                assertEquals(expected.sha,result.sha)
                assertEquals(expected.bytes,result.bytes)
                assertArrayEquals(bytes,temp.readBytes())
            } finally { temp.delete() }
        }
    }

    @Test fun truncatedResponseAndWrongDigestNeverIssueReceipt() {
        for(truncate in listOf(true,false)){
            withServer({socket->
                headers(socket)
                socket.getOutputStream().write(if(truncate)bytes.copyOf(bytes.size/2) else bytes)
            }) { url ->
                val temp=File.createTempFile("native-loopback",".tmp")
                try {
                    val proof=if(truncate)expected else expected.copy(sha="a".repeat(64))
                    assertTrue(runCatching { download(url,temp,NativePhotoCancellation(),proof) }.isFailure)
                } finally { temp.delete() }
            }
        }
    }

    @Test fun pauseDuringBlockedBodyReadClosesSocketAndNeverIssuesReceipt() {
        val first=CountDownLatch(1)
        val waiting=CountDownLatch(1)
        val release=CountDownLatch(1)
        withServer({ socket ->
            headers(socket)
            socket.getOutputStream().write(bytes,0,4096)
            socket.getOutputStream().flush()
            first.countDown()
            check(release.await(10,TimeUnit.SECONDS))
            // Hold the rest of the body; the client must stop without it.
        }) { url ->
            val temp=File.createTempFile("native-loopback",".tmp")
            val stop=NativePhotoCancellation()
            val executor=Executors.newSingleThreadExecutor()
            try {
                val future=executor.submit<Boolean> {
                    runCatching { download(url,temp,stop,reading={
                        if(temp.length()>0)waiting.countDown()
                        true
                    }) }.isSuccess
                }
                assertTrue(first.await(5,TimeUnit.SECONDS))
                assertTrue(waiting.await(5,TimeUnit.SECONDS))
                stop.cancel()
                assertFalse(future.get(5,TimeUnit.SECONDS))
                assertTrue(temp.length() in 1L until expected.bytes)
                assertFalse(stop.running())
            } finally {
                release.countDown()
                stop.cancel()
                executor.shutdownNow()
                temp.delete()
            }
        }
    }
}
