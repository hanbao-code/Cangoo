package app.cangoo.android.ui

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import app.cangoo.android.BuildConfig
import app.cangoo.android.data.AndroidUpdateDownloads
import app.cangoo.android.data.GitHubReleaseTransport
import app.cangoo.android.data.PublicRelease
import app.cangoo.android.data.ReleaseRequest
import app.cangoo.android.data.ReleaseCheckException
import app.cangoo.android.data.ReleaseTransport
import app.cangoo.android.data.UpdateDownloads
import app.cangoo.android.data.VerifiedDownload
import app.cangoo.android.data.publicVersionCompare
import app.cangoo.android.data.releasePageUrl
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import kotlin.coroutines.coroutineContext

internal enum class UpdateCheckStatus { IDLE, AVAILABLE, CURRENT, NO_RELEASE, FAILED }
internal enum class UpdateCheckFailure { SETTINGS, REGISTRATION, QUERY, SAVE, SAVE_UNKNOWN }

internal data class UpdateCheckPolicy(
    val enabled: Boolean, val intervalDays: Int, val autoDownload: Boolean = false, val allowMetered: Boolean = false,
)

internal data class UpdateCheckUiState(
    val enabled: Boolean = true,
    val intervalDays: Int = 1,
    val pendingPolicy: UpdateCheckPolicy? = null,
    val settingsReady: Boolean = false,
    val saving: Boolean = false,
    val checking: Boolean = false,
    val status: UpdateCheckStatus = UpdateCheckStatus.IDLE,
    val lastAttemptMillis: Long? = null,
    val release: PublicRelease? = null,
    val checkedAtMillis: Long? = null,
    val failure: UpdateCheckFailure? = null,
    val automaticPrompt: Boolean = false,
    val autoDownload: Boolean = false,
    val allowMetered: Boolean = false,
    val canDownload: Boolean = false,
    val installedVersion: String? = null,
) {
    val policy: UpdateCheckPolicy get() = pendingPolicy ?: UpdateCheckPolicy(enabled, intervalDays, autoDownload, allowMetered)
}

