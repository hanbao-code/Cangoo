// SPDX-License-Identifier: MIT
// 对独占的新文件先置随关闭删除标志，写满、同步且回读成功后才保留。
#include "portable_io.h"
#include "portable_proof.h"
#include <aclapi.h>
#include <bcrypt.h>
#include <sddl.h>
#include <wincrypt.h>
#include <algorithm>
#include <array>
#include <stdexcept>

namespace portable {
void Require(bool ok) {
    if (!ok) throw std::runtime_error("portable update");
}

namespace {
using Bytes = std::string;
constexpr Id MaxFile = 512ULL * 1024 * 1024;
using Local = std::unique_ptr<void, decltype(&LocalFree)>;

BY_HANDLE_FILE_INFORMATION Info(HANDLE h) {
    BY_HANDLE_FILE_INFORMATION info{};
    Require(GetFileType(h) == FILE_TYPE_DISK && GetFileInformationByHandle(h, &info) &&
            !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) && info.dwVolumeSerialNumber &&
            (info.nFileIndexHigh || info.nFileIndexLow));
    return info;
}

void Seek(HANDLE h) { Require(SetFilePointerEx(h, {}, nullptr, FILE_BEGIN) != FALSE); }

void KeepPending(HANDLE file) {
    FILE_DISPOSITION_INFO_EX state{FILE_DISPOSITION_FLAG_ON_CLOSE};
    Require(SetFileInformationByHandle(file, FileDispositionInfoEx, &state, sizeof(state)) != FALSE);
}

std::vector<BYTE> CurrentUser() {
    HANDLE raw{};
    Require(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw) != FALSE);
    Handle token(raw);
    std::vector<BYTE> user(256);
    DWORD needed{};
    Require(GetTokenInformation(raw, TokenUser, user.data(), static_cast<DWORD>(user.size()), &needed) != FALSE);
    return user;
}

void PrivateDirectory(const Path& path) {
    const auto user = CurrentUser();
    LPWSTR sid{};
    Require(ConvertSidToStringSidW(reinterpret_cast<const TOKEN_USER*>(user.data())->User.Sid, &sid) != FALSE);
    Local freeSid(sid, LocalFree);
    const Path sddl = Path(L"O:") + sid + L"D:P(A;OICI;FA;;;" + sid + L")";
    PSECURITY_DESCRIPTOR raw{};
    Require(ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.c_str(), SDDL_REVISION_1, &raw, nullptr) != FALSE);
    Local descriptor(raw, LocalFree);
    SECURITY_ATTRIBUTES attributes{sizeof(SECURITY_ATTRIBUTES), raw, FALSE};
    Require(CreateDirectoryW(path.c_str(), &attributes) != FALSE);
}

void CheckPrivate(HANDLE handle) {
    PSID owner{};
    PACL acl{};
    PSECURITY_DESCRIPTOR raw{};
    Require(GetSecurityInfo(handle, SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
                            &owner, nullptr, &acl, nullptr, &raw) == ERROR_SUCCESS);
    Local descriptor(raw, LocalFree);
    const auto user = CurrentUser();
    auto sid = reinterpret_cast<const TOKEN_USER*>(user.data())->User.Sid;
    SECURITY_DESCRIPTOR_CONTROL flags{};
    DWORD revision{};
    void* entry{};
    Require(owner && EqualSid(owner, sid) && acl && acl->AceCount == 1 &&
            GetSecurityDescriptorControl(raw, &flags, &revision) &&
            (flags & SE_DACL_PRESENT) && (flags & SE_DACL_PROTECTED) && GetAce(acl, 0, &entry));
    const auto ace = static_cast<ACCESS_ALLOWED_ACE*>(entry);
    Require(ace->Header.AceType == ACCESS_ALLOWED_ACE_TYPE &&
            ace->Header.AceFlags == (OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE) &&
            ace->Mask == FILE_ALL_ACCESS &&
            ace->Header.AceSize == offsetof(ACCESS_ALLOWED_ACE, SidStart) + GetLengthSid(sid) &&
            EqualSid(&ace->SidStart, sid));
}

