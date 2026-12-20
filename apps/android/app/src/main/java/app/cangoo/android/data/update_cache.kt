package app.cangoo.android.data

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.nio.channels.Channels
import java.nio.channels.FileChannel
import java.nio.channels.OverlappingFileLockException
import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.CREATE
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.READ
import java.nio.file.StandardOpenOption.WRITE
import java.nio.file.attribute.BasicFileAttributes
import java.nio.file.attribute.FileTime
import java.security.MessageDigest
import java.security.interfaces.RSAPublicKey

private const val RETAIN_MILLIS = 7L * 86_400_000
private const val RECORD_HEADER = 8 + UPDATE_SIGNATURE_BYTES
internal data class DownloadStamp(val key: Any, val size: Long, val modified: FileTime)
private data class Receipt(val savedAt: Long, val manifest: UpdateManifest)

// 固定私有目录内只有一个写入者。收据保留最高可信版本，删包或过期不会重置该约束。
internal class UpdateCache(directory: File, private val key: RSAPublicKey,
                           private val device: UpdateDevice, private val clock: () -> Long) {
    private val root = directory.absoluteFile.toPath()
    private val lock = root.resolve("update.lock")
    private val apk = root.resolve("update.apk")
    private val receipt = root.resolve("update.bin")
    private val incoming = root.resolve("incoming.apk")
    private val pending = root.resolve("incoming.bin")
    private lateinit var rootKey: Any

    fun <T> exclusive(operation: UpdateCache.() -> T): T {
        try {
            try { Files.createDirectory(root) } catch (_: FileAlreadyExistsException) { /* 已有目录也要核对。 */ }
            rootKey = directoryKey()
            stamp(lock)
            FileChannel.open(lock, CREATE, WRITE, NOFOLLOW_LINKS).use { channel ->
                val held = channel.tryLock() ?: failDownload(DownloadProblem.BUSY)
                held.use {
                    checkDirectory()
                    delete(incoming)
                    delete(pending)
                    return operation()
                }
            }
        } catch (_: OverlappingFileLockException) { failDownload(DownloadProblem.BUSY) }
        catch (_: IOException) { failDownload(DownloadProblem.STORAGE) }
        catch (_: SecurityException) { failDownload(DownloadProblem.STORAGE) }
    }

    private fun directoryKey(): Any {
        val info = Files.readAttributes(root, BasicFileAttributes::class.java, NOFOLLOW_LINKS)
        if (!info.isDirectory || root.toFile().canonicalFile != root.toFile()) failDownload(DownloadProblem.STORAGE)
        return device.identity(root.toFile())
    }

    private fun checkDirectory() {
        if (rootKey != directoryKey()) failDownload(DownloadProblem.STORAGE)
    }

    private fun stamp(path: Path): DownloadStamp? {
        checkDirectory()
        val info = try { Files.readAttributes(path, BasicFileAttributes::class.java, NOFOLLOW_LINKS) }
            catch (_: NoSuchFileException) { return null }
        if (!info.isRegularFile) failDownload(DownloadProblem.STORAGE)
        return DownloadStamp(device.identity(path.toFile()), info.size(), info.lastModifiedTime())
    }

    private fun delete(path: Path) {
        if (stamp(path) != null) Files.delete(path)
    }

    private fun readReceipt(): Receipt? {
        val before = stamp(receipt) ?: return null
        if (before.size !in (RECORD_HEADER + 1L)..(RECORD_HEADER + MAX_MANIFEST_BYTES).toLong())
            failDownload(DownloadProblem.INVALID)
        return DataInputStream(Files.newInputStream(receipt, READ, NOFOLLOW_LINKS)).use { input ->
            val savedAt = input.readLong()
            val signature = ByteArray(UPDATE_SIGNATURE_BYTES).also(input::readFully)
            val bytes = ByteArray(before.size.toInt() - RECORD_HEADER).also(input::readFully)
            if (input.read() != -1 || before != stamp(receipt) || savedAt < 0) failDownload(DownloadProblem.INVALID)
            Receipt(savedAt, verifiedUpdateManifest(bytes, signature, key))
        }
    }

    private fun expired(record: Receipt): Boolean {
        val now = clock()
        return now < record.savedAt || now - record.savedAt >= RETAIN_MILLIS
    }

    fun checkCandidate(version: String) {
        if (!updateVersionValid(version) ||
            (publicVersionCompare(version, device.version) ?: 0) <= 0) failDownload(DownloadProblem.INVALID)
    }

    private fun checkCandidate(manifest: UpdateManifest) {
        checkCandidate(manifest.version)
        if (manifest.versionCode <= device.versionCode || manifest.minSystem > device.sdk)
            failDownload(DownloadProblem.UNAVAILABLE)
    }

    fun inspectLocal(version: String, owner: AndroidUpdateDownloads): VerifiedDownload? {
        val record = readReceipt() ?: return null
        val manifest = record.manifest
        if (expired(record) || manifest.versionCode <= device.versionCode ||
            (publicVersionCompare(manifest.version, device.version) ?: 0) <= 0) {
            delete(apk)
            return null
        }
        if (manifest.version != version) return null
        val current = stamp(apk) ?: return null
        checkCandidate(manifest)
        verifyFile(apk, current, manifest, {})
        return VerifiedDownload(manifest, apk.toFile(), owner, current)
    }

    fun removeLocal(version: String) {
        if (readReceipt()?.manifest?.version == version) delete(apk)
    }

    fun verifyLocal(download: VerifiedDownload, guard: () -> Unit, output: OutputStream? = null, progress: (Long) -> Unit = {}) {
        val record = readReceipt() ?: failDownload(DownloadProblem.EXPIRED)
        if (expired(record)) failDownload(DownloadProblem.EXPIRED)
        if (download.manifest != record.manifest || download.file != apk.toFile()) failDownload(DownloadProblem.INVALID)
        checkCandidate(record.manifest)
        verifyFile(apk, download.stamp, record.manifest, guard, output, progress)
    }

    private fun verifyFile(path: Path, expected: DownloadStamp, manifest: UpdateManifest, guard: () -> Unit,
                           output: OutputStream? = null, progress: (Long) -> Unit = {}) {
        guard()
        if (expected.size != manifest.size || expected != stamp(path)) failDownload(DownloadProblem.INVALID)
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(path, READ, NOFOLLOW_LINKS).use { input ->
            val buffer = ByteArray(64 * 1024)
            var count = 0L
            while (count < manifest.size) {
                guard()
                val got = input.read(buffer, 0, minOf(buffer.size.toLong(), manifest.size - count).toInt())
                if (got <= 0) failDownload(DownloadProblem.INVALID)
                digest.update(buffer, 0, got)
                output?.write(buffer, 0, got)
                count += got
                progress(count)
            }
            if (input.read() != -1 || digest.digest().toHexString() != manifest.sha256) failDownload(DownloadProblem.INVALID)
        }
        guard()
        if (expected != stamp(path)) failDownload(DownloadProblem.INVALID)
        device.verifyApk(path.toFile(), manifest)
        if (expected != stamp(path)) failDownload(DownloadProblem.INVALID)
        guard()
    }

    fun store(target: DownloadTarget, owner: AndroidUpdateDownloads, guard: () -> Unit,
              progress: (DownloadStage, Long, Long) -> Unit,
              stream: ((ByteArray, Int) -> Unit) -> Unit): VerifiedDownload {
        val manifest = target.manifest
        checkCandidate(manifest)
        val previous = readReceipt()
        if (previous != null) {
            val comparison = publicVersionCompare(manifest.version, previous.manifest.version) ?: failDownload(DownloadProblem.INVALID)
            if (comparison < 0 || comparison == 0 && manifest != previous.manifest ||
                comparison > 0 && manifest.versionCode <= previous.manifest.versionCode) failDownload(DownloadProblem.INVALID)
            if (comparison == 0 && !expired(previous)) {
                try { inspectLocal(manifest.version, owner)?.let { guard(); return it } }
                catch (error: DownloadException) {
                    // 只允许重新下载同一已签名的目标，失败后旧文件仍不能安装。
                    if (error.problem != DownloadProblem.INVALID) throw error
                }
            }
        }
        if (root.toFile().usableSpace < manifest.size + MAX_MANIFEST_BYTES) failDownload(DownloadProblem.STORAGE)
        guard()
        try {
            val hash = MessageDigest.getInstance("SHA-256")
            var received = 0L
            var percent = -1L
            FileChannel.open(incoming, CREATE_NEW, WRITE, NOFOLLOW_LINKS).use { channel ->
                val output = Channels.newOutputStream(channel)
                stream { bytes, count ->
                    guard()
                    if (count <= 0 || count > manifest.size - received) failDownload(DownloadProblem.INVALID)
                    try { output.write(bytes, 0, count) } catch (_: IOException) { failDownload(DownloadProblem.STORAGE) }
                    hash.update(bytes, 0, count)
                    received += count
                    val value = received * 100 / manifest.size
                    if (percent != value) {
                        percent = value
                        progress(DownloadStage.DOWNLOADING, received, manifest.size)
                    }
                }
                guard()
                if (received != manifest.size || hash.digest().toHexString() != manifest.sha256)
                    failDownload(DownloadProblem.INVALID)
                channel.force(true)
            }
            progress(DownloadStage.VERIFYING, received, manifest.size)
            val verified = stamp(incoming) ?: failDownload(DownloadProblem.STORAGE)
            verifyFile(incoming, verified, manifest, guard)
            FileChannel.open(pending, CREATE_NEW, WRITE, NOFOLLOW_LINKS).use { channel ->
                val output = DataOutputStream(Channels.newOutputStream(channel))
                output.writeLong(clock())
                output.write(target.signature)
                output.write(target.body)
                channel.force(true)
            }
            stamp(receipt)
            stamp(apk)
            if (verified != stamp(incoming)) failDownload(DownloadProblem.INVALID)
            guard()
            // 先更新签名收据，再原子替换 APK。两步间退出时下次仍需重新核对目标文件。
            Files.move(pending, receipt, ATOMIC_MOVE, REPLACE_EXISTING)
            if (readReceipt()?.manifest != manifest) failDownload(DownloadProblem.STORAGE)
            Files.move(incoming, apk, ATOMIC_MOVE, REPLACE_EXISTING)
            if (stamp(apk) != verified) failDownload(DownloadProblem.INVALID)
            guard()
            return VerifiedDownload(manifest, apk.toFile(), owner, verified)
        } finally {
            delete(incoming)
            delete(pending)
        }
    }
}
