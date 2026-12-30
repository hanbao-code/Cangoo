# 小仓版本说明 / Cangoo release notes

电脑版与安卓版各有自己的版本号。文件与校验清单见[发行页面](https://github.com/hanbao-code/Cangoo/releases)，操作步骤见[电脑版手册](docs/user_guide_zh.md)和[安卓版手册](docs/android/user_guide_zh.md)。

## Windows 1.2.3

建议所有 Windows 用户更新到 1.2.3，包括已经使用 1.2.2 的用户。

在旧版中，保存或删除记录后重新打开密码库，有时会看到“主密码错误”，即使输入的密码是对的。1.2.2 修复了部分情况，1.2.3 修复了另一种会导致相同提示的问题。原主密码仍然有效，密码库和备份格式不变。

- 能正常开库时，请先记下密码库的完整路径，导出一份完整的加密备份，并确认能恢复。
- 如果突然提示“主密码错误”，请先核对库路径，停止反复尝试。保留原库和已有备份，不要覆盖原库或清除资料。更新后，用原主密码打开同一个库，核对最新记录。
- 同一个库连续三次验证失败会锁定 24 小时。更新不会提前解除锁定，请等锁定结束后再试。

本次修复不能找回遗忘的密码或修复损坏的文件。

安装版从 1.1.3 起可在小仓内更新。便携版从 1.2.0 起可在符合条件的内置 NTFS 磁盘上直接更新。手动更新请先查看“帮助”中的“安装、迁移与卸载”。便携版请保留整个 data 文件夹和另存的密码库。

适用于 Windows 10（1809 及以上）和 Windows 11 的 x64 电脑。Windows 程序未做代码签名，系统可能提示发布者未知。手动下载时请核对来源和发行页的 SHA-256 校验值。

## Windows 1.2.2

旧版保存或删除记录后，重新打开密码库时，有时会把正确的主密码判为错误。本版已修复这个问题，建议 Windows 用户更新。密码库和备份格式不变，无需更改主密码。

如果旧版突然提示“主密码错误”，请先核对库路径。确认库和密码都正确后，先别反复尝试。保留原库和已有备份，更新后再用原主密码打开同一个库。连续三次失败会锁定 24 小时，已锁定的库请等锁定结束后再试。

- 在记事卡片、“查看全文”和编辑窗中复制文字，现在都受剪贴板保护。编辑时剪切也一样，剪切失败会保留原文。默认 30 秒后清空，请在到期或锁库前粘贴。
- 倒计时不会清掉后来复制的不同文字。锁库、换库或完全退出小仓时，仍会清空当时的剪贴板，包括后来从其他应用复制的内容。
- 导入或接收大量同名记事时，预览更快。从文件导入时，可点“取消”停止生成预览。最小化比较窗后再恢复，已选的处理方式会保留，密码需要重新点开。
- 蓝牙发送遇到对方暂停接收时，仍可取消或锁库。若提示“未确认传输完成”，请先查看接收端。已出现本次比较内容就无需重发。
- 选“仅为我安装”时，请直接双击安装包。手动更新和修复会显示备份及恢复进度。若提示旧版安装或卸载可能还在进行，请等旧任务结束，关闭旧版向导后重试。

适用于 Windows 10（1809 及以上）和 Windows 11 的 x64 电脑。能正常开库的用户，请在更新前记下库路径，制作并核对完整的加密备份。

安装版从 1.1.3 起可在小仓内更新。便携版从 1.2.0 起可在符合条件的内置 NTFS 磁盘上直接更新。手动更新请先查看“帮助”中的“安装、迁移与卸载”。便携版请保留整个 data 文件夹和另存的密码库。

Windows 程序未做代码签名，系统可能提示发布者未知。手动下载时请核对来源和发行页的 SHA-256 校验值。

## Windows 1.2.1

在自定义备份里改选记录时，按回车不会再误导出上一次选中的记录。如果你曾在改选时意外生成备份，请先在“导入”里预览，核对内容后再使用或分享。

- 自定义备份时，输入关键词就能筛选记录。移到复选框后，按回车或空格可以勾选或取消，焦点留在原行。点“完成”只确认选择，回到导出页再点“开始导出”。
- 放弃修改、删除记事或更换整组恢复码时，用 Tab 移到要选的按钮，按回车即可确认。确认框刚打开时直接按回车，仍会继续编辑或取消删除。
- 在 Quick Bar 里，可以用键盘复制任一行的账号或密码。在“工具”里，也能用键盘切换工具和选择字符类型。
- 如果密码记录已在别处更改，可以先保留草稿，核对要保留的改动，再加载最新内容。确认加载后，最新记录会替换草稿。

适用于 Windows 10（1809 及以上）和 Windows 11 的 x64 电脑。密码库和备份格式不变。更新前请记下原库路径，做好完整的加密备份并确认能恢复。

安装版从 1.1.3 起可在小仓内更新。便携版从 1.2.0 起可在符合条件的内置 NTFS 磁盘上直接更新。若只看到“手动下载”或使用更早版本，请先查看“帮助”里的“安装、迁移与卸载”。手动更新便携版时，请保留整个 data 文件夹和另存的密码库。

Windows 程序未做代码签名，系统可能提示发布者未知。手动下载时请核对文件来源和发行页的 SHA-256 校验值。

## Android 1.0.4

用主密码打开密码库更快了。原来的主密码可以继续使用，密码库和备份格式不变。

本版还修复了 Android 10 上的三个问题。

- 确认删除密码库后，操作可能仍然失败。
- 旧库升级后，若临时副本未能清理，随后又改过主密码，重新解锁时可能无法继续清理。
- 写入密码库信息时若意外中断，即使有可用的库信息副本，残留的临时文件也可能妨碍开库。

适用于 Android 10 及以上的 arm64 手机。升级前请先制作并核对加密备份。

- 正式版 1.0.3 可在“设置”中点“检查更新”，再点“下载”。校验通过后，点“退出并安装”，按系统提示确认。
- 1.0.2 及更早版本请手动下载 APK，直接覆盖安装。不要卸载原应用或清除数据。

## Windows 1.2.0

打开密码库、翻页和搜索更快了。从本版起，修改主密码时如果意外退出，再次选择原库时小仓会检查改密进度，需要恢复时会提示如何操作。便携版也支持应用内更新了。

适用于 Windows 10（1809 及以上）和 Windows 11，x64。从 1.1.3 升级时，密码库和备份格式不变，无需重新加密。升级前请记下原库的完整路径，导出加密备份，并在另一份空库中验证。

- 安装版 1.1.3 可在“设置 → 软件更新”中点“下载”。下载完成后选“安装更新…”，核对版本，再点“退出并安装”。
- 1.1.1、1.1.2 安装版，或只提供“手动下载”的 1.1.3 安装版，请从发行页获取新版安装包，从托盘退出小仓后运行。1.1.0 安装版请先卸载并保留资料，再安装新版。
- 便携版 1.1.3 及更早版本这次仍需手动下载 ZIP。从托盘退出小仓，把 ZIP 解压到空目录，先不要启动。将旧文件夹改名保留，把新版文件夹放到原路径。不要合并两个目录。
- 将旧目录里的整个 data 文件夹复制到新版程序旁。旧目录内另存的库和个人文件按原相对位置复制，外部库留在原处。遇到同名文件先停下核对。

升级后只打开新版，按记下的路径选择原库，核对最新记录。“最近使用”的第一项可能是验证备份用的库。若看到空库，请先核对路径，不要写入。

以后在通过检查的内置 NTFS 盘上，便携版可选“退出并更新”。U 盘和移动硬盘继续手动换版。修改主密码取决于密码库的位置，支持符合条件的本机 NTFS 盘，包括可移动盘。其他位置仍可打开和使用原库。

Windows 程序未做代码签名，系统可能提示发布者未知。手动下载时请核对来源及 SHA-256 校验值。

## Windows 1.1.3

适用于 Windows 10（1809 及以上）和 Windows 11，x64。升级前请制作并核对加密备份。密码库和备份格式不变。

- **本次升级**请先从托盘退出小仓。1.1.1 和 1.1.2 安装版可直接运行新版安装包。旧 MSI 的迁移办法见[电脑版手册](docs/user_guide_zh.md#安装迁移与卸载)。
- **后续更新**可在安装版的“更新详情”中点“下载”，由小仓选择并校验安装包。也可以点“手动下载”打开发行页。
- 自动下载默认关闭。开启后默认仅用非计费网络，也可允许计费网络。下载完成后，点“安装更新…”并确认“退出并安装”才会开始升级。
- **便携版**仍请手动下载 ZIP，解压到新目录。首次运行前复制原有的 data 文件夹，并保留另存的密码库。核对资料后再处理旧目录。

Windows 文件未做代码签名，系统可能提示发布者未知。请核对下载来源和 SHA-256 校验值。

## Android 1.0.3

适用于 Android 10 及以上的 arm64 手机。密码库和备份格式不变。

- **本次升级**请先制作并核对加密备份，再手动下载 APK，直接覆盖安装。不要卸载原应用或清除数据。
- **后续更新**可在“发现新版本”提示中点“查看详情”，再点“下载”获取匹配的安装包。关闭提示只收起本次提醒。“手动下载”仍可打开发行页。
- 自动下载默认关闭。开启后默认仅用非计费网络，也可允许计费网络。
- 校验通过后，点“退出并安装”会先锁定密码库。首次可能需要允许小仓安装应用，返回后按系统提示确认。取消或中断后，需要重新点“退出并安装”。

## Windows 1.1.2

适用于 Windows 10（1809及以上）或 Windows 11，x64。Windows 1.1.1 安装版可直接运行新版安装包更新；其他安装方式见[电脑版手册](docs/user_guide_zh.md#安装迁移与卸载)。升级前请备份，密码库与备份格式保持不变。

- 备份导出和设备发送新增“自定义”，可选择一条或多条密码、记事。
- 支持搜索、按类型筛选、全选或取消全选当前结果，以及清除全部选择。
- 差异比较时，当前条目的处理按钮保持可见，方便核对长内容后直接选择。

继续兼容 Windows 1.1.1、Android 1.0.1 的加密备份和设备传输。旧接收端可能沿用原范围名称，实际只包含选中的记录。

## Android 1.0.2

适用于 Android 10及以上的 arm64 手机。升级前请备份，再安装新版 APK；密码库与备份格式保持不变。

- 备份导出和设备发送新增“自定义”，可混选密码和记事，支持搜索、筛选、全选或取消全选当前结果，以及清除全部选择。
- 使用“自定义”导出后，本机最近备份会标明这一范围。

继续兼容 Windows 1.1.1、Android 1.0.1 的加密备份和设备传输。旧接收端可能沿用原范围名称，实际只包含选中的记录。

## Windows 1.1.1

- 设备传输改为接收端显示8位临时配对码，发送端输入后由接收端确认一次，再选择范围并发送。两端均需支持新方式；旧版直传不互通，加密备份文件继续兼容。
- 改进复制体验和失败提示，连接页的最近使用时间自动刷新；降低蓝牙传输期间的CPU占用。
- 进行了一些安全与稳定性增强。

从Windows1.1.0安装版升级时，请先备份并保留资料卸载旧版，再安装新版；具体步骤见[电脑版手册](docs/user_guide_zh.md#安装迁移与卸载)。

Windows文件未做代码签名，操作开始时可能出现系统或安全软件提示。

## Android 1.0.1

- 设备传输改为8位临时配对码和接收端一次确认；两端均需支持新方式，旧版直传不互通，加密备份文件继续兼容。
- 进行了一些安全与稳定性增强。

## Windows 1.1.0

适用于 Windows 10（1809及以上）或 Windows 11 的 x64 电脑，提供安装版和便携版。

- **恢复码随账号保存：**逐条查看、复制、手动标记已用，也可撤销误标；备份会保留整组恢复码及其已用标记。
- **查找更方便：**密码名称、账号和记事标题支持中文拼音全拼或首字母搜索；设置也可按名称或说明查找。
- **密码检查持续更新：**保存记录后在本机继续检查密码强度，未完成和失败状态明确显示；需要时可重新检查全部密码，不必逐条打开记录。
- **导入前看清差异：**逐项对照备份或接收资料与当前库的记录；密码等敏感内容默认隐藏，点击一次即可同时查看两侧。支持筛选和批量处理，翻页后仍保留勾选，相同内容自动跳过。
- **设备间传输：**局域网或蓝牙发送全部、仅密码或仅记事；两端核对显示的数字，确认一致后传输。接收端收齐资料后可继续比较和导入，发送端无需保持连接。局域网支持查找附近设备和手动地址连接。
- **按需检查更新：**设置启动检查间隔，也可手动检查；可暂停某版本提醒7天或不再提醒该版本，下载与安装由你决定。
- **安装与维护：**同一个安装包提供安装、修复和卸载入口，支持中文与英文。

### 卸载与资料

卸载默认保留资料。确需清理时，先核对备份，勾选清理并点击“卸载并清除所选资料”；程序成功卸载后才清除当前 Windows 用户的默认库、设置和本机安全记录，且无法撤销。其他密码库、所有备份和其他 Windows 用户的数据都会保留。无法确认身份或清理范围时会保留并提示，请以页面显示的资料处理结果为准。

### 旧库与备份

升级前请制作加密备份。首次打开需要升级的旧库时，小仓会先保存一份升级前的原样加密副本，再升级数据库。Windows 1.0.0不能直接读取新版含恢复码的库；如需回用旧版，请先复制一份升级前保存的数据库副本，再用旧版打开这份复制文件，并保留当前新版库。升级前的副本不含后来新增或修改的资料。

旧版加密备份仍可导入，但其中没有恢复码。若用它覆盖当前含恢复码的记录，整组恢复码会被清空；导入预览会提示，选择跳过可保留当前记录。

Windows 文件未使用代码签名，系统可能提示发行者未知。请从[本项目发行页面](https://github.com/hanbao-code/Cangoo/releases)取得文件并核对 SHA-256 清单；校验值不能替代代码签名。

## Android 1.0.0

适用于 Android 10及以上的 arm64 手机。

- 在本地保存密码和加密记事，按名称、账号或记事内容查找，使用收藏和最近打开记录快速取用。
- 显示动态验证码，保存恢复码并管理本地已用标记。
- 生成随机密码，在本机检查密码强度和重复使用情况。
- 导出加密备份，恢复前对照差异、筛选并批量处理；长文可单独打开比较。
- 通过局域网或蓝牙与另一台设备传输资料，接收后确认导入；与 Windows 1.1.0互通。
- 在设备支持时，为各密码库独立启用生物识别快捷解锁，并设置无操作或离开软件时锁库。
- 提供中英文离线帮助、主题和字号设置，以及可关闭的启动版本检查和随时可用的手动检查。

迁移资料时，可使用小仓加密备份或设备传输。接收后先核对记录和重要内容；主密码、软件设置和生物识别绑定不随资料迁移，需在新设备分别设置。

APK 签名证书 SHA-256：

`5d7d3d425c4cc8b2dd301723d1afbeb63afce476cea8bdc8e277d2cb8e04d126`

## Windows 1.0.0

提供密码与加密记事管理、安全体检、密码生成与强度检测、快捷搜索条、加密备份恢复和中英文离线帮助，包含安装版和便携版。此版本不支持恢复码；使用新版资料前，请留意上方的旧库与备份说明。

## 许可

Windows 1.1.0与Android 1.0.0采用 AGPL-3.0-only，Windows 随包 OpenSSL 另有[限定附加许可](OPENSSL_EXCEPTION.md)。明确标记为 MIT 的自有安装辅助源码单独适用[该目录许可](apps/windows/packaging/windows/native/LICENSE)；WiX 及其派生材料保留 MS-RL，其他第三方材料保留各自许可。见[许可说明](LICENSE.md)、[许可证全文](COPYING)和[第三方许可及来源](docs/third_party_sources.md)。

## English

Windows and Android have separate version numbers. See the [releases page](https://github.com/hanbao-code/Cangoo/releases) for files and checksums, and the [Windows](docs/user_guide_en.md) or [Android](docs/android/user_guide_en.md) guide for instructions.

### Windows 1.2.3

We recommend that all Cangoo for Windows users update to 1.2.3, including those already on 1.2.2.

After saving or deleting an entry, you could sometimes see an incorrect master password warning when reopening your vault, even if you entered the right password. Version 1.2.2 fixed some cases. Version 1.2.3 fixes another cause of this warning. Keep using your existing master password. The vault and backup formats are unchanged.

- If you can open your vault, note its full path, export a complete encrypted backup and verify that you can restore it before updating.
- If your password is unexpectedly rejected, check the vault path and stop retrying. Keep the original vault and any backups. Do not overwrite the vault or clear your data. After updating, open the same vault with your existing master password and check your latest entries.
- Three consecutive failed attempts lock the vault for 24 hours. Updating does not end a lockout early. Wait for it to expire before trying again.

This fix cannot recover a forgotten password or repair a damaged file.

You can update in the app from version 1.1.3 of the installed edition. The portable edition supports in-place updates from 1.2.0 on eligible internal NTFS drives. For manual updates, see “Install, migrate and uninstall” in Help. If you use the portable edition, keep the entire data folder and any vaults stored separately.

Requires Windows 10 version 1809 or later, or Windows 11, on x64. Windows may show an unknown publisher warning because the program is not code-signed. For manual downloads, verify the source and compare the SHA-256 checksum with the one on the release page.

### Windows 1.2.2

We recommend updating Cangoo for Windows. This release fixes an issue that could cause Cangoo to reject the correct master password when reopening a vault after saving or deleting records. Vault and backup formats are unchanged. You can keep your master password.

If an older version unexpectedly rejects your password, check the vault path. If the vault and password are correct, stop retrying. Keep the original vault and existing backups. Update Cangoo, then open the same vault with your original password. Three consecutive failures trigger a 24-hour lockout. If locked out, wait for it to end before trying again.

- Clipboard protection now covers text copied from note cards, the full note view and the editor. It also covers text cut in the editor. A failed cut leaves the original text intact. Paste before the timer expires (30 seconds by default) or you lock the vault.
- The timer preserves different text you copy later. Locking or switching vaults, or quitting Cangoo completely, still clears the current clipboard, even if you have since copied something from another app.
- Previews are faster when importing or receiving many notes with the same title. Select Cancel to stop preparing a file import preview. Restoring the comparison window keeps your choices and hides passwords again.
- If the receiving device pauses during a Bluetooth transfer, you can still cancel or lock the vault. If you see “Transfer completion not confirmed”, check the receiving device. If it shows the comparison for this transfer, there is no need to resend.
- To install for your account only, double-click the installer. Manual updates and repairs show backup and recovery progress. If an older installer or uninstaller may still be running, let it finish, close its window and try again.

For x64 PCs running Windows 10 version 1809 or later, or Windows 11. If you can open your vault, note its path, make a full encrypted backup and verify it before updating.

In-app updates are available from 1.1.3 for the installed edition and from 1.2.0 for portable copies on eligible internal NTFS drives. Before updating manually, see Install, migrate and uninstall in Help. Keep the entire data folder and any separate vaults when updating a portable copy.

Windows may show an unknown publisher warning because the program is not code-signed. For manual downloads, check the source and the SHA-256 checksum on the release page.

### Windows 1.2.1

When you change which records to back up, pressing Enter no longer exports the previous selection by mistake. If you ever got an unexpected backup file while revising a selection, preview it under Import and check its contents before using or sharing it.

- In a custom backup, results update as you type. Move to a checkbox and press Enter or Space to check or uncheck it. Focus stays on the same row. Done confirms your selection. Choose Start Export on the export page to create the file.
- When discarding edits, deleting a note or replacing recovery codes, use Tab to reach the button you want and press Enter. Pressing Enter when the prompt first opens still keeps your edits or records.
- In Quick Bar, use the keyboard to copy the account or password from any result. You can also switch tools and choose character types with the keyboard.
- If a password record changed elsewhere, keep your draft while you review your edits. Confirming Load latest replaces your draft with the current record.

For x64 PCs running Windows 10 version 1809 or later, or Windows 11. Vault and backup formats are unchanged. Before updating, note your vault path, make a full encrypted backup and check that you can restore it.

In-app updates are available from 1.1.3 for the installed edition and from 1.2.0 for portable copies on eligible internal NTFS drives. If you only see Manual download or use an earlier version, read Install, migrate and uninstall in Help first. For manual portable updates, keep the entire data folder and any separate vaults.

Windows may show an unknown publisher warning because the program is not code-signed. For manual downloads, check the source and the SHA-256 checksum on the release page.

### Android 1.0.4

Unlocking a vault with your master password is faster. You can keep using the same password. The vault and backup formats are unchanged.

This release also fixes three issues on Android 10.

- Deleting a vault could fail even after you confirmed the deletion.
- If a vault upgrade left a temporary copy behind, changing the master password could prevent cleanup from resuming on the next unlock.
- After an interrupted write, a leftover temporary file could keep a vault from opening even when a valid backup of its metadata was available.

For arm64 phones running Android 10 or later. Create and verify an encrypted backup before updating.

- In the official 1.0.3 app, go to Settings, tap Check for updates and then Download. Once the APK is verified, tap Exit and install and confirm the system prompt.
- On 1.0.2 or earlier, download the APK manually and install it over the existing app. Do not uninstall Cangoo or clear its data.

### Windows 1.2.0

Opening a vault, turning pages and searching are faster. If a master password change is interrupted in this version, select the original vault again for recovery instructions. The portable edition now supports in-app updates.

For x64 Windows 10 version 1809 or later and Windows 11. Moving from 1.1.3 keeps the same vault and backup formats. No re-encryption is needed. Before updating, note the full path of each vault, export an encrypted backup and verify it in a separate empty vault.

- In the installed edition of 1.1.3, select Download in Settings → Software updates. Once the installer is ready, select Install update…, check the version, then select Exit and install.
- For installed versions 1.1.1 and 1.1.2, or if 1.1.3 only offers Manual download, get the installer from the release page, exit Cangoo from the tray and run the installer. For installed version 1.1.0, uninstall it with data cleanup unchecked before installing this release.
- Portable 1.1.3 or earlier still requires a manual ZIP update this time. Exit Cangoo from the system tray. Extract the ZIP into an empty folder without launching it. Rename the old folder to keep it intact, then put the new folder at the original path. Do not merge the folders.
- Copy the entire data folder from the old copy next to the new executable. Copy other vaults and personal files from the old folder to the same relative locations. Leave vaults outside the folder where they are. Stop if names conflict.

Open only the new copy. Use the paths you noted to select the original vaults and check the latest entries. The most recent vault may be the one used to test your backup. If a vault looks empty, check its path before making any changes.

Future portable updates offer Exit and update on eligible internal NTFS drives. Update manually on USB drives and external disks. Master password changes depend on the vault location and work on eligible local NTFS drives, including removable ones. You can still open and use vaults elsewhere.

Windows binaries are not code-signed. Windows may show an unknown publisher warning. For manual downloads, check the source and SHA-256 checksums.

### Windows 1.1.3

For Windows 10 version 1809 or later and Windows 11, x64. Make and verify an encrypted backup first. Vault and backup formats are unchanged.

- **This update** requires a manual install. Exit Cangoo from the tray and run the new installer over 1.1.1 or 1.1.2. For older MSI installations, see the [Windows guide](docs/user_guide_en.md#install-migrate-and-uninstall).
- **Future updates** can be downloaded in the installed edition. Select Download in Update details to let Cangoo pick and verify the installer, or Manual download to open the release page.
- Automatic downloads are off by default. If enabled, they use unmetered networks unless you also allow metered networks. Select Install update… and confirm Exit and install to start the upgrade.
- **Portable edition** users should download the ZIP manually. Extract it to a fresh folder and copy the old data folder across before first launch. Keep any separately stored vaults and check your records before removing the old folder.

Windows files are not code-signed. Windows may show an unknown publisher warning. Check the download source and SHA-256 checksums.

### Android 1.0.3

For arm64 phones running Android 10 or later. Vault and backup formats are unchanged.

- **This update** requires a manual install. Make and verify an encrypted backup, then download the APK and install it over the existing app. Do not uninstall the app or clear its data.
- **For future updates**, tap View details in the update notice and then Download to get the matching APK. Dismissing the notice closes only this reminder. Download manually still opens the release page.
- Automatic downloads are off by default. If enabled, they use unmetered networks unless you also allow metered networks.
- Once the APK is verified, tap Exit and install to lock your vault. If asked, allow Cangoo to install apps, then return and confirm the system prompt. After a cancellation or interruption, tap Exit and install again to retry.

### Windows 1.1.2

For Windows 10 version 1809 or later, or Windows 11; x64. Run the new installer to update an installed copy of Windows 1.1.1. See the [Windows guide](docs/user_guide_en.md#install-migrate-and-uninstall) for other installation methods. Back up before updating; vault and backup formats are unchanged.

- Adds Custom selection to backup exports and device transfers, letting you choose individual passwords and notes.
- Supports search, type filters, selecting or deselecting all filtered results, and clearing all selections.
- Keeps the current item’s decision buttons visible while comparing long contents.

Encrypted backups and device transfers remain compatible with Windows 1.1.1 and Android 1.0.1. An older receiver may show its original scope label, but receives only the selected records.

### Android 1.0.2

For arm64 phones running Android 10 or later. Back up before installing the new APK. Vault and backup formats are unchanged.

- Adds Custom selection to backup exports and device transfers, with mixed password and note selection, search, filtered selection and deselection, and an option to clear all selections.
- Shows Custom in the latest local backup record when that scope was used.

Encrypted backups and device transfers remain compatible with Windows 1.1.1 and Android 1.0.1. An older receiver may show its original scope label, but receives only the selected records.

### Windows 1.1.1

- Device transfer uses the receiver’s eight-digit temporary pairing code and one receiver confirmation. Both devices need the new method; older versions cannot transfer directly, while encrypted backups remain compatible.
- Improves copying and failure messages, refreshes recent-vault time labels automatically and reduces CPU use during Bluetooth transfers.
- Includes security and stability improvements.

When upgrading from the Windows 1.1.0 installed edition, back up and uninstall it with data cleanup unchecked, then install this version. See the [Windows guide](docs/user_guide_en.md#install-migrate-and-uninstall) for the steps.

Windows files are not code-signed, and system or security-software prompts may appear.

### Android 1.0.1

- Device transfer uses an eight-digit temporary pairing code and one receiver confirmation. Both devices need the new method; encrypted backups remain compatible with older versions.
- Includes security and stability improvements.

### Windows 1.1.0

For x64 computers running Windows 10 version 1809 or later, or Windows 11. Package types are installer and portable.

- **Keep recovery codes with each account:** view, copy and manually mark individual codes used, or undo an accidental mark. Backups preserve the full set of recovery codes and their used marks.
- **Find records more easily:** search Chinese password names, accounts and note titles using full pinyin or initials. Find settings by name or description too.
- **Keep password checks current:** password-strength checks continue locally after saving. Pending and failed checks are shown clearly; run a full check when needed without opening each record.
- **See differences before importing:** compare records from a backup or received data with your current vault. Passwords and other sensitive values start hidden; reveal both sides with one click. Filter results and apply bulk actions, with selections kept when you change pages. Identical content is skipped automatically.
- **Transfer between devices:** send everything, passwords only or notes only over a local network or Bluetooth after checking that both screens show the same numbers. Once all the data has arrived, the receiver can continue comparing and importing without keeping the sender connected. Local network transfers support discovery and manual address entry.
- **Check for updates when you choose:** set a startup-check interval or check manually. Pause reminders for seven days or ignore a particular version. You decide whether to download and install.
- **Install and maintain:** one setup package provides installation, repair and uninstall in Chinese or English.

#### Uninstall and data

Uninstall keeps data by default. If you want cleanup, check your backup first, select the cleanup option and choose Uninstall and clear selected data. Only after successful program removal are the current Windows user's default vault, settings and local security records deleted. This cannot be undone. Other vaults, all backups and other Windows users' data remain. If identity or cleanup scope cannot be verified, data is retained with an explanation; read the displayed data-cleanup result.

#### Older vaults and backups

Make an encrypted backup before upgrading. When an older vault needs upgrading, Cangoo first saves an unchanged encrypted copy, then upgrades the database. Windows 1.0.0 cannot directly read the newer vault format containing recovery codes. To use the older app again, first duplicate the pre-upgrade database copy, then open that duplicate with the older app. Keep your current vault as well. The old copy contains none of the additions or changes made after upgrading.

Older encrypted backups can still be imported, but they do not contain recovery codes. Using one to overwrite a current record with recovery codes removes that entire set. The preview warns about this; skip the record to keep its current contents.

Windows files are not code-signed, so the system may show an unknown-publisher warning. Obtain files from [this project's releases page](https://github.com/hanbao-code/Cangoo/releases) and verify the SHA-256 list. Checksums do not replace code signing.

### Android 1.0.0

For arm64 phones running Android 10 or later.

- Store passwords and encrypted notes locally. Search names, accounts or note contents, and use favorites and recently opened records for quick access.
- Display one-time codes, save recovery codes and manage their local used marks.
- Generate random passwords and check password strength and reuse locally.
- Export encrypted backups, then compare, filter and apply bulk decisions before restoring. Open a separate comparison for long text.
- Transfer contents to another device over a local network or Bluetooth, then confirm the import on the receiver. Compatible with Windows 1.1.0.
- Enable biometric quick unlock separately for each vault on supported devices, and choose inactivity or app-leaving locking.
- Use offline Chinese and English help, themes, text-size settings, optional startup update checks and manual checks anytime.

Move records using a Cangoo encrypted backup or device transfer, then verify the received records and important contents. Master passwords, app settings and biometric bindings are not transferred; configure them separately on the new device.

APK signing certificate SHA-256:

`5d7d3d425c4cc8b2dd301723d1afbeb63afce476cea8bdc8e277d2cb8e04d126`

### Windows 1.0.0

Includes password and encrypted-note management, security checks, password generation and strength estimates, Quick Bar, encrypted backup and restore, and offline Chinese and English help, with installer and portable editions. This version does not support recovery codes. Read the older-vault and backup guidance above before using newer data.

### License

Windows 1.1.0 and Android 1.0.0 use AGPL-3.0-only, with a [limited additional permission](OPENSSL_EXCEPTION.md) for OpenSSL bundled with Windows. Original installer helper source explicitly marked as MIT uses its [separate directory license](apps/windows/packaging/windows/native/LICENSE). WiX and its derivatives retain MS-RL, and other third-party materials retain their own licenses. See the [license notice](LICENSE.md), [full license text](COPYING) and [third-party licenses and sources](docs/third_party_sources.md).