Handle NewFile(const Path& path) {
    Handle file(CreateFileW(path.c_str(), GENERIC_READ | GENERIC_WRITE | DELETE, 0, nullptr, CREATE_NEW,
                            FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_DELETE_ON_CLOSE, nullptr));
    Require(file.get() != INVALID_HANDLE_VALUE);
    const auto info = Info(file.get());
    Require(!(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) && info.nNumberOfLinks <= 1);
    return file;
}

void Write(HANDLE file, const void* data, DWORD size) {
    DWORD written = 0;
    Require(WriteFile(file, data, size, &written, nullptr) && written == size);
}

Bytes Digest(const Bytes& input) {
    const auto hex = HashBytes(input);
    const auto digit = [](wchar_t x) { return x >= L'a' ? x - L'a' + 10 : x - L'0'; };
    Bytes result;
    for (size_t i = 0; i < hex.size(); i += 2)
        result.push_back(static_cast<char>(digit(hex[i]) * 16 + digit(hex[i + 1])));
    return result;
}

Bytes Protected(const Bytes& data, const Bytes& purpose, bool protect) {
    Require(!data.empty() && data.size() <= 1024 * 1024 && purpose.size() <= 128);
    DATA_BLOB source{static_cast<DWORD>(data.size()), reinterpret_cast<BYTE*>(const_cast<char*>(data.data()))};
    DATA_BLOB entropy{static_cast<DWORD>(purpose.size()), reinterpret_cast<BYTE*>(const_cast<char*>(purpose.data()))};
    DATA_BLOB result{};
    const BOOL ok = protect ?
        CryptProtectData(&source, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &result) :
        CryptUnprotectData(&source, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &result);
    Local clean(result.pbData, LocalFree);
    Require(ok && result.pbData && result.cbData && result.cbData <= 1024 * 1024);
    return Bytes(reinterpret_cast<const char*>(result.pbData), result.cbData);
}
}  // namespace

bool Exists(const Path& path) {
    const auto value = GetFileAttributesW(path.c_str());
    if (value != INVALID_FILE_ATTRIBUTES) return true;
    const auto error = GetLastError();
    Require(error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND);
    return false;
}

Id Number(HANDLE h) {
    const auto info = Info(h);
    return (Id(info.nFileIndexHigh) << 32) | info.nFileIndexLow;
}

Id Length(HANDLE h) {
    LARGE_INTEGER size{};
    Require(GetFileSizeEx(h, &size) && size.QuadPart >= 0 && static_cast<Id>(size.QuadPart) <= MaxFile);
    return static_cast<Id>(size.QuadPart);
}

