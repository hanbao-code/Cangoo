// SPDX-License-Identifier: MIT
// 仅供便携事务使用。路径来自固定常量和已验签文件表。
#pragma once
#include <windows.h>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace portable {
using Path = std::wstring;
using Id = unsigned long long;

struct Close {
    void operator()(HANDLE h) const noexcept { if (h != INVALID_HANDLE_VALUE) CloseHandle(h); }
};
using Handle = std::unique_ptr<void, Close>;

void Require(bool ok);
bool Exists(const Path& path);
Id Number(HANDLE handle);
Id Length(HANDLE handle);
Path HashFile(HANDLE file);
std::string Read(HANDLE file, size_t limit);
std::string Read(const Path& file, size_t limit);
std::string Seal(const std::string& input, const std::string& purpose);
std::string Unseal(const std::string& input, const std::string& purpose);
void Publish(const Path& path, const std::string& contents);
void Move(HANDLE handle, const Path& destination);
Handle Open(const Path& path, bool movable = false, bool exclusive = false);
Handle Claim(const Path& path);
Handle Backup(HANDLE original, const Path& destination, const Path& expected);
void KeepBackup(HANDLE file);
void Space(const Path& directory, Id bytes);

// 逐级固定祖先与两代的子目录。活动目录仅按已确认的相对路径补缺。
class Directories {
public:
    Id Pin(const Path& directory, bool make = false, bool privateFolder = false);
    void Parent(const Path& root, const Path& name, bool make, bool privateFolder);
private:
    std::map<Path, Handle> held_;
};

}  // namespace portable
