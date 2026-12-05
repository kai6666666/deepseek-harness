/**
 * dsh-android-mobile —— 宿主半（host half）。
 *
 * ## 这个文件承担两件事
 *
 * ① 移动端 UI 适配的**全部实现**在客户端半（`lib/client.js`），它由
 *    `@deepseek-ai/dsh-client-modules` 按本包 `package.json` 的 `dsh.client`
 *    声明自动编入浏览器侧，不需要宿主半做任何事。
 *    但包必须有一个 Node 侧入口：`main` 指向的模块会被 Cordis 真正 import，
 *    而 `lib/client.js` 是浏览器代码（顶层引用 `window.__ModuleLoader__`），
 *    在 Node 里 import 会当场抛 `window is not defined`。所以本文件同时是那个入口。
 *
 * ② **uid 2000 特权能力的状态探测接口**（`GET /api/dsh-android/privileged`）。
 *    设置页的「特权权限」分节（客户端半注册的 `settings.section`）要靠它显示
 *    实时状态。浏览器进程拿不到 `process.env` / 文件系统，所以这一半必须在宿主侧。
 *
 * ## 为什么这个接口返回的是「端到端跑一次」而不是「文件在不在」
 *
 * 特权通道有两级降级（见 AGENTS.md ⑪）：
 *   · 第一级 —— 通道资产缺失 → `shell` 工具根本不注册；
 *   · 第二级 —— 密钥没授权/5555 没监听 → runner **静默回落**成 app 身份执行，
 *     命令照样跑、退出码照样 0。
 *
 * 第二级是静默的：只查「`adbkey` 文件在不在」会得到**假阳性** —— 密钥文件可能
 * 存在但没被 adbd 授权（设备 `adb_keys` 里没有对应公钥），那时文件在、通道却
 * 拿不到 uid 2000。所以真正的判据只有一条：**实跑 `id -u`，看它回什么**。
 * 文件存在性只作为定位问题用的分解信息。
 *
 * 探测会顺带触发 runner 的密钥导入（首次运行时从 `/sdcard/dsh_adbkey` 搬进
 * `$DSH_HOME/adbkey` 并删除中转文件），所以设置页点一次「重新检测」就等于
 * 完成了引导的最后一步。
 *
 * @module dsh-android-mobile
 */

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, openSync, writeSync, closeSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFile, stat } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const name = 'dsh-android-mobile';

/**
 * 状态接口挂在 web 组合的 HTTP 载体上，所以依赖 `webServer`。
 *
 * ⚠️ 这只影响**宿主半**：客户端半由 `dsh-client-modules` 独立扫描 `dsh.client`
 * 声明编入，宿主半激活与否都不影响「特权权限」分节照常注册。
 * 极端情况下（无 webServer 的部署）接口 404，设置页显示「无法获取状态」。
 *
 * @type {string[]}
 */
export const inject = ['webServer'];

/** 状态接口路径。exact 路由优先于 `/api` 前缀，所以不会被 RPC 通道截走。 */
const ROUTE = '/api/dsh-android/privileged';


/**
 * 探测超时。
 *
 * ⚠️ **这个值必须覆盖 runner 最坏的一条路径**，否则设置页会拿到「探测超时」而不是
 * 真正的原因 —— 而「告诉用户到底哪里不对」正是这个接口存在的理由。
 *
 * 最坏路径 = 通道 1 秒退（ECONNREFUSED）→ 通道 1.5 的 `switchToTcp`：
 *   · 读无线调试端口文件，最多 5 秒重试窗口；
 *   · `adb start-server` + `adb connect`（内置 adb 冷启动本身要 1~2 秒）；
 *   · `adb tcpip 5555` 之后**最多 20 秒**轮询确认 `id -u` 真能拿到 2000
 *     （adbd 重启常超过 6 秒，这里必须给足，见 runner 的 `TCPIP_VERIFY_BUDGET_MS`）。
 * 合计约 30 秒，取 45 秒留余量。
 *
 * 稳态下（5555 正常）这一次探测只花几百毫秒 —— 大预算只在出问题时才被用到，
 * 而那时用户恰恰**需要**等出一个明确结论。
 */
const PROBE_TIMEOUT_MS = 45000;

/** runner 打在 stderr 上的前缀，与 `assets/dsh-android-shell.mjs` 的 `TAG` 一致。 */
const TAG = '[dsh-adb]';

/**
 * 诊断：本包 client.js 的实际情况（放在 TAG 之后，避免 TDZ）。
 *
 * 为什么需要它：`@deepseek-ai/dsh-client-modules` 按**包版本**把 client.js 编进浏览器
 * bundle。只改 client.js 而不 bump `package.json` 的 version 时，引擎会复用旧编译产物 ——
 * 现象是「服务端文件明明是新的、页面里却没有这段代码」（vc96/vc97 真机踩过）。
 */
const HOST_CLIENT_VERSION = '1.0.1';
try {
    const clientFile = path.join(path.dirname(new URL(import.meta.url).pathname), 'client.js');
    const clientStat = await stat(clientFile);
    console.log(`${TAG} host half: client.js=${clientFile} bytes=${clientStat.size} pkgVersion=${HOST_CLIENT_VERSION}`);
} catch (error) {
    console.log(`${TAG} host half: client.js 探测失败 ${error && error.message}`);
}

/** runner 回落成 app 身份时的 stderr 文案（原因在中文括号里）。 */
const FALLBACK_RE = /uid 2000 不可用（(.+?)）/;

/**
 * runner 那条机器可读的失败分类行：`[dsh-adb] 诊断: kind=xxx key=… legacy=… wireless=…`。
 *
 * ⚠️ **必须与 `assets/dsh-android-shell.mjs` 的输出逐字对应。** 那边的 `kind`
 * 取值由 `classifyFallback()` 决定，改一边而另一边不改会让设置页静默退回通用引导
 * （不会报错，只是不再给出针对性的下一步）。
 */
const DIAG_KIND_RE = /诊断: kind=([a-z-]+)/;

/**
 * 端口是否**真的在监听**。
 *
 * 判据与 Kotlin 侧 `AdbMdns.isPortInUse()` 同构，但方向相反、更适合这里：
 * 那边是「bind 失败 = adbd 在听」，这边直接 **connect 一次**——无线调试的
 * TLS 端口接受 TCP 连接（TLS 握手之后才发生），连得上就说明 adbd 真的在听。
 *
 * ⚠️ **不能只看端口文件里有没有值**：无线调试一关，`onServiceLost` 未必来得及
 * 清文件（进程可能已被冻结），文件里的陈旧端口会让设置页显示绿灯。真机实测
 * 撞到过：无线调试关着、35589 早已没人监听，界面却报「无线端口 35589」。
 *
 * @param {number} port - 待验证的端口。
 * @returns {Promise<boolean>} 是否有人监听。
 */
