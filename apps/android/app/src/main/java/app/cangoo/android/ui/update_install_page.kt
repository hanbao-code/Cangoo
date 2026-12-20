package app.cangoo.android.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.cangoo.android.R

/** 不保留旧业务页面或输入焦点。提交后退出小仓不等于撤销系统安装。 */
@Composable
internal fun UpdateInstallPage(panel: InstallPanel, preferences: UiPreferences, visible: Boolean,
                               onSystemAppearance: (Boolean, Int) -> Unit, onDismiss: () -> Unit, onExit: () -> Unit) {
    LocalizedContent(preferences.language) {
        CangooTheme(preferences) {
            val colors = LocalBThemeColors.current
            val dark = preferences.isDark(isSystemInDarkTheme())
            SideEffect { onSystemAppearance(dark, colors.paper.toArgb()) }
            val leave = if (panel.submitted) onExit else onDismiss
            BackHandler(enabled = visible) { leave() }
            Box(Modifier.fillMaxSize().background(colors.paper).safeDrawingPadding(), contentAlignment = Alignment.Center) {
                if (!visible) return@Box
                Surface(Modifier.widthIn(max = 480.dp).fillMaxWidth().padding(20.dp),
                    shape = RoundedCornerShape(20.dp), color = colors.surface) {
                    Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text(stringResource(R.string.install_title), Modifier.semantics { heading() }, color = colors.ink,
                            fontWeight = FontWeight.SemiBold, fontSize = businessSp(20.sp), lineHeight = 1.5.em)
                        Text(stringResource(panel.message), Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            color = colors.muted, fontSize = businessSp(15.sp), lineHeight = 1.5.em)
                        if (!panel.finished) {
                            val percent = panel.percent
                            if (percent == null) {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = colors.accentInk, trackColor = colors.soft)
                            } else {
                                LinearProgressIndicator(progress = { percent / 100f }, modifier = Modifier.fillMaxWidth(),
                                    color = colors.accentInk, trackColor = colors.soft)
                                Text(stringResource(R.string.install_progress, percent), color = colors.ink, fontSize = businessSp(14.sp))
                            }
                        }
                        val action = when {
                            panel.finished -> R.string.install_return
                            panel.submitted -> R.string.install_leave
                            else -> R.string.cancel
                        }
                        PrimaryButton(stringResource(action), busy = false, onClick = leave)
                    }
                }
            }
        }
    }
}
