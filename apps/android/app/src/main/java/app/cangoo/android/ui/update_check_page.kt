package app.cangoo.android.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.SecureFlagPolicy
import app.cangoo.android.R
import app.cangoo.android.data.DownloadProblem
import app.cangoo.android.data.publicVersionCompare
import kotlinx.coroutines.flow.first
import java.time.Instant
import java.util.Locale

@Composable
internal fun UpdateCheckCard(controller: UpdateCheckController, onOpenRelease: () -> Boolean,
                             modifier: Modifier = Modifier, dialogModifier: Modifier = Modifier) {
    val state = controller.state
    val colors = LocalBThemeColors.current
    val policy = state.policy
    val automatic = policy.enabled
    val editable = state.settingsReady && (!state.saving || state.pendingPolicy != null) &&
        controller.packages.state.step != UpdateStep.RECHECKING
    var intervalInput by remember { mutableStateOf<String?>(null) }
    var showDetails by remember(state.release?.tag) { mutableStateOf(false) }
    Surface(modifier.fillMaxWidth(), shape = RoundedCornerShape(17.dp), color = colors.surface) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            UpdateHeading(stringResource(R.string.update_title))
            UpdateCopy(stringResource(if (state.installedVersion != null) R.string.update_installed_version else R.string.about_version,
                controller.currentVersion))
            if (controller.isDevelopment) UpdateCopy(stringResource(R.string.update_development))
            Column {
                GeneratorToggle(stringResource(R.string.update_automatic), automatic, editable,
                    note = stringResource(R.string.update_automatic_hint)) { controller.saveSettings(enabled = it) }
                AnimatedVisibility(visible = automatic,
                    enter = expandVertically(animationSpec = tween(150), expandFrom = Alignment.Top),
                    exit = shrinkVertically(animationSpec = tween(150), shrinkTowards = Alignment.Top)) {
                    Column(Modifier.padding(start = 16.dp)) {
                        HorizontalDivider(color = colors.line)
                        SettingsChoice(stringResource(R.string.update_interval), stringResource(R.string.update_interval_value,
                            policy.intervalDays), editable && automatic, horizontalPadding = 0.dp) {
                            intervalInput = policy.intervalDays.toString()
                        }
                        if (state.canDownload) {
                            HorizontalDivider(color = colors.line)
                            GeneratorToggle(stringResource(R.string.update_auto_download), policy.autoDownload,
                                editable && automatic) { controller.saveSettings(autoDownload = it) }
                            AnimatedVisibility(visible = policy.autoDownload,
                                enter = expandVertically(animationSpec = tween(150), expandFrom = Alignment.Top),
                                exit = shrinkVertically(animationSpec = tween(150), shrinkTowards = Alignment.Top)) {
                                Column {
                                    HorizontalDivider(color = colors.line)
                                    GeneratorToggle(stringResource(R.string.update_allow_metered), policy.allowMetered,
                                        editable && automatic && policy.autoDownload, note = stringResource(R.string.update_metered_note)) {
                                        controller.saveSettings(allowMetered = it)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (!state.settingsReady) {
                if (state.failure == null) UpdateCopy(stringResource(R.string.loading))
                else UpdateTextButton(stringResource(R.string.update_retry_settings), !state.saving, controller::retrySettings)
            }
            PrimaryButton(stringResource(if (state.checking) R.string.update_checking else R.string.update_check),
                false, editable, controller::checkManually)
            if (!state.checking) UpdateStatus(state)
            state.checkedAtMillis?.let { UpdateCopy(UiText(R.string.update_checked_at, listOf(UiDate(it))).localized()) }
            if (!state.checking && (state.failure != null || state.status == UpdateCheckStatus.FAILED)) {
                state.lastAttemptMillis?.let { UpdateCopy(UiText(R.string.update_attempt_at, listOf(UiDate(it))).localized()) }
            }
            state.release?.let { release ->
                HorizontalDivider(color = colors.line)
                UpdateHeading(stringResource(R.string.update_release_version, release.version))
                if (controller.canOfferPackage()) {
                    UpdatePackageSize(controller.packages.state.total.takeIf { it > 0 } ?: release.packageSize)
                    UpdatePackageStatus(controller.packages.state, details = false)
                }
                UpdateTextButton(stringResource(R.string.view_details), true) { showDetails = true }
            }
        }
    }
    if (showDetails) UpdateReleaseDialog(controller, onOpenRelease, { showDetails = false }, dialogModifier)
    intervalInput?.let { input ->
        val days = input.toIntOrNull()?.takeIf { it > 0 && input.all { char -> char in '0'..'9' } }
        var pending by remember { mutableStateOf(false) }
        LaunchedEffect(pending, state.saving, state.failure, state.intervalDays) {
            if (pending && !state.saving) {
                pending = false
                if (state.failure == null && days != null && state.intervalDays == days) intervalInput = null
            }
        }
        UpdateDialog({ intervalInput = null }, dialogModifier) {
            UpdateHeading(stringResource(R.string.update_interval))
            FormField(stringResource(R.string.update_days), input, { intervalInput = it }, !state.saving && !pending,
                keyboardType = KeyboardType.Number)
            UpdateCopy(stringResource(if (days == null) R.string.update_interval_invalid else R.string.update_interval_hint), error = days == null)
            if (!state.saving && state.failure in setOf(UpdateCheckFailure.SAVE, UpdateCheckFailure.SAVE_UNKNOWN)) UpdateStatus(state)
            PrimaryButton(stringResource(R.string.save), state.saving, days != null && state.settingsReady && !pending) {
                val current = controller.state
                if (days != null && current.settingsReady && !current.saving) {
                    pending = true
                    controller.saveSettings(intervalDays = days)
                }
            }
            UpdateTextButton(stringResource(R.string.cancel), true) { intervalInput = null }
        }
    }
}

@Composable
internal fun UpdateAvailableFeedback(controller: UpdateCheckController, onOpenRelease: () -> Boolean,
                                     imeVisible: Boolean, dialogModifier: Modifier = Modifier) {
    val state = controller.state
    val release = state.release
    val automatic = state.pendingPolicy?.enabled ?: state.enabled
    val host = remember(controller, release?.tag) { SnackbarHostState() }
    val typing by rememberUpdatedState(imeVisible)
    val resources = LocalResources.current
    var showDetails by remember(controller, release?.tag) { mutableStateOf(false) }
    LaunchedEffect(controller, release?.tag, state.checkedAtMillis, automatic) {
        if (automatic && state.automaticPrompt && release != null) {
            // 首次展示避开输入法。提示已经出现后，临时收起不延长它的显示时间。
            if (typing) snapshotFlow { typing }.first { !it }
            val current = controller.state
            if (!current.automaticPrompt || current.release?.tag != release.tag) return@LaunchedEffect
            controller.dismissPrompt()
            val result = host.showSnackbar(
                message = resources.getString(R.string.update_notice_version, release.version),
                actionLabel = resources.getString(R.string.view_details), withDismissAction = true,
                duration = SnackbarDuration.Long,
            )
            if (result == SnackbarResult.ActionPerformed && controller.state.release?.tag == release.tag) showDetails = true
        }
    }
    SnackbarHost(host) { notice ->
        if (!imeVisible && release != null && automatic) {
            UpdateNotice(release.version, onDetails = notice::performAction, onClose = notice::dismiss)
        }
    }
    if (showDetails) UpdateReleaseDialog(controller, onOpenRelease, { showDetails = false }, dialogModifier)
}

@Composable
private fun UpdateReleaseDialog(controller: UpdateCheckController, onOpenRelease: () -> Boolean,
                                onDismiss: () -> Unit, modifier: Modifier) {
    val state = controller.state
    val release = state.release ?: return
    val hasPackage = controller.canOfferPackage()
    var openFailed by remember(release.tag) { mutableStateOf(false) }
    var ignorePending by remember(release.tag) { mutableStateOf(false) }
    fun ignore(forever: Boolean) {
        val current = controller.state
        if (!current.settingsReady || current.saving || current.checking) return
        controller.ignoreVersion(forever)
        ignorePending = controller.state.saving
    }
    LaunchedEffect(ignorePending, state.saving, state.failure) {
        if (ignorePending && !state.saving) {
            ignorePending = false
            if (state.failure == null) onDismiss()
        }
    }
    DisposableEffect(release.tag) {
        onDispose { controller.packages.leaveDetails(release.tag) }
    }
    fun dismiss() {
        controller.packages.leaveDetails(release.tag)
        onDismiss()
    }
    Dialog(onDismissRequest = ::dismiss, properties = DialogProperties(securePolicy = SecureFlagPolicy.SecureOn)) {
        val colors = LocalBThemeColors.current
        Surface(modifier.fillMaxWidth().imePadding().heightIn(max = 600.dp), shape = RoundedCornerShape(20.dp), color = colors.surface) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val footerLimit = maxHeight * 0.65f
                Column(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp)) {
                        UpdateHeading(stringResource(R.string.update_title))
                    }
                    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        UpdateCopy(stringResource(R.string.about_version, controller.currentVersion))
                        if (controller.isDevelopment) UpdateCopy(stringResource(R.string.update_development))
                        UpdateReleaseDetails(state, if (hasPackage) controller.packages.state.total.takeIf { it > 0 } ?: release.packageSize else 0)
                        state.checkedAtMillis?.let { UpdateCopy(UiText(R.string.update_checked_at, listOf(UiDate(it))).localized()) }
                        if (hasPackage) {
                            val canChoose = state.settingsReady && !state.saving && !state.checking &&
                                controller.packages.state.step != UpdateStep.RECHECKING
                            Column {
                                UpdateTextButton(stringResource(R.string.update_ignore_week), canChoose) { ignore(false) }
                                UpdateTextButton(stringResource(R.string.update_ignore_version), canChoose) { ignore(true) }
                                // 复核过程中保留按钮位置，只撤销删除资格，避免滚动区和焦点反复跳动。
                                val step = controller.packages.state.step
                                if (step == UpdateStep.READY || step == UpdateStep.RECHECKING || step == UpdateStep.REMOVING) {
                                    UpdateTextButton(stringResource(R.string.update_remove_package), canChoose && step == UpdateStep.READY) {
                                        controller.packages.remove(release.tag)
                                    }
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = colors.line)
                    val actions = if (hasPackage) Modifier.heightIn(max = footerLimit).verticalScroll(rememberScrollState()) else Modifier
                    Column(actions.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (state.failure != null) UpdateStatus(state)
                        if (openFailed) UpdateCopy(stringResource(R.string.update_open_failed), error = true)
                        if (hasPackage) {
                            UpdatePackageActions(controller, release.tag, onDismiss = ::dismiss) {
                                if (controller.state.release?.tag == release.tag && onOpenRelease()) dismiss() else openFailed = true
                            }
                        } else {
                            PrimaryButton(stringResource(if (controller.isDevelopment) R.string.update_open_public else R.string.update_open_release), false) {
                                if (onOpenRelease()) dismiss() else openFailed = true
                            }
                            UpdateTextButton(stringResource(R.string.update_ignore_week), state.settingsReady && !state.saving && !state.checking) { ignore(false) }
                            UpdateTextButton(stringResource(R.string.update_ignore_version), state.settingsReady && !state.saving && !state.checking) { ignore(true) }
                            UpdateTextButton(stringResource(R.string.close), true) { dismiss() }
                        }
                    }
                }
            }
        }
    }
}

private fun UpdateCheckController.canOfferPackage(): Boolean {
    val release = state.release ?: return false
    return state.canDownload && (publicVersionCompare(release.version, currentVersion) ?: 0) > 0
}

private fun packageSize(bytes: Long): String = when {
    bytes >= 1_048_576 -> String.format(Locale.ROOT, "%.1f MiB", bytes / 1_048_576.0)
    bytes >= 1024 -> String.format(Locale.ROOT, "%.1f KiB", bytes / 1024.0)
    else -> "$bytes B"
}

@Composable
private fun UpdatePackageSize(bytes: Long) {
    if (bytes > 0) UpdateCopy(stringResource(R.string.update_package_size, packageSize(bytes)))
}

@Composable
private fun UpdatePackageStatus(state: UpdatePackageState, details: Boolean) {
    val colors = LocalBThemeColors.current
    val error = when (state.problem) {
        DownloadProblem.NETWORK -> R.string.update_download_network
        DownloadProblem.TIMEOUT -> R.string.update_download_timeout
        DownloadProblem.INVALID -> R.string.update_package_invalid
        DownloadProblem.STORAGE -> R.string.update_download_storage
        DownloadProblem.BUSY -> R.string.update_download_busy
        DownloadProblem.EXPIRED -> R.string.update_package_expired
        DownloadProblem.UNAVAILABLE -> R.string.update_package_unavailable
        DownloadProblem.METERED, null -> if (state.installBusy) R.string.update_install_busy else null
    }
    if (error != null) {
        UpdateCopy(stringResource(error), error = true, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        return
    }
    val text = when (state.step) {
        UpdateStep.IDLE, UpdateStep.FAILED -> return
        UpdateStep.INSPECTING, UpdateStep.VERIFYING -> R.string.update_verifying
        UpdateStep.PREPARING -> R.string.update_preparing
        UpdateStep.CONFIRM_METERED -> if (state.total > 0) R.string.update_metered_confirm else R.string.update_metered_size_unknown
        UpdateStep.WAITING_NETWORK -> R.string.update_metered_wait
        UpdateStep.RECHECKING -> R.string.update_rechecking
        UpdateStep.READY -> R.string.update_ready
        UpdateStep.REMOVING -> R.string.update_removing
        UpdateStep.CANCELLED -> R.string.update_download_cancelled
        UpdateStep.DOWNLOADING -> {
            if (state.total > 0) {
                LinearProgressIndicator(progress = { (state.received.toDouble() / state.total).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth(), color = colors.accentInk, trackColor = colors.soft)
                UpdateCopy(stringResource(R.string.update_downloading, packageSize(state.received), packageSize(state.total)))
                return
            }
            R.string.update_preparing
        }
    }
    UpdateCopy(stringResource(text), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
    if (details && state.step == UpdateStep.READY) UpdateCopy(stringResource(R.string.update_ready_hint))
}

@Composable
private fun UpdatePackageActions(controller: UpdateCheckController, tag: String, onDismiss: () -> Unit, onManual: () -> Unit) {
    val packages = controller.packages
    val state = packages.state
    val check = controller.state
    val canStart = check.settingsReady && !check.saving && !check.checking
    UpdatePackageStatus(state, details = true)
    when (state.step) {
        UpdateStep.INSPECTING, UpdateStep.REMOVING -> Unit
        UpdateStep.PREPARING, UpdateStep.DOWNLOADING, UpdateStep.VERIFYING ->
            PrimaryButton(stringResource(R.string.update_cancel_download), false) { packages.cancelDownload(tag) }
        UpdateStep.RECHECKING -> PrimaryButton(stringResource(R.string.cancel), false) { controller.cancelInstallCheck() }
        // 换版本或从“取消下载”切到“退出并安装”时，不能沿用此前尚未抬起的触摸。
        UpdateStep.READY -> key(tag, UpdateStep.READY) {
            PrimaryButton(stringResource(R.string.update_exit_install), false, canStart) { controller.install(tag) }
        }
        UpdateStep.CONFIRM_METERED -> if (state.total > 0) {
            PrimaryButton(stringResource(R.string.update_allow_once), false, canStart) { packages.download(tag, once = true) }
        } else {
            PrimaryButton(stringResource(if (check.checking) R.string.update_checking else R.string.update_check),
                false, canStart, controller::checkManually)
        }
        else -> {
            val retry = state.step == UpdateStep.FAILED || state.step == UpdateStep.CANCELLED
            PrimaryButton(stringResource(if (retry) R.string.update_download_again else R.string.update_download), false, canStart) {
                packages.download(tag)
            }
        }
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) {
            UpdateTextButton(stringResource(R.string.update_manual_download), state.step != UpdateStep.RECHECKING, onManual)
        }
        Box(Modifier.weight(1f)) { UpdateTextButton(stringResource(R.string.update_later), true, onDismiss) }
    }
}

@Composable
private fun UpdateStatus(state: UpdateCheckUiState) {
    val message = when (state.failure) {
        UpdateCheckFailure.SETTINGS -> R.string.update_settings_failed
        UpdateCheckFailure.REGISTRATION -> R.string.update_registration_failed
        UpdateCheckFailure.QUERY -> R.string.update_query_failed
        UpdateCheckFailure.SAVE -> R.string.update_save_failed
        UpdateCheckFailure.SAVE_UNKNOWN -> R.string.update_save_unknown
        null -> when (state.status) {
            UpdateCheckStatus.IDLE -> R.string.update_not_checked
            UpdateCheckStatus.AVAILABLE -> R.string.update_available
            UpdateCheckStatus.CURRENT -> R.string.update_current
            UpdateCheckStatus.NO_RELEASE -> R.string.update_no_release
            UpdateCheckStatus.FAILED -> R.string.update_query_failed
        }
    }
    UpdateCopy(stringResource(message), error = state.failure != null || state.status == UpdateCheckStatus.FAILED,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
}

@Composable
private fun UpdateReleaseDetails(state: UpdateCheckUiState, size: Long) {
    val release = state.release ?: return
    val publishedAt = remember(release.publishedAt) { Instant.parse(release.publishedAt).toEpochMilli() }
    UpdateHeading(stringResource(R.string.update_release_version, release.version), accent = true)
    UpdatePackageSize(size)
    UpdateCopy(UiText(R.string.update_published_at, listOf(UiDate(publishedAt))).localized())
    if (release.notes.isNotBlank()) {
        UpdateHeading(stringResource(R.string.update_notes))
        UpdateCopy(release.notes, primary = true)
    }
}

@Composable
private fun UpdateDialog(onDismiss: () -> Unit, modifier: Modifier, content: @Composable ColumnScope.() -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(securePolicy = SecureFlagPolicy.SecureOn)) {
        Surface(modifier.fillMaxWidth().imePadding().heightIn(max = 600.dp), shape = RoundedCornerShape(20.dp), color = LocalBThemeColors.current.surface) {
            Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp), content = content)
        }
    }
}

@Composable
private fun UpdateHeading(text: String, accent: Boolean = false) {
    val colors = LocalBThemeColors.current
    Text(text, Modifier.fillMaxWidth().semantics { heading() }, color = if (accent) colors.accentInk else colors.ink,
        fontSize = businessSp(17.sp), lineHeight = 1.5.em, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun UpdateCopy(text: String, modifier: Modifier = Modifier, error: Boolean = false, primary: Boolean = false) {
    val colors = LocalBThemeColors.current
    val color = if (error) colors.error else if (primary) colors.ink else colors.muted
    Text(text, modifier.fillMaxWidth(), color = color, fontSize = businessSp(14.sp), lineHeight = 1.6.em, letterSpacing = 0.sp)
}

@Composable
private fun UpdateTextButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
        Text(text, color = if (enabled) LocalBThemeColors.current.accentInk else LocalBThemeColors.current.muted,
            fontSize = businessSp(14.sp), lineHeight = 1.5.em, letterSpacing = 0.sp, textAlign = TextAlign.Center,
            fontWeight = FontWeight.SemiBold)
    }
}
