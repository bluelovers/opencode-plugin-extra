/**
 * `effective_value`：回報設定的最終生效值 (Effective Config Value)。
 *
 * 頂層 key 依「最後定義者勝出」求值，政策 (Policy) 依「最早載入者先求值」，
 * 權限 (Permission) 由 agent → 設定 → session 三層疊加後以最後命中者勝出，
 * saved 規則只接手 `ask`。
 */
import { Schema } from "effect";
import { parseJSONC } from "jsonc-handler";
import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { asRecordEnsure, configPermissionRules, effectivePermission, effectivePolicies, effectiveTopLevelKeys, formatPermissionVerdict, readPermissionLayers, } from "../effective-value/effective-value.js";
import { typeOpenCodeToolDefinition } from "../types/opencode.js";
/** 設定檔名 (Config File Names)：與核心 discovery 同序，愈後者在同目錄內愈優先 */
const CONFIG_FILE_NAMES = ["opencode.json", "opencode.jsonc"];
/** 未指定要解析的欄位時，預設回報的頂層 key (Default Keys) */
const DEFAULT_KEYS = ["permissions", "policies"];
/**
 * `effective_value` 的輸入結構 (Input Schema)：所有欄位皆可缺席，
 * 描述 (Description) 以 `annotate` 掛在欄位自身的 schema 上，供工具層轉為欄位說明。
 */
const EffectiveValueInputSchema = Schema.Struct({
    key: Schema.optional(Schema.String.annotate({ description: "Single top-level configuration key to resolve." })),
    keys: Schema.optional(Schema.Array(Schema.String).annotate({
        description: "Top-level keys to resolve. Defaults to permissions and policies.",
    })),
    action: Schema.optional(Schema.String.annotate({ description: 'Permission action to evaluate, for example "glob" or "edit".' })),
    resources: Schema.optional(Schema.Array(Schema.String).annotate({
        description: 'Resources evaluated against the action. Defaults to ["*"].',
    })),
    agent: Schema.optional(Schema.String.annotate({
        description: "Agent id whose permission rules are used. Defaults to the current session agent.",
    })),
});
/** 輸出結構 (Output Schema)：值一律序列化為字串，避免結構隨設定欄位變動而失效 */
const EffectiveValueOutputSchema = Schema.Struct({
    sources: Schema.Array(Schema.String),
    documents: Schema.Number,
    topLevel: Schema.Array(Schema.Struct({ key: Schema.String, value: Schema.String })),
    configuredRules: Schema.Array(Schema.Struct({ action: Schema.String, resource: Schema.String, effect: Schema.String })),
    policyCount: Schema.Number,
    permissionEffect: Schema.String,
    permission: Schema.Array(Schema.Struct({
        resource: Schema.String,
        effect: Schema.String,
        rule: Schema.String,
        layer: Schema.String,
    })),
    notes: Schema.Array(Schema.String),
});
/** 定位目錄內的設定檔：同目錄內候選名稱愈後愈優先，與核心的更新路徑一致 */
const findConfigFile = async (directory) => {
    let found;
    for (const name of CONFIG_FILE_NAMES) {
        const candidate = path.join(directory, name);
        const stats = await stat(candidate).catch(() => undefined);
        if (stats === null || stats === void 0 ? void 0 : stats.isFile())
            found = candidate;
    }
    return found;
};
/** 讀取單一目錄的設定文件；缺檔時回傳 undefined，由呼叫端略過該來源 */
const readConfigSource = async (directory) => {
    const filepath = await findConfigFile(directory);
    if (!filepath)
        return undefined;
    const text = await readFile(filepath, "utf8").catch(() => undefined);
    if (text === undefined)
        return undefined;
    const info = parseJSONC(text);
    if (typeof info !== "object" || info === null || Array.isArray(info))
        return undefined;
    return { entry: { type: "document", path: filepath, info: asRecordEnsure(info) }, source: filepath };
};
/**
 * 依優先序收集設定條目 (Collect Config Entries)：
 * 輸入目錄由低到高排列，因此先讀到的來源在求值時被後讀到的覆寫。
 * 解析失敗的檔案只留下告警，不中斷其餘來源。
 */
