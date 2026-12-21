// SPDX-License-Identifier: MIT
// 许可见本目录 LICENSE。
#pragma once

#include <string>

namespace portable {

// 仅提供当前检查结果，切换前仍需重新核实并持有目标目录句柄。
bool LocalDirectory(const std::wstring& path, unsigned long long& serial, unsigned long long& index) noexcept;

}