internal class UpdateCheckController(
    private val store: UpdateCheckStore,
    private val scope: CoroutineScope,
    private val transport: ReleaseTransport = GitHubReleaseTransport(),
    val currentVersion: String = BuildConfig.VERSION_NAME,
    val isDevelopment: Boolean = BuildConfig.DEBUG || BuildConfig.APPLICATION_ID != "app.cangoo.android" ||
        publicVersionCompare(currentVersion, currentVersion) == null,
    private val architecture: String = BuildConfig.FLAVOR,
    private val clock: () -> Long = System::currentTimeMillis,
    private val downloads: UpdateDownloads? = null,
) {
    constructor(context: Context, scope: CoroutineScope) : this(UpdateCheckStore(context), scope,
        downloads = AndroidUpdateDownloads(context.applicationContext))

    var state by mutableStateOf(UpdateCheckUiState())
        private set
    val packages: UpdatePackageController = UpdatePackageController(store, scope, downloads, clock, { state }) { failure ->
        when {
            failure !is UpdateCheckWriteException -> invalidateSettings(UpdateCheckFailure.SETTINGS)
            failure.outcomeUnverified -> invalidateSettings()
            else -> state = state.copy(failure = UpdateCheckFailure.SAVE)
        }
    }
    private var started = false
    @Volatile private var closed = false
    @Volatile private var run = 0L
    private var settingsJob: Job? = null
    private var queryJob: Job? = null
    private val cancelledJobs = mutableListOf<Job>()
    private var request: ReleaseRequest? = null
    private var manualRequested = false
    private var pendingManualCheck = false
    private var queuedPolicy: PolicyPatch? = null

    private data class PolicyPatch(
        val enabled: Boolean? = null, val intervalDays: Int? = null,
        val autoDownload: Boolean? = null, val allowMetered: Boolean? = null,
    ) {
        fun apply(saved: UpdateCheckPolicy) = UpdateCheckPolicy(enabled ?: saved.enabled, intervalDays ?: saved.intervalDays,
            autoDownload ?: saved.autoDownload, allowMetered ?: saved.allowMetered)
    }

    fun bindInstaller(canInstall: () -> Boolean, install: (VerifiedDownload) -> Boolean) =
        packages.bindInstaller(canInstall, install)
    fun unbindInstaller(token: Long) = packages.unbindInstaller(token)
    fun setForeground(visible: Boolean) = packages.setForeground(visible)
    fun cancelInstallCheck() = packages.cancelInstallCheck()
    fun install(tag: String) = packages.install(tag)
    fun installedUpdateResult(version: String) {
        if (!closed && !isDevelopment && version == currentVersion) state = state.copy(installedVersion = version)
    }

    fun start() {
        if (started || closed) return
        started = true
        loadSettings(automatic = true)
    }

    fun retrySettings() { if (!closed) loadSettings(automatic = false) }

    private fun loadSettings(automatic: Boolean) {
        if (settingsJob?.isActive == true || queryJob?.isActive == true) return
        state = state.copy(saving = true)
        settingsJob = scope.launch {
            var loaded = false
            try {
                val saved = withContext(Dispatchers.IO) { store.read() }
                val supported = !isDevelopment && architecture == "arm64" && withContext(Dispatchers.IO) {
                    try { downloads?.supported() == true }
                    catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { false }
                }
                if (!closed) {
                    val cachedAt = saved.checkedAtMillis.takeIf { saved.checkedArchitecture == architecture }
                    val cachedRelease = saved.release.takeIf { cachedAt != null }
                    state = state.copy(enabled = saved.enabled, intervalDays = saved.intervalDays, settingsReady = true,
                        canDownload = supported, autoDownload = saved.autoDownload, allowMetered = saved.allowMetered,
                        lastAttemptMillis = saved.lastAttemptMillis, release = cachedRelease, checkedAtMillis = cachedAt,
                        status = resultStatus(cachedRelease, cachedAt), failure = null)
                    packages.select(saved, fresh = false)
                    loaded = true
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (!closed) state = state.copy(settingsReady = false, status = UpdateCheckStatus.FAILED, failure = UpdateCheckFailure.SETTINGS)
            } finally { if (!closed) state = state.copy(saving = false) }
            if (loaded && automatic) check(manual = false)
        }
    }

    fun checkManually() { check(manual = true) }

    private fun check(manual: Boolean) {
        if (closed || !state.settingsReady || packages.state.step == UpdateStep.RECHECKING) return
        if (state.saving) {
            if (manual && state.pendingPolicy != null) {
                if (queryJob?.isActive == true) manualRequested = true
                else {
                    pendingManualCheck = true
                    state = state.copy(checking = true, automaticPrompt = false)
                }
            }
            return
        }
        if (queryJob?.isActive == true) {
            if (manual) manualRequested = true
            return
        }
        if (!manual && !state.enabled) return
        val serial = ++run
        val activeRequest = ReleaseRequest()
        request = activeRequest
        manualRequested = manual
        state = state.copy(checking = true, failure = null, automaticPrompt = false)
        queryJob = scope.launch {
            var failure = UpdateCheckFailure.REGISTRATION
            try {
                var attempt = withContext(Dispatchers.IO) { store.claimAttempt(clock(), manual) }
                if (attempt == null && current(serial) && manualRequested)
                    attempt = withContext(Dispatchers.IO) { store.claimAttempt(clock(), manual = true) }
                val claimed = attempt ?: return@launch
                if (!current(serial)) return@launch
                state = state.copy(lastAttemptMillis = claimed.lastAttemptMillis)
                failure = UpdateCheckFailure.QUERY
                val release = withContext(Dispatchers.IO) { transport.fetch(architecture, activeRequest) }
                coroutineContext.ensureActive()
                if (!current(serial)) return@launch
                failure = UpdateCheckFailure.SAVE
                val checkedAt = clock()
                val saved = withContext(Dispatchers.IO) {
                    store.completeAttempt(requireNotNull(claimed.attemptId), checkedAt, release, architecture) { current(serial) }
                }
                if (saved == null) {
                    if (current(serial)) state = state.copy(status = UpdateCheckStatus.FAILED, failure = UpdateCheckFailure.QUERY)
                    return@launch
                }
                if (!current(serial)) return@launch
                val status = resultStatus(saved.release, saved.checkedAtMillis)
                // 成功结果先结束本次查询。即使本地包检查没有挂起，也能按同一份已确认设置判断预下载。
                state = state.copy(checking = false, release = saved.release, checkedAtMillis = saved.checkedAtMillis,
                    status = status, failure = null, automaticPrompt = !manualRequested && saved.enabled &&
                        status == UpdateCheckStatus.AVAILABLE && release != null && !saved.suppresses(release.version, checkedAt))
                packages.select(saved, fresh = true)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                if (current(serial)) {
                    if (error is UpdateCheckWriteException && error.outcomeUnverified) invalidateSettings()
                    else state = state.copy(status = UpdateCheckStatus.FAILED, failure = failure,
                        settingsReady = state.settingsReady && failure != UpdateCheckFailure.REGISTRATION, automaticPrompt = false)
                }
            } finally {
                activeRequest.cancel()
                if (current(serial)) {
                    queryJob = null
                    request = null
                    state = state.copy(checking = false)
                }
            }
        }
    }

    fun saveSettings(enabled: Boolean? = null, intervalDays: Int? = null, autoDownload: Boolean? = null, allowMetered: Boolean? = null) {
        if (closed || !state.settingsReady || state.saving && state.pendingPolicy == null ||
            intervalDays != null && intervalDays <= 0 || enabled == null && intervalDays == null && autoDownload == null && allowMetered == null ||
            (autoDownload != null || allowMetered != null) && !state.canDownload) return
        // 尚未落盘的选择只能收紧本次下载权限，扩大范围需等原子写入和读回。
        if (allowMetered == false) packages.revokeMetered()
        if (enabled == false || autoDownload == false) packages.stopAutomatic()
        val writing = state.pendingPolicy != null
        val queued = queuedPolicy
        val patch = PolicyPatch(enabled ?: queued?.enabled, intervalDays ?: queued?.intervalDays,
            autoDownload ?: queued?.autoDownload, allowMetered ?: queued?.allowMetered)
        queuedPolicy = patch
        state = state.copy(saving = true, pendingPolicy = patch.apply(state.policy))
        if (writing) return
        settingsJob = scope.launch {
            var completed = false
            try {
                while (!closed && state.settingsReady) {
                    val nextPatch = queuedPolicy ?: break
                    queuedPolicy = null
                    val saved = withContext(Dispatchers.IO) {
                        store.update { latest -> latest.copy(enabled = nextPatch.enabled ?: latest.enabled,
                            intervalDays = nextPatch.intervalDays ?: latest.intervalDays,
                            autoDownload = nextPatch.autoDownload ?: latest.autoDownload,
                            allowMetered = nextPatch.allowMetered ?: latest.allowMetered) }
                    }
                    if (closed || !state.settingsReady) break
                    val confirmed = UpdateCheckPolicy(saved.enabled, saved.intervalDays, saved.autoDownload, saved.allowMetered)
                    val pending = queuedPolicy?.apply(confirmed) ?: confirmed
                    state = state.copy(enabled = saved.enabled, intervalDays = saved.intervalDays, pendingPolicy = pending,
                        autoDownload = saved.autoDownload, allowMetered = saved.allowMetered,
                        failure = null, automaticPrompt = state.automaticPrompt && pending.enabled)
                }
                completed = !closed && state.settingsReady
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                if (!closed) {
                    if (error is UpdateCheckWriteException && error.outcomeUnverified) invalidateSettings()
                    else state = state.copy(failure = UpdateCheckFailure.SAVE)
                }
            } finally {
                val manual = completed && pendingManualCheck
                queuedPolicy = null
                pendingManualCheck = false
                if (!closed) {
                    state = state.copy(saving = false, pendingPolicy = null, checking = queryJob?.isActive == true)
                    if (!state.enabled && !manualRequested && !manual) cancelQuery()
                    if (manual) check(manual = true)
                }
            }
        }
    }

    fun ignoreVersion(forever: Boolean) {
        val release = state.release ?: return
        if (closed || !state.settingsReady || state.saving || state.checking || packages.state.step == UpdateStep.RECHECKING) return
        packages.stopAutomatic()
        state = state.copy(saving = true)
        settingsJob = scope.launch {
            try {
                val until = if (forever) 0L else Math.addExact(clock(), 7 * 86_400_000L)
                withContext(Dispatchers.IO) { store.update { it.copy(ignoredVersions = it.ignoredVersions + (release.version to until)) } }
                if (!closed) state = state.copy(automaticPrompt = false, failure = null)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                if (!closed) {
                    if (error is UpdateCheckWriteException && error.outcomeUnverified) invalidateSettings()
                    else state = state.copy(failure = UpdateCheckFailure.SAVE)
                }
            }
            finally { if (!closed) state = state.copy(saving = false) }
        }
    }

    fun dismissPrompt() { if (!closed) state = state.copy(automaticPrompt = false) }

    fun currentReleaseForOpen(): PublicRelease? = if (closed) null else state.release

    fun close() {
        if (closed) return
        closed = true
        packages.close()
        queuedPolicy = null
        pendingManualCheck = false
        cancelQuery()
        settingsJob?.let { if (!it.isCompleted) cancelledJobs.add(it); it.cancel() }
        settingsJob = null
        state = state.copy(checking = false, saving = false, pendingPolicy = null, automaticPrompt = false)
    }

    internal suspend fun awaitClosed() {
        kotlin.check(closed)
        cancelledJobs.toList().forEach { it.join() }
        packages.awaitClosed()
    }

    private fun cancelQuery() {
        run++
        request?.cancel()
        request = null
        cancelledJobs.removeAll { it.isCompleted }
        queryJob?.let { if (!it.isCompleted) cancelledJobs.add(it); it.cancel() }
        queryJob = null
        state = state.copy(checking = false, automaticPrompt = false)
    }

    private fun invalidateSettings(failure: UpdateCheckFailure = UpdateCheckFailure.SAVE_UNKNOWN) {
        packages.stopAutomatic()
        packages.cancelInstallCheck()
        queuedPolicy = null
        pendingManualCheck = false
        cancelQuery()
        state = state.copy(settingsReady = false, pendingPolicy = null, status = UpdateCheckStatus.FAILED, failure = failure)
    }

    private fun current(serial: Long): Boolean = !closed && serial == run

    private fun resultStatus(release: PublicRelease?, checkedAt: Long?): UpdateCheckStatus = when {
        checkedAt == null -> UpdateCheckStatus.IDLE
        release == null -> UpdateCheckStatus.NO_RELEASE
        isDevelopment || publicVersionCompare(release.version, currentVersion)?.let { it > 0 } == true -> UpdateCheckStatus.AVAILABLE
        else -> UpdateCheckStatus.CURRENT
    }
}

internal fun openReleasePage(activity: Activity, release: PublicRelease): Boolean = try {
    activity.startActivity(Intent(Intent.ACTION_VIEW, releasePageUrl(release).toUri()))
    true
} catch (_: ActivityNotFoundException) { false }
catch (_: SecurityException) { false }
catch (_: IllegalArgumentException) { false }
catch (_: ReleaseCheckException) { false }
