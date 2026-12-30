"""从固定来源重建 QtBluetooth，并为冻结构建核实组件和源码材料。"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

from tools.build_windows_installer import WORKSPACE, sha256


ROOT = Path(__file__).resolve().parents[1]
PACKAGING = ROOT / "packaging/windows"
SUPPORT = Path("build_support/qt_bluetooth/6_9_3_async")
ARCHIVE = "qtconnectivity-everywhere-src-6.9.3.tar.xz"
SOURCE_FILES = (
    "tools/qt_bluetooth_build.py",
    "packaging/windows/qt_bluetooth_lock.json",
    "packaging/windows/qt_bluetooth_6_9_3.patch",
    "packaging/windows/qt_bluetooth_build.md",
)


def prepare_inputs(root: Path = ROOT) -> tuple[Path, list[tuple[str, str]]]:
    packaging = root / "packaging/windows"
    lock = json.loads((packaging / "qt_bluetooth_lock.json").read_text(encoding="utf-8"))
    workspace = root.parents[1] if root.name == "windows" and root.parent.name == "apps" else root
    support = workspace / SUPPORT
    dll = support / "Qt6Bluetooth.dll"
    archive = support / ARCHIVE
    patch = packaging / "qt_bluetooth_6_9_3.patch"
    for path, expected in ((dll, lock["dll_sha256"]), (archive, lock["source"]["sha256"]),
                           (patch, lock["patch_sha256"])):
        if not path.is_file() or sha256(path) != expected:
            raise ValueError(f"QtBluetooth 构建材料缺失或摘要不符：{path}；请按 qt_bluetooth_build.md 准备")
    destination = "third_party/qt_bluetooth"
    return dll, [(str(path), destination) for path in (
        archive, patch, packaging / "qt_bluetooth_lock.json", packaging / "qt_bluetooth_build.md",
    )]


def replace_binary(binaries: list, dll: Path) -> int:
    """只允许替换对应 PySide 运行库；开发环境中的原文件不改。"""
    lock = json.loads((PACKAGING / "qt_bluetooth_lock.json").read_text(encoding="utf-8"))
    count = 0
    for index, (destination, source, kind) in enumerate(binaries):
        if Path(destination).name.lower() != "qt6bluetooth.dll":
            continue
        if destination.replace("\\", "/") != "PySide6/Qt6Bluetooth.dll" or kind != "BINARY":
            raise ValueError("QtBluetooth 收集位置或类型异常")
        if sha256(Path(source)) != lock["original_dll_sha256"] or sha256(dll) != lock["dll_sha256"]:
            raise ValueError("QtBluetooth 原运行库或补丁 DLL 摘要不符")
        binaries[index] = (destination, str(dll), kind)
        count += 1
    return count


def rebuild(source: Path, sdk: Path, stage: Path) -> None:
    """只在新的仓外目录编译，校验通过后才创建本轮专用的构建材料目录。"""
    lock = json.loads((PACKAGING / "qt_bluetooth_lock.json").read_text(encoding="utf-8"))
    patch = PACKAGING / "qt_bluetooth_6_9_3.patch"
    for path, expected in ((source, lock["source"]["sha256"]), (sdk, lock["sdk"]["sha256"]),
                           (patch, lock["patch_sha256"])):
        if not path.is_file() or sha256(path) != expected:
            raise ValueError(f"QtBluetooth 源文件摘要不符：{path.name}")
    stage = stage.resolve()
    support = WORKSPACE / SUPPORT
    if not str(stage).isascii() or stage.is_relative_to(WORKSPACE) or stage.exists():
        raise ValueError("请使用新的仓外英文目录构建 QtBluetooth。")
    if support.exists() or support.resolve() != support:
        raise ValueError("QtBluetooth 目标目录已存在或被重定向，不能覆盖。")
    sdk_bin = Path(os.environ["WindowsSdkDir"]) / "bin" / lock["windows_sdk"] / "x64"
    cmake_root = Path(os.environ["VSINSTALLDIR"]) / "Common7/IDE/CommonExtensions/Microsoft/CMake"
    env = dict(os.environ, CL="/Brepro", LINK="/Brepro", VSLANG="1033")
    env["PATH"] = os.pathsep.join((str(cmake_root / "Ninja"), str(cmake_root / "CMake/bin"), env["PATH"]))
    cmake = cmake_root / "CMake/bin/cmake.exe"
    src, qt, build = stage / "src", stage / "sdk", stage / "build"
    stage.mkdir()
    qt.mkdir()

    def run(*command, cwd=stage):
        subprocess.run(command, cwd=cwd, env=env, check=True)

    # Windows Server 自带的 tar 可能不支持 LZMA。复用下方编译时使用的 CMake。
    run(cmake, "-E", "tar", "xf", sdk.resolve(), cwd=qt)
    run(cmake, "-E", "tar", "xf", source.resolve())
    extracted = stage / ARCHIVE.removesuffix(".tar.xz")
    if (not extracted.is_dir() or extracted.resolve(strict=True) != extracted
            or os.path.lexists(src) or src.resolve() != src):
        raise ValueError("QtConnectivity 解压目录不符合预期。")
    extracted.rename(src)
    run("git", "-C", src, "-c", "core.autocrlf=false", "apply", patch)
    if sha256(src / lock["patched_file"]) != lock["patched_file_sha256"]:
        raise ValueError("QtBluetooth 补丁后的源码与锁文件不一致。")
    run(cmake, "-S", src.as_posix(), "-B", build.as_posix(), "-G", "Ninja",
        f"-DCMAKE_PREFIX_PATH={qt.as_posix()}", f"-DCMAKE_INSTALL_PREFIX={stage.as_posix()}/install",
        f"-DCMAKE_RC_COMPILER={sdk_bin.as_posix()}/rc.exe", f"-DCMAKE_MT={sdk_bin.as_posix()}/mt.exe",
        "-DCMAKE_BUILD_TYPE=Release", "-DBUILD_WITH_PCH=OFF", "-DBUILD_TESTING=OFF",
        "-DQT_BUILD_TESTS=OFF", "-DQT_BUILD_EXAMPLES=OFF", "-DQT_BUILD_BENCHMARKS=OFF", "-DFEATURE_nfc=OFF")
    run(cmake, "--build", build.as_posix(), "--target", "Bluetooth", "--parallel", "4")
    dll = build / "bin/Qt6Bluetooth.dll"
    digest = sha256(dll)
    if digest != lock["dll_sha256"]:
        raise ValueError(f"QtBluetooth 构建结果未通过校验，请复核编译环境和实际组件：{digest}")
    support.mkdir(parents=True)
    shutil.copyfile(dll, support / dll.name)
    shutil.copyfile(source, support / ARCHIVE)
    prepare_inputs()
    print(f"QtBluetooth 构建材料已核对：{digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--sdk", type=Path, required=True)
    parser.add_argument("--stage", type=Path, required=True)
    args = parser.parse_args()
    rebuild(args.source, args.sdk, args.stage)
