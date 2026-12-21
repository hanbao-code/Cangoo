// SPDX-License-Identifier: MIT
// 便携更新和离线恢复共用同一个文件事务。文件名只取自已验签清单，不接收命令行路径。
#include "portable_transaction.h"
#include "portable_proof.h"
#include "portable_volume.h"
#include <algorithm>
#include <charconv>
#include <set>
#include <sstream>
#include <stdexcept>

namespace portable {
#ifdef CANGOO_PORTABLE_TRANSACTION_TEST
void Checkpoint(const char* point);
#else
static void Checkpoint(const char*) noexcept {}
#endif
namespace {
using std::string;
using Table = std::map<Path, Path>;
using Files = std::map<Path, Handle>;
using Numbers = std::map<Path, Id>;
constexpr auto Main = L"Cangoo.exe";
constexpr auto Worker = L"cangoo_strength_worker.exe";
constexpr auto Tool = L"_internal\\cangoo_portable.exe";
constexpr auto Helper = L"Cangoo-Recovery.exe";
constexpr auto Marker = L"portable.mode";
constexpr auto MarkerText = "Password Manager portable mode v1\n";
constexpr auto Purpose = "Cangoo Portable Switch v1";

Path Join(const Path& root, const Path& name) {
    Require(root.size() + name.size() < 32758);
    return root + L"\\" + name;
}

Id Decimal(const string& text) {
    Id result{};
    const auto end = text.data() + text.size();
    const auto parsed = std::from_chars(text.data(), end, result);
    Require(parsed.ec == std::errc{} && parsed.ptr == end && result && std::to_string(result) == text);
    return result;
}

std::vector<string> Lines(const string& text, size_t count) {
    Require(!text.empty() && text.back() == '\n');
    std::istringstream input(text);
    std::vector<string> items;
    for (string line; std::getline(input, line); ) {
        Require(items.size() < count && !line.empty() && line.size() <= 128);
        items.push_back(line);
    }
    Require(items.size() == count);
    return items;
}

Path Wide(const string& str) { return Path(str.begin(), str.end()); }

void CheckStop(Progress& progress) {
    if (progress.Cancelled()) throw Status::Cancelled;
}

bool Key(const Path& name) { return name == Main || name == Worker; }

Path Upper(Path name) {
    if (!name.empty()) CharUpperBuffW(name.data(), static_cast<DWORD>(name.size()));
    return name;
}

bool RuntimeFile(const Path& name, bool inside) {
    static const std::set<Path> code{L".EXE", L".DLL", L".PYD", L".PY", L".PYC", L".PYW", L".COM", L".OCX",
                                     L".SCR", L".CPL", L".BAT", L".CMD", L".PS1", L".VBS", L".MSI"};
    static const std::set<Path> resources{L".QML", L".JS", L".HTML", L".HTM", L".PAK", L".RCC", L".ZIP"};
    const auto pos = name.rfind(L'.');
    if (pos == Path::npos) return false;
    const auto ext = Upper(name.substr(pos));
    return code.count(ext) || (inside && resources.count(ext));
}

// 只枚举程序根的一层和运行库。用户资料目录不遍历，也不会出现在文件操作列表里。
void InspectNames(const Path& directory, const Path& prefix, const Table& known,
                  Directories& dirs, size_t& visited, size_t depth) {
    Require(depth <= 32);
    WIN32_FIND_DATAW entry{};
    HANDLE result = FindFirstFileW(Join(directory, L"*").c_str(), &entry);
    Require(result != INVALID_HANDLE_VALUE);
    std::unique_ptr<void, decltype(&FindClose)> close(result, FindClose);
    do {
        Path leaf = entry.cFileName;
        if (leaf == L"." || leaf == L"..") continue;
        Require(++visited <= 16384);
        const auto name = prefix + leaf;
        const auto attr = entry.dwFileAttributes;
        if (known.count(name)) {
            Require(!(attr & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY)));
        } else if (!(attr & FILE_ATTRIBUTE_DIRECTORY)) {
            Require(!RuntimeFile(leaf, depth != 0));
        } else if (depth || Upper(leaf) == L"_INTERNAL") {
            Require(!(attr & FILE_ATTRIBUTE_REPARSE_POINT) && (depth || leaf == L"_internal"));
            const auto child = Join(directory, leaf);
            dirs.Pin(child);
            InspectNames(child, name + L"\\", known, dirs, visited, depth + 1);
        }
    } while (FindNextFileW(result, &entry));
    Require(GetLastError() == ERROR_NO_MORE_FILES);
}

struct Journal {
    Numbers original;
    Numbers candidate;
    Numbers backup;
    static void Capture(const Files& files, Numbers& ids) {
        for (const auto& [name, file] : files) ids.emplace(name, Number(file.get()));
    }
    string Encode(const string& operation) const {
        auto text = "CANGOO-SWITCH-1\n" + operation + "\n";
        for (const auto ids : {&original, &candidate, &backup})
            for (const auto& item : *ids) text += std::to_string(item.second) + "\n";
        return Seal(text, Purpose);
    }
    void Load(const Path& file, const string& operation, const Table& old, const Table& next) {
        const auto lines = Lines(Unseal(Read(file, 1024 * 1024), Purpose), 2 + 2 * old.size() + next.size());
        Require(lines[0] == "CANGOO-SWITCH-1" && lines[1] == operation);
        size_t index = 2;
        std::set<Id> seen;
        auto read = [&](const Table& table, Numbers& ids) {
            for (const auto& row : table) {
                const auto id = Decimal(lines[index++]);
                Require(seen.insert(id).second);
                ids.emplace(row.first, id);
            }
        };
        read(old, original);
        read(next, candidate);
        read(old, backup);
    }
};

struct Work {
    const Path root, folder, staging, backup, retired, rejected, journal;
    Directories dirs;
    Handle marker, lease;
    string operation;
    Release current, target;
    Id volume{}, rootId{};
    Progress& progress;

