package app.cangoo.android.data

import com.google.gson.Strictness
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.StringReader
import java.net.CookieHandler
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URL
import java.security.interfaces.RSAPublicKey
import java.util.concurrent.CancellationException

private const val RELEASE_API = "https://api.github.com/repos/hanbao-code/Cangoo/releases"
private val ASSET_HOSTS = setOf("release-assets.githubusercontent.com", "objects.githubusercontent.com")
internal data class DownloadTarget(val manifest: UpdateManifest, val body: ByteArray, val signature: ByteArray, val assetId: Long)

internal class UpdateTransport(private val network: DownloadNetwork, private val request: ReleaseRequest) {
    fun resolve(version: String, key: RSAPublicKey, onSize: (Long) -> Unit = {}): DownloadTarget {
        if (!updateVersionValid(version)) failDownload(DownloadProblem.INVALID)
        val raw = bytes("$RELEASE_API/tags/android-v$version", MAX_RELEASE_BYTES)
        val assets = mutableListOf<ReleaseAsset>()
        val release = try {
            JsonReader(StringReader(raw.decodeToString(throwOnInvalidSequence = true))).use { reader ->
                reader.setStrictness(Strictness.STRICT)
                reader.setNestingLimit(16)
                val result = readRelease(reader, "arm64", assets)
                require(reader.peek() == JsonToken.END_DOCUMENT)
                result
            }
        } catch (_: Exception) { failDownload(DownloadProblem.INVALID) }
        if (release?.version != version) failDownload(DownloadProblem.UNAVAILABLE)
        fun asset(name: String, limit: Long): ReleaseAsset {
            val value = assets.singleOrNull { it.name == name } ?: failDownload(DownloadProblem.UNAVAILABLE)
            if (!value.uploaded || value.size !in 1..limit || value.id == null || value.id <= 0 ||
                assets.count { it.id == value.id } != 1) failDownload(DownloadProblem.INVALID)
            return value
        }
        val apk = asset("cangoo-$version-android-arm64.apk", MAX_APK_BYTES)
        onSize(apk.size)
        val document = asset(UPDATE_MANIFEST_NAME, MAX_MANIFEST_BYTES.toLong())
        val proof = asset(UPDATE_SIGNATURE_NAME, UPDATE_SIGNATURE_BYTES.toLong())
        if (proof.size != UPDATE_SIGNATURE_BYTES.toLong()) failDownload(DownloadProblem.INVALID)
        val body = bytes("$RELEASE_API/assets/${document.id}", document.size.toInt(), true)
        val signature = bytes("$RELEASE_API/assets/${proof.id}", UPDATE_SIGNATURE_BYTES, true)
        val manifest = verifiedUpdateManifest(body, signature, key)
        if (manifest.version != version || manifest.size != apk.size) failDownload(DownloadProblem.INVALID)
        return DownloadTarget(manifest, body, signature, requireNotNull(apk.id))
    }

    fun stream(target: DownloadTarget, write: (ByteArray, Int) -> Unit) {
        read("$RELEASE_API/assets/${target.assetId}", target.manifest.size, true, write)
    }

    private fun bytes(address: String, limit: Int, exact: Boolean = false): ByteArray {
        val output = ByteArrayOutputStream()
        read(address, limit.toLong(), exact) { block, count -> output.write(block, 0, count) }
        return output.toByteArray()
    }

    private fun checkActive() {
        try { request.checkActive() } catch (_: ReleaseCheckException) { failDownload(DownloadProblem.TIMEOUT) }
        network.checkAllowed()
    }

    private fun read(address: String, limit: Long, asset: Boolean, write: (ByteArray, Int) -> Unit) {
        var target = URL(address)
        for (step in 0..3) {
            checkActive()
            if (CookieHandler.getDefault() != null) failDownload(DownloadProblem.NETWORK)
            var connection: HttpURLConnection? = null
            try {
                val active = network.open(target)
                connection = active
                request.attach(active)
                active.requestMethod = "GET"
                active.instanceFollowRedirects = false
                active.useCaches = false
                active.allowUserInteraction = false
                active.connectTimeout = request.waitMillis(10_000L)
                active.readTimeout = request.waitMillis(15_000L)
                active.setRequestProperty("User-Agent", "Cangoo-Update")
                active.setRequestProperty("Accept-Encoding", "identity")
                active.setRequestProperty("Accept", if (asset) "application/octet-stream" else "application/vnd.github+json")
                if (step == 0) active.setRequestProperty("X-GitHub-Api-Version", "2026-03-10")
                checkActive()
                when (active.responseCode) {
                    200 -> Unit
                    302 -> {
                        if (!asset || step == 3) failDownload(DownloadProblem.INVALID)
                        target = attachmentRedirect(active.getHeaderField("Location"))
                        continue
                    }
                    404, 410 -> failDownload(DownloadProblem.UNAVAILABLE)
                    else -> failDownload(DownloadProblem.NETWORK)
                }
                if (active.contentEncoding?.lowercase() !in listOf(null, "", "identity"))
                    failDownload(DownloadProblem.INVALID)
                val declared = active.contentLengthLong
                if (declared > limit || asset && declared >= 0 && declared != limit)
                    failDownload(DownloadProblem.INVALID)
                active.inputStream.use { input ->
                    val block = ByteArray(64 * 1024)
                    var received = 0L
                    while (true) {
                        checkActive()
                        val count = input.read(block, 0, minOf(block.size.toLong(), limit + 1 - received).toInt())
                        checkActive()
                        if (count < 0) break
                        if (count == 0 || count > limit - received) failDownload(DownloadProblem.INVALID)
                        write(block, count)
                        received += count
                    }
                    if (asset && received != limit || declared >= 0 && declared != received)
                        failDownload(DownloadProblem.INVALID)
                }
                return
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: DownloadException) { throw failure }
            catch (_: ReleaseCheckException) { failDownload(DownloadProblem.TIMEOUT) }
            catch (_: SocketTimeoutException) { checkActive(); failDownload(DownloadProblem.TIMEOUT) }
            catch (_: IOException) { checkActive(); failDownload(DownloadProblem.NETWORK) }
            finally {
                if (connection != null) {
                    request.detach(connection)
                    connection.disconnect()
                }
            }
        }
        failDownload(DownloadProblem.INVALID)
    }
}

// 不跟随发布元数据的链接。只允许附件接口明确跳转到可信的 HTTPS 存储主机。
private fun attachmentRedirect(location: String?): URL {
    if (location == null || location.length !in 1..8192) failDownload(DownloadProblem.INVALID)
    return try {
        val uri = URI(location)
        require(uri.scheme == "https" && uri.host in ASSET_HOSTS &&
            (uri.rawAuthority == uri.host || uri.rawAuthority == "${uri.host}:443") &&
            uri.rawFragment == null && uri.rawPath.startsWith("/") && uri.rawPath.length > 1)
        uri.toURL()
    } catch (_: Exception) { failDownload(DownloadProblem.INVALID) }
}
