package com.dsh.android.runtime

/** Pure launch-template transformations shared by web, rescue and diagnostic commands. */
internal object ProotLaunch {
    fun quote(value: String): String = "'" + value.replace("'", "'\"'\"'") + "'"

    /**
     * Guest-side env file. Caller-supplied variables (API keys, socket names) must not ride in
     * argv: `ps -A` exposes the whole command line to shell/root, so a key there is a leak.
     * Values are single-quoted for `sh`; keys are validated so the file cannot inject commands.
     */
    fun envFileLines(values: Map<String, String>): List<String> = values.map { (key, value) ->
        require(Regex("[A-Za-z_][A-Za-z0-9_]*").matches(key)) { "Invalid env key: $key" }
        require(!value.contains('\n')) { "Env value must be single-line: $key" }
        "export $key=${quote(value)}"
    }

    fun template(
        source: List<String>,
        profile: String,
        originalPid: String,
        pid: String,
        patches: List<String>,
        command: List<String>? = null,
        envFile: String? = null,
        webOptions: List<List<String>> = emptyList(),
    ): List<String> {
        require(Regex("[A-Za-z0-9][A-Za-z0-9._-]*").matches(profile)) { "Invalid profile name" }
        val env = source.indexOf("{GUEST_ENV}")
        require(env >= 0 && source.count { it == "{GUEST_ENV}" } == 1) { "Missing guest env anchor" }
        require(source.count { it == "/usr/bin/env" } == 1) { "Missing env command anchor" }
        require(source.any { it.contains("{PATCHES}") }) { "Missing patches anchor" }
        require(source.drop(env + 1).take(2) == listOf("/bin/sh", "-c")) { "Unexpected guest command" }
        require(source.size == env + 4) { "Unexpected launch template tail" }
        val patchArgs = patches.joinToString(" ") { "--patch " + quote(it) }
        val source1 = envFile?.let { ". ${quote(it)}; " } ?: ""
        val script = if (command != null) {
            require(command.isNotEmpty())
            source1 + "echo \$\$ > ${quote(pid)}; exec " + command.joinToString(" ", transform = ::quote)
        } else {
            val old = "/usr/local/bin/dsh web {PATCHES}"
            val raw0 = source.last()
            require(raw0.contains(old) && raw0.contains(originalPid)) { "Unexpected web launch anchor" }
            val raw = if (webOptions.isEmpty()) raw0 else {
                val extra = webOptions.joinToString(" ") { args -> args.joinToString(" ", transform = ::quote) }
                val at = raw0.lastIndexOf(" --no-open")
                require(at >= 0) { "Unexpected web options anchor" }
                raw0.substring(0, at) + " " + extra + raw0.substring(at)
            }
            source1 + raw.replace(old, "/usr/local/bin/dsh --profile ${quote(profile)} {PATCHES}")
                .replace(originalPid, quote(pid))
                .replace("{PATCHES}", patchArgs)
        }
        return source.take(env + 1) + listOf("/bin/sh", "-c", script)
    }
}