    Work(const Path& path, Progress& ui)
        : root(path), folder(Join(root, L".cangoo-portable-update")), staging(Join(folder, L"new")),
          backup(Join(folder, L"backup")), retired(Join(folder, L"retired")),
          rejected(Join(folder, L"rejected")), journal(Join(folder, L"switch")), progress(ui) {}

    void Location() const {
        Id serial{}, index{};
        Require(LocalDirectory(root, serial, index) && volume == serial && rootId == index);
        for (auto name : {L"unins000.exe", L"install_files.txt", L".cangoo-recovery"})
            Require(!Exists(Join(root, name)));
    }

    void Load(const Path& ticket) {
        rootId = dirs.Pin(root);
        Id index{};
        Require(LocalDirectory(root, volume, index) && index == rootId);
        const Id workspace = dirs.Pin(folder, false, true);
        try {
            lease = Claim(Join(folder, L"active"));
            marker = Open(Join(root, Marker), false, true);
        } catch (...) { throw Status::Busy; }
        Require(Read(marker.get(), 128) == MarkerText);
        const auto data = Unseal(Read(Join(folder, L"job.bin"), 8192), "Cangoo Portable Update v1");
        const auto lines = Lines(data, 13);
        operation = lines[1];
        Require(lines[0] == "CANGOO-PORTABLE-1" && operation.size() == 32 &&
                operation.find_first_not_of("0123456789abcdef") == string::npos &&
                (ticket.empty() || ticket == Wide(operation)) && Decimal(lines[2]) == volume &&
                Decimal(lines[3]) == rootId && Decimal(lines[4]) == Number(marker.get()) &&
                Decimal(lines[5]) == workspace);
        size_t at = 6;
        auto control = [&](const Path& name, size_t limit) {
            const auto bytes = Read(Join(folder, name), limit);
            Require(HashBytes(bytes) == Wide(lines[at++]));
            return bytes;
        };
        auto readRelease = [&](const Path& prefix, Release& release) {
            const auto manifest = control(prefix + L".json", 16384);
            const auto signature = control(prefix + L".sig", 512);
            const auto table = control(prefix + L".table", 2 * 1024 * 1024);
            Require(VerifyRelease(manifest, signature, table, release));
        };
        readRelease(L"old", current);
        readRelease(L"next", target);
        const auto helper = control(Helper, 4 * 1024 * 1024);
        Require(HashBytes(helper) == current.files.at(Tool) && CompareVersions(current.version, target.version) < 0);
        Location();
    }

    void Inventory(const Table& catalog) {
        size_t visited = 0;
        InspectNames(root, L"", catalog, dirs, visited, 0);
    }

    Id Verify(const Path& directory, const Table& table, Files& files, bool movable, bool owned,
              size_t& done, size_t total) {
        Id size = 0;
        for (const auto& [name, digest] : table) {
            CheckStop(progress);
            dirs.Parent(directory, name, false, owned);
            auto file = Open(Join(directory, name), movable, movable);
            size += Length(file.get());
            Require(size <= 1024ULL * 1024 * 1024 && HashFile(file.get()) == digest);
            files.emplace(name, std::move(file));
            progress.Report(Phase::Prepare, ++done, total);
        }
        return size;
    }

    void Preflight(const Table& old, const Table& next) {
        Inventory(old);
        std::map<Path, Path> names;
        for (const auto& item : old) names.emplace(Upper(item.first), item.first);
        for (const auto& item : next) {
            const auto& name = item.first;
            const auto it = names.find(Upper(name));
            if (it == names.end()) Require(!Exists(Join(root, name)));
            else Require(it->second == name);
        }
        Require(!Exists(journal) && !Exists(backup) && !Exists(retired) && !Exists(rejected));
    }

