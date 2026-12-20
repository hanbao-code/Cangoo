package app.cangoo.android.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.cangoo.android.R

/** 只表示有新版，关闭不改变该版本的提醒或下载偏好。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun UpdateNotice(version: String, onDetails: () -> Unit, onClose: () -> Unit) {
    val colors = LocalBThemeColors.current
    Box(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp),
        contentAlignment = Alignment.Center) {
        Surface(
            modifier = Modifier.widthIn(max = 440.dp).fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
            shape = RoundedCornerShape(18.dp), color = colors.surface,
            border = BorderStroke(1.dp, colors.line), shadowElevation = 5.dp,
        ) {
            Row(Modifier.padding(start = 15.dp, end = 5.dp, top = 11.dp, bottom = 11.dp)) {
                Image(painterResource(R.drawable.app_icon), null, Modifier.padding(top = 6.dp, end = 12.dp).size(36.dp))
                // 随语言、实际字宽和系统字号换行，优先保留完整版本号与两个独立操作。
                FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(Modifier.padding(end = 8.dp).heightIn(min = 48.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)) {
                        Text(stringResource(R.string.update_notice_title), color = colors.ink,
                            fontWeight = FontWeight.SemiBold, fontSize = businessSp(15.sp),
                            lineHeight = 1.35.em, letterSpacing = 0.sp)
                        Text(stringResource(R.string.update_notice_version, version), color = colors.muted,
                            fontSize = businessSp(13.sp), lineHeight = 1.35.em, letterSpacing = 0.sp)
                    }
                    val shape = RoundedCornerShape(12.dp)
                    Box(Modifier.heightIn(min = 48.dp).clip(shape).clickable(role = Role.Button, onClick = onDetails),
                        contentAlignment = Alignment.Center) {
                        Text(stringResource(R.string.view_details), modifier = Modifier.background(colors.soft, shape)
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                            color = colors.accentInk, fontWeight = FontWeight.SemiBold,
                            fontSize = businessSp(14.sp), lineHeight = 1.35.em, letterSpacing = 0.sp)
                    }
                }
                IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                    Icon(bIcon("cross"), stringResource(R.string.close_feedback), Modifier.size(18.dp), tint = colors.muted)
                }
            }
        }
    }
}
