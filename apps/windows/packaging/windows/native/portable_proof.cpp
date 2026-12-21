// SPDX-License-Identifier: MIT
// 便携更新及离线恢复共用同一份签名清单和文件表校验。
#include "portable_proof.h"

#include <windows.h>
#include <bcrypt.h>
#include <wincrypt.h>

#include <algorithm>
#include <array>
#include <charconv>
#include <climits>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <string_view>
#include <utility>

#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "crypt32.lib")

namespace portable {
namespace {
using std::string;
using std::string_view;
using std::wstring;
using std::wstring_view;
using Digest = std::array<BYTE, 32>;
using Version = std::array<unsigned int, 3>;

constexpr size_t kSignatureSize = 512;
constexpr size_t kMaxManifest = 16 * 1024;
constexpr size_t kMaxTable = 2 * 1024 * 1024;
constexpr size_t kMaxEntries = 4095;  // ZIP 比表多一项，见 ParseTable。
constexpr auto kMaxPackage = 512ULL * 1024 * 1024;
constexpr string_view kTableName = "_internal\\payload_hashes.txt";

Digest Sha256(const string& bytes) {
    Digest hash{};
    if (bytes.size() > ULONG_MAX ||
        BCryptHash(BCRYPT_SHA256_ALG_HANDLE, nullptr, 0,
                   reinterpret_cast<PUCHAR>(const_cast<char*>(bytes.data())), static_cast<ULONG>(bytes.size()),
                   hash.data(), static_cast<ULONG>(hash.size())) < 0) {
        throw std::runtime_error("SHA-256 计算失败");
    }
    return hash;
}

bool VerifySignature(const string& bytes, const string& signature) {
    // 编译时注入固定的 DER 公钥。磁盘上的清单、文件表和恢复记录不能指定密钥。
    CERT_PUBLIC_KEY_INFO* decoded = nullptr;
    DWORD decodedSize = 0;
    if (!CryptDecodeObjectEx(X509_ASN_ENCODING, X509_PUBLIC_KEY_INFO, CangooUpdatePublicKey,
                             static_cast<DWORD>(sizeof(CangooUpdatePublicKey)), CRYPT_DECODE_ALLOC_FLAG,
                             nullptr, &decoded, &decodedSize)) return false;
    const std::unique_ptr<CERT_PUBLIC_KEY_INFO, decltype(&LocalFree)> info(decoded, LocalFree);
    BCRYPT_KEY_HANDLE rawKey = nullptr;
    if (!info || !info->Algorithm.pszObjId || std::strcmp(info->Algorithm.pszObjId, szOID_RSA_RSA) ||
        !CryptImportPublicKeyInfoEx2(X509_ASN_ENCODING, info.get(), 0, nullptr, &rawKey)) return false;
    const std::unique_ptr<void, decltype(&BCryptDestroyKey)> key(rawKey, BCryptDestroyKey);

    // 与客户端一致，只接收 4096 位、公开指数 65537 的 RSA 验签身份。
    std::array<BYTE, sizeof(BCRYPT_RSAKEY_BLOB) + 3 + kSignatureSize> publicBlob{};
    ULONG written = 0;
    if (BCryptExportKey(key.get(), nullptr, BCRYPT_RSAPUBLIC_BLOB, publicBlob.data(),
                        static_cast<ULONG>(publicBlob.size()), &written, 0) < 0 || written != publicBlob.size()) return false;
    BCRYPT_RSAKEY_BLOB header{};
    std::memcpy(&header, publicBlob.data(), sizeof(header));
    if (header.Magic != BCRYPT_RSAPUBLIC_MAGIC || header.BitLength != 4096 ||
        header.cbPublicExp != 3 || header.cbModulus != kSignatureSize ||
        std::memcmp(publicBlob.data() + sizeof(header), "\x01\x00\x01", 3)) return false;

    Digest hash = Sha256(bytes);
    BCRYPT_PKCS1_PADDING_INFO padding{BCRYPT_SHA256_ALGORITHM};
    return BCryptVerifySignature(key.get(), &padding, hash.data(), static_cast<ULONG>(hash.size()),
                                 reinterpret_cast<PUCHAR>(const_cast<char*>(signature.data())),
                                 static_cast<ULONG>(signature.size()), BCRYPT_PAD_PKCS1) >= 0;
}

bool ParseVersion(wstring_view text, Version& parts) {
    if (text.size() < 5 || text.size() > 17) return false;
    for (size_t i = 0; i < parts.size(); ++i) {
        const size_t end = text.find(L'.');
        if ((end == wstring_view::npos) != (i + 1 == parts.size())) return false;
        const auto field = text.substr(0, end);
        if (field.empty() || field.size() > 5 || (field.size() > 1 && field.front() == L'0')) return false;
        unsigned int number = 0;
        for (wchar_t c : field) {
            if (c < L'0' || c > L'9') return false;
            number = number * 10 + static_cast<unsigned int>(c - L'0');
        }
        if (number > 65535) return false;
        parts[i] = number;
        if (end != wstring_view::npos) text.remove_prefix(end + 1);
    }
    return true;
}

bool Take(string_view& input, string_view prefix) {
    if (input.substr(0, prefix.size()) != prefix) return false;
    input.remove_prefix(prefix.size());
    return true;
}

bool IsDigest(string_view value) {
    return value.size() == 64 && value.find_first_not_of("0123456789abcdef") == string_view::npos;
}

bool TakeDigest(string_view& input, wstring& result) {
    const auto value = input.substr(0, 64);
    if (!IsDigest(value)) return false;
    result.assign(value.begin(), value.end());
    input.remove_prefix(value.size());
    return true;
}

bool ParseManifest(string_view input, const string& appId, Release& release) {
    // v1 仅有这一种编码。逐段消费固定格式，禁止多余字段、转义别名和宽松数字。
    if (!Take(input, "{\"appId\":\"") || !Take(input, appId) ||
        !Take(input, "\",\"arch\":\"x64\",\"channel\":\"stable\",\"kind\":\"portable\","
                     "\"minSystem\":17763,\"name\":\"cangoo-")) return false;
    const auto version = input.substr(0, input.find('-'));
    if (version.size() > 17) return false;
    release.version.assign(version.begin(), version.end());
    Version parts{};
    if (!ParseVersion(release.version, parts) || !Take(input, version) ||
        !Take(input, "-windows-x64-portable.zip\",\"payloadSha256\":\"") ||
        !TakeDigest(input, release.payloadHash) ||
        !Take(input, "\",\"platform\":\"windows\",\"product\":\"cangoo\",\"schema\":1,\"sha256\":\"") ||
        !TakeDigest(input, release.packageHash) || !Take(input, "\",\"size\":") ||
        input.empty() || input.front() == '0') return false;
    const auto number = std::from_chars(input.data(), input.data() + input.size(), release.size);
    if (number.ec != std::errc{} || !release.size || release.size > kMaxPackage) return false;
    input.remove_prefix(static_cast<size_t>(number.ptr - input.data()));
    return Take(input, ",\"version\":\"") && Take(input, version) && input == "\"}\n";
}

bool Reserved(string_view component) {
    if (component == "data" || component == "settings.json" || component == "security.st" ||
        component == "portable.mode" || component.substr(0, 8) == ".cangoo-") return true;
    const auto stem = component.substr(0, component.find('.'));
    if (stem == "con" || stem == "prn" || stem == "aux" || stem == "nul") return true;
    const auto prefix = stem.substr(0, 3);
    return stem.size() == 4 && (prefix == "com" || prefix == "lpt") && stem[3] >= '1' && stem[3] <= '9';
}

// 将分隔符排在所有文件名字符之前，同一目录的子项必定相邻。不为每层目录重复保存长前缀。
using PathIndex = std::map<string, string_view>;
constexpr char kSeparator = '\1';

bool AddPath(PathIndex& index, string_view path) {
    if (path.empty() || path.size() >= 1024 || path.find("..") != string_view::npos ||
        std::count(path.begin(), path.end(), '\\') >= 32) return false;
    string folded;
    folded.reserve(path.size());
    size_t start = 0;
    for (size_t i = 0; i <= path.size(); ++i) {
        if (i == path.size() || path[i] == '\\') {
            if (i == start || i - start > 255 || path[i - 1] == '.' ||
                Reserved(string_view(folded).substr(start))) return false;
            if (i < path.size()) folded.push_back(kSeparator);
            start = i + 1;
            continue;
        }
        const char c = path[i];
        if (c >= 'A' && c <= 'Z') folded.push_back(static_cast<char>(c - 'A' + 'a'));
        else if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ||
                 c == '.' || c == '_' || c == '-') folded.push_back(c);
        else return false;
    }
    return index.emplace(std::move(folded), path).second;
}

bool ConsistentNames(const PathIndex& paths) {
    string_view previous, spelling;
    size_t directories = 0;
    for (const auto& item : paths) {
        const string_view current = item.first;
        const auto common = std::mismatch(previous.begin(), previous.end(), current.begin(), current.end());
        // 键已按目录分组，只累计前一项没有出现过的目录。
        directories += static_cast<size_t>(std::count(common.second, current.end(), kSeparator));
        if (directories > 4096) return false;
        const size_t count = static_cast<size_t>(common.second - current.begin());
        if (count == previous.size() && count < current.size() && current[count] == kSeparator) return false;
        if (count) {
            const size_t pos = current.rfind(kSeparator, count - 1);
            if (pos != string_view::npos && spelling.substr(0, pos) != item.second.substr(0, pos)) return false;
        }
        previous = current;
        spelling = item.second;
    }
    return true;
}

bool ParseTable(string_view table, const string& appId, Release& release) {
    if (!Take(table, "\xef\xbb\xbf" "CANGOO-HASHES-1 ") || !Take(table, appId) || !Take(table, "\n")) return false;
    PathIndex paths;
    if (!AddPath(paths, kTableName)) return false;
    release.files.emplace(wstring(kTableName.begin(), kTableName.end()), release.payloadHash);
    size_t count = 0;
    bool installerList = false;
    string previous;
    while (!table.empty()) {
        const size_t end = table.find('\n');
        if (++count > kMaxEntries || end == string_view::npos || end <= 65 || end >= 65 + 1024 ||
            table[64] != '|' || !IsDigest(table.substr(0, 64))) return false;
        const auto name = table.substr(65, end - 65);
        if (!AddPath(paths, name)) return false;
        string ordered(name);
        std::replace(ordered.begin(), ordered.end(), '\\', '/');
        if (ordered <= previous) return false;
        previous = std::move(ordered);
        // 安装清单只出现在表中。便携 ZIP 另有文件表自身和 portable.mode，标记永不由助手替换。
        if (name == "install_files.txt") installerList = true;
        else {
            if (name != "Cangoo.exe" && name != "cangoo_strength_worker.exe" &&
                name.substr(0, 10) != "_internal\\") return false;
            release.files.emplace(wstring(name.begin(), name.end()), wstring(table.begin(), table.begin() + 64));
        }
        table.remove_prefix(end + 1);
    }
    return installerList && release.files.count(L"Cangoo.exe") && release.files.count(L"cangoo_strength_worker.exe") &&
           release.files.count(L"_internal\\cangoo_portable.exe") &&
           release.files.count(L"_internal\\cangoo_update.exe") && ConsistentNames(paths);
}

}  // namespace