    Files BackupAll(const Files& live, Id remaining) {
        Files safety;
        dirs.Pin(backup, true, true);
        progress.Report(Phase::Backup, 0, live.size());
        for (const auto& [name, file] : live) {
            CheckStop(progress);
            try { Space(folder, remaining); }
            catch (...) { throw Status::Space; }
            dirs.Parent(backup, name, true, true);
            safety.emplace(name, Backup(file.get(), Join(backup, name), current.files.at(name)));
            remaining -= Length(file.get());
            progress.Report(Phase::Backup, safety.size(), live.size());
            Checkpoint("backup");
        }
        return safety;
    }

    void CheckContents(const Table& table, const Files& files, bool restoring) {
        size_t done = 0;
        for (const auto& [name, digest] : table) {
            if (!restoring) CheckStop(progress);
            const auto handle = files.at(name).get();
            Require(HashFile(handle) == digest);
            progress.Report(restoring ? Phase::Recover : Phase::Verify, ++done, table.size());
        }
    }

    Outcome Install() {
        const auto& old = current.files;
        const auto& next = target.files;
        Preflight(old, next);
        dirs.Pin(staging, false, true);
        Require(Read(Join(staging, Marker), 128) == MarkerText);
        // 先核对签名表中的执行文件，再交给系统附件服务。服务可拒绝、修改或移除文件，
        // 所以处理后还要核对文件号、全部内容并固定到正式切换结束。
        Numbers checked;
        for (auto executable : {Main, Worker, Tool}) {
            CheckStop(progress);
            const Path path = Join(staging, executable);
            dirs.Parent(staging, executable, false, true);
            auto file = Open(path);
            Require(HashFile(file.get()) == next.at(executable));
            checked.emplace(executable, Number(file.get()));
            file.reset();
            if (!CheckSource(path, target.version)) throw Status::Policy;
        }
        Files live, prepared;
        size_t done = 0;
        const auto total = old.size() + next.size();
        const auto size = Verify(root, old, live, true, false, done, total);
        Verify(staging, next, prepared, true, true, done, total);
        for (const auto& [name, id] : checked) Require(Number(prepared.at(name).get()) == id);
        const auto staged = Lines(Unseal(Read(Join(folder, L"staged"), 1024 * 1024),
                                         "Cangoo Portable Staged v1"), next.size() + 3);
        Require(staged[0] == "CANGOO-STAGED-1" && staged[1] == operation);
        Numbers stagedIds;
        Journal::Capture(prepared, stagedIds);
        stagedIds[Marker] = Number(Open(Join(staging, Marker)).get());
        size_t sequence = 2;
        for (const auto& item : stagedIds) Require(item.second == Decimal(staged[sequence++]));
        Files safety = BackupAll(live, size);
        Checkpoint("backed_up");
        CheckStop(progress);
        Location();
        dirs.Pin(retired, true, true);
        for (const auto& row : live) dirs.Parent(retired, row.first, true, true);

        Journal proof;
        Journal::Capture(live, proof.original);
        Journal::Capture(prepared, proof.candidate);
        Journal::Capture(safety, proof.backup);
        Publish(journal, proof.Encode(operation));
        Checkpoint("switch");
        for (const auto& row : safety) KeepBackup(row.second.get());
        CheckStop(progress);

        size_t moved = 0;
        auto moveOne = [&](const Files& source, const Path& destination, const Path& name) {
            CheckStop(progress);
            Move(source.at(name).get(), Join(destination, name));
            progress.Report(Phase::Replace, ++moved, total);
        };
        // 两个入口最先退出，旧件按原句柄移开，同一时刻目录里不会有可启动的混合版本。
        moveOne(live, retired, Main);
        Checkpoint("main_retired");
        moveOne(live, retired, Worker);
        for (const auto& row : old) {
            if (Key(row.first)) continue;
            moveOne(live, retired, row.first);
            Checkpoint("retire");
        }
        for (const auto& row : next) {
            if (Key(row.first)) continue;
            dirs.Parent(root, row.first, true, false);
            moveOne(prepared, root, row.first);
            Checkpoint("replace");
        }
        CheckContents(next, prepared, false);
        Location();
        Inventory(next);
        Checkpoint("verified");
        moveOne(prepared, root, Worker);
        Checkpoint("worker");
        if (!progress.Commit()) throw Status::Cancelled;
        // 主程序最后一次不覆盖改名是提交点，重开失败也不能把已提交的新库或程序回退。
        Move(prepared.at(Main).get(), Join(root, Main));
        Checkpoint("committed");
        return {Status::Updated, next.at(Main), proof.candidate.at(Main)};
    }