const collectConfigEntries = async (directories) => {
    const entries = [];
    const sources = [];
    const notes = [];
    for (const directory of directories) {
        let source;
        try {
            source = await readConfigSource(directory);
        }
        catch (error) {
            notes.push(`unreadable config document in ${directory}: ${String(error)}`);
            continue;
        }
        if (!source)
            continue;
        entries.push(source.entry);
        sources.push(source.source);
    }
    return { entries, sources, notes };
};
/** 建立 `effective_value` 的工具定義 (Tool Definition)：讀取來源與求值脈絡一律取自傳入的 `ctx` */
export const createEffectiveValueTool = (ctx) => (typeOpenCodeToolDefinition({
    name: "effective_value",
    description: "Report effective configuration values: top-level keys (last defined document wins), " +
        "policy evaluation order (earliest loaded first), and the permission verdict for an action. " +
        "Reads only the project and global opencode.json(c) documents.",
    options: { codemode: true },
    input: EffectiveValueInputSchema,
    output: EffectiveValueOutputSchema,
    execute: async (raw, context) => {
        var _a, _b, _c, _d, _e, _f;
        const input = raw;
        const keys = (_a = input.keys) !== null && _a !== void 0 ? _a : (input.key ? [input.key] : DEFAULT_KEYS);
        /**
         * 來源目錄由低到高排列：
         * 全域設定低於專案設定，與核心的載入序一致。
         */
        const globalDirectory = (_b = process.env["OPENCODE_CONFIG_DIR"]) !== null && _b !== void 0 ? _b : path.join(os.homedir(), ".config", "opencode");
        const projectDirectory = ctx.location.directory;
        const directories = globalDirectory === projectDirectory ? [projectDirectory] : [globalDirectory, projectDirectory];
        const collection = await collectConfigEntries(directories);
        const resolved = effectiveTopLevelKeys(collection.entries, keys);
        const configured = configPermissionRules(collection.entries);
        const policies = effectivePolicies(collection.entries);
        const notes = [...collection.notes];
        /**
         * 匯整目前可讀的權限層 (Permission Layers)：
         * 伺服器已把設定文件的 `permissions` 併入 agent 規則，
         * 因此 agent 層可讀時不再重複疊加設定層，避免同一批規則出現兩次。
         */
        const readable = await readPermissionLayers(() => ctx.agent.list(), (_c = input.agent) !== null && _c !== void 0 ? _c : String(context.agent), () => ctx.session.get({ sessionID: context.sessionID }));
        const layers = readable.agent !== undefined ? readable : { ...readable, config: configured };
        if (readable.agent !== undefined)
            notes.push("configured permissions are already merged into the agent rules");
        notes.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask');
        notes.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
        const topLevel = keys.map((key) => {
            const value = resolved[key];
            return { key, value: value === undefined ? "undefined" : JSON.stringify(value) };
        });
        const resources = (_d = input.resources) !== null && _d !== void 0 ? _d : ["*"];
        const evaluation = input.action ? effectivePermission(layers, input.action, resources) : undefined;
        const permissionEffect = (_e = evaluation === null || evaluation === void 0 ? void 0 : evaluation.effect) !== null && _e !== void 0 ? _e : "none";
        const permission = ((_f = evaluation === null || evaluation === void 0 ? void 0 : evaluation.verdicts) !== null && _f !== void 0 ? _f : []).map((verdict) => {
            var _a;
            return ({
                resource: verdict.resource,
                effect: verdict.effect,
                rule: verdict.rule ? JSON.stringify(verdict.rule) : "",
                layer: (_a = verdict.layer) !== null && _a !== void 0 ? _a : "default",
            });
        });
        const lines = [];
        lines.push(`Effective configuration from ${collection.entries.length} document(s).`);
        if (collection.sources.length === 0)
            lines.push("  (no opencode.json(c) found in the project or global config directory)");
        for (const source of collection.sources)
            lines.push(`  - ${source}`);
        lines.push("");
        lines.push("top-level keys (last defined document wins):");
        for (const item of topLevel)
            lines.push(`  ${item.key} = ${item.value}`);
        lines.push("");
        lines.push(`configured permission rules (load order, ${configured.length}):`);
        if (configured.length === 0)
            lines.push("  (none)");
        configured.forEach((rule, index) => lines.push(`  ${index + 1}. ${JSON.stringify(rule)}`));
        lines.push("");
        lines.push(`policy items in evaluation order (earliest loaded first, ${policies.length}):`);
        lines.push(policies.length === 0 ? "  (none)" : `  ${JSON.stringify(policies)}`);
        if (evaluation) {
            lines.push("");
            lines.push(`permission for action "${input.action}":`);
            lines.push(`  resources: ${JSON.stringify(resources)}`);
            lines.push(`  effect: ${permissionEffect}`);
            for (const verdict of evaluation.verdicts)
                lines.push(`  ${formatPermissionVerdict(verdict)}`);
        }
        lines.push("");
        lines.push("notes:");
        for (const note of notes)
            lines.push(`  - ${note}`);
        return {
            output: {
                sources: [...collection.sources],
                documents: collection.entries.length,
                topLevel,
                configuredRules: configured.map((rule) => ({
                    action: rule.action,
                    resource: rule.resource,
                    effect: rule.effect,
                })),
                policyCount: policies.length,
                permissionEffect,
                permission,
                notes,
            },
            content: lines.join("\n"),
            metadata: { documents: collection.entries.length, keys: keys.length },
        };
    },
}));
//# sourceMappingURL=effective-value.js.map