function portAlive(port) {
	return new Promise((resolve) => {
		const sock = net.connect({ host: '127.0.0.1', port });
		const done = (ok) => {
			sock.removeAllListeners();
			sock.destroy();
			resolve(ok);
		};
		sock.setTimeout(700);
		sock.on('connect', () => done(true));
		sock.on('error', () => done(false));
		sock.on('timeout', () => done(false));
	});
}

/**
 * 引擎的 `$DSH_HOME`。
 * @returns {string} 绝对路径。
 */
function homeDir() {
	const home = process.env.DSH_HOME;
	if (typeof home === 'string' && home !== '') return home;
	return path.join(os.homedir(), '.dsh');
}

/**
 * uid 2000 执行通道的落盘路径。
 *
 * 优先用启动时注入的 `DSH_PRIV_RUNNER`；缺失时按 `EngineManager` 的布局回推
 * （`$DSH_HOME` = `<filesDir>/home/.dsh`，runner 在 `<filesDir>/dsh-android-shell.mjs`，
 * 所以从 `$DSH_HOME` 上溯两级）。
 *
 * @param {string} home - 引擎的 `$DSH_HOME`。
 * @returns {string} runner 的绝对路径。
 */
function runnerPath(home) {
	const explicit = process.env.DSH_PRIV_RUNNER;
	if (typeof explicit === 'string' && explicit !== '') return explicit;
	return path.resolve(home, '..', '..', 'dsh-android-shell.mjs');
}

/**
 * `stat` 一个普通文件，失败（不存在/目录/权限）一律给 `null`。
 * @param {string} target - 待查路径。
 * @returns {Promise<{size: number, mtimeMs: number}|null>} 文件信息或 `null`。
 */
async function statFile(target) {
	try {
		const info = await stat(target);
		return info.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null;
	} catch {
		return null;
	}
}

/**
 * 跑一次 runner 并收齐输出。**不做回落判断**，只如实返回。
 * @param {string} runner - runner 的绝对路径。
 * @param {string} command - 交给 runner 的命令。
 * @param {string} home - 引擎的 `$DSH_HOME`。
 * @returns {Promise<{stdout: string, stderr: string, code: number|null, timedOut: boolean}>} 执行结果。
 */
function runRunner(runner, command, home) {
	return new Promise((resolve) => {
		let settled = false;
		const done = (value) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(value);
		};
		let child;
		try {
			child = spawn(process.execPath, [runner, command], {
				// ⚠️ 必须显式给 DSH_HOME：runner 靠它定位 adbkey，缺了就静默回落。
				env: { ...process.env, DSH_HOME: home },
				stdio: ['ignore', 'pipe', 'pipe'],
			});
		} catch (error) {
			resolve({ stdout: '', stderr: String(error?.message ?? error), code: null, timedOut: false });
			return;
		}
		let stdout = '';
		let stderr = '';
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill('SIGKILL');
		}, PROBE_TIMEOUT_MS);
		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
		});
		child.on('error', (error) => {
			done({ stdout, stderr: `${stderr}${error?.message ?? error}`, code: null, timedOut });
		});
		child.on('close', (code) => {
			done({ stdout, stderr, code, timedOut });
		});
	});
}

/**
 * 端到端探测一次特权能力。
 * @returns {Promise<object>} 可直接 JSON 序列化的状态快照。
 */
async function probe() {
	const home = homeDir();
	const runner = runnerPath(home);
	const keyPath = path.join(home, 'adbkey');

	const runnerStat = await statFile(runner);
	const keyBefore = await statFile(keyPath);

	/** @type {any} */
	const snapshot = {
		home,
		runner: { path: runner, ok: runnerStat !== null, size: runnerStat?.size ?? 0 },
		key: {
			path: keyPath,
			ok: keyBefore !== null,
			size: keyBefore?.size ?? 0,
			mtimeMs: keyBefore?.mtimeMs ?? 0,
			importedNow: false,
			origin: null,
		},
		identity: { ok: false, uid: null, reason: '', channel: 'none', kind: 'unknown', log: [] },
	};

	if (runnerStat === null) {
		snapshot.identity.reason = '执行通道文件不存在，无法探测';
		snapshot.identity.kind = 'no-runner';
		return snapshot;
	}

	const result = await runRunner(runner, 'id -u', home);
	const uid = result.stdout.trim();

	// runner 的 `[dsh-adb] …` 行是给用户看的原因（密钥导入、回落原因），原样带上。
	snapshot.identity.log = result.stderr
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith(TAG));

	// 这次实际走的是哪条通道 —— 从 runner 自己打的 `通道: …` 行里读，不额外探测。
	// 只有 legacy 5555 那条**不依赖无线调试开关**，所以设置页要能区分出来，
	// 否则用户看到「已就绪」也不知道关了无线调试会不会断。
	//
	// ⚠️ Shizuku 那条更特殊：它**连 adbd 都不需要**（不依赖 5555、不依赖无线调试、
	//    也不校验 adbkey）。对 Android 10 及以下它就是唯一免 PC 的出路，
	//    所以必须单独认出来并显示 —— 否则用户看到「已就绪」会以为还得靠电脑。
	snapshot.identity.channel = 'none';
	if (/通道: Shizuku/.test(result.stderr)) snapshot.identity.channel = 'shizuku';
	else if (/通道: legacy/.test(result.stderr)) snapshot.identity.channel = 'legacy';
	else if (/通道: 无线调试/.test(result.stderr)) snapshot.identity.channel = 'wireless';

	if (uid === '2000') {
		snapshot.identity.ok = true;
		snapshot.identity.uid = '2000';
	} else {
		const fallback = FALLBACK_RE.exec(result.stderr);
		snapshot.identity.uid = uid === '' ? null : uid;
		snapshot.identity.reason = fallback !== null
			? fallback[1]
			: result.timedOut
				? `探测超时（${PROBE_TIMEOUT_MS / 1000} 秒）`
				: uid === ''
					? '执行通道没有返回身份'
					: `实际身份是 uid ${uid}，没有拿到 uid 2000`;
		// ⚠️ **机器可读的失败分类**，来自 runner 那条 `诊断: kind=… key=… …` 行。
		//
		// 上面那句 `reason` 是给人看的（且受 `FALLBACK_RE` 的非贪婪匹配限制，
		// 只能是一句话），而设置页需要据此决定**该给用户哪个按钮** —— 靠中文
		// 文案去猜分支太脆（改一个字就失效），所以 runner 额外打了一条结构化行。
		//
		// 取值见 `assets/dsh-android-shell.mjs` 的 `classifyFallback()`：
		//   no-key / key-revoked / key-unauthorized / adb-missing / key-blocked
		//   / wireless-stale / no-channel / unknown
		// 没拿到（老版本 runner、或异常退出）时保持 'unknown'，客户端会退回
		// 现在的通用引导，不会因为多了个字段就显示空白。
		const kind = DIAG_KIND_RE.exec(result.stderr);
		if (kind !== null) snapshot.identity.kind = kind[1];
		else if (result.timedOut) snapshot.identity.kind = 'timeout';
	}

	// 密钥可能是**这次探测**才导入的（runner 首次运行会搬运中转文件），复查一次。
	const keyAfter = await statFile(keyPath);
	if (keyAfter !== null) {
		snapshot.key.ok = true;
		snapshot.key.size = keyAfter.size;
		snapshot.key.mtimeMs = keyAfter.mtimeMs;
		snapshot.key.importedNow = keyBefore === null;
	}

	// 密钥**来源**：`imported`（从 PC 中转文件搬进来，设备已信任，直接能用）
	// 还是 `generated`（App 现场生成，**设备尚未信任，必须先配对**）。
	//
	// ⚠️ 光看密钥文件在不在会误报 —— 两种情况都"有密钥"，但只有前者能直接拿到
	// uid 2000。来源由 runner 在写入密钥那一刻落盘到 `adbkey.origin`
	// （见 assets/dsh-android-shell.mjs 的 `markKeyOrigin()`），上面那次 `id -u`
	// 已经跑过 `ensureKey()`，所以此刻这个文件一定是最新的。
	snapshot.key.origin = null;
	try {
		const raw = (await readFile(path.join(home, 'adbkey.origin'), 'utf8')).trim();
		if (raw === 'imported' || raw === 'generated' || raw === 'paired') snapshot.key.origin = raw;
	} catch {
		// 老版本装出来的密钥没有这个标记，或者密钥还没生成 —— 交给 UI 兜底
	}

	// 无线调试（Android 11+）的端口：由 Kotlin 侧的 `NsdManager` 发现后写入
	// `$DSH_HOME/adb-wireless-port`。Node 侧读不到也发不出 mDNS（SELinux 挡组播），
	// 所以这里只读文件，不做任何发现 —— 文件不在就说明无线调试没开。
	//
	// ⚠️ **但读到的值必须再验一次「端口是否真的在监听」**：文件可能是陈旧的
	// （无线调试关了、`onServiceLost` 没来得及清）。只信文件会让设置页显示
	// 一个早已死掉的端口，还点着绿灯。详见 portAlive()。
	//
	// 格式：**单个连接端口**（见 assets/dsh-android-shell.mjs 的 `readWirelessPort`）。
	// ⚠️ 这里原先还解析第二个字段当「配对端口」——那是错的：写文件的
	//   `WirelessDebugging.writePort()` 从来只写一个值，所以那个字段恒为 null，
	//   而设置页也从不显示它。配对端口走的是通知 → `pair(knownPort)` 那条路。
	snapshot.wireless = { connect: null, stale: null };
	try {
		const raw = (await readFile(path.join(home, 'adb-wireless-port'), 'utf8')).trim();
		const connect = Number.parseInt(raw.split(/\s+/)[0], 10);
		if (Number.isInteger(connect) && connect > 0) {
			if (await portAlive(connect)) snapshot.wireless.connect = connect;
			// 文件里有值、端口却没人听 —— 这是「无线调试已关」的确凿证据，
			// 交给 UI 说明为什么绿灯没了（否则用户会以为是检测坏了）。
			else snapshot.wireless.stale = connect;
		}
	} catch {
		// 文件不存在 = 无线调试没开或还没发现，属于正常情况
	}

	return snapshot;
}

