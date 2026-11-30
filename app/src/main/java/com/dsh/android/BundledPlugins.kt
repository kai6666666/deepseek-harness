package com.dsh.android

import android.content.Context
import android.util.Log
import com.dsh.android.runtime.ProotHost
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * 随包插件的一次性安装器。
 *
 * APK 里带三份 npm 风格 tgz + manifest；首次启动把它们用官方插件链装进 profile：
 *
 *   dsh plugin --profile web add file:<tgz>
 *
 * 装完之后完全由 DSH 官方插件页管理：
 *   · 启用 / 关闭 → 插件页写 disabled，本类不干预
 *   · 卸载       → profile 依赖消失；本类检测到后写入 removed，永不自动装回
 *   · 升级       → 只有“仍是我们装的那个版本”才允许随包升级；
 *                  用户手动换过版本就转为 user-managed，不再覆盖
 *
 * 状态文件：$DSH_HOME/bundled-plugins-state.json
 */
internal object BundledPlugins {
    private const val TAG = "BundledPlugins"
    private const val ASSET_DIR = "bundled-plugins"
    private const val PROFILE = "web"
    private const val STATE_FILE = "bundled-plugins-state.json"
    private const val INSTALL_TIMEOUT_MS = 180_000L

    private data class Entry(
        val name: String,
        val version: String,
        val asset: String,
        val sha256: String,
        val default: Boolean,
    )

    private data class Installed(
        val version: String,
        /** true = 仍是我们随包装的那个版本，可随包升级；false = 用户换过版本，只保留卸载墓碑。 */
        val bundled: Boolean,
    )

    fun provision(context: Context, dshHome: File, host: ProotHost): Boolean {
        val manifest = runCatching { readManifest(context) }.getOrElse {
            Log.w(TAG, "读取 bundled-plugins/manifest.json 失败: ${it.message}")
            return false
        }
        if (manifest.isEmpty()) return true

        prepareAssets(context, dshHome, manifest)

        val stateFile = File(dshHome, STATE_FILE)
        val state = runCatching { JSONObject(stateFile.readText()) }.getOrElse { JSONObject() }
        val initialized = state.optBoolean("initialized", false)
        val installed = state.optJSONObject("installed") ?: JSONObject()
        val removed = state.optJSONArray("removed") ?: JSONArray()

        fun removedSet(): MutableSet<String> {
            val set = LinkedHashSet<String>()
            for (i in 0 until removed.length()) set += removed.optString(i)
            return set
        }

        val removedNames = removedSet()
        val deps = profileDependencies(dshHome)
        var changed = false
        var ok = true

        fun record(name: String, version: String, bundled: Boolean) {
            installed.put(name, JSONObject()
                .put("version", version)
                .put("bundled", bundled))
            changed = true
        }

        for (entry in manifest) {
            if (!entry.default) continue
            val depPresent = deps.has(entry.name)
            val nodeVersion = installedVersion(dshHome, entry.name)
            val prev = installed.optJSONObject(entry.name)?.let {
                Installed(it.optString("version"), it.optBoolean("bundled", false))
            }

            if (depPresent) {
                // 用户手动装回来了：清墓碑，转为 user-managed。
                if (removedNames.remove(entry.name)) {
                    Log.i(TAG, "${entry.name} 已被用户手动重装，清除 tombstone")
                    record(entry.name, nodeVersion, false)
                    // 手动重装即视为用户接管；本次不要紧接着走随包升级。
                    continue
                }
                if (prev == null) {
                    // 设备上原本就有的插件（例如旧版市场 / 用户自装 app-pet）：直接接管，
                    // 但不覆盖版本；bundled=false 表示以后不随包升级。
                    if (nodeVersion.isEmpty()) {
                        Log.w(TAG, "${entry.name} 依赖存在但 node_modules 缺失，按随包版本修复")
                        if (install(context, dshHome, host, entry)) record(entry.name, entry.version, true) else ok = false
                    } else {
                        record(entry.name, nodeVersion, false)
                    }
                    continue
                }
                if (nodeVersion.isEmpty()) {
                    if (prev.bundled) {
                        Log.w(TAG, "${entry.name} 随包版本文件缺失，尝试修复")
                        if (install(context, dshHome, host, entry)) record(entry.name, entry.version, true) else ok = false
                    } else {
                        Log.w(TAG, "${entry.name} 是用户管理版本但文件缺失，保留现状等待用户处理")
                    }
                    continue
                }
                if (prev.bundled && nodeVersion != prev.version) {
                    // 用户手动换了版本：退出随包升级通道，但保留记录用于卸载检测。
                    Log.i(TAG, "${entry.name} 版本被用户改为 $nodeVersion，停止随包升级")
                    record(entry.name, nodeVersion, false)
                    continue
                }
                if (!prev.bundled && nodeVersion != prev.version) {
                    record(entry.name, nodeVersion, false)
                    continue
                }
                if (prev.bundled && compareVersion(entry.version, prev.version) > 0) {
                    Log.i(TAG, "随包升级 ${entry.name}: ${prev.version} → ${entry.version}")
                    if (install(context, dshHome, host, entry)) {
                        record(entry.name, entry.version, true)
                    } else {
                        ok = false
                    }
                }
                continue
            }

            // 依赖不存在：先判断是「用户卸载」还是「新增默认插件」。
            if (prev != null) {
                removedNames += entry.name
                installed.remove(entry.name)
                changed = true
                Log.i(TAG, "${entry.name} 已被用户卸载，写入 tombstone，不再自动安装")
                continue
            }
            if (removedNames.contains(entry.name)) continue

            // 没有状态记录也没有 tombstone：首次安装，或 App 升级后新增的默认插件。
            Log.i(TAG, "安装随包插件 ${entry.name} ${entry.version}")
            if (install(context, dshHome, host, entry)) {
                record(entry.name, entry.version, true)
            } else {
                ok = false
            }
        }

        // 只要有任何状态变化就落盘：某个插件失败不能把其他插件的成功记录一起丢掉。
        // initialized 记录「本轮是否全部成功」；失败项没有 installed 记录，下次启动会继续重试。
        val nextInitialized = ok
        if (changed || nextInitialized != initialized) {
            val out = JSONObject()
                .put("initialized", nextInitialized)
                .put("installed", installed)
                .put("removed", JSONArray(removedNames.toList()))
            writeState(stateFile, out)
        }
        return ok
    }

