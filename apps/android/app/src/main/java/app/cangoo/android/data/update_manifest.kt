package app.cangoo.android.data

import com.google.gson.Strictness
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import java.io.StringReader
import java.security.KeyFactory
import java.security.Signature
import java.security.interfaces.RSAPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

internal const val UPDATE_MANIFEST_NAME = "update_manifest_v1.json"
internal const val UPDATE_SIGNATURE_NAME = "update_manifest_v1.sig"
internal const val UPDATE_SIGNATURE_BYTES = 512
internal const val MAX_MANIFEST_BYTES = 16 * 1024
internal const val MAX_APK_BYTES = 256L * 1024 * 1024
internal const val UPDATE_APP_ID = "app.cangoo.android"

internal data class UpdateManifest(
    val version: String, val versionCode: Long, val name: String,
    val size: Long, val sha256: String, val minSystem: Int,
)

internal fun updateVersionValid(version: String): Boolean =
    version.length in 5..17 && publicVersionCompare(version, version) == 0 &&
        version.split('.').all { (it.toIntOrNull() ?: -1) in 0..65535 }

internal fun updateVerificationKey(encoded: String): RSAPublicKey {
    val bytes = Base64.getDecoder().decode(encoded)
    val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(bytes))
    require(key is RSAPublicKey && key.modulus.bitLength() == 4096 &&
        key.publicExponent == java.math.BigInteger.valueOf(65537) && key.encoded.contentEquals(bytes))
    return key
}

// 仅在原始字节验签通过后解析。清单自身不能指定联网、安装或文件访问能力。
internal fun verifiedUpdateManifest(bytes: ByteArray, signature: ByteArray, key: RSAPublicKey): UpdateManifest {
    try {
        require(bytes.size in 1..MAX_MANIFEST_BYTES && signature.size == UPDATE_SIGNATURE_BYTES)
        require(Signature.getInstance("SHA256withRSA").run {
            initVerify(key)
            update(bytes)
            verify(signature)
        })
        val text = bytes.decodeToString(throwOnInvalidSequence = true)
        require(!text.startsWith('\uFEFF'))
        val strings = mutableMapOf<String, String>()
        val numbers = mutableMapOf<String, Long>()
        JsonReader(StringReader(text)).use { reader ->
            reader.setStrictness(Strictness.STRICT)
            reader.setNestingLimit(2)
            reader.beginObject()
            while (reader.hasNext()) {
                val field = reader.nextName()
                when (field) {
                    "schema", "minSystem", "versionCode", "size" -> {
                        require(reader.peek() == JsonToken.NUMBER && field !in numbers)
                        val number = reader.nextString()
                        require(number.matches(Regex("[1-9][0-9]{0,9}")))
                        numbers[field] = number.toLong()
                    }
                    "product", "channel", "platform", "version", "appId", "arch", "kind", "name", "sha256" -> {
                        require(reader.peek() == JsonToken.STRING && field !in strings)
                        strings[field] = reader.nextString()
                    }
                    else -> failDownload(DownloadProblem.INVALID)
                }
            }
            reader.endObject()
            require(reader.peek() == JsonToken.END_DOCUMENT)
        }
        require(numbers["schema"] == 1L && strings["product"] == "cangoo" && strings["channel"] == "stable" &&
            strings["platform"] == "android" && strings["arch"] == "arm64" && strings["kind"] == "apk" &&
            strings["appId"] == UPDATE_APP_ID)
        val version = strings.getValue("version")
        val name = strings.getValue("name")
        val digest = strings.getValue("sha256")
        val size = numbers.getValue("size")
        val code = numbers.getValue("versionCode")
        val minimum = numbers.getValue("minSystem")
        require(updateVersionValid(version) && name == "cangoo-$version-android-arm64.apk")
        require(size in 1..MAX_APK_BYTES && code in 1..2_100_000_000L && minimum in 29..Int.MAX_VALUE.toLong())
        require(digest.matches(Regex("[0-9a-f]{64}")))
        return UpdateManifest(version, code, name, size, digest, minimum.toInt())
    } catch (_: Exception) {
        failDownload(DownloadProblem.INVALID)
    }
}