/**
 * 挂上「特权权限」状态接口。
 * @param {object} ctx - Cordis 上下文（已注入 `webServer`）。
 */

// ─────────────────────────────────────────────────────────────────────────────
// 开发环境（可选装/卸的 Python / SSH / Java / Rust / Go）
//
// 为什么不放在原生侧：这件事**全部是文件与子进程**，与 Android API 无关。
// 插件跑在引擎进程里，本身就是 app uid，能直接 spawn `$PREFIX/bin/node`
// 去调 `files/dsh-env.mjs`。走一层 Kotlin 只会多一个必须同步的接口。
//
// 状态与任务：
//   files/dsh-env.mjs     真正的安装/卸载/体检实现（差分回滚、保护名单）
//   files/devenv-job.json 当前任务（running/action/id/exit），GET 每次都读
//   files/logs/devenv.log 任务输出（追加写，GET 返回末尾若干行给 UI 看进度）
// ─────────────────────────────────────────────────────────────────────────────

const DEV_ENV_ROUTE = '/api/dsh-android/devenv';

/** app 私有目录：与 Kotlin 侧 `filesDir` 同一个路径（包名固定 com.dsh.android）。 */
// ⚠️ 不能写死包名：P4 把 applicationId 换成了 io.github.ccch1mneyyy.dsh，
//   写死 com.dsh.android 会让脚本路径全部落空（「无法获取状态」的根因）。
//   优先级：DSH_FILES（宿主注入）→ 由 DSH_HOME 推导（宿主的 DSH_HOME = <files>/home/.dsh）
//   → 最后才用 cwd 兜底。
function deriveFilesDir() {
	if (process.env.DSH_FILES) return process.env.DSH_FILES;
	const home = process.env.DSH_HOME;
	if (home) return path.dirname(path.dirname(home));
	return process.cwd();
}
const DEV_ENV_FILES = deriveFilesDir();
const DEV_ENV_SCRIPT = path.join(DEV_ENV_FILES, 'dsh-env.mjs');
// 0.5.0 PRoot Ubuntu 下 node 在 /usr/local/bin/node（或 process.execPath），不再是 termux/usr/bin/node
// 单运行时（P3 之后）：只有 rootfs 里的 node，termux 分支已删除。
const DEV_ENV_NODE = existsSync('/usr/local/bin/node') ? '/usr/local/bin/node' : process.execPath;
const DEV_ENV_IS_PROOT = !DEV_ENV_NODE.includes('/termux/');
const DEV_ENV_LOG = path.join(DEV_ENV_FILES, 'logs/devenv.log');
const DEV_ENV_JOB = DEV_ENV_IS_PROOT
? path.join(DEV_ENV_FILES, 'devenv/devenv-job.json')
: path.join(DEV_ENV_FILES, 'devenv-job.json');

/** 允许的动作与目标（白名单，防止把任意参数透给子进程）。 */
const DEV_ENV_ACTIONS = new Set(['install', 'remove', 'reset']);
const DEV_ENV_IDS = new Set([
	'node', 'pnpm',
	'python.core', 'python.link', 'python.venv', 'python.pip', 'python.uv',
	'ssh.client', 'ssh.sshpass', 'ssh.sshd',
	'java.jdk', 'java.gradle',
	'rust.apt', 'rust.rustup',
	'go.apt',
	'group:nodejs', 'group:python', 'group:ssh', 'group:java', 'group:rust', 'group:go',
	'all',
]);

