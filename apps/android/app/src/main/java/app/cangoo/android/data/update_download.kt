package app.cangoo.android.data

import android.content.Context
import java.io.File
import java.io.OutputStream
import java.security.MessageDigest
import java.security.interfaces.RSAPublicKey
import java.util.Timer
import java.util.TimerTask
import java.util.concurrent.CancellationException

internal enum class DownloadStage { PREPARING, DOWNLOADING, VERIFYING }
internal enum class DownloadProblem { NETWORK, TIMEOUT, UNAVAILABLE, INVALID, STORAGE, BUSY, METERED, EXPIRED }
internal class DownloadException(val problem: DownloadProblem) : IllegalStateException("更新包处理失败")
internal fun failDownload(problem: DownloadProblem): Nothing = throw DownloadException(problem)

internal class VerifiedDownload internal constructor(
    val manifest: UpdateManifest, val file: File, internal val owner: AndroidUpdateDownloads,
    internal val stamp: DownloadStamp,
)

// 交给系统会话的是本次实际读回并校验的字节。调用者只在本函数成功后提交会话。
internal fun VerifiedDownload.copyVerifiedTo(output: OutputStream, guard: () -> Unit, progress: (Long) -> Unit = {}) {
    owner.copyVerified(this, output, guard, progress)
}

internal interface UpdateDownloads {
    fun supported(): Boolean
    fun inspect(version: String): VerifiedDownload?
    fun download(version: String, allowMetered: Boolean, allowOnce: Boolean, request: ReleaseRequest,
                 progress: (DownloadStage, Long, Long) -> Unit): VerifiedDownload
    fun recheck(download: VerifiedDownload, request: ReleaseRequest): VerifiedDownload
    fun remove(version: String)
}

internal class AndroidUpdateDownloads(
    private val directory: () -> File,
    private val publicKey: String,
    private val device: UpdateDevice,
    private val openNetwork: (ReleaseRequest, Boolean, Boolean) -> DownloadNetwork,
    private val clock: () -> Long = System::currentTimeMillis,
) : UpdateDownloads {
    constructor(context: Context) : this(
        { context.applicationContext.noBackupFilesDir.canonicalFile },
        UPDATE_PUBLIC_KEY_BASE64, AndroidUpdateDevice(context.applicationContext),
        { request, metered, once -> AndroidDownloadNetwork(context.applicationContext, request, metered, once) },
    )

    private val key: RSAPublicKey? by lazy { runCatching { updateVerificationKey(publicKey) }.getOrNull() }
    override fun supported(): Boolean = key != null && device.supported()

    private fun <T> withCache(operation: UpdateCache.() -> T): T {
        if (!supported()) failDownload(DownloadProblem.UNAVAILABLE)
        // 新公钥只查自己的收据。换钥时既不采信、也不自动清理由旧公钥确认的资产。
        val trustedKey = requireNotNull(key)
        val partition = MessageDigest.getInstance("SHA-256").digest(trustedKey.encoded).toHexString()
        return UpdateCache(File(directory(), "software_updates_$partition"), trustedKey, device, clock).exclusive(operation)
    }

    override fun inspect(version: String): VerifiedDownload? = withCache {
        inspectLocal(version, this@AndroidUpdateDownloads)
    }

    override fun remove(version: String) = withCache { removeLocal(version) }

    override fun download(version: String, allowMetered: Boolean, allowOnce: Boolean, request: ReleaseRequest,
                          progress: (DownloadStage, Long, Long) -> Unit): VerifiedDownload =
        online(request, allowMetered, allowOnce, 15 * 60_000L) { transport ->
            withCache {
                checkCandidate(version)
                val target = transport.resolve(version, requireNotNull(key)) { progress(DownloadStage.PREPARING, 0, it) }
                request.checkActive()
                store(target, this@AndroidUpdateDownloads, request::checkActive, progress) { sink ->
                    transport.stream(target, sink)
                }
            }
        }

    override fun recheck(download: VerifiedDownload, request: ReleaseRequest): VerifiedDownload =
        // 用户已按下安装。只复核同一版本的元数据和小型签名文件，不在交接时重新下载 APK。
        online(request, allowMetered = true, allowOnce = true, timeoutMillis = 30_000L) { transport ->
            withCache {
                ensureOwner(download)
                val fresh = transport.resolve(download.manifest.version, requireNotNull(key))
                if (fresh.manifest != download.manifest) failDownload(DownloadProblem.INVALID)
                verifyLocal(download, request::checkActive)
                download
            }
        }

    internal fun copyVerified(download: VerifiedDownload, output: OutputStream, guard: () -> Unit, progress: (Long) -> Unit) {
        guard()
        ensureOwner(download)
        withCache { verifyLocal(download, guard, output, progress) }
        guard()
    }

    private fun ensureOwner(download: VerifiedDownload) {
        if (download.owner !== this) failDownload(DownloadProblem.INVALID)
    }

    private fun <T> online(request: ReleaseRequest, allowMetered: Boolean, allowOnce: Boolean,
                            timeoutMillis: Long, operation: (UpdateTransport) -> T): T {
        request.begin(timeoutMillis)
        val timer = Timer("cangoo_download_deadline", true)
        try {
            timer.schedule(object : TimerTask() { override fun run() { request.expire() } }, timeoutMillis)
            val network = try { openNetwork(request, allowMetered, allowOnce) }
                catch (error: DownloadException) { throw error }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) { failDownload(DownloadProblem.NETWORK) }
            return network.use {
                val value = operation(UpdateTransport(network, request))
                request.checkActive()
                value
            }
        } catch (_: ReleaseCheckException) { failDownload(DownloadProblem.TIMEOUT) }
        finally { timer.cancel() }
    }
}