    Outcome Intact(const Journal* proof) {
        const auto main = Join(root, Main);
        const auto id = Number(Open(main).get());
        const bool updated = proof && id == proof->candidate.at(Main);
        const auto& catalog = updated ? target.files : current.files;
        const auto& other = updated ? current.files : target.files;
        Inventory(catalog);
        for (const auto& item : other)
            if (!catalog.count(item.first)) Require(!Exists(Join(root, item.first)));
        Files active;
        size_t done = 0;
        Verify(root, catalog, active, false, false, done, catalog.size());
        for (const auto& [name, file] : active) {
            if (!proof) break;
            const auto actual = Number(file.get());
            if (updated) Require(proof->candidate.at(name) == actual);
            else Require(proof->original.at(name) == actual || proof->backup.at(name) == actual);
        }
        Require(Number(active.at(Main).get()) == id);
        return {updated ? Status::Updated : Status::Recovered, catalog.at(Main), id};
    }

    // 只允许回到本次已经核实的上一版。已启用的程序永不被离线入口重新替换。
    Outcome Recover() {
        progress.SetRecovering();
        Location();
        if (!Exists(journal)) return Intact(nullptr);
        const auto& old = current.files;
        const auto& next = target.files;
        Journal proof;
        proof.Load(journal, operation, old, next);
        if (Exists(Join(root, Main))) return Intact(&proof);
        dirs.Pin(backup, false, true);
        dirs.Pin(retired, false, true);
        Table both = old;
        both.insert(next.begin(), next.end());
        Inventory(both);

        Files existing, incoming, restore;
        for (const auto& [name, digest] : both) {
            const auto live = Join(root, name);
            if (!Exists(live)) continue;
            dirs.Parent(root, name, false, false);
            auto file = Open(live, true, true);
            const auto id = Number(file.get());
            if (old.count(name) && (id == proof.original.at(name) || id == proof.backup.at(name))) {
                Require(HashFile(file.get()) == digest);
                existing.emplace(name, std::move(file));
            } else {
                Require(next.count(name) && id == proof.candidate.at(name) &&
                        HashFile(file.get()) == next.at(name));
                incoming.emplace(name, std::move(file));
            }
        }
        for (const auto& [name, digest] : old) {
            if (existing.count(name)) continue;
            // 原文件移走前已有完整备份。优先还原原对象，只有该对象确实不存在时才用已核实的备份。
            const bool original = Exists(Join(retired, name));
            const auto& tree = original ? retired : backup;
            const auto& ids = original ? proof.original : proof.backup;
            dirs.Parent(tree, name, false, true);
            auto file = Open(Join(tree, name), true, true);
            Require(Number(file.get()) == ids.at(name) && HashFile(file.get()) == digest);
            restore.emplace(name, std::move(file));
        }
        // 在任何写入前，先证明旧版每一个文件都有可用来源。
        Require(existing.size() + restore.size() == old.size());
        Location();
        if (!incoming.empty()) {
            dirs.Pin(rejected, true, true);
            auto retire = [&](const Path& name) {
                dirs.Parent(rejected, name, true, true);
                Move(incoming.at(name).get(), Join(rejected, name));
                Checkpoint("undo_new");
            };
            if (incoming.count(Worker)) retire(Worker);
            for (const auto& row : incoming)
                if (!Key(row.first)) retire(row.first);
        }
        auto bringBack = [&](const Path& name) {
            if (existing.count(name)) return;
            dirs.Parent(root, name, true, false);
            Move(restore.at(name).get(), Join(root, name));
            Checkpoint("restore");
        };
        for (const auto& item : old)
            if (!Key(item.first)) bringBack(item.first);
        existing.merge(restore);
        CheckContents(old, existing, true);
        Inventory(old);
        Location();
        if (!Exists(Join(root, Worker))) Move(existing.at(Worker).get(), Join(root, Worker));
        Checkpoint("restore_worker");
        Move(existing.at(Main).get(), Join(root, Main));
        Checkpoint("restored");
        return {Status::Recovered, old.at(Main), Number(existing.at(Main).get())};
    }
};
}  // namespace

Outcome Transact(const Path& root, const Path& operation, Progress& progress) noexcept {
    try {
        Work work(root, progress);
        work.Load(operation);
        if (!operation.empty()) {
            // 磁盘上已有切换记录时，新的或迟到的交接都不能继续当时的升级。
            Require(!Exists(work.journal));
            try {
                return work.Install();
            } catch (Status reason) {
                if (!Exists(work.journal)) return reason;
            } catch (...) {
                if (!Exists(work.journal)) return Status::Invalid;
            }
        }
        try { return work.Recover(); }
        catch (...) { return Status::Incomplete; }
    } catch (Status reason) { return reason; }
    catch (...) { return Status::Invalid; }
}
}  // namespace portable
