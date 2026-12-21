// SPDX-License-Identifier: MIT
#pragma once

#include "portable_io.h"
#include "portable_progress.h"

namespace portable {
enum class Status { Updated, Recovered, Cancelled, Busy, Policy, Invalid, Incomplete, Space };
struct Outcome {
    Status status = Status::Invalid;
    Path launcherHash;
    Id launcher = 0;
    Outcome() = default;
    Outcome(Status state, const Path& hash = {}, Id id = 0) : status(state), launcherHash(hash), launcher(id) {}
};

// 非空授权号仅来自仍有效的父进程交接。直接运行恢复工具始终只能核实或还原。
Outcome Transact(const Path& root, const Path& operation, Progress& progress) noexcept;
bool CheckSource(const Path& executable, const Path& version);
}  // namespace portable