    private fun writeState(stateFile: File, out: JSONObject) {
        val text = out.toString(2) + "\n"
        runCatching {
            stateFile.parentFile?.mkdirs()
            val tmp = File(stateFile.parentFile, stateFile.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(stateFile)) {
                stateFile.writeText(text)
                tmp.delete()
            }
        }.onFailure { Log.w(TAG, "写入状态失败: ${it.message}") }
    }

    /** 清掉旧版 App 解压出来的插件目录与 overlay；插件本身已改由 pnpm 管理。 */
    fun cleanupLegacy(dshHome: File) {
        listOf(
            "market",
            "agnes-multimodal",
            "market.patch.yml",
            "agnes-multimodal.patch.yml",
        ).forEach { name ->
            val f = File(dshHome, name)
            if (f.exists() && f.deleteRecursively()) Log.i(TAG, "已清理旧内置插件残留: $name")
        }
    }

    private fun readManifest(context: Context): List<Entry> {
        val text = context.assets.open("$ASSET_DIR/manifest.json").bufferedReader().use { it.readText() }
        val arr = JSONObject(text).optJSONArray("plugins") ?: JSONArray()
        val out = ArrayList<Entry>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val name = o.optString("name").trim()
            val version = o.optString("version").trim()
            val asset = o.optString("file").trim()
            val sha = o.optString("sha256").trim()
            if (name.isEmpty() || version.isEmpty() || asset.isEmpty() || sha.isEmpty() ||
                asset != File(asset).name || asset.contains("..")) {
                Log.w(TAG, "忽略非法 manifest 条目: name=$name file=$asset")
                continue
            }
            out += Entry(
                name = name,
                version = version,
                asset = asset,
                sha256 = sha,
                default = o.optBoolean("default", true),
            )
        }
        return out
    }

    private fun profileDependencies(dshHome: File): JSONObject {
        val pkg = File(dshHome, "profiles/$PROFILE/package.json")
        if (!pkg.isFile) return JSONObject()
        return runCatching {
            JSONObject(pkg.readText()).optJSONObject("dependencies") ?: JSONObject()
        }.getOrElse { JSONObject() }
    }

    private fun installedVersion(dshHome: File, name: String): String {
        val pkg = File(dshHome, "profiles/$PROFILE/node_modules/$name/package.json")
        if (!pkg.isFile) return ""
        return runCatching { JSONObject(pkg.readText()).optString("version") }.getOrDefault("")
    }

    private fun installedName(dshHome: File, name: String): String {
        val pkg = File(dshHome, "profiles/$PROFILE/node_modules/$name/package.json")
        if (!pkg.isFile) return ""
        return runCatching { JSONObject(pkg.readText()).optString("name") }.getOrDefault("")
    }

    private fun debug(dshHome: File, line: String) {
        runCatching {
            File(dshHome, "bundled-plugins-install.log").appendText(line + "\n")
        }
    }

    private fun prepareAssets(context: Context, dshHome: File, manifest: List<Entry>) {
        val dir = File(dshHome, ASSET_DIR)
        dir.mkdirs()
        for (entry in manifest) {
            val target = File(dir, entry.asset)
            val needsCopy = !target.isFile || target.length() == 0L ||
                (entry.sha256.isNotEmpty() && !sha256(target).equals(entry.sha256, ignoreCase = true))
            if (!needsCopy) continue
            runCatching {
                context.assets.open("$ASSET_DIR/${entry.asset}").use { input ->
                    target.outputStream().use { output -> input.copyTo(output) }
                }
                Log.i(TAG, "已展开随包插件资产 ${entry.asset} (${target.length()} B)")
            }.onFailure { Log.w(TAG, "展开 ${entry.asset} 失败: ${it.message}") }
        }
    }

    private fun install(context: Context, dshHome: File, host: ProotHost, entry: Entry): Boolean {
        val tgz = File(File(dshHome, ASSET_DIR), entry.asset)
        if (!tgz.isFile || tgz.length() == 0L) {
            Log.w(TAG, "${entry.name}: 资产缺失 ${tgz.absolutePath}")
            return false
        }
        val digest = sha256(tgz)
        if (entry.sha256.isNotEmpty() && !digest.equals(entry.sha256, ignoreCase = true)) {
            Log.w(TAG, "${entry.name}: sha256 不匹配（期望 ${entry.sha256.take(16)}…，实际 ${digest.take(16)}…）")
            return false
        }
        // ⚠️ 必须用 /data/data/<pkg>/files 这一别名，不能用 filesDir.absolutePath。
        // 真机上 filesDir 给的是 /data/user/0/...，而现有 profile 的 pnpm store 是在
        // /data/data/... 下建的；pnpm 按字符串比较 store 路径，两者不等就直接报
        // ERR_PNPM_UNEXPECTED_STORE，插件一个都装不上。
        val dataRoot = "/data/data/${context.packageName}/files"
        val guestDshHome = "$dataRoot/home/.dsh"
        val guestTgz = "$guestDshHome/$ASSET_DIR/${entry.asset}"
        val env = buildMap {
            put("HOME", "$dataRoot/home")
            put("DSH_HOME", guestDshHome)
            put("DSH_USER_HOME", "$dataRoot/home")
            put("DSH_FILES", dataRoot)
            put("TMPDIR", "$dataRoot/runtime/rootfs/tmp")
            put("PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin")
            put("NODE_PATH", "/opt/dsh/node_modules")
            put("LANG", "C.UTF-8")
        }
        debug(dshHome, "[${entry.name}] start cmd=plugin add file:$guestTgz")
        val cmd = listOf(
            "/usr/local/bin/node",
            "/opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js",
            "plugin", "--profile", PROFILE, "add", "file:$guestTgz",
        )
        return try {
            val proc = host.startCommand(cmd, env, mergeError = true)
            val out = StringBuilder()
            val reader = Thread {
                runCatching {
                    proc.inputStream.bufferedReader().forEachLine { out.append(it).append('\n') }
                }
            }.apply { isDaemon = true; start() }
            val finished = proc.waitFor(INSTALL_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            if (!finished) {
                proc.destroyForcibly()
                reader.join(1500)
                debug(dshHome, "[${entry.name}] timeout after ${INSTALL_TIMEOUT_MS}ms")
                Log.w(TAG, "${entry.name}: 安装超时")
                return false
            }
            reader.join(1500)
            val code = proc.exitValue()
            debug(dshHome, "[${entry.name}] rc=$code output=${out.toString().take(2000)}")
            if (code != 0) {
                Log.w(TAG, "${entry.name} 安装失败 rc=$code: ${out.toString().takeLast(600)}")
                return false
            }
            // pnpm 返回 0 不等于依赖真的进了 profile：必须回读 package.json 与
            // node_modules/<name>/package.json，否则会把「假成功」记成 bundled。
            val depOk = profileDependencies(dshHome).has(entry.name)
            val actualVersion = installedVersion(dshHome, entry.name)
            val actualName = installedName(dshHome, entry.name)
            debug(dshHome, "[${entry.name}] verify dep=$depOk name=$actualName version=$actualVersion")
            if (!depOk || actualVersion != entry.version || actualName != entry.name) {
                Log.w(TAG, "${entry.name} 安装回读失败：dep=$depOk name=$actualName version=$actualVersion")
                false
            } else {
                Log.i(TAG, "${entry.name} 安装完成（已回读校验）")
                true
            }
        } catch (t: Throwable) {
            Log.w(TAG, "${entry.name} 安装异常: ${t.message}")
            false
        }
    }

    private fun sha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    /** 只比较数字段；1.0.10 > 1.0.9。非数字后缀直接忽略。 */
    private fun compareVersion(a: String, b: String): Int {
        fun parts(v: String) = v.split('.', '-', '+').map {
            it.takeWhile(Char::isDigit).toIntOrNull() ?: 0
        }
        val x = parts(a)
        val y = parts(b)
        for (i in 0 until maxOf(x.size, y.size)) {
            val dx = x.getOrElse(i) { 0 }
            val dy = y.getOrElse(i) { 0 }
            if (dx != dy) return dx.compareTo(dy)
        }
        return 0
    }
}