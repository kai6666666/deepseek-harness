package com.dsh.android.engine

import android.util.Log
import java.io.File
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes

/**
 * PRoot link2symlink 的 L2S 仓库管理（vc222）。
 *
 * 教训（vc221 真机事故）：manifest 里 `PROOT_L2S_DIR` 指向 `{ROOTFS}/root/.l2s`。
 *   1. runtime 重解包会整目录抹掉 L2S ⇒ profile/node_modules 里上万条链接变死链；
 *   2. 主引擎（ProotHost）与特权通道（PrivilegedRunner）共用同一个目录，
 *      两边的 proot 会互相清理对方的链。
 *
 * 从 vc222 起：主引擎用 `$DSH_HOME/.l2s/main`，特权通道用 `$DSH_HOME/.l2s/priv`，
 * 并在首次启动前把旧目录的条目搬过去、把指向旧路径的链接改指新路径。
 */
object L2sStore {
    private const val TAG = "L2sStore"
    const val DIR_NAME = ".l2s"
    const val MAIN = "main"
    const val PRIV = "priv"

    private const val SAMPLE_LIMIT = 12

    data class Stats(val moved: Boolean, val rewrote: Int, val skipped: Int)

    data class Scan(
        val links: Int,
        val broken: Int,
        val brokenNodeModules: Int,
        val brokenSessions: Int,
        val brokenOther: Int,
        val samples: List<String>,
    ) {
        fun summary(): String =
            "links=$links broken=$broken nodeModules=$brokenNodeModules sessions=$brokenSessions other=$brokenOther"
    }

    fun mainDir(dshHome: File): File = File(File(dshHome, DIR_NAME), MAIN)
    fun privDir(dshHome: File): File = File(File(dshHome, DIR_NAME), PRIV)

    @Volatile private var ensured = false
    @Volatile private var lastStats: Stats? = null

    /**
     * 幂等：每个进程只在第一次启动前真跑一遍（之后直接返回缓存的结论）。
     * 调用点都在 proot spawn 之前（ProotHost.launch / PrivilegedRunner.startProcess）。
     */
    @Synchronized
    fun ensure(rootfs: File, dshHome: File): Stats {
        lastStats?.let { return it }
        val s = try {
            doEnsure(rootfs, dshHome)
        } catch (t: Throwable) {
            Log.w(TAG, "l2s迁移失败: ${t.message}")
            Stats(false, 0, 0)
        }
        ensured = true
        lastStats = s
        return s
    }

    private fun doEnsure(rootfs: File, dshHome: File): Stats {
        val old = File(rootfs, "root/.l2s")
        val new = mainDir(dshHome)
        new.parentFile?.mkdirs()
        privDir(dshHome).mkdirs()

        var moved = false
        if (!new.isDirectory && old.isDirectory) {
            moved = old.renameTo(new)
            if (moved) old.mkdirs()
            else Log.w(TAG, "l2s迁移：renameTo 失败 old=${old.absolutePath}")
        }
        if (!new.isDirectory) new.mkdirs()
        if (!old.isDirectory) old.mkdirs()

        var rewrote = 0
        var skipped = 0
        val oldPrefixes = listOf(old.absolutePath, old.canonicalPath)
            .map { it.trimEnd('/') + "/" }.distinct()
        val newRoot = new.canonicalPath.trimEnd('/')
        Files.walkFileTree(dshHome.toPath(), object : SimpleFileVisitor<Path>() {
            override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
                if (attrs.isSymbolicLink) {
                    val target = try { Files.readSymbolicLink(file).toString() } catch (_: Throwable) { null }
                    if (target != null) {
                        val prefix = oldPrefixes.firstOrNull { target.startsWith(it) }
                        if (prefix != null) {
                            val candidate = newRoot + "/" + target.substring(prefix.length)
                            val resolves = runCatching { Files.exists(Paths.get(candidate)) }.getOrDefault(false)
                            if (resolves) {
                                val ok = runCatching {
                                    Files.delete(file)
                                    Files.createSymbolicLink(file, Paths.get(candidate))
                                }.isSuccess
                                if (ok) rewrote++ else skipped++
                            } else skipped++
                        }
                    }
                }
                return FileVisitResult.CONTINUE
            }
        })

        val st = Stats(moved, rewrote, skipped)
        Log.i(TAG, "l2s迁移：moved=$moved rewrote=$rewrote skipped=$skipped")
        runCatching {
            File(File(dshHome, DIR_NAME), "migration.json").writeText(
                "{\"at\":${System.currentTimeMillis()},\"moved\":$moved,\"rewrote\":$rewrote,\"skipped\":$skipped}\n"
            )
        }
        return st
    }

    /** 全量扫一遍 `$DSH_HOME` 下的符号链接，统计断链并按位置分类。 */
    fun scan(dshHome: File): Scan {
        var links = 0
        var broken = 0
        var nm = 0
        var sessions = 0
        var other = 0
        val samples = ArrayList<String>()
        val root = dshHome.toPath()
        Files.walkFileTree(root, object : SimpleFileVisitor<Path>() {
            override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
                if (attrs.isSymbolicLink) {
                    links++
                    val target = try { Files.readSymbolicLink(file) } catch (_: Throwable) { null }
                    val resolved: Path? = if (target == null) null
                        else if (target.isAbsolute) target
                        else file.parent?.resolve(target)
                    val ok = resolved != null && runCatching { Files.exists(resolved) }.getOrDefault(false)
                    if (!ok) {
                        val rel = runCatching { root.relativize(file).toString() }.getOrElse { file.toString() }
                        val parts = rel.split('/')
                        // 隐藏目录（​.l2s 本体、.broken-*/ 隔离区、.git 等）不计入体检：
                        // 这些是垃圾/隔离盘，不是用户可见的断链。只统计真实数据路径。
                        if (parts.none { it.startsWith(".") }) {
                            broken++
                            val nmIdx = parts.indexOf("node_modules")
                            when {
                                nmIdx > 0 -> nm++
                                rel.startsWith("sessions/") -> sessions++
                                else -> other++
                            }
                            if (samples.size < SAMPLE_LIMIT) samples += rel
                        }
                    }
                }
                return FileVisitResult.CONTINUE
            }
        })
        return Scan(links, broken, nm, sessions, other, samples)
    }

    /**
     * 连扫两次取稳定值：真机实测 broken 计数出现过 133→0 的瞬时抖动
     * （proot 正在重建链接时读到了中间态）。两次不一致就再扫一次。
     */
    fun scanStable(dshHome: File, attempts: Int = 3, pauseMs: Long = 250): Scan {
        var last = scan(dshHome)
        var i = 1
        while (i < attempts) {
            Thread.sleep(pauseMs)
            val next = scan(dshHome)
            if (next.broken == last.broken && next.brokenNodeModules == last.brokenNodeModules) return next
            last = next
            i++
        }
        return last
    }
}
