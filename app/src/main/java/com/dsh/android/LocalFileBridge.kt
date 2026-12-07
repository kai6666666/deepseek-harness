package com.dsh.android

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.File

/**
 * R2 本地桥：把 DSH 工作区里的文件交给「手机上的其他 App」。
 *
 * 前端（mobile-ui 的 context-menu 合并层）通过 [com.dsh.android.web.PageBridge] 的四个方法调进来：
 *
 * ```text
 * saveLocalFile(url, name)          → 复制/下载到 Download/DSH，返回落盘绝对路径
 * saveLocalFileAs(url, name)        → ACTION_CREATE_DOCUMENT（结果回写由 Activity 侧处理，见 TODO）
 * openLocalFile(path)               → FileProvider 签 content:// → ACTION_VIEW → chooser
 * openLocalFileChooser(path)        → 优先 ACTION_SEND（分享面板），无应用可接再回落 VIEW
 * ```
 *
 * ⚠️ FileProvider 的 authority 必须与 AndroidManifest 里
 *    `android:authorities="${applicationId}.fileprovider"` 一致 —— 这里用
 *    `context.packageName + ".fileprovider"`，两个 flavor（com.dsh.android / com.dsh.webview）都不会写死。
 *
 * ⚠️ 路径白名单见 `res/xml/file_provider_paths.xml`：
 *    `cacheDir/shared-open/` 与 `/sdcard`（`external-path "."`）。
 *    少写 external-path 会踩 vc151 的坑：
 *    `SecurityException: UID … does not have permission to
 *     content://com.android.externalstorage.documents/…`
 *    —— DocumentsProvider 的 `document/…` URI 要求调用方持有 MANAGE_DOCUMENTS，宿主拿不到。
 */
object LocalFileBridge {

    private const val TAG = "DSH/LocalFile"
    private const val DOWNLOAD_SUBDIR = "DSH"

    /** 前端给的 url → 本地绝对路径。支持 `dsh-resource://file/…`、`file://…`、裸绝对路径。 */
    fun resolvePath(url: String): String? {
        val raw = url.trim()
        if (raw.isEmpty()) return null
        val path = when {
            raw.startsWith("dsh-resource://file/") -> raw.removePrefix("dsh-resource://file/")
            raw.startsWith("file://") -> raw.removePrefix("file://")
            else -> raw
        }
        val decoded = runCatching { Uri.decode(path) }.getOrDefault(path)
        return decoded.ifEmpty { null }
    }

    fun mimeOf(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        if (ext.isEmpty()) return "application/octet-stream"
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }

    /** 只留文件名本身，去掉路径分隔符与控制字符（前端传来的 name 可能带 `/`）。 */
    fun sanitize(name: String): String {
        val base = name.replace('\\', '/').substringAfterLast('/')
        val cleaned = base.replace(Regex("[\\u0000-\\u001f:*?\"<>|]"), "_").trim()
        return cleaned.ifEmpty { "dsh-file" }
    }

