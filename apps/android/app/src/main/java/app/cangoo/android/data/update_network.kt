package app.cangoo.android.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import java.io.Closeable
import java.net.HttpURLConnection
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal interface DownloadNetwork : Closeable {
    fun open(url: URL): HttpURLConnection
    fun checkAllowed()
}

// 仅绑定这次请求。默认路由换掉后不能静默将余下的字节转移到另一条线路。
internal class AndroidDownloadNetwork(
    context: Context, private val request: ReleaseRequest,
    private val allowMetered: Boolean, private val allowOnce: Boolean,
) : DownloadNetwork {
    private val manager = context.getSystemService(ConnectivityManager::class.java) ?: failDownload(DownloadProblem.NETWORK)
    private val selected = manager.activeNetwork ?: failDownload(DownloadProblem.NETWORK)
    @Volatile private var problem: DownloadProblem? = null

    private fun permits(capabilities: NetworkCapabilities?, metered: Boolean = false): Boolean {
        if (allowOnce) return true
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_ROAMING) &&
            request.permitsCost(metered || !capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
                allowMetered, allowOnce)
    }

    private fun stop(failure: DownloadProblem) {
        problem = failure
        request.disconnect()
    }

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            if (network == selected) stop(DownloadProblem.NETWORK)
        }

        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
            if (!permits(capabilities)) stop(DownloadProblem.METERED)
            else if (network != selected) stop(DownloadProblem.NETWORK)
        }

        override fun onBlockedStatusChanged(network: Network, blocked: Boolean) {
            if (network == selected && blocked) stop(DownloadProblem.NETWORK)
        }
    }

    init {
        manager.registerDefaultNetworkCallback(callback)
    }

    override fun checkAllowed() { problem?.let(::failDownload) }

    override fun open(url: URL): HttpURLConnection {
        checkAllowed()
        val current = manager.activeNetwork ?: failDownload(DownloadProblem.NETWORK)
        val capabilities = manager.getNetworkCapabilities(current)
        val metered = manager.isActiveNetworkMetered
        if (!permits(capabilities, metered) || !allowOnce && metered &&
            manager.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED)
            failDownload(DownloadProblem.METERED)
        if (current != selected) failDownload(DownloadProblem.NETWORK)
        return selected.openConnection(url) as HttpsURLConnection
    }

    override fun close() { manager.unregisterNetworkCallback(callback) }
}
