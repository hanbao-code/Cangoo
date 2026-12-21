"""更新清单 v1。签署原始 UTF-8 字节，清单只描述文件，不携带执行参数。"""

from __future__ import annotations

from dataclasses import dataclass
import json
import re

from Crypto.Hash import SHA256
from Crypto.PublicKey import RSA
from Crypto.Signature import pkcs1_15


MANIFEST_NAME = "update_manifest_v1.json"
SIGNATURE_NAME = "update_manifest_v1.sig"
PORTABLE_MANIFEST_NAME = "portable_update_manifest_v1.json"
PORTABLE_SIGNATURE_NAME = "portable_update_manifest_v1.sig"
SIGNATURE_BYTES = 512
MAX_MANIFEST_BYTES = 16 * 1024
MAX_WINDOWS_BYTES = 512 * 1024 * 1024
MAX_ANDROID_BYTES = 256 * 1024 * 1024
WINDOWS_APP_ID = "hanbao-code.Cangoo"
ANDROID_APP_ID = "app.cangoo.android"


@dataclass(frozen=True)
class UpdatePackage:
    version: str
    name: str
    size: int
    sha256: str
    min_system: int
    version_code: int | None = None
    payload_sha256: str | None = None


def version_parts(version: str) -> tuple[int, int, int]:
    if not isinstance(version, str) or not re.fullmatch(
        r"(?:0|[1-9][0-9]{0,4})(?:\.(?:0|[1-9][0-9]{0,4})){2}", version
    ):
        raise ValueError("更新版本格式无效")
    parts = tuple(map(int, version.split(".")))
    if max(parts) > 65535:
        raise ValueError("更新版本超限")
    return parts


def manifest_fields(platform: str, version: str, *, portable: bool = False) -> dict:
    """固定身份由客户端和发布工具共同决定，不能由发行信息选择。"""
    version_parts(version)
    if type(portable) is not bool or (portable and platform != "windows"):
        raise ValueError("更新包类型无效")
    fields = dict(schema=1, product="cangoo", channel="stable", platform=platform, version=version)
    if portable:
        fields.update(appId=WINDOWS_APP_ID, arch="x64", kind="portable",
                      name=f"cangoo-{version}-windows-x64-portable.zip")
    elif platform == "windows":
        fields.update(appId=WINDOWS_APP_ID, arch="x64", kind="inno",
                      name=f"cangoo-{version}-windows-x64-setup.exe")
    elif platform == "android":
        fields.update(appId=ANDROID_APP_ID, arch="arm64", kind="apk",
                      name=f"cangoo-{version}-android-arm64.apk")
    else:
        raise ValueError("未知更新平台")
    return fields


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("清单字段重复")
        result[key] = value
    return result


def verify_manifest(data: bytes, signature: bytes, *, version: str, public_key: bytes,
                    platform: str = "windows", system_version: int | None = None,
                    portable: bool = False) -> UpdatePackage:
    """先验签、再校验完整结构。调用方另核本机版本、最新发行和实际载荷。"""
    if (not isinstance(data, bytes) or not 0 < len(data) <= MAX_MANIFEST_BYTES
            or not isinstance(signature, bytes) or len(signature) != SIGNATURE_BYTES
            or not isinstance(public_key, bytes) or not 0 < len(public_key) <= 1024):
        raise ValueError("签名或清单长度无效")
    try:
        key = RSA.import_key(public_key)
        if (key.has_private() or key.size_in_bits() != 4096 or key.e != 65537
                or key.export_key(format="DER") != public_key):
            raise ValueError("更新公钥格式错误")
        pkcs1_15.new(key).verify(SHA256.new(data), signature)
        decoded = json.loads(data.decode("utf-8"), object_pairs_hook=_unique_object)
    except (ValueError, TypeError, IndexError, RecursionError) as exc:
        raise ValueError("清单签名或编码无效") from exc
    expected = manifest_fields(platform, version, portable=portable)
    keys = {*expected, "minSystem", "size", "sha256"}
    if portable:
        keys.add("payloadSha256")
    if platform == "android":
        keys.add("versionCode")
    if (type(decoded) is not dict or set(decoded) != keys
            or any(type(decoded[k]) is not type(v) or decoded[k] != v for k, v in expected.items())):
        raise ValueError("更新身份不匹配")
    size, minimum, digest = decoded["size"], decoded["minSystem"], decoded["sha256"]
    android = platform == "android"
    limit = MAX_ANDROID_BYTES if android else MAX_WINDOWS_BYTES
    code = decoded.get("versionCode")
    if (type(size) is not int or not 0 < size <= limit
            or type(minimum) is not int or not (29 if android else 17763) <= minimum <= 2_147_483_647
            or (system_version is not None and minimum > system_version)
            or (android and (type(code) is not int or not 0 < code <= 2_100_000_000))
            or not isinstance(digest, str) or not re.fullmatch("[0-9a-f]{64}", digest)):
        raise ValueError("更新包版本、大小或摘要无效")
    payload = decoded.get("payloadSha256")
    if portable:
        # 与独立恢复助手共用固定的字节表示；安装版和安卓继续接受原有清单。
        if (minimum != 17763 or type(payload) is not str or not re.fullmatch("[0-9a-f]{64}", payload)
                or data != (json.dumps(decoded, sort_keys=True, separators=(",", ":")) + "\n").encode("ascii")):
            raise ValueError("便携包文件表或清单格式无效")
    return UpdatePackage(version, expected["name"], size, digest, minimum, code, payload)