wstring HashBytes(const string& bytes) {
    constexpr wchar_t digits[] = L"0123456789abcdef";
    wstring text;
    text.reserve(64);
    for (const BYTE value : Sha256(bytes)) {
        text.push_back(digits[value >> 4]);
        text.push_back(digits[value & 15]);
    }
    return text;
}

int CompareVersions(const wstring& left, const wstring& right) {
    Version a{}, b{};
    if (!ParseVersion(left, a) || !ParseVersion(right, b)) throw std::invalid_argument("版本无效");
    return a < b ? -1 : a > b ? 1 : 0;
}

bool VerifyRelease(const string& manifestBytes, const string& signatureBytes,
                   const string& tableBytes, Release& out) noexcept {
    out = {};
    if (manifestBytes.empty() || manifestBytes.size() > kMaxManifest || signatureBytes.size() != kSignatureSize ||
        tableBytes.empty() || tableBytes.size() > kMaxTable) return false;
    try {
        if (!VerifySignature(manifestBytes, signatureBytes)) return false;
        const wstring_view id = CANGOO_UPDATE_APP_ID;
        string appId;
        for (wchar_t c : id) {
            if (c > 127) return false;
            appId.push_back(static_cast<char>(c));
        }
        Release release;
        if (!ParseManifest(manifestBytes, appId, release) || HashBytes(tableBytes) != release.payloadHash ||
            !ParseTable(tableBytes, appId, release)) return false;
        out = std::move(release);
        return true;
    } catch (...) {
        return false;
    }
}

}  // namespace portable
