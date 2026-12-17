package com.dsh.android.runtime

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.Closeable
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.util.Collections
import java.util.concurrent.atomic.AtomicBoolean

/** 局域网访问配置：DSH 仍监听 127.0.0.1:localPort，由本机转发端口 forwardPort 暴露到 lanIp。 */
class RemoteLanConfig(val lanIp: String, val localPort: Int, val forwardPort: Int) {
    val publicUrl: String get() = "http://$lanIp:$forwardPort/"
}

/** 局域网远程访问开关、网卡选择和原始 TCP 转发。 */
object LanAccess {
    private const val TAG = "LanAccess"
    private const val PREFS = "dsh_lan_access"
    private const val KEY_ENABLED = "enabled"

    fun isEnabled(context: Context): Boolean =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    /** 返回一个可用于局域网访问的具体 IPv4（排除回环、链路本地和带 zone 的地址）。 */
    fun lanIpv4(): String? = try {
        val candidates = ArrayList<Pair<Int, String>>()
        for (ni in Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!ni.isUp || ni.isLoopback) continue
            val name = ni.name.lowercase()
            val rank = when {
                name.startsWith("wlan") || name.startsWith("wifi") -> 0
                name.startsWith("eth") -> 1
                name.startsWith("ap") || name.startsWith("swlan") -> 2
                else -> 3
            }
            for (addr in Collections.list(ni.inetAddresses)) {
                if (addr !is Inet4Address || addr.isLoopbackAddress || addr.isLinkLocalAddress) continue
                val host = addr.hostAddress ?: continue
                if (host.contains('%') || host.startsWith("169.254.")) continue
                candidates.add(rank to host)
            }
        }
        candidates.sortBy { it.first }
        candidates.firstOrNull()?.second
    } catch (t: Throwable) {
        Log.w(TAG, "枚举局域网地址失败: ${t.message}")
        null
    }

    fun statusJson(context: Context): String {
        val ip = lanIpv4()
        return JSONObject()
            .put("enabled", isEnabled(context))
            .put("available", ip != null)
            .put("lanIp", ip ?: JSONObject.NULL)
            .toString()
    }

    /** 主 web 启动前调用：开关关闭/无局域网 IPv4/无空闲端口时返回 null。 */
    fun prepare(context: Context): RemoteLanConfig? {
        if (!isEnabled(context)) return null
        val ip = lanIpv4() ?: run {
            Log.w(TAG, "局域网访问已开启，但没有可用的非回环 IPv4")
            return null
        }
        val localPort = freePort("127.0.0.1") ?: return null
        val forwardPort = freePort(ip) ?: return null
        return RemoteLanConfig(ip, localPort, forwardPort)
    }

    private fun freePort(host: String): Int? = try {
        ServerSocket().use { s ->
            s.reuseAddress = true
            s.bind(InetSocketAddress(host, 0))
            s.localPort
        }
    } catch (t: Throwable) {
        Log.w(TAG, "分配空闲端口失败 host=$host: ${t.message}")
        null
    }
}

/** 极简 TCP 转发器：LAN_IP:forwardPort → 127.0.0.1:localPort（原样透传 HTTP/WebSocket）。 */
internal class LanForwarder(private val config: RemoteLanConfig) : Closeable {
    private val running = AtomicBoolean(false)
    private var server: ServerSocket? = null
    private var acceptThread: Thread? = null
    private val sockets = Collections.synchronizedSet(HashSet<Socket>())

    fun start() {
        if (!running.compareAndSet(false, true)) return
        try {
            val s = ServerSocket()
            s.reuseAddress = true
            s.bind(InetSocketAddress(config.lanIp, config.forwardPort))
            server = s
            acceptThread = Thread({ acceptLoop(s) }, "lan-fwd-accept").apply { isDaemon = true; start() }
            Log.i("LanAccess", "TCP 转发已启动 ${config.lanIp}:${config.forwardPort} -> 127.0.0.1:${config.localPort}")
        } catch (t: Throwable) {
            running.set(false)
            runCatching { server?.close() }
            server = null
            throw IllegalStateException("局域网转发端口 ${config.lanIp}:${config.forwardPort} 绑定失败: ${t.message}", t)
        }
    }

    private fun acceptLoop(s: ServerSocket) {
        while (running.get() && !s.isClosed) {
            val client = try { s.accept() } catch (t: Throwable) { if (running.get()) Log.w("LanAccess", "accept 失败: ${t.message}"); break }
            sockets.add(client)
            Thread({ pipe(client) }, "lan-fwd-conn").apply { isDaemon = true; start() }
        }
    }

    private fun pipe(client: Socket) {
        var upstream: Socket? = null
        try {
            val up = Socket()
            upstream = up
            up.connect(InetSocketAddress("127.0.0.1", config.localPort), 5000)
            sockets.add(up)
            pump(client, up)
            pump(up, client)
        } catch (t: Throwable) {
            Log.w("LanAccess", "转发连接失败: ${t.message}")
            closeQuietly(client)
            runCatching { upstream?.close() }
        }
    }

    private fun pump(a: Socket, b: Socket) {
        Thread({
            try {
                val buf = ByteArray(16 * 1024)
                val input = a.getInputStream()
                val output = b.getOutputStream()
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    output.write(buf, 0, n)
                    output.flush()
                }
                runCatching { b.shutdownOutput() }
            } catch (_: Throwable) {
            } finally {
                closeQuietly(a)
                closeQuietly(b)
            }
        }, "lan-fwd-pump").apply { isDaemon = true; start() }
    }

    private fun closeQuietly(s: Socket) {
        runCatching { s.close() }
        sockets.remove(s)
    }

    override fun close() {
        if (!running.compareAndSet(true, false)) return
        runCatching { server?.close() }
        server = null
        synchronized(sockets) {
            for (s in sockets.toList()) runCatching { s.close() }
            sockets.clear()
        }
        acceptThread = null
    }
}
