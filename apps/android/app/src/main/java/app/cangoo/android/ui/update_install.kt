package app.cangoo.android.ui

import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import app.cangoo.android.R
import app.cangoo.android.data.DownloadException
import app.cangoo.android.data.DownloadProblem
import app.cangoo.android.data.VerifiedDownload
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal data class InstallPanel(val message: Int, val percent: Int? = null, val finished: Boolean = false,
                                val submitted: Boolean = false)

/** 宿主仅保留当次安装意图。失去宿主时不能凭上次点击或设置中的权限继续安装。 */
internal class UpdateInstaller(
    private val activity: ComponentActivity,
    private val model: VaultModel,
    private val foreground: () -> Boolean,
) {
    var panel by mutableStateOf<InstallPanel?>(null)
        private set
    private val installer by lazy { activity.packageManager.packageInstaller }
    private var active: InstallApproval? = null
    private var action = ""
    private var operation: Job? = null
    private var permission: CompletableDeferred<Boolean>? = null
    private var status: PendingIntent? = null
    private var closed = false
    private val binding = model.updates.bindInstaller(::canInstall, ::install)

    private val progress = object : PackageInstaller.SessionCallback() {
        override fun onCreated(sessionId: Int) = Unit
        override fun onBadgingChanged(sessionId: Int) = Unit
        override fun onActiveChanged(sessionId: Int, active: Boolean) = Unit
        override fun onFinished(sessionId: Int, success: Boolean) = Unit
        override fun onProgressChanged(sessionId: Int, progress: Float) {
            val request = active ?: return
            if (request.sessionId == sessionId && request.step == InstallStep.SYSTEM && progress in 0f..1f)
                panel = InstallPanel(R.string.install_system, (progress * 100).toInt(), submitted = true)
        }
    }

    private val recovery = activity.lifecycleScope.launch {
        val installed = withContext(Dispatchers.IO) {
            confirmedInstall(activity).also { clearOldHandoffs(activity, replace = it != null) }
        }
        if (!closed && installed != null) model.updates.installedUpdateResult(installed)
    }

    private fun canInstall(): Boolean = !closed && active == null && panel == null &&
        recovery.isCompleted && foreground() && model.canInstallUpdate()

    private fun install(apk: VerifiedDownload): Boolean {
        if (!canInstall()) return false
        val request = InstallApproval()
        active = request
        action = activity.packageName + ".UPDATE." + UUID.randomUUID()
        panel = InstallPanel(R.string.install_closing)
        operation = activity.lifecycleScope.launch(start = CoroutineStart.UNDISPATCHED) {
            try {
                if (!model.lockForUpdate()) return@launch finish(request, R.string.install_lock_failed)
                if (!eligible(request)) return@launch finish(request, R.string.install_interrupted)
                if (!allowed() && !obtainPermission(request))
                    return@launch finish(request, R.string.install_permission_needed)
                if (!request.beginStaging(eligible(request), allowed()))
                    return@launch finish(request, R.string.install_interrupted)

                panel = InstallPanel(R.string.install_writing, 0)
                stageInstall(activity, apk, action, progress = { percent ->
                    activity.lifecycleScope.launch {
                        if (active === request && request.step == InstallStep.STAGING)
                            panel = InstallPanel(R.string.install_writing, percent)
                    }
                }, launchFile = { intent ->
                    check(request.handOffFile(eligible(request), allowed()))
                    activity.startActivity(intent)
                    // 系统可能取消、拒绝或稍后完成，只在重开时以实际安装身份核对结果。
                    finish(request, R.string.install_handed_off)
                }) { id, session, receiver ->
                    check(eligible(request) && allowed())
                    request.submit(id)
                    status = receiver
                    UpdateInstallReceiver.bind(this@UpdateInstaller)
                    installer.registerSessionCallback(progress)
                    panel = InstallPanel(R.string.install_waiting, submitted = true)
                    session.commit(receiver.intentSender)
                }
            } catch (cancelled: CancellationException) {
                finish(request, R.string.install_interrupted)
                throw cancelled
            } catch (_: InstallInProgress) {
                finish(request, R.string.install_in_progress)
            } catch (error: DownloadException) {
                val reason = when (error.problem) {
                    DownloadProblem.STORAGE -> R.string.install_storage_failed
                    DownloadProblem.BUSY -> R.string.update_download_busy
                    DownloadProblem.EXPIRED -> R.string.update_package_expired
                    else -> R.string.install_verification_failed
                }
                finish(request, reason)
            } catch (_: IOException) {
                finish(request, R.string.install_storage_failed)
            } catch (_: Exception) {
                finish(request, R.string.install_failed)
            }
        }
        return true
    }

    private fun allowed() = activity.packageManager.canRequestPackageInstalls()

    private fun eligible(request: InstallApproval) =
        !closed && active === request && foreground() && !model.state.unlocked

    private suspend fun obtainPermission(request: InstallApproval): Boolean {
        val response = CompletableDeferred<Boolean>()
        permission = response
        request.requestPermission()
        panel = InstallPanel(R.string.install_permission)
        // 只在本次系统设置回调里认领返回，单独的 onResume 或系统权限位不具有安装意图。
        val launcher = activity.activityResultRegistry.register(action, ActivityResultContracts.StartActivityForResult()) {
            if (active === request && permission === response) {
                request.permissionResult(runCatching { allowed() }.getOrDefault(false))
                if (request.step == InstallStep.ENDED || foreground()) response.complete(request.step == InstallStep.PERMISSION)
            }
        }
        return try {
            launcher.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", activity.packageName, null)))
            response.await()
        } finally {
            if (permission === response) permission = null
            // 先撤销本次意图。与系统文件选择器一样，等 Registry 移除在途键后再解注册。
            Handler(Looper.getMainLooper()).post { launcher.unregister() }
        }
    }

    fun foregroundRestored() {
        val request = active ?: return
        if (request.step == InstallStep.PERMISSION) permission?.complete(eligible(request))
    }

    fun leave(locked: Boolean) {
        val request = active ?: return
        request.leave(locked)
        if (request.step == InstallStep.ENDED) finish(request, R.string.install_interrupted)
    }

    internal fun acceptStatus(intent: Intent, id: Int, result: Int): Boolean {
        val request = active ?: return false
        if (closed || intent.action != action || request.sessionId != id) return false
        if (result == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            if (request.step == InstallStep.SYSTEM) return true
            try {
                val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                check(confirm != null && confirm.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) == id)
                check(confirm.component != null || !confirm.getPackage().isNullOrBlank())
                check(request.confirm(id, eligible(request) && allowed()))
                panel = InstallPanel(R.string.install_system, submitted = true)
                activity.startActivity(confirm)
            } catch (_: Exception) {
                finish(request, R.string.install_failed)
                return false
            }
            return true
        }
        val message = when (result) {
            PackageInstaller.STATUS_SUCCESS -> R.string.install_check_on_reopen
            PackageInstaller.STATUS_FAILURE_ABORTED -> R.string.install_aborted
            PackageInstaller.STATUS_FAILURE_BLOCKED -> R.string.install_blocked
            PackageInstaller.STATUS_FAILURE_STORAGE -> R.string.install_storage_failed
            PackageInstaller.STATUS_FAILURE_INVALID, PackageInstaller.STATUS_FAILURE_CONFLICT,
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> R.string.install_verification_failed
            else -> R.string.install_failed
        }
        finish(request, message)
        return true
    }

    fun dismiss() {
        if (panel?.submitted == true) return
        active?.let { finish(it, null) }
        panel = null
    }

    private fun finish(request: InstallApproval, message: Int?) {
        if (active !== request) return
        active = null
        request.end()
        operation?.cancel()
        operation = null
        permission?.cancel()
        permission = null
        UpdateInstallReceiver.unbind(this)
        if (status != null) runCatching { installer.unregisterSessionCallback(progress) }
        status = null
        panel = message?.let { InstallPanel(it, finished = true) }
    }

    fun close() {
        if (closed) return
        closed = true
        model.updates.unbindInstaller(binding)
        active?.let { finish(it, null) }
        recovery.cancel()
    }
}