Handle Open(const Path& path, bool movable, bool exclusive) {
    Handle h(CreateFileW(path.c_str(), GENERIC_READ | (movable ? DELETE : 0),
                         exclusive ? 0 : FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
    Require(h.get() != INVALID_HANDLE_VALUE);
    const auto info = Info(h.get());
    Require(!(info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) && info.nNumberOfLinks == 1);
    return h;
}

Id Directories::Pin(const Path& directory, bool make, bool privateFolder) {
    auto existing = held_.find(directory);
    if (existing != held_.end()) return Number(existing->second.get());
    Require(directory.size() >= 3 && directory.substr(1, 2) == L":\\" && directory.size() < 32760 &&
            directory.find_first_of(L"/\r\n|<>\"") == Path::npos &&
            directory.find(L':', 2) == Path::npos);
    if (directory.size() > 3) {
        const auto slash = directory.rfind(L'\\');
        const auto leaf = directory.substr(slash + 1);
        Require(!leaf.empty() && leaf.back() != L'.' && leaf.back() != L' ');
        Pin(directory.substr(0, std::max<size_t>(3, slash)));
        if (make && !Exists(directory)) {
            if (privateFolder) PrivateDirectory(directory);
            else Require(CreateDirectoryW(directory.c_str(), nullptr) != FALSE);
        }
    }
    Handle h(CreateFileW(directory.c_str(), FILE_READ_ATTRIBUTES | FILE_LIST_DIRECTORY |
                         (privateFolder ? READ_CONTROL : 0), FILE_SHARE_READ | FILE_SHARE_WRITE,
                         nullptr, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
    Require(h.get() != INVALID_HANDLE_VALUE && (Info(h.get()).dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY));
    if (privateFolder) CheckPrivate(h.get());
    const auto id = Number(h.get());
    held_.emplace(directory, std::move(h));
    return id;
}

void Directories::Parent(const Path& root, const Path& name, bool make, bool privateFolder) {
    for (size_t i = name.find(L'\\'); i != Path::npos; i = name.find(L'\\', i + 1))
        Pin(root + L"\\" + name.substr(0, i), make, privateFolder);
}

Bytes Read(HANDLE file, size_t limit) {
    const auto size = Length(file);
    Require(size && size <= limit);
    Seek(file);
    Bytes data(static_cast<size_t>(size), '\0');
    DWORD got{};
    Require(ReadFile(file, data.data(), static_cast<DWORD>(size), &got, nullptr) && got == size);
    return data;
}

Bytes Read(const Path& path, size_t limit) { return Read(Open(path).get(), limit); }

Path HashFile(HANDLE file) {
    Seek(file);
    BCRYPT_HASH_HANDLE raw{};
    Require(BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE, &raw, nullptr, 0, nullptr, 0, 0) >= 0);
    std::unique_ptr<void, decltype(&BCryptDestroyHash)> hash(raw, BCryptDestroyHash);
    std::vector<BYTE> buffer(256 * 1024);
    for (Id left = Length(file); left;) {
        DWORD got{};
        Require(ReadFile(file, buffer.data(), static_cast<DWORD>(std::min<Id>(left, buffer.size())),
                         &got, nullptr) && got && BCryptHashData(raw, buffer.data(), got, 0) >= 0);
        left -= got;
    }
    std::array<BYTE, 32> result{};
    Require(BCryptFinishHash(raw, result.data(), static_cast<ULONG>(result.size()), 0) >= 0);
    constexpr auto digits = L"0123456789abcdef";
    Path value;
    for (auto byte : result) {
        value += digits[byte >> 4];
        value += digits[byte & 15];
    }
    return value;
}

Bytes Seal(const Bytes& input, const Bytes& purpose) {
    const auto data = Protected(Digest(input) + input, purpose, true);
    return Digest(data) + data;
}

Bytes Unseal(const Bytes& input, const Bytes& purpose) {
    Require(input.size() > 32 && Digest(input.substr(32)) == input.substr(0, 32));
    const auto data = Protected(input.substr(32), purpose, false);
    Require(data.size() > 32 && Digest(data.substr(32)) == data.substr(0, 32));
    return data.substr(32);
}

Handle Claim(const Path& path) { return NewFile(path); }

void Publish(const Path& path, const Bytes& contents) {
    auto h = NewFile(path);
    Require(!contents.empty() && contents.size() <= 1024 * 1024);
    Write(h.get(), contents.data(), static_cast<DWORD>(contents.size()));
    Require(FlushFileBuffers(h.get()) && Read(h.get(), contents.size()) == contents);
    KeepPending(h.get());
}

void Space(const Path& directory, Id bytes) {
    ULARGE_INTEGER free{};
    Require(GetDiskFreeSpaceExW(directory.c_str(), &free, nullptr, nullptr) &&
            free.QuadPart >= bytes + 64ULL * 1024 * 1024);
}

Handle Backup(HANDLE original, const Path& destination, const Path& expected) {
    auto file = NewFile(destination);
    Seek(original);
    std::vector<BYTE> bytes(256 * 1024);
    for (Id left = Length(original); left;) {
        DWORD count{};
        Require(ReadFile(original, bytes.data(), static_cast<DWORD>(std::min<Id>(left, bytes.size())),
                         &count, nullptr) && count);
        Write(file.get(), bytes.data(), count);
        left -= count;
    }
    Require(FlushFileBuffers(file.get()) && HashFile(file.get()) == expected);
    return file;
}

void KeepBackup(HANDLE file) { KeepPending(file); }

void Move(HANDLE file, const Path& dest) {
    Require(dest.size() < 32760 && !Exists(dest) && Info(file).nNumberOfLinks == 1);
    const auto size = static_cast<DWORD>(dest.size() * sizeof(wchar_t));
    std::vector<BYTE> data(sizeof(FILE_RENAME_INFO) + size, 0);
    auto rename = reinterpret_cast<FILE_RENAME_INFO*>(data.data());
    rename->FileNameLength = size;
    memcpy(rename->FileName, dest.data(), size);
    Require(SetFileInformationByHandle(file, FileRenameInfo, rename, static_cast<DWORD>(data.size())) != FALSE);
}

}  // namespace portable
