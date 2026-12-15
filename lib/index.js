import { createHash, randomUUID } from "node:crypto";
import { accessSync, closeSync, constants, createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, openAsBlob, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from "node:path";
import { copyFile, cp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { setTimeout as setTimeout$1 } from "node:timers/promises";
import { path, platformKey } from "@seankit/ffmpeg";
import { path as path$1 } from "@seankit/ffprobe";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { once } from "node:events";
// src/shared/studio.ts
var endpoints = {
	image: "/v1/images/generations",
	edit: "/v1/images/edits",
	video: "/v1/videos"
};
var emptyModels = {
	image: "",
	edit: "",
	video: ""
};
var defaultCategories = [
	"角色",
	"场景",
	"道具"
];
var ratios = [
	"16:9",
	"9:16",
	"1:1"
];
function assetCategories(assets) {
	return [.../* @__PURE__ */ new Set([...defaultCategories, ...assets.map((asset) => asset.kind)])];
}
var defaultConcurrency = {
	image: 4,
	video: 2,
	render: 1
};
var maxConcurrency = {
	image: 16,
	video: 8,
	render: 4
};
var textModes = {
	write: "生成剧本",
	continue: "续写",
	polish: "润色",
	split: "提取资产与分镜"
};
function studioModel(selection) {
	if (selection && [
		"zhengshuyun",
		"zhengshuyun-responses",
		"zhengshuyun-messages",
		"zhengshuyun-gemini"
	].includes(selection.provider)) return selection.model;
}
var api = "/api/zhengshuyun/studio";
var active = (job) => [
	"queued",
	"running",
	"paused",
	"review"
].includes(job.state);
function place(p, episode) {
	return {
		project: p.id,
		episode,
		revision: p.revision
	};
}
// src/core/store.ts
var configDir = join(homedir(), ".zhengshuyun-studio");
var storageFile = join(configDir, "storage.json");
var concurrencyFile = join(configDir, "concurrency.json");
var initialRoot = resolve(process.env.DSH_STUDIO_DIR || join(homedir(), "Documents", "整数云视频"));
function configuredConcurrency() {
	if (!existsSync(concurrencyFile)) return defaultConcurrency;
	const saved = json(concurrencyFile);
	return {
		image: integer(saved.image, 1, maxConcurrency.image),
		video: integer(saved.video, 1, maxConcurrency.video),
		render: integer(saved.render, 1, maxConcurrency.render)
	};
}
function saveConcurrency(kind, value) {
	check(kind === "image" || kind === "video" || kind === "render", "未知任务类型");
	const next = {
		...configuredConcurrency(),
		[kind]: integer(value, 1, maxConcurrency[kind])
	};
	mkdirSync(configDir, {
		recursive: true,
		mode: 448
	});
	atomic(concurrencyFile, next);
	return next;
}
function configuredRoot() {
	if (!existsSync(storageFile)) return initialRoot;
	const { directory } = json(storageFile);
	check(typeof directory === "string" && isAbsolute(directory), "项目目录配置无效，请检查 " + storageFile);
	return directory;
}
var root = configuredRoot();
function setRoot(directory) {
	root = directory;
}
function saveRoot(path) {
	check(typeof path === "string" && isAbsolute(path), "请选择文件夹或填写绝对路径");
	check(existsSync(path) && statSync(path).isDirectory(), "目录不存在或无法访问，请选择已有文件夹");
	const directory = realpathSync(path);
	for (let parent = directory; parent !== dirname(parent); parent = dirname(parent)) check(!idPattern.test(basename(parent)) || !existsSync(join(parent, "project.json")), "请选择项目的上级目录，不能使用单个项目或其子目录");
	try {
		accessSync(directory, constants.R_OK | constants.W_OK | constants.X_OK);
		readdirSync(directory);
	} catch (error) {
		throw new Error("请确认文件夹可读写。" + String(error), { cause: error });
	}
	mkdirSync(dirname(storageFile), {
		recursive: true,
		mode: 448
	});
	atomic(storageFile, { directory });
}
var uuid = randomUUID;
var idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function check(value, message) {
	if (!value) throw new Error(message);
}
function string(value, required = false) {
	check(typeof value === "string" && (!required || value.trim()), "请填写有效文字");
	return required ? value.trim() : value;
}
function unique(ids) {
	check(Array.isArray(ids) && ids.every((id) => typeof id === "string"), "请选择有效的条目");
	return [...new Set(ids)];
}
function integer(value, min, max) {
	check(typeof value === "number" && Number.isInteger(value) && value >= min && value <= max, `请输入 ${min} 到 ${max} 的整数`);
	return value;
}
function lookup(items, id) {
	const result = items.find((v) => v.id === id);
	check(result, "条目不存在，请刷新后重试");
	return result;
}
function dir(id) {
	check(typeof id === "string" && idPattern.test(id), "无效的项目编号");
	const path = join(root, id);
	check(!lstatSync(path).isSymbolicLink(), "项目目录不能是符号链接");
	return path;
}
function local(id, file) {
	check(typeof file === "string" && /^(?:images|videos|audio|assets|episodes|tasks|exports)\/[0-9a-f-]{36}(?:\.[a-z0-9]+)?$/.test(file), "无效的资源路径");
	const path = join(dir(id), file);
	const base = realpathSync(dir(id)) + sep;
	check(realpathSync(join(path, "..")).startsWith(base) && (!existsSync(path) || !lstatSync(path).isSymbolicLink()), "资源必须位于项目目录");
	return path;
}
function json(file) {
	check(!lstatSync(file).isSymbolicLink(), "拒绝读取符号链接");
	return JSON.parse(readFileSync(file, "utf8"));
}
function atomic(file, data) {
	const temp = file + "." + uuid() + ".tmp";
	try {
		writeFileSync(temp, JSON.stringify(data, null, 2), {
			mode: 384,
			flag: "wx"
		});
		renameSync(temp, file);
	} finally {
		rmSync(temp, { force: true });
	}
}
function alive(pid) {
	if (!pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return e.code !== "ESRCH";
	}
}
function read(id) {
	const p = json(join(dir(id), "project.json"));
	check(p.id === id && p.episodes?.length && p.assets && p.tasks, "项目索引损坏或目录名与项目编号不符");
	return p;
}
function library() {
	const projects = [];
	const warnings = [];
	let entries;
	try {
		if (root === initialRoot && !existsSync(storageFile)) mkdirSync(root, { recursive: true });
		entries = readdirSync(root);
	} catch (error) {
		warnings.push("项目目录无法读取，请检查磁盘或在设置中更换目录。" + String(error));
		return {
			projects,
			warnings
		};
	}
	for (const id of entries) {
		if (!idPattern.test(id)) continue;
		try {
			projects.push(read(id));
		} catch (err) {
			warnings.push(id + " " + String(err));
		}
	}
	return {
		projects: projects.sort((a, b) => b.updated - a.updated),
		warnings
	};
}
function edit(id, revision, change) {
	const directory = dir(id);
	let lock = join(directory, ".writing");
	try {
		writeFileSync(lock, String(process.pid), { flag: "wx" });
	} catch (err) {
		if (err.code !== "EEXIST") throw err;
		const pid = Number(readFileSync(lock, "utf8"));
		check(pid && !alive(pid), "项目正在保存，请稍后重试");
		rmSync(lock);
		writeFileSync(lock, String(process.pid), { flag: "wx" });
	}
	try {
		const p = read(id);
		if (revision !== void 0) check(p.revision === revision, "项目已有新修改，请刷新后核对内容再保存");
		if (change === "archive") {
			check(!p.tasks.some(active), "项目还有未完成的任务，请先处理任务再删除");
			const trash = join(root, "已删除项目");
			mkdirSync(trash, { recursive: true });
			check(!lstatSync(trash).isSymbolicLink(), "已删除项目目录不能是符号链接");
			const target = join(trash, id);
			check(!existsSync(target), "已删除项目中存在相同编号的目录，请先处理后再删除");
			renameSync(directory, target);
			lock = join(target, ".writing");
			return p;
		}
		change(p);
		if (revision !== void 0) {
			p.revision++;
			p.updated = Date.now();
		}
		atomic(join(dir(id), "project.json"), p);
		return p;
	} finally {
		rmSync(lock, { force: true });
	}
}
function episode(name) {
	return {
		id: uuid(),
		name: string(name, true),
		script: "",
		shots: [],
		drafts: []
	};
}
function settings(p, values) {
	if (values.name !== void 0) p.name = string(values.name, true);
	if (values.style !== void 0) p.style = string(values.style);
	if (values.ratio !== void 0) {
		check(ratios.includes(values.ratio), "画幅不支持");
		p.ratio = values.ratio;
	}
	if (values.models) {
		for (const key of Object.keys(emptyModels)) if (values.models[key] !== void 0) p.models[key] = string(values.models[key]);
	}
}
async function create(name, ratio, from) {
	const p = from ? read(from) : {
		id: "",
		name: "",
		style: "",
		ratio: "16:9",
		models: { ...emptyModels },
		updated: 0,
		revision: 0,
		episodes: [episode("第 1 集")],
		assets: [],
		music: [],
		tasks: []
	};
	check(!p.tasks.some(active), "请等原项目生成完成再复制");
	settings(p, {
		name,
		ratio
	});
	p.id = uuid();
	p.revision = 1;
	p.tasks = [];
	p.updated = Date.now();
	const tmp = join(root, ".new-" + p.id);
	mkdirSync(tmp);
	try {
		for (const folder of [
			"assets",
			"images",
			"videos",
			"audio",
			"episodes",
			"tasks",
			"exports"
		]) {
			const path = join(tmp, folder);
			if (from && !["tasks", "exports"].includes(folder)) await cp(join(dir(from), folder), path, {
				recursive: true,
				filter: (source) => !lstatSync(source).isSymbolicLink() && !source.endsWith(".tmp")
			});
			else mkdirSync(path);
		}
		atomic(join(tmp, "project.json"), p);
		renameSync(tmp, join(root, p.id));
		return p;
	} finally {
		rmSync(tmp, {
			recursive: true,
			force: true
		});
	}
}
// src/core/scripts.ts
var editWindow = 3e5;
function writeScript(p, ep, value, source) {
	const next = string(value);
	if (ep.script === next) return;
	const now = Date.now();
	const current = ep.currentVersion ?? {
		number: 1,
		created: p.updated,
		source: "original"
	};
	if (!(source === "manual" && current.source === "manual" && now - current.created < editWindow && !!next.trim() && !!ep.script.trim())) {
		let number = current.number;
		if (ep.script.trim()) {
			const id = uuid();
			atomic(local(p.id, "episodes/" + id + ".json"), { script: ep.script });
			ep.history ??= [];
			ep.history.unshift({
				...current,
				id
			});
			number++;
		}
		ep.currentVersion = {
			number,
			created: now,
			source
		};
	}
	ep.script = next;
}
function readText(p, ep, id) {
	const record = ep.history?.find((v) => v.id === id) ?? lookup(ep.drafts, id);
	return {
		record,
		draft: json(local(p.id, "episodes/" + record.id + ".json"))
	};
}
function discardText(ep, id) {
	const list = ep.history?.some((v) => v.id === id) ? ep.history : ep.drafts;
	const index = list.findIndex((v) => v.id === id);
	check(index >= 0, "剧本版本或拆解记录已删除，请刷新后重试");
	list.splice(index, 1);
	return "episodes/" + id + ".json";
}
// src/core/editor.ts
function blank() {
	return {
		selected: "",
		versions: []
	};
}
function assetFields(v) {
	check(typeof v.kind === "string" && v.kind.trim(), "请选择或输入资产类别");
	const kind = v.kind.trim();
	check(kind !== "全部", "「全部」用于筛选，请换一个类别名称");
	return {
		kind,
		name: string(v.name, true),
		description: string(v.description ?? ""),
		prompt: string(v.prompt ?? "")
	};
}
function shotFields(v) {
	return {
		description: string(v.description ?? ""),
		dialogue: string(v.dialogue ?? ""),
		prompt: string(v.prompt ?? ""),
		motion: string(v.motion ?? ""),
		seconds: integer(v.seconds ?? 4, 1, 30),
		assets: unique(v.assets ?? [])
	};
}
function saveAsset(p, v, id) {
	const prev = id ? lookup(p.assets, id) : void 0;
	const fields = assetFields({
		...prev,
		...v
	});
	check(!p.assets.some((a) => a.id !== id && a.name === fields.name), "资产名称重复，请换一个名字");
	if (prev) return Object.assign(prev, fields);
	const asset = {
		...fields,
		id: uuid(),
		image: blank()
	};
	p.assets.push(asset);
	return asset;
}
function saveShot(p, ep, v, id) {
	const prev = id ? lookup(ep.shots, id) : void 0;
	const fields = shotFields({
		...prev,
		...v
	});
	fields.assets.forEach((asset) => lookup(p.assets, asset));
	if (prev) return Object.assign(prev, fields);
	const shot = {
		...fields,
		id: uuid(),
		image: blank(),
		video: blank()
	};
	ep.shots.push(shot);
	return shot;
}
function applyBreakdown(p, ep, draft) {
	for (const a of draft.assets ?? []) if (!p.assets.some((current) => current.name === a.name)) saveAsset(p, a);
	for (const shot of draft.shots ?? []) {
		const assets = unique(shot.assets).map((name) => {
			const match = p.assets.find((a) => a.name === name);
			check(match, "找不到分镜引用的资产「" + name + "」");
			return match.id;
		});
		saveShot(p, ep, {
			...shot,
			assets
		});
	}
}
function item(p, ep, id) {
	return p.assets.find((a) => a.id === id) ?? lookup(ep.shots, id);
}
function reel(target, kind) {
	if (kind === "image") return target.image;
	check(kind === "video" && "video" in target, "只能给分镜设置视频");
	return target.video;
}
function addVersion(target, kind, version) {
	const r = reel(target, kind);
	if (!r.versions.some((v) => v.file === version.file)) r.versions.unshift(version);
	r.selected = version.file;
}
function reels(p) {
	return [...p.assets.map((a) => a.image), ...p.episodes.flatMap((e) => e.shots.flatMap((s) => [s.image, s.video]))];
}
function mutate(p, ep, cmd) {
	switch (cmd.op) {
		case "settings":
			settings(p, cmd.values);
			break;
		case "episode": {
			const next = episode(cmd.name);
			check(!p.episodes.some((e) => e.name === next.name), "分集名称不能重复");
			p.episodes.push(next);
			return { episode: next.id };
		}
		case "renameEpisode": {
			const target = lookup(p.episodes, cmd.id);
			const name = string(cmd.name, true);
			check(!p.episodes.some((e) => e.id !== target.id && e.name === name), "分集名称不能重复");
			target.name = name;
			break;
		}
		case "script":
			writeScript(p, ep, cmd.script, "agent");
			break;
		case "discardDraft": return { discard: discardText(ep, cmd.id) };
		case "apply": {
			const { record, draft } = "id" in cmd ? readText(p, ep, cmd.id) : {
				record: void 0,
				draft: cmd.draft
			};
			const generated = record && "mode" in record ? record : void 0;
			if (draft.script !== void 0) {
				check(draft.script.trim(), "剧本不能为空");
				const source = generated?.mode ?? (record ? "restore" : "import");
				check(source !== "split", "拆解结果格式错误");
				writeScript(p, ep, draft.script, source);
			} else {
				check(!generated?.applied, "这份拆解已追加到分镜，请勿重复应用");
				check(draft.shots?.length || draft.assets?.length, "拆解结果为空");
				applyBreakdown(p, ep, draft);
			}
			if (generated) generated.applied = true;
			break;
		}
		case "asset": return { id: saveAsset(p, cmd.values, cmd.id).id };
		case "shot": return { id: saveShot(p, ep, cmd.values, cmd.id).id };
		case "duplicate": {
			const source = item(p, ep, cmd.id);
			const id = uuid();
			if ("kind" in source) {
				const base = source.name + " 副本";
				const names = new Set(p.assets.map((a) => a.name));
				let name = base;
				for (let i = 2; names.has(name); i++) name = base + " " + i;
				p.assets.splice(p.assets.indexOf(source) + 1, 0, {
					...structuredClone(source),
					id,
					name
				});
			} else ep.shots.splice(ep.shots.indexOf(source) + 1, 0, {
				...structuredClone(source),
				id
			});
			return { id };
		}
		case "move": {
			const shot = lookup(ep.shots, cmd.id);
			const i = integer(cmd.index, 0, ep.shots.length - 1);
			ep.shots.splice(ep.shots.indexOf(shot), 1);
			ep.shots.splice(i, 0, shot);
			break;
		}
		case "remove": {
			const target = item(p, ep, cmd.id);
			check(!p.tasks.some((t) => t.item === target.id && active(t)), "还有任务未完成，请先处理任务");
			if ("kind" in target) {
				const refs = p.episodes.flatMap((e) => e.shots.flatMap((s, i) => s.assets.includes(target.id) ? [e.name + "·镜头 " + (i + 1)] : []));
				check(!refs.length, "请先解除以下分镜的引用：" + refs.join("、"));
				p.assets.splice(p.assets.indexOf(target), 1);
			} else ep.shots.splice(ep.shots.indexOf(target), 1);
			break;
		}
		case "version":
		case "discard": {
			const r = reel(item(p, ep, cmd.id), cmd.kind);
			const i = r.versions.findIndex((v) => v.file === cmd.file);
			check(i >= 0, "找不到该版本");
			if (cmd.op === "version") r.selected = cmd.file;
			else {
				check(!p.tasks.some(active), "请先处理未完成的任务，避免删除任务需要的素材");
				r.versions.splice(i, 1);
				if (r.selected === cmd.file) r.selected = r.versions[0]?.file ?? "";
				if (!reels(p).some((m) => m.versions.some((v) => v.file === cmd.file))) return { discard: cmd.file };
			}
			break;
		}
		default: throw new Error("未知操作");
	}
	return {};
}
// src/shared/styles.ts
var presets = [
	["写实电影", "写实电影质感，低饱和色彩，冷暖光影对比，轮廓光勾勒主体，暗部保留细节，细腻胶片颗粒。"],
	[
		"真人短剧",
		"真人短剧风格，明亮柔和的自然光，通透暖色调，真实肤色和细微表情，主体清晰，背景轻微虚化。",
		"写实摄影质感，明亮柔和的自然光，通透暖色调，主体清晰，背景轻微虚化。"
	],
	["日系动漫", "日系二维动画，干净流畅的勾线，鲜明的赛璐璐明暗色块，细腻的手绘背景，光影层次清晰。"],
	["国风水墨", "中国水墨画，宣纸肌理，干湿笔触交错，以浓淡墨色表现远近，疏密有致，留白处以少量朱红点睛。"],
	[
		"3D 动画",
		"风格化 3D 动画，圆润立体的造型，生动的表情，细腻的材质纹理，柔和的环境反光与通透的体积光。",
		"风格化 3D 动画，圆润立体的造型，细腻的材质纹理，柔和的环境反光与通透的体积光。"
	],
	["手绘插画", "手绘水粉插画，简洁的大色块，暖橙与青绿配色，保留不规则的笔触边缘、颜料叠色和纸张颗粒。"],
	["赛博朋克", "赛博朋克科幻影像，深色基调，青蓝与品红霓虹交错，高反差轮廓光，金属反射与薄雾中的光晕。"],
	["黏土动画", "黏土定格动画，手捏的圆润造型，哑光黏土表面可见细微指纹，微缩布景，柔和棚灯与自然投影。"]
];
function neutralStyle(style) {
	return presets.find(([, prompt]) => prompt === style.trim())?.[2] ?? style;
}
// src/models/gateway.ts
var origin = "https://zhengshuyun.com";
function checkOrigin() {
	const override = process.env.DSH_DESKTOP_DEV_APP === "1" && process.env.ZHENGSHUYUN_API_ORIGIN;
	check(!override || URL.parse(override)?.href === "https://zhengshuyun.com/", "视频工作台仅支持整数云线上服务");
}
var fingerprint = (key) => createHash("sha256").update(key).digest("hex");
var RequestIssue = class extends Error {
	state;
	constructor(state, message) {
		super(message);
		this.state = state;
	}
};
function safeError(err) {
	return (err instanceof Error ? err.message : String(err)).replace(/(Bearer\s+|sk-)[\w.-]+/gi, "[已隐藏]").replace(/https?:\/\/[^\s"]+\?[^\s"]+/gi, "[临时链接]");
}
async function request(path, key, signal, action = "query") {
	const submission = typeof action === "object" ? action : void 0;
	const body = submission?.body;
	const download = action === "download";
	const result = await fetch(origin + path, {
		method: submission ? "POST" : "GET",
		headers: {
			authorization: "Bearer " + key,
			...body && !(body instanceof FormData) && { "content-type": "application/json" },
			...submission && { "Idempotency-Key": submission.taskId }
		},
		body: body instanceof FormData ? body : JSON.stringify(body),
		signal: AbortSignal.any([signal, AbortSignal.timeout(body ? 6e5 : download ? 3e5 : 6e4)]),
		redirect: "manual"
	});
	if (download && [
		301,
		302,
		303,
		307,
		308
	].includes(result.status)) {
		const location = result.headers.get("location");
		check(location, "视频缺少下载地址");
		return signed(new URL(location, origin).href, signal);
	}
	if (!result.ok) {
		const text = await result.text();
		let code;
		let message = text;
		try {
			const error = JSON.parse(text)?.error;
			code = error?.code;
			message = error?.message ?? text;
		} catch {}
		const state = code === "media_pending_review" ? "review" : result.status >= 500 || [
			408,
			409,
			429
		].includes(result.status) ? "paused" : "failed";
		const detail = String(message).replaceAll(key, "[已隐藏]");
		throw new RequestIssue(state, `HTTP ${result.status} ${code ?? ""} ${detail}`);
	}
	return result;
}
async function signed(url, signal) {
	for (let i = 0; i < 5; i++) {
		check(new URL(url).protocol === "https:", "下载地址必须使用 HTTPS");
		const r = await fetch(url, {
			redirect: "manual",
			signal: AbortSignal.any([signal, AbortSignal.timeout(3e5)])
		});
		if (r.ok) return r;
		if (!r.headers.get("location") || r.status < 300 || r.status >= 400) throw new Error("素材下载失败 HTTP " + r.status);
		url = new URL(r.headers.get("location"), url).href;
	}
	throw new Error("下载重定向次数过多");
}
async function catalog(key, signal) {
	const { data } = await (await request("/v1/models", key, signal)).json();
	check(Array.isArray(data), "模型目录返回格式错误");
	return Object.fromEntries(Object.entries(endpoints).map(([kind, endpoint]) => [kind, data.filter((row) => row.supported_endpoints?.includes(endpoint)).map((row) => row.id)]));
}
var ModelCatalog = class {
	entry;
	clear() {
		this.entry?.controller.abort();
		this.entry = void 0;
	}
	async read(key, signal, refresh = false) {
		signal.throwIfAborted();
		const id = fingerprint(key);
		let entry = this.entry;
		const expired = entry?.expires !== void 0 && (entry.expires <= Date.now() || refresh);
		if (!entry || entry.id !== id || expired) {
			this.clear();
			const controller = new AbortController();
			entry = {
				id,
				result: catalog(key, controller.signal),
				controller
			};
			this.entry = entry;
		}
		let models;
		try {
			models = await entry.result;
			entry.expires ??= Date.now() + 6e5;
		} catch (error) {
			if (this.entry === entry) this.clear();
			throw error;
		}
		signal.throwIfAborted();
		check(this.entry === entry, "模型列表已变化，请重新读取");
		return models;
	}
};
function reference(project, file) {
	const type = {
		".jpg": "image/jpeg",
		".png": "image/png",
		".webp": "image/webp"
	}[extname(file)];
	check(type, "参考图仅支持 PNG、JPEG 或 WebP");
	return openAsBlob(local(project, file), { type });
}
async function image(project, id, spec, key, signal) {
	const { model, prompt, references, size, quality } = spec;
	const params = {
		model,
		prompt,
		...size && { size },
		...quality && { quality }
	};
	let payload = params;
	if (references.length) {
		const form = new FormData();
		for (const [name, value] of Object.entries(params)) form.append(name, value);
		for (const file of references) form.append(references.length === 1 ? "image" : "image[]", await reference(project, file), basename(file));
		payload = form;
	}
	const res = await request(references.length ? endpoints.edit : endpoints.image, key, signal, {
		taskId: id,
		body: payload
	});
	if (res.status === 202) throw new RequestIssue("paused", "原请求仍在处理中，请稍后恢复取件");
	const pic = (await res.json()).data?.[0];
	if (pic?.b64_json) return new Response(Buffer.from(pic.b64_json, "base64"));
	check(pic?.url, "生图响应缺少成品");
	return signed(pic.url, signal);
}
async function video(project, id, spec, key, signal, remote, progress) {
	let job;
	if (!remote) {
		const form = new FormData();
		form.append("model", spec.model);
		form.append("prompt", spec.prompt);
		if (spec.seconds) form.append("seconds", String(spec.seconds));
		if (spec.size) form.append("size", spec.size);
		const file = spec.references[0];
		if (file) form.append("input_reference", await reference(project, file), basename(file));
		job = await (await request(endpoints.video, key, signal, {
			taskId: id,
			body: form
		})).json();
		check(typeof job?.id === "string" && job.id.trim(), "视频响应缺少任务号，请稍后恢复原任务");
		remote = job.id.trim();
		await progress(remote, job.progress ?? 0);
	}
	const path = endpoints.video + "/" + encodeURIComponent(remote);
	while (!signal.aborted) {
		job ??= await (await request(path, key, signal)).json();
		if (job.status === "completed") return request(path + "/content", key, signal, "download");
		if (job.status === "failed") throw new RequestIssue("failed", job.error?.message || "视频生成失败");
		check(job.status === "queued" || job.status === "in_progress", "未知视频状态 " + job.status);
		await progress(remote, job.progress ?? 0);
		await setTimeout$1(5e3, void 0, { signal });
		job = void 0;
	}
	throw signal.reason;
}
// src/media/output.ts
var run$1 = promisify(execFile);
function outputPlan(p, ep, options) {
	check(options.kind === "export" || options.kind === "render", "请选择导出方式");
	if (options.music) check(p.music.some((m) => m.file === options.music), "请选择项目内的音乐");
	const clips = ep.shots.map((s, i) => ({
		no: String(i + 1).padStart(3, "0"),
		description: s.description,
		dialogue: s.dialogue,
		prompt: s.prompt,
		motion: s.motion,
		assets: s.assets.map((id) => p.assets.find((a) => a.id === id).name),
		image: s.image.selected,
		video: s.video.selected
	}));
	if (options.kind === "render") {
		check(clips.length, "请先添加分镜");
		const missing = clips.filter((c) => !c.video);
		check(!missing.length, "以下镜头缺少视频：" + missing.map((c) => c.no).join("、"));
	}
	return {
		kind: options.kind,
		ratio: p.ratio,
		title: p.name,
		episode: ep.name,
		script: ep.script,
		clips,
		assets: p.assets.map((a) => ({
			name: a.name,
			description: a.description,
			prompt: a.prompt,
			file: a.image.selected
		})),
		music: options.music,
		original: integer(options.original ?? 100, 0, 100),
		background: integer(options.background ?? 20, 0, 100)
	};
}
async function materials(project, plan, tmp, signal) {
	const copy = async (file, name) => {
		if (!file) return "";
		signal.throwIfAborted();
		const path = name + extname(file);
		await copyFile(local(project, file), join(tmp, path));
		return path;
	};
	await writeFile(join(tmp, "剧本.txt"), plan.script);
	for (const [i, a] of plan.assets.entries()) a.file = await copy(a.file, "资产-" + String(i + 1).padStart(3, "0"));
	for (const [i, clip] of plan.clips.entries()) {
		const name = String(i + 1).padStart(3, "0");
		clip.image = await copy(clip.image, name);
		clip.video = await copy(clip.video, name);
	}
	await writeFile(join(tmp, "分镜.json"), JSON.stringify({
		项目: plan.title,
		分集: plan.episode,
		资产: plan.assets,
		分镜: plan.clips
	}, null, 2));
	await writeFile(join(tmp, "提示词.txt"), plan.clips.map((s) => [
		s.no + " " + s.description,
		"对白：" + s.dialogue,
		"画面：" + s.prompt,
		"动作：" + s.motion
	].join("\n")).join("\n\n"));
}
async function compose(project, plan, tmp, signal, report) {
	const ffmpeg = path;
	check(platformKey(), `暂不支持在 ${process.platform}-${process.arch} 上合成视频`);
	check(ffmpeg && path$1, "视频合成组件未安装完整，请检查网络和安装源，启用可选依赖后重新安装插件");
	const opts = {
		cwd: tmp,
		windowsHide: true,
		signal
	};
	const execute = (...args) => run$1(ffmpeg, [
		"-nostdin",
		"-loglevel",
		"error",
		"-y",
		"-protocol_whitelist",
		"file,pipe",
		...args
	], opts);
	const size = {
		"16:9": "1920:1080",
		"9:16": "1080:1920",
		"1:1": "1080:1080"
	}[plan.ratio];
	const list = [];
	for (const [i, c] of plan.clips.entries()) {
		signal.throwIfAborted();
		const path = local(project, c.video);
		const { stdout } = await run$1(path$1, [
			"-v",
			"error",
			"-protocol_whitelist",
			"file,pipe",
			"-show_entries",
			"stream=codec_type,duration:format=duration",
			"-of",
			"json",
			path
		], opts);
		const data = JSON.parse(stdout);
		const video = data.streams.find((s) => s.codec_type === "video");
		const seconds = Number(video?.duration || data.format.duration);
		check(video && seconds > 0 && Number.isFinite(seconds), "无法读取镜头 " + c.no + " 的时长");
		const audio = data.streams.some((s) => s.codec_type === "audio");
		const name = "part-" + i + ".mp4";
		await execute("-i", path, ...audio ? [] : [
			"-f",
			"lavfi",
			"-i",
			"anullsrc=r=48000:cl=stereo"
		], "-map", "0:v:0", "-map", audio ? "0:a:0" : "1:a:0", "-t", String(seconds), "-vf", `scale=${size}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${size}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p`, "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-af", "aresample=48000:async=1:first_pts=0,apad", "-ac", "2", "-ar", "48000", "-c:a", "aac", name);
		list.push("file " + name);
		await report(Math.round((i + 1) * 90 / plan.clips.length));
	}
	await writeFile(join(tmp, "files.txt"), list.join("\n") + "\n");
	const music = plan.music && plan.background > 0;
	const mix = "[0:a]volume=" + plan.original / 100 + "[sound]" + (music ? ";[1:a]volume=" + plan.background / 100 + "[music];[sound][music]amix=inputs=2:duration=first:normalize=0[out]" : "");
	await execute("-f", "concat", "-safe", "1", "-i", "files.txt", ...music ? [
		"-stream_loop",
		"-1",
		"-protocol_whitelist",
		"file,pipe",
		"-i",
		local(project, plan.music)
	] : [], "-filter_complex", mix, "-map", "0:v:0", "-map", music ? "[out]" : "[sound]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "movie.mp4");
}
async function publish(project, plan, signal, report) {
	const id = uuid();
	const temp = join(dir(project), ".render-" + id);
	const result = "exports/" + id + (plan.kind === "render" ? ".mp4" : "");
	await mkdir(temp);
	try {
		if (plan.kind === "export") await materials(project, plan, temp, signal);
		else await compose(project, plan, temp, signal, report);
		signal.throwIfAborted();
		await rename(plan.kind === "export" ? temp : join(temp, "movie.mp4"), local(project, result));
		return result;
	} finally {
		await rm(temp, {
			recursive: true,
			force: true
		});
	}
}
// src/media/files.ts
var types = {
	jpg: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
	mp4: "video/mp4",
	mov: "video/quicktime",
	webm: "video/webm",
	mp3: "audio/mpeg",
	wav: "audio/wav",
	m4a: "audio/mp4",
	ogg: "audio/ogg"
};
function extension(file, kind) {
	const fd = openSync(file, "r");
	const b = Buffer.alloc(16);
	try {
		check(readSync(fd, b) >= 12, "素材内容不完整");
	} finally {
		closeSync(fd);
	}
	const head = b.toString("latin1");
	if (kind === "image") {
		if (b.readUInt16BE() === 65496) return "jpg";
		if (b.readUInt32BE() === 0x89504e47) return "png";
		if (head.startsWith("RIFF") && head.startsWith("WEBP", 8)) return "webp";
		throw new Error("图片仅支持 JPEG、PNG、WebP");
	}
	if (kind === "video") {
		if (head.startsWith("ftyp", 4)) return head.startsWith("qt  ", 8) ? "mov" : "mp4";
		if (b.readUInt32BE() === 440786851) return "webm";
		throw new Error("视频仅支持 MP4、MOV 或 WebM");
	}
	if (head.startsWith("ftyp", 4)) return "m4a";
	if (head.startsWith("OggS")) return "ogg";
	if (head.startsWith("RIFF") && head.startsWith("WAVE", 8)) return "wav";
	if (head.startsWith("ID3") || (b.readUInt16BE() & 65504) === 65504) return "mp3";
	throw new Error("音乐仅支持 MP3、WAV、M4A 或 Ogg");
}
async function receive(project, source, kind, asset, signal) {
	const id = uuid();
	const tmp = join(dir(project), id + ".tmp");
	const max = (kind === "image" ? 32 : kind === "audio" ? 256 : 2048) * 1024 * 1024;
	check(source.body, "没有收到文件");
	let bytes = 0;
	try {
		const stream = source.body.pipeThrough(new TransformStream({ transform(chunk, controller) {
			bytes += chunk.length;
			check(bytes <= max, "文件超过大小限制 " + max / 1024 / 1024 + " MB");
			controller.enqueue(chunk);
		} }));
		await pipeline(stream.values(), createWriteStream(tmp, { flags: "wx" }), { signal });
		const file = (asset ? "assets" : kind === "image" ? "images" : kind === "video" ? "videos" : "audio") + "/" + id + "." + extension(tmp, kind);
		renameSync(tmp, local(project, file));
		return file;
	} finally {
		rmSync(tmp, { force: true });
	}
}
function serve(request, p, file) {
	check(reels(p).some((r) => r.versions.some((v) => v.file === file)) || p.music.some((m) => m.file === file) || p.tasks.some((t) => t.kind === "render" && t.result === file), "文件不存在");
	const path = local(p.id, file);
	const size = statSync(path).size;
	const match = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
	const start = Number(match?.[1] || 0);
	const end = match?.[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
	if (start > end) return new Response(null, {
		status: 416,
		headers: { "content-range": "bytes */" + size }
	});
	const headers = {
		"content-type": types[file.split(".").at(-1)] ?? "application/octet-stream",
		"content-length": String(end - start + 1),
		"accept-ranges": "bytes",
		"cache-control": "private, max-age=3600",
		"x-content-type-options": "nosniff",
		...match && { "content-range": `bytes ${start}-${end}/${size}` }
	};
	const body = request.method === "HEAD" ? null : Readable.toWeb(createReadStream(path, {
		start,
		end
	}));
	return new Response(body, {
		status: match ? 206 : 200,
		headers
	});
}
// src/core/tasks.ts
var saved = (p, id) => local(p, "tasks/" + id + ".json");
function taskInfo(ep, kind, label, target = "", model = "") {
	return {
		id: uuid(),
		batch: "",
		episode: ep.id,
		item: target,
		model,
		label,
		kind,
		state: "queued",
		created: Date.now(),
		owner: process.pid
	};
}
function appearance(asset) {
	const details = asset.description.trim();
	const name = asset.kind + "「" + asset.name + "」";
	if (!details) return name;
	return name + (asset.kind === "场景" ? "（空间布局和主光方向以此为准）" : "") + "：" + details;
}
function videoSpeech(script, dialogue) {
	if (!dialogue) return "无对白，无旁白。";
	if (!/[：:\n]/.test(dialogue)) {
		const phrases = (line) => line.replace(/[\s\p{P}]+/gu, " ").trim();
		const spoken = phrases(dialogue);
		for (const line of script.split("\n")) {
			const narration = line.match(/^\s*(?:旁白|画外音)\s*([（(][^）)]+[）)])?\s*[：:](.+)$/);
			if (!narration || !spoken) continue;
			const body = phrases(narration[2]);
			if (body.replaceAll(" ", "") === spoken.replaceAll(" ", "") || ` ${body} `.includes(` ${spoken} `)) return "画外音" + (narration[1] || "（清晰自然的中音，语速平稳）") + "：“" + dialogue + "”";
		}
	}
	return "只说以下台词。人物对白匹配口型，画外音不配口型。画面中无人说话时用画外音，不新增出镜人物。\n" + dialogue;
}
function generatePlan(p, ep, input, models, key) {
	const ids = unique(input.ids);
	check(ids.length, "请先选择生成目标");
	const { kind } = input;
	check(kind === "video" || kind === "image", "请选择生图或视频");
	if (input.size) check(/^\d{2,5}x\d{2,5}$/.test(input.size), "尺寸应为宽x高，例如 1280x720");
	if (input.quality) check([
		"auto",
		"low",
		"medium",
		"high"
	].includes(input.quality), "不支持该质量");
	const style = neutralStyle(p.style);
	return ids.map((id) => {
		const target = item(p, ep, id);
		const asset = "kind" in target;
		const title = asset ? target.name : "镜头 " + (ep.shots.indexOf(target) + 1);
		const refs = [];
		const desc = [];
		let seconds;
		const useRef = input.reference !== false;
		if (kind === "video") {
			check(!asset, "资产不能直接生成视频，请添加分镜");
			if (target.image.selected && useRef) refs.push(target.image.selected);
			const summary = target.description.trim();
			const frame = target.prompt.trim();
			const motion = target.motion.trim();
			check(summary || frame || motion, "请填写有效文字");
			if (refs.length) desc.push("从所给首帧连续拍摄，延续图中主体外观、空间关系和光线。", motion || summary || frame);
			else {
				const visual = frame || summary;
				const action = motion || summary;
				if (visual && action && visual !== action) {
					desc.push("主体、景别和构图参考以下画面，光线以场景设定为准：" + visual);
					desc.push("从动作发生前起拍，一个连续镜头，按以下顺序完成一次：" + action);
				} else desc.push(action || visual);
				if (target.assets.length) {
					desc.push("沿用以下外观，只呈现镜头中指定的主体和部位。");
					for (const assetId of target.assets) desc.push(appearance(lookup(p.assets, assetId)));
				}
			}
			desc.push(videoSpeech(ep.script, target.dialogue.trim()), "保留现场环境声和同步动作音效，不加背景音乐或额外字幕。");
			seconds = integer(input.seconds ?? target.seconds, 1, 30);
		} else if (asset) {
			if (target.image.selected && useRef) refs.push(target.image.selected);
			if (target.kind === "场景" && target.description.trim()) {
				desc.push(appearance(target));
				if (target.prompt.trim() !== target.description.trim()) desc.push(target.prompt);
			} else desc.push(target.kind + "「" + target.name + "」", target.prompt || target.description);
			if (refs.length) desc.push("以原图为基础修改，保留未指定变更的外观细节。");
			if (target.kind === "场景") desc.push("未指定人物时拍摄无人空镜，清楚展示空间布局和光源方向。");
			if (target.kind === "道具") desc.push("突出道具轮廓和材质，未指定人物时单独展示道具。");
			if (target.kind === "角色") desc.push("只展示指定角色和出镜部位，清楚呈现外观特征。");
			desc.push("单幅画面，不额外添加文字、标识或水印。");
		} else {
			desc.push("按指定景别和位置绘制一张首帧。若描述包含动作过程，只画动作即将开始的状态，结果留到视频中。", string(target.prompt || target.description, true));
			if (target.assets.length) desc.push("按以下设定匹配外观和场景，姿态和取景以本镜头为准。");
			for (const assetId of target.assets) {
				const a = lookup(p.assets, assetId);
				if (useRef && a.image.selected) refs.push(a.image.selected);
				desc.push((useRef && a.image.selected ? "参考图" + refs.length + " " : "") + appearance(a));
			}
			if (useRef && input.reference === true && target.image.selected) {
				refs.push(target.image.selected);
				desc.push("以参考图" + refs.length + "为原图修改，保留未指定变更的内容。");
			}
			desc.push("只呈现指定的主体和部位，不额外添加分格、字幕或水印。");
		}
		if (style) desc.push("画面风格：" + style);
		if (!input.size) desc.push("画幅 " + p.ratio);
		const mode = kind === "image" && refs.length ? "edit" : kind;
		const model = mode === "edit" && input.editModel || input.model || p.models[mode] || mode === "edit" && models.edit.includes(p.models.image) && p.models.image || models[mode][0];
		check(model && models[mode].includes(model), title + " 请先选择有权限的" + (mode === "edit" ? "参考图编辑" : mode === "image" ? "生图" : "视频") + "模型");
		const media = {
			kind,
			model,
			prompt: desc.filter(Boolean).join("\n"),
			references: refs,
			seconds,
			size: input.size || void 0,
			quality: kind === "image" ? input.quality || void 0 : void 0
		};
		return {
			task: taskInfo(ep, kind, title, id, model),
			plan: {
				media,
				keyId: fingerprint(key)
			}
		};
	});
}
var Tasks = class {
	pending = [];
	limits = {
		...configuredConcurrency(),
		export: 1
	};
	counts = {
		image: 0,
		video: 0,
		render: 0,
		export: 0
	};
	credential;
	changed;
	lifetime = new AbortController();
	owned = /* @__PURE__ */ new Set();
	constructor(credential, changed) {
		this.credential = credential;
		this.changed = changed;
		this.recover();
	}
	get running() {
		return this.owned.size > 0;
	}
	setConcurrency(limits) {
		if (limits.image === this.limits.image && limits.video === this.limits.video && limits.render === this.limits.render) return;
		this.limits = {
			...limits,
			export: 1
		};
		this.drain();
	}
	recover() {
		for (const p of library().projects) {
			const stale = (t) => (t.state === "queued" || t.state === "running") && !alive(t.owner);
			if (p.tasks.some(stale)) edit(p.id, void 0, (project) => {
				for (const t of project.tasks.filter(stale)) {
					t.state = "paused";
					t.message = t.remote ? "进程已退出，可恢复查单" : "上次执行已中断，可继续原任务";
					delete t.owner;
				}
			});
		}
	}
	close() {
		this.lifetime.abort();
		for (const ref of this.pending.splice(0)) {
			this.pause(ref);
			this.owned.delete(ref.task);
		}
	}
	pause(ref) {
		this.change(ref, (t) => {
			t.state = "paused";
			delete t.owner;
			t.message = "工作台已关闭，可恢复原任务";
		});
	}
	enqueue(at, entries) {
		const batch = uuid();
		const written = [];
		try {
			edit(at.project, at.revision, (p) => {
				for (const { task, plan } of entries) {
					task.batch = batch;
					check(!p.tasks.some((t) => active(t) && t.kind === task.kind && t.item === task.item), "同一目标已有任务，请先处理原任务");
					const file = saved(p.id, task.id);
					atomic(file, plan);
					written.push(file);
					p.tasks.unshift(task);
				}
			});
		} catch (err) {
			for (const file of written) rmSync(file, { force: true });
			throw err;
		}
		this.schedule(entries.map(({ task }) => ({
			project: at.project,
			task: task.id,
			kind: task.kind
		})));
		return {
			batch,
			tasks: entries.map((e) => e.task.id)
		};
	}
	control(ref, op) {
		const project = edit(ref.project, void 0, (p) => {
			const t = lookup(p.tasks, ref.task);
			if (op === "stop") {
				check([
					"queued",
					"paused",
					"review"
				].includes(t.state), "只能移除排队或暂停的本地任务，已提交任务将继续查单");
				t.state = "cancelled";
				t.message = t.remote ? "已停止本地跟踪，不会撤销远端生成或扣费" : "已停止本地任务";
				delete t.owner;
			} else {
				check(["paused", "review"].includes(t.state), "任务无需恢复");
				t.state = "queued";
				t.owner = process.pid;
				delete t.message;
			}
		});
		if (op === "resume") this.schedule([{
			...ref,
			kind: lookup(project.tasks, ref.task).kind
		}]);
		else {
			this.pending = this.pending.filter((job) => job.task !== ref.task);
			this.owned.delete(ref.task);
		}
	}
	schedule(refs) {
		for (const ref of refs) {
			this.owned.add(ref.task);
			this.pending.push(ref);
		}
		this.drain();
	}
	change(ref, fn) {
		edit(ref.project, void 0, (p) => {
			const t = lookup(p.tasks, ref.task);
			if (this.owned.has(t.id) && t.owner === process.pid && active(t)) fn(t, p);
		});
		this.changed();
	}
	async persist(ref, fn) {
		for (let i = 0;; i++) try {
			this.change(ref, fn);
			return;
		} catch (err) {
			if (i >= 5 || !safeError(err).includes("正在保存")) throw err;
			await setTimeout$1(75);
		}
	}
	drain() {
		while (this.pending.length && !this.lifetime.signal.aborted) {
			const index = this.pending.findIndex(({ kind }) => this.counts[kind] < this.limits[kind]);
			if (index < 0) return;
			const [ref] = this.pending.splice(index, 1);
			this.counts[ref.kind]++;
			this.run(ref);
		}
	}
	async run(ref) {
		try {
			await this.execute(ref);
		} catch (error) {
			try {
				await this.persist(ref, (t) => {
					t.state = this.lifetime.signal.aborted ? "paused" : error instanceof RequestIssue ? error.state : t.kind === "render" || t.kind === "export" ? "failed" : "paused";
					t.message = safeError(error);
					delete t.owner;
				});
			} catch (saveError) {
				console.error("无法保存任务状态", ref, safeError(saveError), safeError(error));
			}
		} finally {
			this.owned.delete(ref.task);
			this.counts[ref.kind]--;
			this.drain();
		}
	}
	async execute(ref) {
		const { project, task: id } = ref;
		const signal = this.lifetime.signal;
		let start = false;
		await this.persist(ref, (t) => {
			if (t.state === "queued") {
				t.state = "running";
				start = true;
			}
		});
		if (!start) return;
		const p = read(project);
		const t = lookup(p.tasks, id);
		const ep = lookup(p.episodes, t.episode);
		const plan = json(saved(project, id));
		const progress = async (remote, value) => {
			if (t.remote === remote && t.progress === value) return;
			await this.persist(ref, (current) => {
				current.remote = remote;
				current.progress = value;
			});
			t.remote = remote;
			t.progress = value;
		};
		let file;
		if ("output" in plan) file = await publish(project, plan.output, signal, (pct) => progress("", pct));
		else {
			const key = await this.credential(signal);
			check(fingerprint(key) === plan.keyId, "当前 Key 已切换，请恢复原 Key 后继续原任务");
			const { media } = plan;
			file = await receive(project, media.kind === "image" ? await image(project, id, media, key, signal) : await video(project, id, media, key, signal, t.remote, progress), media.kind, "kind" in item(p, ep, t.item), signal);
		}
		await this.persist(ref, (current, latest) => {
			if ("media" in plan) {
				addVersion(item(latest, lookup(latest.episodes, t.episode), t.item), plan.media.kind, {
					file,
					created: Date.now(),
					model: t.model,
					prompt: plan.media.prompt
				});
				latest.revision++;
				latest.updated = Date.now();
			}
			current.result = file;
			current.state = "done";
			current.progress = 100;
			delete current.owner;
		});
	}
};
// src/core/events.ts
var StudioEvents = class {
	lifetime = new AbortController();
	clients = /* @__PURE__ */ new Set();
	watchers = /* @__PURE__ */ new Map();
	pending = /* @__PURE__ */ new Set();
	timer;
	notify(change) {
		if (!this.clients.size) return;
		this.pending.add(change);
		if (this.timer) return;
		this.timer = setTimeout(() => {
			this.timer = void 0;
			for (const event of this.pending) {
				const data = Buffer.from("data: " + event + "\n\n");
				for (const client of this.clients) client.enqueue(data);
			}
			this.pending.clear();
		}, 50);
	}
	connect(request) {
		const signal = AbortSignal.any([request, this.lifetime.signal]);
		let client;
		const detach = () => {
			signal.removeEventListener("abort", abort);
			if (this.clients.delete(client) && !this.clients.size) this.stopWatching();
		};
		const abort = () => {
			detach();
			client.close();
		};
		const body = new ReadableStream({
			start: (controller) => {
				client = controller;
				if (signal.aborted) return client.close();
				this.clients.add(client);
				signal.addEventListener("abort", abort, { once: true });
				client.enqueue(Buffer.from(": ready\n\n"));
			},
			cancel: detach
		});
		return new Response(body, { headers: {
			"content-type": "text/event-stream",
			"cache-control": "no-store"
		} });
	}
	track(projects, debug) {
		if (!this.clients.size) return;
		const paths = /* @__PURE__ */ new Set([
			configDir,
			root,
			...projects.map((p) => join(root, p.id))
		]);
		for (const [path, watcher] of this.watchers) {
			if (paths.has(path)) continue;
			watcher.close();
			this.watchers.delete(path);
		}
		for (const path of paths) {
			if (this.watchers.has(path)) continue;
			try {
				if (path === configDir) mkdirSync(configDir, {
					recursive: true,
					mode: 448
				});
				const watcher = watch(path, { persistent: false }, (_, file) => {
					if (path === configDir && debug && (!file || file === "credential.json")) this.notify("models");
					if (!file || path === configDir && (file === "storage.json" || file === "concurrency.json") || path === root && idPattern.test(file) || file === "project.json") this.notify("state");
				});
				this.watchers.set(path, watcher);
				watcher.on("error", (error) => {
					watcher.close();
					this.watchers.delete(path);
					console.warn("目录监听中断，等待下次同步恢复", path, error);
				});
			} catch (error) {
				console.warn("无法监听目录，将使用定时同步", path, error);
			}
		}
	}
	stopWatching() {
		clearTimeout(this.timer);
		this.timer = void 0;
		this.pending.clear();
		for (const watcher of this.watchers.values()) watcher.close();
		this.watchers.clear();
	}
	close() {
		this.lifetime.abort();
	}
};
// src/core/open-result.ts
var run = promisify(execFile);
async function openResult(project, id) {
	const task = lookup(read(project).tasks, id);
	check(task.state === "done" && task.result, "任务尚无可打开的结果");
	const path = local(project, task.result);
	const directory = task.kind === "export";
	const stat = lstatSync(path, { throwIfNoEntry: false });
	check(directory ? stat?.isDirectory() : stat?.isFile(), "找不到任务结果，文件可能已移动或删除");
	try {
		if (process.platform === "darwin") await run("/usr/bin/open", directory ? [path] : ["-R", path]);
		else if (process.platform === "win32") {
			const child = spawn("explorer.exe", directory ? [path] : ["/select,", path], { stdio: "ignore" });
			await once(child, "spawn");
			child.unref();
		} else await run("xdg-open", [directory ? path : dirname(path)]);
	} catch (cause) {
		throw new Error("无法打开系统文件管理器，请复制下方路径手动打开。", { cause });
	}
}
// src/core/studio.ts
var Studio = class {
	current;
	access;
	jobs;
	events = new StudioEvents();
	catalog = new ModelCatalog();
	keyVersion = 0;
	workspace = uuid();
	pending = 0;
	constructor(access) {
		this.access = access;
		this.jobs = new Tasks(access.key, () => this.events.notify("state"));
	}
	close() {
		this.events.close();
		this.catalog.clear();
		this.jobs.close();
	}
	async models(signal, refresh = false) {
		const { available } = await this.loadCatalog(signal, refresh);
		return available;
	}
	async loadCatalog(signal, refresh = false) {
		const version = this.keyVersion;
		const key = await this.access.key(signal);
		check(version === this.keyVersion, "整数云 Key 已切换，请重新读取模型");
		return {
			key,
			available: await this.catalog.read(key, signal, refresh)
		};
	}
	keyChanged() {
		this.keyVersion++;
		this.catalog.clear();
		this.events.notify("models");
	}
	syncRoot() {
		const next = configuredRoot();
		if (next === root) return true;
		if (this.pending || this.jobs.running) return false;
		setRoot(next);
		this.current = void 0;
		this.workspace = uuid();
		this.jobs.recover();
		this.events.notify("state");
		return true;
	}
	checkWorkspace(expected) {
		check(this.syncRoot() && expected === this.workspace, "项目目录已变化，请刷新后重新操作");
	}
	async inWorkspace(action) {
		this.pending++;
		try {
			return await action();
		} finally {
			this.pending--;
		}
	}
	snapshot() {
		this.syncRoot();
		const concurrency = configuredConcurrency();
		this.jobs.setConcurrency(concurrency);
		const { projects, warnings } = library();
		this.events.track(projects, !!this.access.setKey);
		const project = projects.find((p) => p.id === this.current?.project);
		const ep = project?.episodes.find((e) => e.id === this.current?.episode);
		const current = project && ep ? place(project, ep.id) : void 0;
		if (!current && !warnings.length) this.current = void 0;
		return {
			concurrency,
			projects: projects.map((p) => {
				const shots = p.episodes.flatMap((e) => e.shots);
				return {
					id: p.id,
					name: p.name,
					revision: p.revision,
					style: p.style,
					models: p.models,
					updated: p.updated,
					ratio: p.ratio,
					count: shots.length,
					cover: shots.find((s) => s.image.selected)?.image.selected || p.assets.find((a) => a.image.selected)?.image.selected
				};
			}),
			root,
			workspace: this.workspace,
			plugin: !this.access.setKey,
			textModel: this.access.defaultModel?.(),
			current,
			project: current && project,
			warnings,
			jobs: projects.flatMap((p) => {
				const numbers = /* @__PURE__ */ new Map();
				for (const ep of p.episodes) ep.shots.forEach((shot, i) => numbers.set(shot.id, i + 1));
				const assets = new Map(p.assets.map((a) => [a.id, a.name]));
				return p.tasks.map((t) => {
					const no = numbers.get(t.item);
					let label = t.label;
					if (no) label = "镜头 " + String(no).padStart(2, "0") + (t.kind === "video" ? " · 视频" : " · 分镜图");
					else if (t.item) label = assets.get(t.item) ?? t.label + "（已删除）";
					return {
						...t,
						label,
						project: p.id,
						title: p.name + " / " + p.episodes.find((e) => e.id === t.episode)?.name
					};
				});
			}).sort((a, b) => b.created - a.created)
		};
	}
	ensureCurrent(at) {
		check(this.current && this.current.project === at.project && this.current.episode === at.episode, "当前项目或分集已变化，请重新查看后操作");
	}
	async perform(cmd, at, signal, agent, expected = this.workspace) {
		this.checkWorkspace(expected);
		const result = await this.inWorkspace(() => this.execute(cmd, at, signal, agent));
		if (cmd.op !== "draft" && cmd.op !== "text") this.events.notify("state");
		return result;
	}
	async execute(cmd, at, signal, agent) {
		signal.throwIfAborted();
		switch (cmd.op) {
			case "concurrency":
				this.jobs.setConcurrency(saveConcurrency(cmd.kind, cmd.value));
				return {};
			case "home":
				this.current = void 0;
				return {};
			case "open": {
				const p = read(cmd.project);
				const e = cmd.episode ? lookup(p.episodes, cmd.episode) : p.episodes[0];
				this.current = {
					project: p.id,
					episode: e.id
				};
				return place(p, e.id);
			}
			case "editProject":
			case "archiveProject": {
				check(!agent && !this.current, "请在项目首页操作");
				const revision = integer(cmd.revision, 1, Number.MAX_SAFE_INTEGER);
				if (cmd.op === "archiveProject") {
					check(this.pending === 1, "工作台正在处理操作，请稍后再删除项目");
					edit(cmd.project, revision, "archive");
				} else edit(cmd.project, revision, (p) => settings(p, cmd.values));
				return {};
			}
			case "copy":
			case "new": {
				const p = cmd.op === "copy" ? await create(cmd.name, void 0, cmd.project) : await create(cmd.name, cmd.ratio);
				this.current = {
					project: p.id,
					episode: p.episodes[0].id
				};
				return place(p, this.current.episode);
			}
			case "resume":
			case "stop":
				this.jobs.control(cmd, cmd.op);
				return {};
		}
		check(at, "请先选择或新建视频项目");
		if (!agent && cmd.op === "script" && cmd.previous !== void 0) return place(edit(at.project, void 0, (p) => {
			const e = lookup(p.episodes, at.episode);
			check(e.script === cmd.previous, "剧本已被其他入口修改，请核对后再保存");
			writeScript(p, e, cmd.script, "manual");
			p.updated = Date.now();
			p.revision++;
		}), at.episode);
		this.ensureCurrent(at);
		const p = read(at.project);
		check(p.revision === at.revision, "内容已更新，请核对最新修改后再操作");
		const ep = lookup(p.episodes, at.episode);
		if (cmd.op === "draft") {
			const { record, draft } = readText(p, ep, cmd.id);
			return {
				at,
				id: record.id,
				draft
			};
		}
		if (cmd.op === "publish") {
			const output = outputPlan(p, ep, cmd.input);
			return this.jobs.enqueue(at, [{
				task: taskInfo(ep, output.kind, output.kind === "render" ? "一键成片" : "导出素材"),
				plan: { output }
			}]);
		}
		if (cmd.op === "text") {
			check(this.access.prepareText, "请在整数云桌面端使用主会话创作");
			return this.access.prepareText(p, ep, cmd.mode, cmd.session, this.workspace);
		}
		if (cmd.op === "generate") {
			const approve = async (detail) => {
				if (agent) check(await agent.approve(p.name + " / " + ep.name + "\n" + detail), "已取消，未发起生成请求");
				signal.throwIfAborted();
				this.ensureCurrent(at);
				check(read(p.id).revision === at.revision, "项目已更新，请重新提交");
			};
			const { key, available } = await this.loadCatalog(signal);
			const entries = generatePlan(p, ep, cmd.input, available, key);
			const summary = /* @__PURE__ */ new Map();
			for (const { plan } of entries) if ("media" in plan) {
				const { model, seconds } = plan.media;
				const row = summary.get(model) ?? {
					count: 0,
					seconds: 0
				};
				row.count++;
				row.seconds += seconds ?? 0;
				summary.set(model, row);
			}
			await approve([...summary].map(([name, row]) => name + " · " + row.count + (row.seconds ? " 条视频，共 " + row.seconds + " 秒" : " 张图片")).join("\n"));
			check(await this.access.key(signal) === key, "整数云 Key 已切换，请重新提交");
			signal.throwIfAborted();
			this.ensureCurrent(at);
			return this.jobs.enqueue(at, entries);
		}
		let result = {};
		const updated = edit(p.id, at.revision, (latest) => {
			result = mutate(latest, lookup(latest.episodes, ep.id), cmd);
		});
		if (result.episode) this.current = {
			project: p.id,
			episode: result.episode
		};
		if (result.discard) rmSync(local(p.id, result.discard), { force: true });
		return {
			...result,
			...place(updated, this.current.episode)
		};
	}
	async upload(request, params) {
		const at = {
			project: params.get("project"),
			episode: params.get("episode"),
			revision: integer(Number(params.get("revision")), 1, Number.MAX_SAFE_INTEGER)
		};
		this.ensureCurrent(at);
		const kind = params.get("kind");
		check(kind === "image" || kind === "video" || kind === "audio", "未知文件类型");
		const id = params.get("id");
		const asset = read(at.project).assets.some((a) => a.id === id);
		const file = await receive(at.project, request, kind, asset, request.signal);
		try {
			edit(at.project, at.revision, (latest) => {
				const name = string(params.get("name"), true);
				if (kind === "audio") latest.music.push({
					name,
					file
				});
				else addVersion(item(latest, lookup(latest.episodes, at.episode), id), kind, {
					file,
					created: Date.now(),
					model: "本地导入",
					prompt: name
				});
			});
		} catch (err) {
			rmSync(local(at.project, file), { force: true });
			throw err;
		}
		return { file };
	}
	async handle(request) {
		try {
			const { pathname, searchParams } = new URL(request.url);
			const result = (data) => Response.json(data, { headers: { "cache-control": "no-store" } });
			if (request.method === "POST") {
				check(request.headers.get("x-studio") === "1", "无效的工作台请求");
				const expected = request.headers.get("x-studio-workspace") ?? this.workspace;
				if (pathname === "/api/zhengshuyun/studio/upload") {
					this.checkWorkspace(expected);
					const uploaded = await this.inWorkspace(() => this.upload(request, searchParams));
					this.events.notify("state");
					return result(uploaded);
				}
				const input = await request.json();
				if (pathname === "/api/zhengshuyun/studio/key" && this.access.setKey) {
					this.access.setKey(string(input.key).trim());
					this.keyChanged();
					return result({});
				}
				if (pathname === "/api/zhengshuyun/studio/storage") {
					this.checkWorkspace(expected);
					if (input.action === "pick" && this.access.pickDirectory) return result(await this.access.pickDirectory());
					if (input.action === "openResult") {
						await openResult(input.project, input.task);
						return result({});
					}
					check(input.action === "change", "未知目录操作");
					check(!this.pending && !this.jobs.running && !library().projects.some((p) => p.tasks.some((task) => (task.state === "running" || task.state === "queued") && alive(task.owner))), "工作台正在处理任务，请完成后再切换项目目录");
					saveRoot(input.directory);
					this.syncRoot();
					return result({});
				}
				if (pathname === "/api/zhengshuyun/studio/command") return result(await this.perform(input.cmd, input.at, request.signal, void 0, expected));
			} else if (pathname === "/api/zhengshuyun/studio/events") return this.events.connect(request.signal);
			else if (pathname === "/api/zhengshuyun/studio/state") return result(this.snapshot());
			else if (pathname === "/api/zhengshuyun/studio/media") {
				const workspace = searchParams.get("workspace");
				check(workspace === null || workspace === this.workspace, "项目目录已变化，请刷新后重试");
				return serve(request, read(searchParams.get("project")), searchParams.get("file"));
			} else if (pathname === "/api/zhengshuyun/studio/models") return result(await this.models(request.signal, searchParams.get("refresh") === "1"));
			return new Response(null, { status: 404 });
		} catch (err) {
			return Response.json({ error: safeError(err) }, { status: 400 });
		}
	}
};
// src/plugin/text.ts
function source(p, ep, mode) {
	return {
		mode,
		project: p.name,
		episode: ep.name,
		style: mode === "split" ? neutralStyle(p.style) : p.style,
		ratio: p.ratio,
		script: ep.script,
		assetCategories: assetCategories(p.assets),
		assets: p.assets.map(({ name, kind, description }) => ({
			name,
			kind,
			description
		}))
	};
}
function draftFrom(input, { mode, script, assets: existing }) {
	if (mode === "split") {
		check(Array.isArray(input.assets) && Array.isArray(input.shots) && input.shots.length, "请提供资产列表和分镜列表");
		const assets = input.assets.map(assetFields);
		const shots = input.shots.map(shotFields);
		const names = new Set([...existing, ...assets].map((a) => a.name));
		for (const shot of shots) {
			check(shot.description.trim(), "请填写每个镜头的描述");
			for (const name of shot.assets) check(names.has(name), "请在资产列表中补充「" + name + "」或修正镜头引用");
		}
		return {
			assets,
			shots
		};
	}
	const text = string(input.script, true);
	if (mode !== "continue") return { script: text };
	const prefix = script.trim();
	const addition = text.startsWith(prefix + "\n") ? text.slice(prefix.length).trimStart() : text;
	check(addition && addition !== prefix, "请只提交续写的新增正文");
	return { script: script + (script.endsWith("\n") ? "" : "\n") + addition };
}
var DraftRequests = class {
	pending = /* @__PURE__ */ new Map();
	close() {
		for (const task of this.pending.values()) clearTimeout(task.expiry);
		this.pending.clear();
	}
	inbox(session, id, phase) {
		const task = this.pending.get(id.replaceAll("-", "").slice(0, 12));
		if (task?.id === id && task.session === session) task.phase = phase;
	}
	running(session) {
		for (const [request, task] of this.pending) if (task.session === session && task.phase === "running") return request;
	}
	endTurn(session) {
		for (const task of this.pending.values()) if (task.session === session && task.phase === "running") task.phase = "idle";
	}
	prepare(p, ep, mode, session, workspace, fromChat = false) {
		checkOrigin();
		check(Object.hasOwn(textModes, mode), "未知剧本操作");
		check(mode === "write" || ep.script.trim(), "请先填写剧本");
		for (const [request, task] of this.pending) {
			if (task.workspace !== workspace || task.project !== p.id || task.episode !== ep.id || task.source.mode !== mode || task.phase === "idle") continue;
			if (task.phase === "sending") {
				if (task.session === session && !fromChat) {
					task.source = source(p, ep, mode);
					return {
						request,
						id: task.id
					};
				}
				if (Date.now() - task.created > 3e4) continue;
			}
			if (fromChat && task.session === session && task.phase === "running") return {
				request,
				id: task.id
			};
			throw new Error("本集已有「" + textModes[mode] + "」任务正在排队或执行，请勿重复提交");
		}
		const id = uuid();
		const request = id.replaceAll("-", "").slice(0, 12);
		this.pending.set(request, {
			id,
			phase: fromChat ? "running" : "sending",
			created: Date.now(),
			workspace,
			session: string(session, true),
			project: p.id,
			episode: ep.id,
			source: source(p, ep, mode),
			expiry: setTimeout(() => this.pending.delete(request), 72e5).unref()
		});
		return {
			request,
			id
		};
	}
	get(request, session, workspace) {
		const task = this.pending.get(request);
		check(task && task.session === session, "当前会话找不到这次创作请求，可能已完成或过期，请勿改写其他分集");
		check(task.workspace === workspace, "项目目录已切换，未保存创作结果");
		return task;
	}
	save(request, session, workspace, model, input, current) {
		const task = this.get(request, session, workspace);
		const { id, project, episode, source } = task;
		const draft = draftFrom(input, source);
		const active = task.phase === "running" && current?.project === project && current.episode === episode;
		let changed = false;
		let applied = false;
		edit(project, void 0, (p) => {
			const ep = lookup(p.episodes, episode);
			changed = ep.script !== source.script;
			if (active && !changed && source.mode !== "split" && draft.script !== void 0) {
				writeScript(p, ep, draft.script, source.mode);
				p.updated = Date.now();
				p.revision++;
				applied = true;
				return;
			}
			atomic(local(project, "episodes/" + id + ".json"), draft);
			ep.drafts.unshift({
				id,
				mode: source.mode,
				created: Date.now(),
				model
			});
		});
		clearTimeout(task.expiry);
		this.pending.delete(request);
		return {
			id,
			project,
			episode,
			changed,
			split: source.mode === "split",
			applied
		};
	}
};
// src/plugin/skill.ts
function videoSkill() {
	const name = "video";
	const path = join(import.meta.dirname, "skills", name, "SKILL.md");
	const text = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
	const match = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(text);
	if (!match || match[1] !== name) throw new Error("视频 Skill 元数据无效");
	const content = text.slice(match[0].length).trim();
	if (!content) throw new Error("视频 Skill 缺少正文");
	return {
		name,
		description: match[2],
		content,
		source: "runtime",
		path
	};
}
// src/plugin/tools.ts
var text = { type: "string" };
var list = {
	type: "array",
	items: text
};
var number = { type: "integer" };
var choices = (...values) => ({
	type: "string",
	enum: values
});
var object = (properties) => ({
	type: "object",
	properties,
	additionalProperties: false
});
var shot = {
	description: text,
	dialogue: text,
	prompt: text,
	motion: text,
	seconds: number,
	assets: list
};
var asset = {
	name: text,
	kind: {
		type: "string",
		description: "优先复用当前项目的 assetCategories，也可填写新类别，不能使用「全部」"
	},
	description: text,
	prompt: text
};
var output = {
	schema: text,
	render: (_, value) => [{
		type: "text",
		text: value
	}]
};
var draftOutput = {
	...output,
	presentationMeta(_, value) {
		const { preview, workspace, project, episode, id } = JSON.parse(value);
		return preview ? { studioDraft: {
			workspace,
			project,
			episode,
			id
		} } : null;
	}
};
function sameTarget(target, s) {
	return target.workspace === s.workspace && target.project === s.current?.project && target.episode === s.current.episode;
}
function checkStep(turn, name, args, s) {
	if (name === "context" && args.request === void 0 && args.mode === void 0 && args.fullWorkflow !== true || name === "models" || name === "tasks") return;
	check(turn.stage !== "done", "本步已结束，请告知用户结果，等用户下一条指令再继续");
	if (name === "text") check(turn.stage === "draft", "请先用 video-context 读取本次创作资料");
	if (turn.request) {
		check((name === "text" || name === "context") && args.request === turn.request && args.fullWorkflow !== true, "请按创作编号用 video-text 保存本次结果，不要执行其他步骤");
		return;
	}
	if (turn.full) {
		const otherEpisode = args.op === "episode" || args.op === "renameEpisode" && args.id !== turn.full.episode;
		check(sameTarget(turn.full, s) && name !== "project" && !otherEpisode, "一条龙仅限确认时的项目和分集，请停止并核对目标");
		check(args.request === void 0, "一条龙仅限本轮新建的创作任务，请用 mode 获取新的创作编号");
	}
	if (turn.stage === "storyboard") check(name === "edit" && ![
		"script",
		"apply",
		"episode"
	].includes(String(args.op)), "请先让用户核对资产和分镜，等待下一条指令再继续");
}
function registerTools(ctx, studio, drafts) {
	const turns = /* @__PURE__ */ new Map();
	function tool(name, description, props, required, run) {
		ctx.tools.register({
			name: "video-" + name,
			description,
			parameters: {
				...object(props),
				required
			},
			output: name === "text" ? draftOutput : output,
			async execute(args, exec) {
				check(exec.agent, "需要从桌面端主对话调用");
				try {
					const session = exec.agent.session.id;
					let turn = turns.get(session);
					if (!turn) {
						turn = { request: drafts.running(session) };
						turns.set(session, turn);
					}
					if (name === "context" && typeof args.request === "string" && !args.request.trim()) args = {
						...args,
						request: void 0
					};
					const snapshot = studio.snapshot();
					checkStep(turn, name, args, snapshot);
					return JSON.stringify(await run(args, snapshot.current, exec, snapshot, turn));
				} catch (err) {
					throw new Error(safeError(err));
				}
			}
		});
	}
	async function ask(exec, id, question) {
		const answer = (await ctx.userQuestions.ask({
			agent: exec.agent,
			signal: exec.signal,
			questions: [{
				id,
				...question
			}]
		}).catch((err) => {
			if (err.code === "ASK_CANCELLED") return { answers: [] };
			throw err;
		})).answers.find((a) => a.id === id);
		return answer?.selected.length === 1 && !answer.custom?.trim() ? answer.selected[0] : void 0;
	}
	async function confirm(exec, title, detail, yes = "确认执行") {
		return await ask(exec, "video-approval", {
			question: title,
			detail,
			intent: {
				kind: "approval",
				approve: yes,
				reject: "取消"
			},
			options: [{ label: "取消" }, { label: yes }]
		}) === yes;
	}
	async function chooseWorkflow(exec, episode) {
		const step = "一步一步来";
		const full = "一条龙做到成片";
		const choice = await ask(exec, "video-workflow", {
			question: "这集怎么做？",
			detail: episode + "\n仅限本轮、本集。生成图片和视频仍会逐批确认费用。",
			options: [{
				label: step + "（推荐）",
				description: "写好后直接更新剧本，原文可从版本历史恢复。等你说继续再做下一步。"
			}, {
				label: full,
				description: "直接更新剧本，追加分镜，继续制作到成片。"
			}]
		});
		check(choice === step || choice === step + "（推荐）" || choice === full, "未选择制作方式，已停止本次创作");
		return choice === full;
	}
	tool("context", "查看当前视频项目。工作台消息带创作编号时只传 request。主聊天创作时传 mode 获取资料和编号，再用 video-text 保存。生成剧本前工具会询问制作方式，无需另问。只有返回 fullWorkflow 为 true 才能连续制作。", {
		request: text,
		mode: choices(...Object.keys(textModes)),
		fullWorkflow: {
			type: "boolean",
			description: "已有剧本且用户明确要求一条龙制作本集时传 true，主会话会请求本次授权。生成剧本时自动询问，无需传入。不可与 request 同用。"
		}
	}, [], async ({ request, mode, fullWorkflow }, at, exec, s, turn) => {
		check(request === void 0 || fullWorkflow !== true, "带创作编号时请只传 request");
		const session = exec.agent.session.id;
		if (request !== void 0 || mode !== void 0) {
			check(studioModel(exec.agent.model.current()), "请在主会话选择整数云模型");
			if (request === void 0) {
				check(s.current && s.project, "请先选择或新建视频项目");
				const ep = lookup(s.project.episodes, s.current.episode);
				request = drafts.prepare(s.project, ep, mode, session, s.workspace, true).request;
			}
		}
		const task = request === void 0 ? void 0 : drafts.get(String(request), session, s.workspace);
		const writing = turn.stage !== "draft" && task?.source.mode === "write" && task.phase === "running" && sameTarget(task, s);
		if (!turn.full && (writing || fullWorkflow === true)) {
			check(at && s.project, "请先选择或新建视频项目");
			const ep = lookup(s.project.episodes, at.episode);
			const episode = `《${s.project.name}》 / ${ep.name}`;
			turn.stage = "done";
			const full = writing ? await chooseWorkflow(exec, episode) : await confirm(exec, "允许一条龙制作本集？", episode + "\n本轮可直接采用新剧本、追加分镜并继续制作到成片。生成图片和视频仍会逐批确认费用。", "同意一条龙制作");
			check(writing || full, "已取消一条龙制作，请等用户下一条指令");
			exec.signal.throwIfAborted();
			if (full) {
				const target = {
					workspace: s.workspace,
					project: at.project,
					episode: at.episode
				};
				const latest = studio.snapshot();
				check(sameTarget(target, latest) && latest.current?.revision === at.revision, "项目或分集已变化，请重新确认");
				turn.full = target;
			}
			turn.stage = void 0;
		}
		if (task) {
			turn.request = String(request);
			turn.stage = "draft";
			return {
				request,
				...task.source,
				fullWorkflow: !!turn.full
			};
		}
		const p = s.project;
		const projects = s.projects.map(({ id, name, updated, ratio, count, cover }) => ({
			id,
			name,
			updated,
			ratio,
			count,
			cover
		}));
		if (!s.current || !p) return {
			projects,
			current: null
		};
		const e = lookup(p.episodes, s.current.episode);
		return {
			projects,
			current: s.current,
			fullWorkflow: !!turn.full && turn.stage !== "done" && sameTarget(turn.full, s),
			name: p.name,
			models: {
				image: p.models.image,
				edit: p.models.edit,
				video: p.models.video
			},
			style: p.style,
			ratio: p.ratio,
			episodes: p.episodes.map(({ id, name }) => ({
				id,
				name
			})),
			drafts: e.drafts.filter((draft) => !draft.applied),
			script: e.script,
			assetCategories: assetCategories(p.assets),
			assets: p.assets,
			shots: e.shots,
			music: p.music
		};
	});
	tool("models", "查询当前会话的整数云文本模型和可用的生图、改图、视频模型。", {}, [], async (_, __, exec) => {
		const model = studioModel(exec.agent.model.current());
		return {
			text: model ? [model] : [],
			...await studio.models(exec.signal)
		};
	});
	tool("project", "新建、复制或打开项目。open 可以指定 episode 切换分集，切换对所有主聊天会话生效。", {
		op: choices("new", "open", "copy"),
		name: text,
		ratio: choices(...ratios),
		project: text,
		episode: text
	}, ["op"], async (args, at, exec) => {
		check([
			"new",
			"open",
			"copy"
		].includes(String(args.op)), "无效项目操作");
		return studio.perform(args, at, exec.signal);
	});
	tool("edit", "编辑当前项目。episode 添加分集，renameEpisode 传分集 id 和新名称 name 改名，不切换分集。script 仅用于用户要求直接写入的现成文案，创作请用 video-text。asset/shot 传 values 新建或带 id 局部修改，shot.assets 使用资产 ID。duplicate 按 id 复制资产或分镜。move 的 index 从 0 起。version 采用历史文件，discard 删除版本。用户要求使用历史剧本或追加已有拆解结果时用 apply 传 id。script 和 apply 均需确认，原分镜保留。", {
		op: choices("settings", "episode", "renameEpisode", "script", "apply", "asset", "shot", "duplicate", "remove", "move", "version", "discard"),
		id: text,
		index: number,
		name: text,
		script: text,
		kind: choices("image", "video"),
		file: text,
		values: object({
			...asset,
			...shot,
			style: text,
			ratio: choices(...ratios),
			models: object({
				image: text,
				edit: text,
				video: text
			})
		})
	}, ["op"], async (args, at, exec, snapshot, turn) => {
		check([
			"settings",
			"episode",
			"renameEpisode",
			"script",
			"apply",
			"asset",
			"shot",
			"duplicate",
			"remove",
			"move",
			"version",
			"discard"
		].includes(String(args.op)), "无效编辑操作");
		if (args.op === "apply" || args.op === "script") {
			const p = snapshot.project;
			check(p && at, "请选择视频项目");
			const ep = lookup(p.episodes, at.episode);
			const cmd = args.op === "apply" ? {
				op: "apply",
				id: string(args.id, true)
			} : {
				op: "script",
				script: string(args.script)
			};
			const draft = cmd.op === "apply" ? readText(p, ep, cmd.id).draft : cmd;
			const title = draft.script === void 0 ? "采用这份拆解并追加分镜？" : !draft.script.trim() ? "清空本集剧本？" : ep.script ? "替换本集剧本？" : "采用这份剧本？";
			const preview = draft.script ?? [...(draft.assets ?? []).map((a) => a.kind + " · " + a.name), ...(draft.shots ?? []).map((shot, i) => `${i + 1}. ${shot.description}（${shot.seconds} 秒）`)].join("\n");
			turn.stage = "done";
			check(await confirm(exec, title, `《${p.name}》 / ${ep.name}\n\n${preview}`), "已取消，正文和分镜未改动");
			return studio.perform(cmd, at, exec.signal, void 0, snapshot.workspace);
		}
		if (!turn.full && (args.op === "asset" || args.op === "shot")) turn.stage = "storyboard";
		if (args.op === "discard" || args.op === "remove") {
			const { project: p } = snapshot;
			check(p && at, "请选择视频项目");
			const ep = lookup(p.episodes, at.episode);
			const target = p.assets.find((a) => a.id === args.id)?.name ?? "镜头 " + (ep.shots.findIndex((s) => s.id === args.id) + 1);
			check(await confirm(exec, "确认删除所选内容？", [
				p.name,
				ep.name,
				target,
				args.file
			].filter(Boolean).join(" / ")), "已取消删除");
		}
		return studio.perform(args, at, exec.signal);
	});
	tool("text", "保存主会话创作结果。request 沿用 video-context 返回的编号。生成或润色传完整 script，续写只传新增正文，保存后直接更新剧本。拆解传 assets 和 shots，镜头的 assets 填资产名称。分步制作保存后停下，拆解等用户确认。一条龙按返回状态继续，不重复应用。", {
		request: text,
		script: text,
		assets: {
			type: "array",
			items: object(asset)
		},
		shots: {
			type: "array",
			items: object(shot)
		}
	}, ["request"], async (args, at, exec, snapshot, turn) => {
		checkOrigin();
		const model = studioModel(exec.agent.model.current());
		check(model, "请在主会话选择整数云模型");
		const request = String(args.request);
		const session = exec.agent.session.id;
		exec.signal.throwIfAborted();
		const { changed, split, ...result } = drafts.save(request, session, snapshot.workspace, model, args, at);
		studio.events.notify("state");
		turn.stage = "done";
		if (!at || result.project !== at.project || result.episode !== at.episode) {
			const entry = split ? "拆解记录" : "版本历史";
			return {
				...result,
				status: "已切换项目或分集，结果保存在原分集的「" + entry + "」，请停止后续操作。"
			};
		}
		const full = turn.full && sameTarget(turn.full, snapshot);
		if (split) {
			if (!full || changed) return {
				...result,
				preview: true,
				workspace: snapshot.workspace,
				status: (changed ? "创作期间正文已变化。" : "") + "请用户核对拆解结果，确认后再追加分镜。停止后续操作。"
			};
			await studio.perform({
				op: "apply",
				id: result.id
			}, at, exec.signal, void 0, snapshot.workspace);
		} else if (!result.applied) return {
			...result,
			status: "正文或任务状态已变化，结果已存入「版本历史」，未覆盖正文。请停止后续操作。"
		};
		else if (!full) return {
			...result,
			status: "已更新本集剧本，请告知用户结果，等下一条指令。"
		};
		turn.request = void 0;
		turn.stage = void 0;
		return {
			...result,
			applied: true,
			status: "已按本次一条龙授权采用，请核对项目后继续下一步，勿重复应用"
		};
	});
	tool("generate", "为当前资产或镜头批量生成图片，或为镜头生成视频。一次传入全部目标 ID。reference=false 仅用文字，默认用关联资产生成分镜图、用分镜图生成视频。返回任务号，未完成前不能声称生成成功。", {
		kind: choices("image", "video"),
		ids: list,
		model: text,
		editModel: text,
		seconds: number,
		size: text,
		quality: text,
		reference: { type: "boolean" }
	}, ["kind", "ids"], async (args, at, exec, _, turn) => {
		const result = await studio.perform({
			op: "generate",
			input: args
		}, at, exec.signal, { approve: (summary) => {
			turn.stage = "done";
			return confirm(exec, "使用整数云模型生成并按量计费？", summary);
		} });
		if (turn.full) turn.stage = void 0;
		return result;
	});
	tool("tasks", "查询视频工作台任务进度及成品路径。可按任务 ID 筛选，stop 停止尚未提交的排队任务。", {
		task: text,
		stop: { type: "boolean" }
	}, [], async (args, at, exec, { jobs, root }, turn) => {
		if (args.stop) {
			const task = lookup(jobs, String(args.task));
			if (turn.full) check(task.project === turn.full.project && task.episode === turn.full.episode, "只能操作已确认分集的任务");
			check(task.state === "queued", "只允许停止排队任务");
			return studio.perform({
				op: "stop",
				project: task.project,
				task: task.id
			}, at, exec.signal);
		}
		return {
			root,
			jobs: args.task ? [lookup(jobs, String(args.task))] : jobs.slice(0, 40)
		};
	});
	tool("publish", "export 按顺序导出当前分集的素材与剧本，render 合成 MP4。music 使用已导入音乐的 file，音量 0 到 100。返回任务号，通过 video-tasks 查结果。", {
		kind: choices("export", "render"),
		music: text,
		original: number,
		background: number
	}, ["kind"], async (args, at, exec, _, turn) => {
		const result = await studio.perform({
			op: "publish",
			input: args
		}, at, exec.signal);
		turn.stage = "done";
		return result;
	});
	return (session) => {
		turns.delete(session);
		drafts.endTurn(session);
	};
}
// src/plugin/index.ts
var name = "zhengshuyun-video";
var inject = [
	"tools",
	"skills",
	"agentDefaultModel",
	"connection",
	"credentials",
	"userQuestions"
];
var prefix = "DSH_ZHENGSHUYUN_" + createHash("sha256").update(origin + "/v1").digest("hex").toUpperCase() + "_";
async function selectedKey(ctx, signal) {
	checkOrigin();
	const handler = ctx.connection.createSharedFetchHandler("/api");
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(15e3)]);
	async function account(query) {
		const request = new Request("http://localhost/api/zhengshuyun/account?" + query, { signal: deadline });
		const response = await handler.fetch(request, ctx.connection.browserPeer);
		check(response.ok, "请使用整数云桌面端并登录账号");
		return await response.json();
	}
	const state = await account("models");
	const id = state.activeKey?.id;
	check(state.status === "credential-stored" && id && state.modelStatus !== "key", "请在桌面端选择有效的 API 密钥");
	if (state.activeKey?.source === "assigned") {
		const fresh = await account("keys");
		check(fresh.activeKey?.id === id && fresh.activeKey.source === "assigned" && fresh.modelStatus !== "key" && fresh.keyOptionsStatus === "ready" && fresh.keys?.some((k) => k.id === id && k.source === "assigned" && k.status === "ready"), "无法确认当前分配的 API 密钥，已停止提交");
	}
	const key = (await ctx.credentials.resolve(prefix + id))?.value;
	check(key, "请重新选择 API 密钥");
	return key;
}
function apply(ctx) {
	const drafts = new DraftRequests();
	const studio = new Studio({
		key: (signal) => selectedKey(ctx, signal),
		defaultModel: () => studioModel(ctx.agentDefaultModel.currentSelection()),
		prepareText: drafts.prepare.bind(drafts)
	});
	ctx.effect(() => () => {
		drafts.close();
		studio.close();
	});
	const phases = {
		"agent/inbox/inserted": "queued",
		"agent/inbox/claimed": "running",
		"agent/inbox/discarded": "idle"
	};
	for (const event of Object.keys(phases)) ctx.on(event, ({ agent, message }) => {
		const { kind, rpcId } = message.source;
		if (kind === "user" && rpcId) drafts.inbox(agent.session.id, rpcId, phases[event]);
	});
	const endTurn = registerTools(ctx, studio, drafts);
	ctx.on("session/event", (session, event) => {
		if (event.type === "turn/end") endTurn(session.id);
	});
	ctx.on("credentials/reference-updated", (ref) => {
		if (ref.startsWith(prefix)) studio.keyChanged();
	});
	ctx.on("credentials/record-updated", (key) => {
		if (key.startsWith("zhengshuyun-brand/logto-")) studio.events.notify("models");
	});
	ctx.on("settings/document-updated", () => studio.events.notify("state"));
	for (const route of [
		"state",
		"events",
		"models",
		"media",
		"command",
		"upload",
		"storage"
	]) ctx.effect(() => ctx.connection.fetch.register({
		path: api + "/" + route,
		methods: route === "upload" || route === "command" || route === "storage" ? ["POST"] : route === "media" ? ["GET", "HEAD"] : ["GET"],
		requestBody: route === "upload" ? "streaming" : "buffered",
		fetch: (r) => studio.handle(r)
	}));
	ctx.skills.register(videoSkill());
}
export { apply, inject, name };
