package app.cangoo.android.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.cangoo.android.data.DownloadException
import app.cangoo.android.data.DownloadProblem
import app.cangoo.android.data.DownloadStage
import app.cangoo.android.data.PublicRelease
import app.cangoo.android.data.ReleaseRequest
import app.cangoo.android.data.UpdateDownloads
import app.cangoo.android.data.VerifiedDownload
import app.cangoo.android.data.publicVersionCompare
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.coroutines.coroutineContext

internal enum class UpdateStep {
    IDLE, INSPECTING, PREPARING, DOWNLOADING, VERIFYING, WAITING_NETWORK, CONFIRM_METERED,
    READY, RECHECKING, REMOVING, CANCELLED, FAILED,
}

internal data class UpdatePackageState(
    val step: UpdateStep = UpdateStep.IDLE,
    val received: Long = 0,
    val total: Long = 0,
    val problem: DownloadProblem? = null,
    val installBusy: Boolean = false,
)

/** 设置、关于和启动提示共用的单个任务。安装资格和文件引用只保存在原生控制器内。 */
internal class UpdatePackageController(
    private val store: UpdateCheckStore,
    private val scope: CoroutineScope,
    private val downloads: UpdateDownloads?,
    private val clock: () -> Long,
    private val checkState: () -> UpdateCheckUiState,
    private val settingsFailed: (Exception) -> Unit,
) {
    var state by mutableStateOf(UpdatePackageState())
        private set
    private var target: PublicRelease? = null
    private var ready: VerifiedDownload? = null
    private var request: ReleaseRequest? = null
    private var work: Job? = null
    private var automatic = false
    private var pendingAttempt: String? = null
    private var handledHere: String? = null
    private var handling: Job? = null
    private val retiring = mutableListOf<Job>()
    private var closed = false
    @Volatile private var foreground = false
    private var host = 0L
    private var canInstall: (() -> Boolean)? = null
    private var installer: ((VerifiedDownload) -> Boolean)? = null

    fun bindInstaller(eligible: () -> Boolean, install: (VerifiedDownload) -> Boolean): Long {
        cancelInstallCheck()
        canInstall = eligible
        installer = install
        return ++host
    }

    fun unbindInstaller(token: Long) {
        if (token != host) return
        cancelInstallCheck()
        host++
        canInstall = null
        installer = null
    }

    fun setForeground(visible: Boolean) {
        foreground = visible
        if (!visible) {
            pendingAttempt = null
            cancelInstallCheck()
            if (state.step == UpdateStep.CONFIRM_METERED) reset()
        }
    }

    /** 读缓存只负责恢复“已准备好”。预下载必须来自仍然有效的本次成功查询。 */
    fun select(saved: UpdateCheckPreferences, fresh: Boolean) {
        val check = checkState()
        if (closed || !check.canDownload || downloads == null) return
        val release = check.release.takeIf { check.status == UpdateCheckStatus.AVAILABLE }
        pendingAttempt = saved.attemptId.takeIf {
            fresh && foreground && check.autoDownload && check.enabled && !check.saving && release != null &&
                !saved.suppresses(release.version, clock()) && !handled(saved, release.version)
        }
        if (target?.tag != release?.tag) {
            stop()
            ready = null
            target = release
            reset()
        } else {
            target = release
            if (request != null || ready != null) return
            if (state.step == UpdateStep.CONFIRM_METERED) {
                state = state.copy(total = release?.packageSize ?: 0)
                return
            }
        }
        if (release == null && fresh) return
        begin(UpdateStep.INSPECTING) { ticket ->
            val cached = withContext(Dispatchers.IO) { downloads.inspect(release?.version.orEmpty()) }
            if (!owns(ticket)) return@begin
            val attempt = pendingAttempt
            pendingAttempt = null
            if (release != null && cached != null) {
                accept(cached, release)
                if (saved.handledVersion != release.version) markHandled(release)
            } else if (release != null && attempt != null && qualified(release.tag)) {
                // 继续沿用检查缓存的任务，不在重读策略期间短暂显示可点击的“下载”。
                automatic = true
                state = UpdatePackageState(UpdateStep.PREPARING, total = release.packageSize)
                fetch(release, ticket, once = false, autoAttempt = attempt)
            } else reset()
        }
    }

    fun download(tag: String, once: Boolean = false) {
        val release = target ?: return
        if (!qualified(tag) || request != null || ready != null ||
            (once && (state.step != UpdateStep.CONFIRM_METERED || release.packageSize <= 0))) return
        begin(UpdateStep.PREPARING) { ticket -> fetch(release, ticket, once, autoAttempt = null) }
    }

    private suspend fun fetch(release: PublicRelease, ticket: ReleaseRequest, once: Boolean, autoAttempt: String?) {
        handling?.join()
        val saved = try { withContext(Dispatchers.IO) { store.read() } }
            catch (error: IOException) {
                if (owns(ticket)) { reset(); settingsFailed(error) }
                return
            }
        if (!owns(ticket)) return
        if (saved.release?.tag != release.tag) throw DownloadException(DownloadProblem.UNAVAILABLE)
        if (!qualified(release.tag) ||
            (autoAttempt != null && (saved.attemptId != autoAttempt || !saved.enabled || !saved.autoDownload ||
                handled(saved, release.version) || saved.suppresses(release.version, clock())))) {
            reset()
            return
        }
        val policy = checkState()
        val allowMetered = policy.enabled && policy.autoDownload && policy.allowMetered &&
            saved.enabled && saved.autoDownload && saved.allowMetered
        state = UpdatePackageState(UpdateStep.PREPARING, total = release.packageSize)
        val result = withContext(Dispatchers.IO) {
            ticket.checkActive()
            if (!foreground) return@withContext null
            var lastPercent = -1L
            requireNotNull(downloads).download(release.version, allowMetered, once, ticket) { stage, received, total ->
                // 重新查到的附件大小改变时，不能将原来的流量选择沿用到另一份文件。
                if (stage == DownloadStage.PREPARING && release.packageSize > 0 && total != release.packageSize)
                    throw DownloadException(DownloadProblem.INVALID)
                val percent = if (total > 0) 100 * received / total else 0L
                if (stage != DownloadStage.DOWNLOADING || percent != lastPercent) {
                    lastPercent = if (stage == DownloadStage.DOWNLOADING) percent else -1L
                    val step = when (stage) {
                        DownloadStage.PREPARING -> UpdateStep.PREPARING
                        DownloadStage.DOWNLOADING -> UpdateStep.DOWNLOADING
                        DownloadStage.VERIFYING -> UpdateStep.VERIFYING
                    }
                    scope.launch {
                        if (owns(ticket)) state = UpdatePackageState(step, received, total.takeIf { it > 0 } ?: release.packageSize)
                    }
                }
            }
        }
        coroutineContext.ensureActive()
        if (!owns(ticket)) return
        if (result == null) reset() else {
            accept(result, release)
            markHandled(release)
        }
    }

    private fun accept(download: VerifiedDownload, release: PublicRelease) {
        if (download.manifest.version != release.version) throw DownloadException(DownloadProblem.INVALID)
        ready = download
        reset()
    }

    /** 用户主动取消及已成功下载均抑制同版预下载。忽略提醒和临时切网另走各自策略。 */
    fun cancelDownload(tag: String) {
        val release = target?.takeIf { it.tag == tag } ?: return
        if (closed || state.step !in setOf(UpdateStep.PREPARING, UpdateStep.DOWNLOADING, UpdateStep.VERIFYING)) return
        stop()
        state = UpdatePackageState(UpdateStep.CANCELLED, total = release.packageSize)
        markHandled(release)
    }

    fun revokeMetered() {
        if (state.step == UpdateStep.PREPARING || state.step == UpdateStep.DOWNLOADING || state.step == UpdateStep.INSPECTING)
            request?.revokeMetered()
    }

    fun stopAutomatic() {
        pendingAttempt = null
        if (automatic) {
            stop()
            reset()
        }
    }

    private fun handled(saved: UpdateCheckPreferences, version: String): Boolean =
        handledHere == version || saved.handledVersion?.let { publicVersionCompare(it, version)!! >= 0 } == true

    private fun markHandled(release: PublicRelease) {
        // 即便设置写入失败，当前进程也不能马上重新下载用户刚取消的版本。
        handledHere = release.version
        val previous = handling
        handling = scope.launch {
            previous?.join()
            try {
                // 已发生的主动取消或成功接收不因紧接着离开而丢失。此处只完成一次非秘密设置合并。
                withContext(NonCancellable + Dispatchers.IO) {
                    store.update { saved ->
                        if (saved.handledVersion?.let { publicVersionCompare(it, release.version)!! > 0 } == true) saved
                        else saved.copy(handledVersion = release.version)
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { if (!closed) settingsFailed(error) }
        }
    }

    fun remove(tag: String) {
        val release = target ?: return
        if (!qualified(tag) || request != null || ready == null) return
        begin(UpdateStep.REMOVING) { ticket ->
            withContext(Dispatchers.IO) { requireNotNull(downloads).remove(release.version) }
            if (owns(ticket)) {
                ready = null
                markHandled(release)
                reset()
            }
        }
    }

    fun install(tag: String) {
        val file = ready ?: return
        if (!qualified(tag) || request != null) return
        val owner = host
        if (canInstall?.invoke() != true) { state = state.copy(installBusy = true); return }
        begin(UpdateStep.RECHECKING) { ticket ->
            val checked = withContext(Dispatchers.IO) { requireNotNull(downloads).recheck(file, ticket) }
            if (!owns(ticket)) return@begin
            if (checked !== file) throw DownloadException(DownloadProblem.INVALID)
            val allowed = qualified(tag) && owner == host && ready === file && canInstall?.invoke() == true
            // 完成这次复核才能交接。锁库会同步通知控制器，不能把它再当一次安装请求。
            reset()
            if (!allowed || installer?.invoke(checked) != true) state = state.copy(installBusy = true)
        }
    }

    fun cancelInstallCheck() {
        if (state.step == UpdateStep.RECHECKING) {
            stop()
            reset()
        }
    }

    fun leaveDetails(tag: String) {
        if (tag != target?.tag) return
        cancelInstallCheck()
        if (state.step == UpdateStep.CONFIRM_METERED) reset()
    }

    private fun qualified(tag: String): Boolean {
        val check = checkState()
        return !closed && foreground && check.canDownload && check.settingsReady && !check.saving && !check.checking &&
            check.release?.tag == tag && target?.tag == tag
    }

    private fun reset() {
        val file = ready
        state = UpdatePackageState(if (file == null) UpdateStep.IDLE else UpdateStep.READY,
            total = file?.manifest?.size ?: target?.packageSize ?: 0)
    }

    private fun owns(ticket: ReleaseRequest) = !closed && request === ticket

    private fun begin(step: UpdateStep, action: suspend (ReleaseRequest) -> Unit) {
        val ticket = ReleaseRequest()
        request = ticket
        automatic = false
        state = UpdatePackageState(step, total = state.total)
        work = scope.launch(start = CoroutineStart.LAZY) {
            try {
                // 上次取消可能仍在释放文件锁。不要让紧接的本地复验和新任务争用同一缓存。
                retiring.toList().forEach { it.join() }
                retiring.removeAll { it.isCompleted }
                action(ticket)
            } catch (cancelled: CancellationException) {
                if (owns(ticket)) reset()
                throw cancelled
            } catch (error: Exception) {
                if (owns(ticket)) {
                    val problem = (error as? DownloadException)?.problem ?: DownloadProblem.STORAGE
                    if (problem in setOf(DownloadProblem.INVALID, DownloadProblem.UNAVAILABLE, DownloadProblem.EXPIRED)) ready = null
                    val next = when {
                        ready != null -> UpdateStep.READY
                        problem != DownloadProblem.METERED -> UpdateStep.FAILED
                        automatic || !foreground || state.received > 0 -> UpdateStep.WAITING_NETWORK
                        else -> UpdateStep.CONFIRM_METERED
                    }
                    state = UpdatePackageState(next, total = state.total, problem = problem)
                }
            } finally {
                ticket.cancel()
                if (request === ticket) {
                    request = null
                    work = null
                    automatic = false
                }
            }
        }
        work?.start()
    }

    private fun stop() {
        val ticket = request
        request = null
        automatic = false
        ticket?.cancel()
        retiring.removeAll { it.isCompleted }
        work?.let { it.cancel(); if (!it.isCompleted) retiring.add(it) }
        work = null
    }

    fun close() {
        closed = true
        stop()
        unbindInstaller(host)
        target = null
        ready = null
        reset()
    }

    suspend fun awaitClosed() {
        retiring.toList().forEach { it.join() }
        handling?.join()
    }
}
