package com.dsh.android

import android.content.Context
import java.io.File
import java.net.InetSocketAddress
import java.net.Socket

/**
 * 当前设备上是否已经有一条可用的特权通道（Shizuku / root / ADB）。
 *
 * 自动固定端口探测与周期守护只在「一条特权通道都没有」时才需要尝试：
 * 已经有 Shizuku、root，或已配对/已连接的 ADB 时，继续在后台反复探测
 * 5555 只会往运行日志里刷失败警告，却不会带来任何额外能力。
 *
 * 每次都现场读状态（不缓存），让守护循环在权限被授予/撤销后能立即跟上。
 */
internal object PrivilegeAvailability {
    /** 返回可用通道名（shizuku/root/adb）；没有任何特权通道时返回 null。 */
    fun active(context: Context): String? {
        // Shizuku / root 与设置页「特权权限」同源。
        val shell = runCatching { ShellPrivilege.status(context) }.getOrNull()
        if (shell?.available == true) return shell.via ?: "shell"

        val dshHome = File(context.filesDir, DshApplication.DSH_HOME_REL)
        val key = File(dshHome, "adbkey")
        val revoked = File(dshHome, "adbkey.revoked")
        if (key.isFile && !revoked.exists()) {
            val origin = runCatching { File(dshHome, "adbkey.origin").readText().trim() }.getOrNull()
            val trusted = File(dshHome, "adbkey.trusted").isFile
            if (origin == "imported" || origin == "paired" || trusted) return "adb"
        }

        // 当前无线调试端口还在监听：也视为 ADB 已连接。
        val port = runCatching {
            File(dshHome, WirelessDebugging.PORT_FILE).readText().trim().toInt()
        }.getOrNull()
        if (port != null && port > 0) {
            val alive = runCatching {
                Socket().use { s ->
                    s.connect(InetSocketAddress("127.0.0.1", port), 700)
                    true
                }
            }.getOrDefault(false)
            if (alive) return "adb-wireless"
        }
        return null
    }
}
