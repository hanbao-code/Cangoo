package app.cangoo.android.ui

import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.Process
import android.system.Os
import android.system.OsConstants
import androidx.core.content.FileProvider
import app.cangoo.android.data.AndroidUpdateDevice
import app.cangoo.android.data.DownloadProblem
import app.cangoo.android.data.VerifiedDownload
import app.cangoo.android.data.failDownload
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.nio.channels.Channels
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.READ
import java.nio.file.StandardOpenOption.WRITE
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

private const val INSTALLER = "com.miui.packageinstaller"
private const val APK_MIME = "application/vnd.android.package-archive"
private const val HANDOFF_DIRECTORY = "update_handoff"
private val APK_NAME = Regex("""install_[a-f0-9]{32}\.apk""")

internal fun trustedFileInstaller(owner: String?, app: String?, flags: Int, enabled: Boolean, exported: Boolean) =
    owner == INSTALLER && app == owner && enabled && exported &&
        flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0

private fun handoffUri(context: Context, name: String): Uri =
    Uri.Builder().scheme("content").authority(context.packageName + ".update_apk").appendPath("apk").appendPath(name).build()

private fun viewApk(uri: Uri) = Intent(Intent.ACTION_VIEW).setDataAndType(uri, APK_MIME)
    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri("APK", uri) }

// 按系统实际解析结果选择路径。用户选择了其他处理器或出现选择器时仍使用原会话。
@Suppress("DEPRECATION")
private fun resolveInstaller(context: Context, uri: Uri): ComponentName? {
    val info = context.packageManager.resolveActivity(viewApk(uri), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo ?: return null
    val app = info.applicationInfo ?: return null
    if (!trustedFileInstaller(info.packageName, app.packageName, app.flags, app.enabled && info.enabled, info.exported)
        || info.name.isNullOrBlank()) return null
    return ComponentName(info.packageName, info.name)
}

private fun directory(context: Context) = File(context.cacheDir.canonicalFile, HANDOFF_DIRECTORY)

private fun ownedFile(context: Context, file: File): Boolean {
    val parent = directory(context)
    if (file.parentFile != parent || !APK_NAME.matches(file.name) || parent.canonicalFile != parent) return false
    val folder = Os.lstat(parent.path)
    val stat = Os.lstat(file.path)
    return folder.st_uid == Process.myUid() && OsConstants.S_ISDIR(folder.st_mode) &&
        stat.st_uid == Process.myUid() && OsConstants.S_ISREG(stat.st_mode) && stat.st_nlink == 1L
}

/** 即使本应用内误传 URI，也只能读取专属子目录中的单个普通 APK。 */
internal class UpdateApkProvider : FileProvider() {
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val context = requireNotNull(this.context)
        val name = uri.lastPathSegment ?: throw FileNotFoundException()
        if (mode != "r" || !APK_NAME.matches(name) || handoffUri(context, name) != uri) throw SecurityException()
        val file = File(directory(context), name)
        if (!runCatching { ownedFile(context, file) }.getOrDefault(false)) throw FileNotFoundException()
        val descriptor = super.openFile(uri, "r") ?: throw FileNotFoundException()
        try {
            val opened = Os.fstat(descriptor.fileDescriptor)
            val actual = Os.lstat(file.path)
            if (opened.st_dev != actual.st_dev || opened.st_ino != actual.st_ino || !ownedFile(context, file))
                throw FileNotFoundException()
            return descriptor
        } catch (_: Exception) {
            descriptor.close()
            throw FileNotFoundException()
        }
    }

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw SecurityException()
}

private fun discardHandoff(context: Context, file: File) {
    runCatching {
        if (ownedFile(context, file)) {
            context.revokeUriPermission(handoffUri(context, file.name), Intent.FLAG_GRANT_READ_URI_PERMISSION)
            Files.deleteIfExists(file.toPath())
        }
    }
}

/** 授权通常随目标任务结束而消失。不能刚打开系统界面就删除 APK，安装器可能尚未读取。 */
internal fun clearOldHandoffs(context: Context, replace: Boolean) {
    runCatching {
        val dir = directory(context)
        if (!Files.isDirectory(dir.toPath(), NOFOLLOW_LINKS) || dir.canonicalFile != dir) return
        val limit = System.currentTimeMillis() - 86_400_000L
        dir.listFiles()?.forEach { file ->
            if (ownedFile(context, file) && (replace || file.lastModified() <= limit)) discardHandoff(context, file)
        }
    }
}

/** 只在本次已获同意的安装请求中选择一次。选定文件交接后发生的任何错误均不得改走会话。 */
internal suspend fun handToSystemInstaller(context: Context, apk: VerifiedDownload, progress: (Int) -> Unit,
                                            launch: (Intent) -> Unit): Boolean {
    val name = "install_" + UUID.randomUUID().toString().replace("-", "") + ".apk"
    val uri = handoffUri(context, name)
    val component = resolveInstaller(context, uri) ?: return false
    val dir = directory(context)
    val device = AndroidUpdateDevice(context)
    clearOldHandoffs(context, replace = true)
    if (!dir.mkdir() && !Files.isDirectory(dir.toPath(), NOFOLLOW_LINKS)) throw IOException()
    if (dir.canonicalFile != dir || dir.usableSpace < apk.manifest.size) throw IOException()
    val directoryId = device.identity(dir)
    val request = currentCoroutineContext()
    val file = File(dir, name)
    var created = false
    var handedOff = false
    try {
        val stamp = FileChannel.open(file.toPath(), WRITE, CREATE_NEW, NOFOLLOW_LINKS).use { channel ->
            created = true
            val id = device.identity(file)
            apk.writeInstallBytes(Channels.newOutputStream(channel), request, progress)
            channel.force(true)
            id
        }
        request.ensureActive()
        if (!file.setReadOnly() || !ownedFile(context, file) || file.length() != apk.manifest.size) throw IOException()
        val digest = MessageDigest.getInstance("SHA-256")
        Files.newInputStream(file.toPath(), READ, NOFOLLOW_LINKS).use { input ->
            val buffer = ByteArray(64 * 1024)
            var remaining = apk.manifest.size
            while (remaining > 0) {
                request.ensureActive()
                val n = input.read(buffer, 0, minOf(remaining, buffer.size.toLong()).toInt())
                if (n <= 0) throw IOException()
                digest.update(buffer, 0, n)
                remaining -= n
            }
            if (input.read() != -1 || digest.digest().toHexString() != apk.manifest.sha256) failDownload(DownloadProblem.INVALID)
        }
        if (FileProvider.getUriForFile(context, context.packageName + ".update_apk", file) != uri) throw SecurityException()
        request.ensureActive()
        saveReceipt(context, apk)
        withContext(Dispatchers.Main.immediate) {
            check(component == resolveInstaller(context, uri) && directoryId == device.identity(dir) &&
                stamp == device.identity(file) && ownedFile(context, file) && file.length() == apk.manifest.size)
            launch(viewApk(uri).setComponent(component))
            handedOff = true
        }
        return true
    } finally {
        if (created && !handedOff) discardHandoff(context, file)
    }
}