    /** 复制/下载到 `Download/DSH`，返回落盘后的绝对路径；失败返回 null。 */
    fun saveToDownloads(context: Context, url: String, name: String): String? {
        val path = resolvePath(url) ?: return null
        val src = File(path)
        if (!src.isFile) {
            Log.w(TAG, "源文件不存在: $path")
            return null
        }
        val safe = sanitize(name.ifBlank { src.name })
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                saveViaMediaStore(context, src, safe)
            } else {
                saveViaPublicDir(src, safe)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "保存失败: ${t.message}", t)
            null
        }
    }

    /** Android 10+：MediaStore.Downloads（免存储权限，系统文件管理器直接可见）。 */
    private fun saveViaMediaStore(context: Context, src: File, name: String): String? {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mimeOf(name))
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + DOWNLOAD_SUBDIR)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
        try {
            resolver.openOutputStream(uri)?.use { out ->
                src.inputStream().use { it.copyTo(out) }
            } ?: return null
        } catch (t: Throwable) {
            runCatching { resolver.delete(uri, null, null) }
            throw t
        }
        val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
        resolver.update(uri, done, null, null)
        val dir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            DOWNLOAD_SUBDIR,
        )
        // MediaStore 会做重名去重（xxx (1).txt），但返回给前端的路径要可读 —— 这里以「预计路径」回报
        return File(dir, name).absolutePath
    }

    /** Android 8/9：直接写公共 Download/DSH（重名自动加 (n)）。 */
    private fun saveViaPublicDir(src: File, name: String): String {
        val dir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            DOWNLOAD_SUBDIR,
        )
        if (!dir.isDirectory && !dir.mkdirs()) throw IllegalStateException("无法创建 $dir")
        var target = File(dir, name)
        var i = 1
        while (target.exists()) {
            val stem = name.substringBeforeLast('.', name)
            val ext = if (name.contains('.')) "." + name.substringAfterLast('.') else ""
            target = File(dir, "$stem ($i)$ext")
            i++
        }
        src.inputStream().use { input -> target.outputStream().use { input.copyTo(it) } }
        return target.absolutePath
    }

    /** 用 FileProvider 签 `content://` URI；文件不在白名单内返回 null。 */
    fun uriFor(context: Context, file: File): Uri? = try {
        FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
    } catch (t: Throwable) {
        Log.w(TAG, "FileProvider 签 URI 失败: ${file.absolutePath} → ${t.message}")
        null
    }

    /* ── ⑦「另存为」：ACTION_CREATE_DOCUMENT + 结果回写 ─────────────────────────
       两步分开放，因为中间隔着一次用户交互：
         1) createDocumentIntent(name, mime) → 主线程 launch，用户挑目录
         2) copyToUri(context, srcUrl, targetUri) → 用户选完后把源文件写进目标 URI
       目标 URI 由 SAF 授予写权限（FLAG_GRANT_WRITE_URI_PERMISSION 由系统给），
       不需要任何存储权限，也不用 MediaStore。 */

    /** 构造「另存为」的 SAF 建文档 Intent。mime 为空时按文件名推。 */
    fun createDocumentIntent(name: String, mime: String? = null): Intent {
        val safe = sanitize(name)
        val type = mime?.takeIf { it.isNotBlank() } ?: mimeOf(safe)
        return Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            this.type = type
            putExtra(Intent.EXTRA_TITLE, safe)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    /** 把 [url]（`dsh-resource://file/…` / `file://…` / 绝对路径）写进 SAF 目标 [target]。 */
    fun copyToUri(context: Context, url: String, target: Uri): Boolean {
        val path = resolvePath(url) ?: return false
        val src = File(path)
        if (!src.isFile) {
            Log.w(TAG, "另存为源文件不存在: $path")
            return false
        }
        return try {
            val out = context.contentResolver.openOutputStream(target, "wt")
            if (out == null) {
                Log.w(TAG, "另存为打不开输出流: $target")
                return false
            }
            out.use { src.inputStream().use { input -> input.copyTo(it) } }
            Log.i(TAG, "另存为完成 $target ← $path (${src.length()} B)")
            true
        } catch (t: Throwable) {
            Log.w(TAG, "另存为写盘失败: $target ← $path", t)
            false
        }
    }

    /** ACTION_VIEW + createChooser（系统「打开方式 / 选择应用」面板）。**必须在主线程调**。 */
    fun openFile(activity: Activity, path: String): Boolean {
        val file = File(path)
        if (!file.exists()) {
            Log.w(TAG, "文件不存在: $path")
            return false
        }
        val uri = uriFor(activity, file) ?: return false
        val view = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeOf(file.name))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        Log.i(TAG, "ACTION_VIEW $uri (${mimeOf(file.name)}) src=$path")
        return launch(activity, view, "打开")
    }

    /**
     * ACTION_VIEW + chooser —— 与 [openFile] **完全同义**。
     *
     * 历史背景：vc162 之前这里走的是 `ACTION_SEND`（分享面板），与 ④「用手机应用打开」
     * 的语义（系统「打开方式」面板）不符。vc163 起统一为 VIEW，`ACTION_SEND` 只留给
     * ③「分享」= [shareFile]。
     */
    fun openChooser(activity: Activity, path: String): Boolean = openFile(activity, path)

    /**
     * ACTION_SEND + createChooser（系统「分享」面板）。**必须在主线程调**。
     *
     * 直接对**工作区原文件**签 content:// URI —— 不复制到 Download。
     * [name] 只用于日志与 MIME 推断（前端传来的可能带路径）。
     */
    fun shareFile(activity: Activity, url: String, name: String): Boolean {
        val path = resolvePath(url) ?: return false
        val file = File(path)
        if (!file.isFile) {
            Log.w(TAG, "分享源文件不存在: $path")
            return false
        }
        val uri = uriFor(activity, file) ?: return false
        val mime = mimeOf(sanitize(name.ifBlank { file.name }))
        val send = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, uri)
            /* clipData 一起给：部分接收方（微信 / QQ / MIUI 互传）只读 clipData。 */
            clipData = android.content.ClipData.newUri(activity.contentResolver, file.name, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        Log.i(TAG, "ACTION_SEND $uri ($mime) src=$path")
        return launch(activity, send, "分享")
    }

    private fun launch(activity: Activity, intent: Intent, label: String): Boolean = try {
        activity.startActivity(Intent.createChooser(intent, label))
        true
    } catch (t: Throwable) {
        Log.w(TAG, "$label 失败: ${t.message}")
        false
    }
}