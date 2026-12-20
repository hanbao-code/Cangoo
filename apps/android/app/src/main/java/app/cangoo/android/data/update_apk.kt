package app.cangoo.android.data

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import app.cangoo.android.BuildConfig
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipFile

internal interface UpdateDevice {
    val version: String
    val versionCode: Long
    val sdk: Int
    fun supported(): Boolean
    fun identity(file: File): Any
    fun verifyApk(file: File, manifest: UpdateManifest)
}

private fun PackageInfo.matchesUpdateIdentity(version: String, code: Long): Boolean {
    if (packageName != UPDATE_APP_ID || versionName != version || longVersionCode != code ||
        !splitNames.isNullOrEmpty() || applicationInfo?.flags?.and(ApplicationInfo.FLAG_DEBUGGABLE) != 0) return false
    val certificate = signingInfo?.apkContentsSigners?.singleOrNull()?.toByteArray() ?: return false
    return MessageDigest.getInstance("SHA-256").digest(certificate).toHexString() == UPDATE_ANDROID_SIGNER_SHA256
}

// 自更新仅针对原发布渠道和当前唯一签名者。安装回调或缓存记录都不能证明升级成功。
internal fun installedUpdateMatches(context: Context, version: String, code: Long): Boolean = try {
    !BuildConfig.DEBUG && BuildConfig.APPLICATION_ID == UPDATE_APP_ID && context.packageName == UPDATE_APP_ID &&
        BuildConfig.FLAVOR == "arm64" && "arm64-v8a" in Build.SUPPORTED_ABIS &&
        updateVersionValid(version) && version == BuildConfig.VERSION_NAME && code == BuildConfig.VERSION_CODE.toLong() &&
        context.packageManager.getPackageInfo(UPDATE_APP_ID, PackageManager.GET_SIGNING_CERTIFICATES)
            .matchesUpdateIdentity(version, code)
} catch (_: Exception) { false }

internal fun requireSingleUpdateFile(regular: Boolean, linkCount: Long) {
    if (!regular || linkCount != 1L) failDownload(DownloadProblem.STORAGE)
}

// Android 10 等系统的归档解析器只在请求 GET_SIGNATURES 时采集证书。
// 同时请求 SigningInfo，身份判断仍只读取 apkContentsSigners，不用历史签名兜底。
@Suppress("DEPRECATION")
internal fun PackageManager.readUpdateArchive(file: File): PackageInfo? =
    getPackageArchiveInfo(file.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES)

internal class AndroidUpdateDevice(private val context: Context) : UpdateDevice {
    override val version: String get() = BuildConfig.VERSION_NAME
    override val versionCode: Long get() = BuildConfig.VERSION_CODE.toLong()
    override val sdk: Int get() = Build.VERSION.SDK_INT
    override fun supported(): Boolean = installedUpdateMatches(context, version, versionCode)

    // Android 直接核设备号、文件号与所有者。拒绝将链接当作应用自己的临时文件。
    override fun identity(file: File): Any {
        val stat = try { Os.lstat(file.absolutePath) }
            catch (_: ErrnoException) { failDownload(DownloadProblem.STORAGE) }
        if (stat.st_uid != Process.myUid()) failDownload(DownloadProblem.STORAGE)
        if (!OsConstants.S_ISDIR(stat.st_mode)) requireSingleUpdateFile(OsConstants.S_ISREG(stat.st_mode), stat.st_nlink)
        return stat.st_dev to stat.st_ino
    }

    override fun verifyApk(file: File, manifest: UpdateManifest) {
        try {
            val info = context.packageManager.readUpdateArchive(file)
            require(info != null && info.matchesUpdateIdentity(manifest.version, manifest.versionCode))
            require(info.applicationInfo?.minSdkVersion == manifest.minSystem)
            // 当前发行是单一 ABI 的完整包，不能只凭名称或清单判断实际载荷。
            ZipFile(file).use { archive ->
                val abis = archive.entries().asSequence().map { it.name }
                    .filter { it.startsWith("lib/") && it.endsWith(".so") }
                    .map { it.removePrefix("lib/").substringBefore('/') }.toSet()
                require(abis == setOf("arm64-v8a"))
            }
        } catch (_: Exception) { failDownload(DownloadProblem.INVALID) }
    }
}