/** 跑 `dsh-env.mjs status --json` 并解析。失败返回 null（UI 显示「无法获取状态」）。 */
function devEnvStatus() {
return new Promise((resolve) => {
const child = spawn(DEV_ENV_NODE, [DEV_ENV_SCRIPT, 'status', '--json'], {
cwd: DEV_ENV_FILES,
env: DEV_ENV_IS_PROOT
? {
...process.env,
DSH_FILES: DEV_ENV_FILES,
PREFIX: '/usr',
HOME: process.env.HOME || '/root',
TMPDIR: process.env.TMPDIR || '/tmp',
}
: {
...process.env,
PREFIX: path.join(DEV_ENV_FILES, 'termux/usr'),
HOME: path.join(DEV_ENV_FILES, 'termux/home'),
TMPDIR: path.join(DEV_ENV_FILES, 'termux/usr/tmp'),
},
});
let out = '';
let err = '';
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { err += d; });
// 体检要 du 一次整个 files 目录，慢一点，给 20 秒。
const timer = setTimeout(() => { try { child.kill(); } catch { /* 忽略 */ } }, 20000);
child.on('exit', (code) => {
clearTimeout(timer);
if (code !== 0) {
if (err) console.warn(`[dsh-android-mobile] devenv status 失败: ${err.slice(0, 200)}`);
resolve(null);
return;
}
try {
resolve(JSON.parse(out));
} catch {
resolve(null);
}
});
child.on('error', (e) => {
clearTimeout(timer);
console.warn(`[dsh-android-mobile] devenv spawn 失败: ${e.message}`);
resolve(null);
});
});
}

/**
 * 状态缓存 + 并发去重。
 *
 * `devEnvStatus()` 每次都要 spawn 一次 `dsh-env.mjs status --json`，里面会
 * `du -sk /usr` 扫整个 rootfs —— 真机实测 **10.8~13.9 s**。设置页每挂载一次
 * 就来一发，切走再回来又是十几秒，而且 du 占满 IO 会连带拖慢同期打开的其它分节。
 *
 * 策略：
 *   · 空闲 TTL 60 s；任务运行中 TTL 2 s（进度要新鲜）
 *   · 同一时刻只跑一个，后来者共享同一个 Promise
 *   · `?force=1` 绕过；安装/卸载动作后主动失效
 */
let devEnvCache = { at: 0, data: null };
let devEnvInflight = null;
const DEV_ENV_TTL_IDLE = 60000;
const DEV_ENV_TTL_RUNNING = 2000;
/**
 * 是否强制重算。
 *
 * ⚠️ 历史记录：早期曾在 `kind: 'exact'` 的 handler 里观察到 `req.url` 丢了 query
 *   （`/devenv?force=1` 匹配成功但拿到的 url 是 `/devenv`），所以这里
 *   **header 是主通道**，query 只作兜底。
 *
 *   但核对 `dsh-host-webserver` 的 dispatch 后确认：它只拿 `target.pathname` 选 responder，
 *   交给 handler 的是**原始 `IncomingMessage`**，`req.url` 本身带 query。
 *   两条路都留着 —— 顶层若将来插了改写中间件，header 那条仅管用。
 */
function devEnvWantForce(req) {
	if (String(req?.headers?.['x-dsh-force'] || '') === '1') return true;
	return /[?&]force=1/.test(String(req?.url || ''));
}

async function devEnvStatusCached(force) {
	if (!force && devEnvCache.data) {
		const job = await devEnvJob();
		const ttl = job && job.running ? DEV_ENV_TTL_RUNNING : DEV_ENV_TTL_IDLE;
		if (Date.now() - devEnvCache.at < ttl) return devEnvCache.data;
	}
	if (devEnvInflight) return devEnvInflight;
	devEnvInflight = devEnvStatus()
		.then((d) => {
			if (d) devEnvCache = { at: Date.now(), data: d };
			return d;
		})
		.finally(() => { devEnvInflight = null; });
	return devEnvInflight;
}

/** 读任务文件；不存在视为「没有任务」。 */
async function devEnvJob() {
try {
const raw = await readFile(DEV_ENV_JOB, 'utf8');
const job = JSON.parse(raw);
// pid 还活着才算 running（进程被系统杀掉时文件会残留）
if (job.running && job.pid) {
try { process.kill(job.pid, 0); } catch { job.running = false; }
}
return job;
} catch {
return { running: false };
}
}

/** 日志末尾若干行（安装进度就靠它）。 */
async function devEnvLogTail(lines = 12) {
try {
const raw = await readFile(DEV_ENV_LOG, 'utf8');
return raw.trimEnd().split('\n').slice(-lines).join('\n');
} catch {
return '';
}
}

/**
 * 起一个后台任务。**不等待**：apt 装 Rust 要几分钟，等到 HTTP 超时只会得到
 * 一个没有结论的报错。任务状态写 `devenv-job.json`，UI 轮询 GET 看进度。
 *
 * @param {string} action - install | remove | reset
 * @param {string[]|string} ids - 子项 id 数组（或单个）
 * @returns {Promise<object>} 更新后的任务对象
 */
async function devEnvStart(action, ids) {
const prev = await devEnvJob();
if (prev.running) {
const e = new Error('已有任务在运行');
e.code = 'BUSY';
throw e;
}

const list = Array.isArray(ids) ? ids : [ids];
const args = action === 'reset' ? [DEV_ENV_SCRIPT, 'reset'] : [DEV_ENV_SCRIPT, action, ...list];
await mkdir(path.dirname(DEV_ENV_LOG), { recursive: true });
const fd = openSync(DEV_ENV_LOG, 'a');
writeSync(fd, `\n=== ${new Date().toISOString()} ${action} ${list.join(' ')} ===\n`);

const job = {
	running: true,
	action,
	ids: list,
	id: list.length === 1 ? list[0] : `${list.length} items`,
	pid: null,
	startedAt: new Date().toISOString(),
};
await writeFile(DEV_ENV_JOB, JSON.stringify(job));

const child = spawn(DEV_ENV_NODE, args, {
cwd: DEV_ENV_FILES,
env: DEV_ENV_IS_PROOT
? {
...process.env,
DSH_FILES: DEV_ENV_FILES,
PREFIX: '/usr',
HOME: process.env.HOME || '/root',
TMPDIR: process.env.TMPDIR || '/tmp',
}
: {
...process.env,
PREFIX: path.join(DEV_ENV_FILES, 'termux/usr'),
HOME: path.join(DEV_ENV_FILES, 'termux/home'),
TMPDIR: path.join(DEV_ENV_FILES, 'termux/usr/tmp'),
},
stdio: ['ignore', fd, fd],
detached: true,
});
child.unref();

job.pid = child.pid;
await writeFile(DEV_ENV_JOB, JSON.stringify(job));

child.on('exit', async (code) => {
try { closeSync(fd); } catch { /* 忽略 */ }
await writeFile(DEV_ENV_JOB, JSON.stringify({
...job, running: false, exit: code ?? -1, endedAt: new Date().toISOString(),
}));
});
return job;
}

