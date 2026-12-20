package app.cangoo.android.ui

/** 启动提示可以覆盖不同业务页，不能通过它丢弃尚未提交的输入。 */
internal fun permitsUpdateExit(state: VaultUiState): Boolean = !state.busy &&
    !state.showVaults && !state.showAdd && !state.deleteConfirm && !state.discard &&
    state.master.isEmpty() && state.newMaster.isEmpty() && state.confirmation.isEmpty() &&
    when (state.page) {
        Page.VAULTS, Page.VAULT_MANAGEMENT, Page.LOCKED, Page.HOME, Page.PASSWORDS, Page.SEARCH,
        Page.TOOLS, Page.SETTINGS, Page.APPEARANCE, Page.CHECKS, Page.DETAIL, Page.NOTE_DETAIL,
        Page.SECURITY, Page.HELP -> true
        else -> false
    }

internal enum class InstallStep { CLOSING, PERMISSION, STAGING, SUBMITTED, SYSTEM, ENDED }

/**
 * 只在当前宿主内存中存在。系统设置必须先引起离开、再交回原请求。
 * 提交后只消费关联安装会话的事件，不再签发下一次安装资格。
 */
internal class InstallApproval {
    var step = InstallStep.CLOSING
        private set
    var sessionId: Int? = null
        private set
    private var leftForPermission = false
    private var permissionReturned = false

    fun requestPermission() {
        check(step == InstallStep.CLOSING)
        step = InstallStep.PERMISSION
    }

    fun leave(locked: Boolean) {
        when {
            step == InstallStep.PERMISSION && !locked && !permissionReturned -> leftForPermission = true
            step != InstallStep.SYSTEM -> end()
        }
    }

    fun permissionResult(allowed: Boolean) {
        if (step != InstallStep.PERMISSION || permissionReturned) return
        if (leftForPermission && allowed) permissionReturned = true else end()
    }

    fun beginStaging(foreground: Boolean, allowed: Boolean): Boolean {
        val ready = step == InstallStep.CLOSING || (step == InstallStep.PERMISSION && permissionReturned)
        if (!ready || !foreground || !allowed) return false
        step = InstallStep.STAGING
        return true
    }

    fun submit(id: Int) {
        check(step == InstallStep.STAGING && id >= 0)
        sessionId = id
        step = InstallStep.SUBMITTED
    }

    fun handOffFile(foreground: Boolean, allowed: Boolean): Boolean {
        if (step != InstallStep.STAGING || !foreground || !allowed) return false
        step = InstallStep.SYSTEM
        return true
    }

    fun confirm(id: Int, foreground: Boolean): Boolean {
        if (step != InstallStep.SUBMITTED || id != sessionId || !foreground) return false
        step = InstallStep.SYSTEM
        return true
    }

    fun end() { step = InstallStep.ENDED }
}
