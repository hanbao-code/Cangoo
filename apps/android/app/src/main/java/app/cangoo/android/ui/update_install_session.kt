package app.cangoo.android.ui

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.AtomicFile
import app.cangoo.android.data.VerifiedDownload
import app.cangoo.android.data.copyVerifiedTo
import app.cangoo.android.data.installedUpdateMatches
import app.cangoo.android.data.updateVersionValid
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.lang.ref.WeakReference
import kotlin.coroutines.CoroutineContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

/** 只记录待核对的公开版本。记录本身既不能授权安装，也不能证明安装成功。 */
private fun receipt(context: Context) = AtomicFile(File(context.noBackupFilesDir, "update_install.bin"))

private fun readReceipt(file: AtomicFile): Pair<String, Long> = file.openRead().use { stream ->
    require(stream.channel.size() in 11L..64L)
    val data = DataInputStream(stream)
    val value = data.readUTF() to data.readLong()
    require(data.read() == -1)
    value
}

internal fun saveReceipt(context: Context, apk: VerifiedDownload) {
    val file = receipt(context)
    val out = file.startWrite()
    try {
        val data = DataOutputStream(out)
        data.writeUTF(apk.manifest.version)
        data.writeLong(apk.manifest.versionCode)
        data.flush()
        out.fd.sync()
        file.finishWrite(out)
    } catch (failure: Exception) {
        file.failWrite(out)
        throw failure
    }
    if (readReceipt(file) != (apk.manifest.version to apk.manifest.versionCode)) throw IOException()
}

/** 仅在启动时调用。系统可能已替换原进程，不能依赖旧进程一定收到末次回调。 */
internal fun confirmedInstall(context: Context): String? = try {
    val file = receipt(context)
    val (version, code) = readReceipt(file)
    if (!updateVersionValid(version) || !installedUpdateMatches(context, version, code)) null
    else version.also { file.delete() }
} catch (_: Exception) { null }

/** 显式、不可导出的接收端。新进程没有在场用户的当次授权，不会启动确认窗口。 */
internal class UpdateInstallReceiver : BroadcastReceiver() {
    companion object {
        private var listener: WeakReference<UpdateInstaller>? = null

        fun bind(host: UpdateInstaller) { listener = WeakReference(host) }

        fun unbind(host: UpdateInstaller) {
            if (listener?.get() === host) listener = null
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        if (id < 0 || intent.action?.startsWith(context.packageName + ".UPDATE.") != true) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (listener?.get()?.acceptStatus(intent, id, status) == true) return
        // 宿主失效后只放弃仍在等待用户的本应用会话，不重放确认，不触碰其他安装器。
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) runCatching {
            val installer = context.packageManager.packageInstaller
            val info = installer.getSessionInfo(id)
            if (info?.installerPackageName == context.packageName && info.appPackageName == context.packageName)
                installer.abandonSession(id)
        }
    }
}

private fun statusReceiver(context: Context, action: String, id: Int): PendingIntent {
    val target = Intent(context, UpdateInstallReceiver::class.java).setAction(action)
    // PackageInstaller 需要补入系统状态，目标接口 35 及以上拒绝不可变 IntentSender。
    val flags = PendingIntent.FLAG_CANCEL_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(context, id, target, flags)
}

internal fun VerifiedDownload.writeInstallBytes(output: OutputStream, request: CoroutineContext, progress: (Int) -> Unit) {
    var percent = -1
    copyVerifiedTo(output, { request.ensureActive() }) { written ->
        val value = (written * 100 / manifest.size).toInt().coerceIn(0, 100)
        if (value != percent) { percent = value; progress(value) }
    }
    request.ensureActive()
}

/** 两条路径共用会话排他、已验证下载和回执。选定系统文件交接后，不再创建安装会话。 */
internal suspend fun stageInstall(context: Context, apk: VerifiedDownload, action: String,
                                  progress: (Int) -> Unit, launchFile: (Intent) -> Unit,
                                  submit: (Int, PackageInstaller.Session, PendingIntent) -> Unit) =
    withContext(Dispatchers.IO) {
        val installer = context.packageManager.packageInstaller
        // 已封存的任务只能等系统给出结果，任何失去联络的回调都不能引起二次提交。
        for (previous in installer.mySessions) {
            if (previous.installerPackageName != context.packageName || previous.appPackageName != context.packageName) continue
            if (previous.isSealed || previous.isActive) throw InstallInProgress()
            installer.abandonSession(previous.sessionId)
        }
        val request = currentCoroutineContext()
        request.ensureActive()
        if (handToSystemInstaller(context, apk, progress, launchFile)) return@withContext
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.manifest.size)
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
        }
        val id = installer.createSession(params)
        var submitted = false
        var receiver: PendingIntent? = null
        try {
            installer.openSession(id).use { session ->
                session.openWrite("base.apk", 0, apk.manifest.size).use { output ->
                    apk.writeInstallBytes(output, request, progress)
                    session.fsync(output)
                }
                request.ensureActive()
                saveReceipt(context, apk)
                val sender = statusReceiver(context, action, id)
                receiver = sender
                withContext(Dispatchers.Main.immediate) {
                    // 最后一次前台检查与提交同在主线程，中间不接受另一次界面操作。
                    submit(id, session, sender)
                    submitted = true
                }
            }
        } finally {
            if (!submitted) {
                receiver?.cancel()
                runCatching { installer.abandonSession(id) }
            }
        }
    }

internal class InstallInProgress : IOException()