/** 读请求体（限制 4 KB，超过直接丢弃）。 */
function readBody(req) {
return new Promise((resolve, reject) => {
let size = 0;
let data = '';
req.on('data', (chunk) => {
size += chunk.length;
if (size > 4096) { reject(new Error('请求体过大')); req.destroy(); return; }
data += chunk;
});
req.on('end', () => resolve(data));
req.on('error', reject);
});
}

export function apply(ctx) {
// ── §4.38 会话投影直出（给底部两枚药丸的弹层补全字段）──────────────────
// 客户端拿不到 sessionStats / tokenMeter 实例，但**读得到落盘投影**：
//   $DSH_HOME/storages/session_projcache/sessions/session-*.json
// 这里只读、只挑 mtime 最新那个（=当前活跃会话），不写任何东西。
ctx.effect(() => ctx.webServer.register({
kind: 'exact',
path: '/__dsh_android_mobile/projection',
handler: async (req, res) => {
const send = (code, body) => {
res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
res.end(JSON.stringify(body));
};
try {
const fs = await import('node:fs/promises');
const path = await import('node:path');
const home = process.env.DSH_HOME || path.join(process.env.HOME || '', '.dsh');
const dir = path.join(home, 'storages/session_projcache/sessions');
const names = (await fs.readdir(dir)).filter((n) => n.startsWith('session-') && n.endsWith('.json'));
let best = null, bestAt = 0;
for (const n of names) {
const st = await fs.stat(path.join(dir, n));
if (st.mtimeMs > bestAt) { bestAt = st.mtimeMs; best = n; }
}
if (!best) return send(200, { ok: false, error: 'no projection yet' });
const rec = JSON.parse(await fs.readFile(path.join(dir, best), 'utf8'));
const rows = (rec && rec.record && rec.record.rows) || {};
send(200, {
ok: true,
session: (rows.sessionStats && rows.sessionStats.val) || null,
usage: (rows.tokenUsage && rows.tokenUsage.val && rows.tokenUsage.val.totals) || null,
pressure: (rows.contextPressure && rows.contextPressure.val) || null,
at: bestAt,
});
} catch (e) {
send(200, { ok: false, error: String((e && e.message) || e) });
}
},
}), 'dsh-android-mobile: session projection route');


	// ── 开放市场索引代理（debug.59）──────────────────────────────────────────
	// 为什么需要：`dsh-open-market` 在页面里直接 fetch https://dshopen.org/index.json
	// （2.4 MB），移动网络/VPN 下 30 s 超时是常态，用户看到「读取失败 / timeout」。
	// 这里由引擎侧代取 + 落盘缓存（10 min），页面只读同源小请求。
	ctx.effect(() => ctx.webServer.register({
		kind: 'exact',
		path: '/__dsh_android_mobile/market-index',
		handler: async (req, res) => {
			const fs = await import('node:fs/promises');
			const path = await import('node:path');
			const home = process.env.DSH_HOME || path.join(process.env.HOME || '', '.dsh');
			const cache = path.join(home, 'storages/market-index.json');
			const send = (code, body, type) => {
				res.writeHead(code, { 'content-type': type || 'application/json; charset=utf-8', 'cache-control': 'no-store' });
				res.end(body);
			};
			let body = null;
			try {
				const st = await fs.stat(cache);
				if (Date.now() - st.mtimeMs < 10 * 60 * 1000) body = await fs.readFile(cache);
			} catch (e) {}
			if (!body) {
				try {
					const ac = new AbortController();
					const timer = setTimeout(() => ac.abort(), 45000);
					const r = await fetch('https://dshopen.org/index.json', { signal: ac.signal });
					clearTimeout(timer);
					if (r.ok) {
						body = Buffer.from(await r.arrayBuffer());
						await fs.mkdir(path.dirname(cache), { recursive: true });
						await fs.writeFile(cache, body);
					}
				} catch (e) {}
			}
			if (!body) {
				try { body = await fs.readFile(cache); } catch (e) {}
			}
			if (!body) return send(502, '{"error":"market index unavailable"}');
			return send(200, body);
		},
	}), 'dsh-android-mobile: market index proxy');

	ctx.effect(() => ctx.webServer.register({
		kind: 'exact',
		path: ROUTE,
		handler: (req, res) => {
			if (req.method !== 'GET' && req.method !== 'HEAD') {
				res.writeHead(405, { allow: 'GET, HEAD' });
				res.end();
				return;
			}
			probe().then((body) => {
				res.writeHead(200, {
					'content-type': 'application/json; charset=utf-8',
					// 状态含密钥存在性与时间戳，不给任何一层缓存。
					'cache-control': 'no-store',
				});
				res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
			}).catch((error) => {
				ctx.logger?.warn?.(`[dsh-android-mobile] 特权状态探测失败: ${error?.message ?? error}`);
				if (res.headersSent) {
					res.destroy();
					return;
				}
				res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
				res.end(JSON.stringify({ error: String(error?.message ?? error) }));
			});
		},
	}), 'dsh-android-mobile: privileged status route');

// ── 开发环境：状态 + 安装/卸载 ────────────────────────────────────────
ctx.effect(() => ctx.webServer.register({
kind: 'exact',
path: DEV_ENV_ROUTE,
handler: async (req, res) => {
const send = (code, body) => {
res.writeHead(code, {
'content-type': 'application/json; charset=utf-8',
'cache-control': 'no-store',
});
res.end(JSON.stringify(body));
};

if (req.method === 'GET' || req.method === 'HEAD') {
const [status, job, logTail] = await Promise.all([
devEnvStatusCached(devEnvWantForce(req)), await devEnvJob(), devEnvLogTail(),
]);
if (req.method === 'HEAD') { res.writeHead(200); res.end(); return; }
send(200, { ok: Boolean(status), status, job, logTail });
return;
}

if (req.method !== 'POST') {
res.writeHead(405, { allow: 'GET, HEAD, POST' });
res.end();
return;
}

let body;
try {
body = JSON.parse((await readBody(req)) || '{}');
} catch {
send(400, { error: '请求体不是合法 JSON' });
return;
}
const action = String(body.action || '');
const ids = Array.isArray(body.ids) && body.ids.length ? body.ids.map(String) : [String(body.id || '')];
if (!DEV_ENV_ACTIONS.has(action)) { send(400, { error: `不认识的动作: ${action}` }); return; }
if (action !== 'reset') {
	if (ids.length > 24) { send(400, { error: '一次最多 24 项' }); return; }
	for (const one of ids) if (!DEV_ENV_IDS.has(one)) { send(400, { error: `不认识的目标: ${one}` }); return; }
}

try {
devEnvCache = { at: 0, data: null }; // 动作后状态必变 → 下次强制重算
const job = await devEnvStart(action, action === 'reset' ? ['all'] : ids);
send(202, { ok: true, job });
} catch (e) {
if (e && e.code === 'BUSY') { send(409, { error: '已有任务在运行，等它结束' }); return; }
send(500, { error: String(e?.message ?? e) });
}
},
}), 'dsh-android-mobile: dev environment route');

// 预热：插件挂载 3 s 后静默算一次状态。用户第一次进「开发环境」直接命中缓存，
// 而不是对着 13 s 的空白 loading。失败无声（真失败时页面自己会报）。
ctx.effect(() => {
	const timer = setTimeout(() => {
		Promise.resolve(devEnvStatusCached(false)).catch(() => {});
	}, 3000);
	return () => clearTimeout(timer);
});

/**
 * 取一个可能还不存在的 Cordis 服务。
 *
 * ⚠️ `ctx.get(name)` 在服务未注册时**可能抛错**（不同 Cordis 版本行为不一致）。
 * 这次自查就发现两处裸调用 —— 一旦抛错，它后面的挂载（市场、清单包装）
 * 会整段跳过，而且不留任何日志。包一层，抛了就当没有。
 */
const safeGet = (name) => { try { return ctx.get(name); } catch { return undefined; } };

// ── 工作区文件「用手机应用打开」：把 sessionController 接到 Android 原生 ──
//
// 为什么要在这儿动手：`present.host` 与 `open-in-app` 的可用性全看
// `sessionController.workspaceDesktop().available`，而它在 Linux 上由
// `canOpenNativePath()` 决定 —— Android 既没有 DISPLAY 也没有 xdg-open，
// 于是恒为 false，菜单里「在文件夹显示 / 使用默认应用打开」永远是灰的。
//
// 这里在**运行时替换三个方法**（不改官方源码，与 pluginInventory.list /
// pluginMarket.search 的包装手法一致）：
//   ① workspaceDesktop        → available=true, fileManager='filemanager'
//   ② workspacePathApplications → 给一个「手机应用」条目，主按钮文案才自然
//   ③ openWorkspacePath       → 写 $DSH_HOME/open-cmd.json，由 Kotlin 侧轮询执行
const OPEN_CMD_FILE = path.join(
	process.env.DSH_HOME || path.join(process.env.HOME || '', '.dsh'),
	'open-cmd.json',
);

/** 原子写一条打开请求（tmp + rename），Kotlin 侧 700 ms 轮询消费。 */
async function writeOpenCommand(targetPath, action) {
	const fs = await import('node:fs/promises');
	await fs.mkdir(path.dirname(OPEN_CMD_FILE), { recursive: true });
	const tmp = OPEN_CMD_FILE + '.tmp';
	await fs.writeFile(
		tmp,
		JSON.stringify({ path: targetPath, action: action || 'open', at: Date.now() }),
	);
	await fs.rename(tmp, OPEN_CMD_FILE);
}

/**
 * 给上游 `dsh-client-ui-open-in-app` 的 client.js 打一抹兜底。
 *
 * 为什么必须改文件：它的 `resolve` 里 `await paths.load()` 会直接 reject，
 * 而 `paths` 是 open-in-app 自己的 OpenInAppPathController 实例（闭包内，
 * 外部拿不到），`contextMenus.register` 的调用时机也不由我们控制。
 * 只有“改它自己的文件”能覆盖已经注册好的 provider。
 *
 * 补丁做成幂等 + 带标记（__dshOiaGuarded）：
 *   · 已经打过 → 直接返回
 *   · runtime 重解包把它覆盖掉 → 下次启动自动补回
 * 同时留一份 `.orig` 备份（不写第二遍）。
 */
async function patchOpenInAppClient(ctx) {
	const warn = (msg) => {
		try { if (ctx && ctx.logger && typeof ctx.logger.warn === 'function') { ctx.logger.warn('[dsh-android-mobile] ' + msg); return; } } catch (e) {}
		console.warn('[dsh-android-mobile] ' + msg);
	};
	try {
		const fs = await import('node:fs/promises');
		const path = await import('node:path');
		const { createRequire } = await import('node:module');
		const home = process.env.DSH_HOME || path.join(process.env.HOME || '', '.dsh');
		const SPEC = '@deepseek-ai/dsh-client-ui-open-in-app/lib/client.js';
		const candidates = [];
		try {
			const req = createRequire(path.join(home, 'profiles/web/package.json'));
			candidates.push(req.resolve(SPEC));
		} catch (e) { /* 解析不到就继续试固定路径 */ }
		candidates.push('/opt/dsh/node_modules/' + SPEC);
		candidates.push(path.join(home, 'profiles/web/node_modules/' + SPEC));

		for (const file of candidates) {
			let src;
			try {
				src = await fs.readFile(file, 'utf8');
			} catch (e) {
				continue;
			}
			if (src.includes('__dshOiaGuarded')) {
				warn('open-in-app 兜底已就位 (' + file + ')');
				return;
			}
			const patched = src.replace(
				/return\(async\(\)=>\{\s*await paths\.load\(\)\s*;/,
				'return(async()=>{try{await paths.load()}catch(__e){signal.throwIfAborted();return fileMenu(target,void 0)}/*__dshOiaGuarded*/;',
			);
			if (patched === src) {
				warn('open-in-app 兜底未命中锚点: ' + file);
				continue;
			}
			try {
				await fs.writeFile(file + '.orig', src, { flag: 'wx' });
			} catch (e) { /* .orig 已存在就别覆盖 */ }
			await fs.writeFile(file, patched, 'utf8');
			warn('open-in-app client.js 已加兜底（重启后生效）: ' + file);
			return;
		}
		warn('open-in-app 兜底找不到目标文件；候选均为空/不可读');
	} catch (error) {
		warn('open-in-app 兜底失败: ' + ((error && error.message) || error));
	}
}

/** 把 sessionController 接到 Android；成功返回 true（用于停止重试）。 */
function patchSessionController(sc) {
	if (!sc || sc.__dshAndroidPatched === true) return false;

	const origDesktop = typeof sc.workspaceDesktop === 'function' ? sc.workspaceDesktop.bind(sc) : null;
	sc.workspaceDesktop = function () {
		let base;
		try {
			base = origDesktop ? origDesktop() : { name: 'android', fileManager: null };
		} catch {
			base = { name: 'android', fileManager: null };
		}
		return {
			...base,
			available: true,
			fileManager: (base && base.fileManager) || 'filemanager',
		};
	};

	if (typeof sc.workspacePathApplications === 'function') {
		sc.workspacePathApplications = async function () {
			// icon 必须是 null 或 data:image/(png|svg+xml);base64 —— 上游会校验。
			return [{ id: 'dsh-android-native', name: '手机应用', default: true, icon: null }];
		};
	}

	const origOpen = typeof sc.openWorkspacePath === 'function' ? sc.openWorkspacePath.bind(sc) : null;
	sc.openWorkspacePath = async function (request, signal) {
		const target = String(request?.path || '');
		const action = String(request?.action || 'open');
		if (!target) return origOpen ? origOpen(request, signal) : undefined;
		try {
			await writeOpenCommand(target, action);
			return { ok: true };
		} catch (error) {
			ctx.logger?.warn?.(`[dsh-android-mobile] 写 open-cmd 失败: ${error?.message ?? error}`);
			return origOpen ? origOpen(request, signal) : undefined;
		}
	};

	sc.__dshAndroidPatched = true;
	console.warn('[dsh-android-mobile] sessionController 已接到 Android 原生打开');
	return true;
}

// open-in-app 的文件菜单兜底：改它自己的 client.js（启动时幂等补）
patchOpenInAppClient(ctx).catch(() => {});

if (!patchSessionController(safeGet('sessionController'))) {
	const timer = setInterval(() => {
		try {
			if (patchSessionController(safeGet('sessionController'))) clearInterval(timer);
		} catch {
			clearInterval(timer);
		}
	}, 500);
	setTimeout(() => clearInterval(timer), 60000);
}

// ── 内置插件清单：去抖 + 快照缓存 ────────────────────────────────
//
// `pluginInventory.list()`（@deepseek-ai/dsh-host-plugin-inventory）每次调用都
// 重读 Loader 的全部 fiber，而且对 **failed 的 fiber** 会 `await fiber.await()`
// 去取失败原因 —— 一个插件卡在加载/失败，整张清单就被它一个人拖着。
// 设置页是卸载式切 tab，每次回来都重新 `list()` 一遍，于是「内置插件」页
// 每次挂载都要重扫一次。
//
// 这里在**宿主侧**把它包一层（不动官方代码、不改它的文件）：
//   · 5 min TTL：短时间反复切 tab 直接返回上次结果
//   · 并发去重：多个分节同时挂载只算一次
//   · 8 s 硬上限：真卡住时先给上次结果，不让页面无限转圈
// Cordis 的 ctx.inject 签名与预期不符（实测回调不触发），改用官方同款取法：
// ctx.get(name) —— 与 readPluginInventory 里取 pluginPackages / agentPresets 一致。
const installInventoryCache = (svc) => {
if (!svc || typeof svc.list !== 'function' || svc.list.__dshCached) return false;
const orig = svc.list.bind(svc);
let cache = null;
let at = 0;
let inflight = null;
const TTL = 300000; // 5 分钟：短时间来回切不重扫；放久了或换页面回来才重读一次
const HARD = 8000;
const wrapped = async (...args) => {
if (cache && Date.now() - at < TTL) return cache;
if (inflight) return inflight;
inflight = Promise.race([
orig(...args),
new Promise((resolve) => { setTimeout(() => resolve(null), HARD); }),
])
.then((snap) => {
if (snap) { cache = snap; at = Date.now(); }
return snap ?? cache;
})
.finally(() => { inflight = null; });
return inflight;
};
wrapped.__dshCached = true;
svc.list = wrapped;
console.warn('[dsh-android-mobile] 已为 pluginInventory.list 挂上 5min 快照缓存');
return true;
};
if (!installInventoryCache(safeGet('pluginInventory'))) {
// 服务还没注册好：短间隔重试，最多 60 s（只尝试，失败无声）
const timer = setInterval(() => {
try {
if (installInventoryCache(safeGet('pluginInventory'))) clearInterval(timer);
} catch { clearInterval(timer); }
}, 500);
setTimeout(() => clearInterval(timer), 60000);
}

// ── 插件市场：抓取超时 + 结果缓存 ─────────────────────────────────
//
// `@deepseek-ai/dsh-plugin-market` 的默认值是真机上的痛：
//   fetchTimeoutMs = 15 s、cacheTtlMs = 10 min
// 而前端「插件市场」页每换一个索引就调一次 `search(url, query)` —— 那条路径
// **每次都真的去抓网**，抓不动就干等满 15 s，才回落离线目录。
//
// 三层修法（都在宿主侧，不动官方文件）：
//   ① 运行时把 config 的 15 s 压到 3 s（实例属性可写，见 `this.config = config`）
//   ② `search()` 包一层：按 (url, query) 缓存 + 并发去重 + 3 s 硬超时
//   ③ `setIndexes()` 后清空缓存（索引列表变了，旧结果不能复用）
const MARKET_TRY_MS = 3000;
const MARKET_TTL_INDEX = 3600000;
const MARKET_TTL_SEARCH = 300000;
const installMarketCache = (mk) => {
	if (!mk || typeof mk.search !== 'function' || mk.search.__dshCached) return false;
	try {
		if (mk.config) {
			mk.config.fetchTimeoutMs = Math.min(Number(mk.config.fetchTimeoutMs) || 15000, MARKET_TRY_MS);
			mk.config.cacheTtlMs = Math.max(Number(mk.config.cacheTtlMs) || 0, 3600000);
		}
	} catch { /* config 只读就算了，方法包装仍然保底 */ }
	const origSearch = mk.search.bind(mk);
	const memo = new Map();
	const inflight = new Map();
	const wrapped = async (...args) => {
		const query = String(args[1] ?? '');
		const key = JSON.stringify([String(args[0] ?? ''), query]);
		const ttl = query ? MARKET_TTL_SEARCH : MARKET_TTL_INDEX;
		const hit = memo.get(key);
		if (hit && Date.now() - hit.at < ttl) return hit.value;
		const running = inflight.get(key);
		if (running) return running;
		const job = Promise.race([
			origSearch(...args),
			new Promise((resolve) => { setTimeout(() => resolve(undefined), MARKET_TRY_MS + 500); }),
		])
			.then((value) => {
				if (value !== undefined) memo.set(key, { at: Date.now(), value });
				return value !== undefined ? value : (hit ? hit.value : undefined);
			})
			.finally(() => { inflight.delete(key); });
		inflight.set(key, job);
		return job;
	};
	wrapped.__dshCached = true;
	mk.search = wrapped;
	const origSet = typeof mk.setIndexes === 'function' ? mk.setIndexes.bind(mk) : null;
	if (origSet) {
		mk.setIndexes = async (...a) => { memo.clear(); return origSet(...a); };
	}
	console.warn('[dsh-android-mobile] pluginMarket.search 已挂 3s 超时 + 结果缓存');
	return true;
};
if (!installMarketCache(safeGet('pluginMarket'))) {
	const timer = setInterval(() => {
		try { if (installMarketCache(safeGet('pluginMarket'))) clearInterval(timer); } catch { clearInterval(timer); }
	}, 500);
	setTimeout(() => clearInterval(timer), 60000);
}

// ── 交付文件原生打开/保存（方法 4：Cookie 鉴权签发 Ticket + 无 Cookie 流式拉取）──
const PRESENT_TICKET_TTL_MS = 30000;
const PRESENT_TICKET_MAX = 64;
const presentTickets = new Map();
const issuePresentTicket = (absolutePath, filename, action) => {
	const now = Date.now();
	for (const [k, v] of presentTickets) {
		if (v.expiresAt <= now) presentTickets.delete(k);
	}
	while (presentTickets.size >= PRESENT_TICKET_MAX) {
		const oldest = presentTickets.keys().next().value;
		if (oldest === undefined) break;
		presentTickets.delete(oldest);
	}
	const ticket = randomBytes(24).toString('hex');
	presentTickets.set(ticket, {
		path: absolutePath,
		filename: filename || path.basename(absolutePath) || 'dsh-file',
		action: action === 'reveal' ? 'reveal' : action === 'save' ? 'save' : 'open',
		expiresAt: now + PRESENT_TICKET_TTL_MS,
	});
	return ticket;
};

ctx.effect(() => ctx.webServer.register({
	kind: 'exact',
	path: '/__dsh_android_mobile/present-file',
	handler: async (req, res) => {
		if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { allow: 'GET, HEAD', 'cache-control': 'no-store' });
			res.end();
			return;
		}
		let ticket = '';
		try {
			const u = new URL(req.url || '/', 'http://127.0.0.1');
			ticket = u.searchParams.get('ticket') || '';
		} catch {}
		const entry = ticket ? presentTickets.get(ticket) : undefined;
		if (ticket) presentTickets.delete(ticket);
		if (!entry || entry.expiresAt <= Date.now()) {
			res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
			res.end('Ticket invalid or expired');
			return;
		}
		if (entry.action === 'reveal') {
			// 「显示文件位置」不需要内容：只回目录，让原生拉起文件管理器定位。
			let isDir = false;
			try {
				isDir = (await stat(entry.path)).isDirectory();
			} catch {
				isDir = false;
			}
			const dir = isDir ? entry.path : path.dirname(entry.path);
			res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
			res.end(JSON.stringify({ reveal: dir }));
			return;
		}
		let st;
		try {
			st = await stat(entry.path);
		} catch {
			res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
			res.end('File not found');
			return;
		}
		if (!st.isFile()) {
			res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
			res.end('Not a regular file');
			return;
		}
		const safeAscii = entry.filename.replace(/[^A-Za-z0-9._-]/g, '_') || 'dsh-file';
		const encodedUtf8 = encodeURIComponent(entry.filename).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
		res.writeHead(200, {
			'content-type': 'application/octet-stream',
			'content-length': String(st.size),
			'content-disposition': `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`,
			'cache-control': 'no-store',
		});
		if (req.method === 'HEAD') {
			res.end();
			return;
		}
		const stream = createReadStream(entry.path);
		const cleanup = () => {
			try { stream.destroy(); } catch {}
		};
		res.on('close', cleanup);
		stream.on('error', (err) => {
			ctx.logger?.warn?.(`[dsh-android-mobile] present-file 流读取失败: ${err?.message ?? err}`);
			if (!res.headersSent) {
				res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Read failed');
			} else {
				res.destroy();
			}
		});
		stream.pipe(res);
	},
}), 'dsh-android-mobile: present-file stream route');

ctx.inject(['connection', 'workspaceFiles', 'sandboxPolicy'], (subCtx) => {
	subCtx.connection.fetch.register({
		path: '/api/dsh-android/open-path',
		methods: ['POST'],
		requestBody: 'buffered',
		fetch: async (request) => {
			let body;
			try {
				body = await request.json();
			} catch {
				return Response.json({ error: 'Invalid JSON' }, { status: 400 });
			}
			const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
			const relPath = typeof body?.path === 'string' ? body.path : '';
			const action = body?.action === 'reveal' ? 'reveal'
				: body?.action === 'save' ? 'save' : 'open';
			if (!sessionId || !relPath) {
				return Response.json({ error: 'Missing sessionId/path' }, { status: 400 });
			}
			const scopes = [
				{ sessionId, workspaceRoot: subCtx.sandboxPolicy.workspaceRoot },
				{ sessionId },
			];
			let absolutePath;
			let lastError;
			for (const scope of scopes) {
				try {
					const got = await subCtx.workspaceFiles.stat(scope, relPath, request.signal);
					if (got?.absolutePath) {
						absolutePath = got.absolutePath;
						break;
					}
				} catch (error) {
					lastError = error;
				}
			}
			if (!absolutePath) {
				request.signal.throwIfAborted();
				return Response.json(
					{ error: String(lastError?.message ?? lastError ?? 'Path not found') },
					{ status: 404 },
				);
			}
			const filename = path.basename(absolutePath) || 'dsh-file';
			const ticket = issuePresentTicket(absolutePath, filename, action);
			return Response.json({ ticket, filename }, { headers: { 'cache-control': 'no-store' } });
		},
	});
});

ctx.inject(['connection', 'sessionQuery', 'workspaceFiles', 'sandboxPolicy'], (subCtx) => {
	subCtx.connection.fetch.register({
		path: '/api/dsh-android/present-ticket',
		methods: ['POST'],
		requestBody: 'buffered',
		fetch: async (request) => {
			let body;
			try {
				body = await request.json();
			} catch {
				return Response.json({ error: 'Invalid JSON' }, { status: 400 });
			}
			const kind = body?.kind === 'changes' ? 'changes' : 'present';
			const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : '';
			const seq = Number(body?.seq);
			const index = Number(body?.index);
			if (!sessionId || !Number.isSafeInteger(seq) || seq < 0 || !Number.isSafeInteger(index) || index < 0) {
				return Response.json({ error: 'Invalid file coordinates' }, { status: 400 });
			}
			try {
				let relPath;
				let workspaceRoot;
				if (kind === 'changes') {
					let changesSvc;
					try { changesSvc = subCtx.get('workspaceChanges'); } catch {}
					const summary = changesSvc?.summary?.(sessionId, seq);
					const file = summary?.files?.[index];
					if (!file?.path) return Response.json({ error: 'Changed file not found' }, { status: 404 });
					relPath = file.path;
					workspaceRoot = summary.cwd ?? subCtx.sandboxPolicy.workspaceRoot;
				} else {
					const { target, session } = await subCtx.sessionQuery.readEvent({
						sessionId,
						seq,
						before: 0,
						after: 0,
					}, request.signal);
					const file = target?.type === 'deliverables/presented' ? target?.data?.files?.[index] : undefined;
					if (!file?.path) return Response.json({ error: 'Presented file not found' }, { status: 404 });
					relPath = file.path;
					workspaceRoot = session?.cwd ?? subCtx.sandboxPolicy.workspaceRoot;
				}
				request.signal.throwIfAborted();
				const { absolutePath } = await subCtx.workspaceFiles.stat({
					sessionId,
					workspaceRoot,
				}, relPath, request.signal);
				const filename = path.basename(absolutePath) || path.basename(relPath) || 'dsh-file';
				const ticket = issuePresentTicket(absolutePath, filename);
				return Response.json({ ticket, filename }, { headers: { 'cache-control': 'no-store' } });
			} catch (err) {
				request.signal.throwIfAborted();
				return Response.json({ error: String(err?.message ?? err) }, { status: 404 });
			}
		},
	});
});
}
