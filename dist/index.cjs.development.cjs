'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var plugin = require('@opencode/plugin');
var tool = require('@opencode/schema/tool');
var fastGlob = require('fast-glob');
var promises = require('node:fs/promises');
var path = require('node:path');
var picomatch = require('picomatch');
var effect = require('effect');
var jsoncHandler = require('jsonc-handler');
var os = require('node:os');

const PATH_ACTIONS = /*#__PURE__*/new Set(["external_directory", "read", "edit"]);
const EFFECT_RANK = {
  allow: 0,
  ask: 1,
  deny: 2
};
function asRecordEnsure(value) {
  return typeof value === "object" && value !== null ? value : {};
}
function normalizePermissionRules(value) {
  if (!Array.isArray(value)) return [];
  const rules = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = asRecordEnsure(item);
    const action = record["action"];
    const resource = record["resource"];
    const effect = record["effect"];
    if (typeof action !== "string") continue;
    if (effect !== "allow" && effect !== "ask" && effect !== "deny") continue;
    rules.push({
      action,
      resource: typeof resource === "string" ? resource : "*",
      effect
    });
  }
  return rules;
}
function agentPermissionRules(listed, agentId) {
  const list = Array.isArray(listed) ? listed : asRecordEnsure(listed)["agents"];
  if (!Array.isArray(list)) return undefined;
  const current = list.find(item => asRecordEnsure(item)["id"] === agentId);
  if (!current) return undefined;
  return normalizePermissionRules(asRecordEnsure(current)["permissions"]);
}
function sessionPermissionRules(session) {
  return normalizePermissionRules(asRecordEnsure(session)["permissions"]);
}
async function readPermissionLayers(readAgentList, agentId, readSession) {
  let agent;
  try {
    agent = agentPermissionRules(await readAgentList(), agentId);
  } catch {}
  let session;
  try {
    session = sessionPermissionRules(await readSession());
  } catch {}
  return {
    ...(agent ? {
      agent
    } : {}),
    ...(session ? {
      session
    } : {})
  };
}
function effectiveTopLevelKey(entries, key) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === "document" && entry.info[key] !== undefined) return entry.info[key];
  }
  return undefined;
}
function effectiveTopLevelKeys(entries, keys) {
  const resolved = {};
  for (const key of keys) resolved[key] = effectiveTopLevelKey(entries, key);
  return resolved;
}
function configPermissionRules(entries) {
  const rules = [];
  for (const entry of entries) {
    if (entry.type !== "document") continue;
    rules.push(...normalizePermissionRules(entry.info.permissions));
  }
  return rules;
}
function effectivePolicies(entries) {
  return entries.flatMap(entry => {
    var _entry$info$policies;
    return entry.type === "document" ? (_entry$info$policies = entry.info.policies) !== null && _entry$info$policies !== void 0 ? _entry$info$policies : [] : [];
  });
}
function ignoresPermissionCase(action, options) {
  if ((options === null || options === void 0 ? void 0 : options.caseInsensitive) !== undefined) return options.caseInsensitive;
  if (PATH_ACTIONS.has(action)) return process.platform === "win32" || process.platform === "darwin";
  return process.platform === "win32";
}
function wildcardMatch(pattern, value, ignoreCase) {
  const expected = ignoreCase ? pattern.toLowerCase() : pattern;
  const actual = ignoreCase ? value.toLowerCase() : value;
  let patternIndex = 0;
  let valueIndex = 0;
  let starIndex = -1;
  let retryIndex = 0;
  while (valueIndex < actual.length) {
    if (patternIndex < expected.length && expected.charAt(patternIndex) === actual.charAt(valueIndex)) {
      patternIndex += 1;
      valueIndex += 1;
      continue;
    }
    if (patternIndex < expected.length && expected.charAt(patternIndex) === "*") {
      starIndex = patternIndex;
      retryIndex = valueIndex;
      patternIndex += 1;
      continue;
    }
    if (starIndex === -1) return false;
    patternIndex = starIndex + 1;
    retryIndex += 1;
    valueIndex = retryIndex;
  }
  while (patternIndex < expected.length && expected.charAt(patternIndex) === "*") patternIndex += 1;
  return patternIndex === expected.length;
}
function matchesPermissionRule(rule, action, resource, ignoreCase) {
  if (!wildcardMatch(rule.action, action, ignoreCase)) return false;
  return wildcardMatch(rule.resource, resource, ignoreCase);
}
function evaluateResource(layers, action, resource, ignoreCase) {
  var _layers$agent, _layers$config, _layers$session;
  const ordered = [...((_layers$agent = layers.agent) !== null && _layers$agent !== void 0 ? _layers$agent : []).map(rule => [rule, "agent"]), ...((_layers$config = layers.config) !== null && _layers$config !== void 0 ? _layers$config : []).map(rule => [rule, "config"]), ...((_layers$session = layers.session) !== null && _layers$session !== void 0 ? _layers$session : []).map(rule => [rule, "session"])];
  let matched;
  let layer;
  for (let index = ordered.length - 1; index >= 0; index -= 1) {
    const candidate = ordered[index];
    if (matchesPermissionRule(candidate[0], action, resource, ignoreCase)) {
      matched = candidate[0];
      layer = candidate[1];
      break;
    }
  }
  if (matched === undefined || matched.effect === "ask") {
    var _layers$saved;
    const saved = (_layers$saved = layers.saved) !== null && _layers$saved !== void 0 ? _layers$saved : [];
    for (let index = saved.length - 1; index >= 0; index -= 1) {
      const candidate = saved[index];
      if (matchesPermissionRule(candidate, action, resource, ignoreCase)) {
        matched = candidate;
        layer = "saved";
        break;
      }
    }
  }
  if (matched === undefined || layer === undefined) return {
    resource,
    effect: "ask"
  };
  return {
    resource,
    effect: matched.effect,
    rule: matched,
    layer
  };
}
function effectivePermission(layers, action, resources, options) {
  if (resources.length === 0) return {
    effect: "allow",
    verdicts: []
  };
  const ignoreCase = ignoresPermissionCase(action, options);
  const verdicts = resources.map(resource => evaluateResource(layers, action, resource, ignoreCase));
  let effect = "allow";
  for (const verdict of verdicts) {
    if (EFFECT_RANK[verdict.effect] > EFFECT_RANK[effect]) effect = verdict.effect;
  }
  return {
    effect,
    verdicts
  };
}
function formatPermissionVerdict(verdict) {
  var _verdict$layer;
  return `${verdict.resource} -> ${verdict.effect} (${(_verdict$layer = verdict.layer) !== null && _verdict$layer !== void 0 ? _verdict$layer : "default"})` + (verdict.rule ? ` ${JSON.stringify(verdict.rule)}` : "");
}

let EnumRejectionTrigger = /*#__PURE__*/function (EnumRejectionTrigger) {
  EnumRejectionTrigger["ASK"] = "ask";
  EnumRejectionTrigger["DENY"] = "deny";
  EnumRejectionTrigger["UNKNOWN"] = "unknown";
  return EnumRejectionTrigger;
}({});
const readEvidence = error => {
  var _detail$rules;
  const detail = asRecordEnsure(error.error);
  const outerRules = asRecordEnsure(error)["rules"];
  return {
    rules: normalizePermissionRules((_detail$rules = detail["rules"]) !== null && _detail$rules !== void 0 ? _detail$rules : outerRules),
    reason: typeof detail["reason"] === "string" ? detail["reason"] : undefined,
    message: error.message,
    feedback: typeof detail["feedback"] === "string" ? detail["feedback"] : undefined
  };
};

let EnumOutputFormat = /*#__PURE__*/function (EnumOutputFormat) {
  EnumOutputFormat["REPORT"] = "report";
  EnumOutputFormat["LIST"] = "list";
  return EnumOutputFormat;
}({});
const toPosixRelative = (base, target) => path.relative(base, target).split(path.sep).join("/");
const MESSAGE_TEXT = {
  rejection: {
    headline: {
      [EnumRejectionTrigger.ASK]: "permission ask rejected.",
      [EnumRejectionTrigger.DENY]: "denied by rule.",
      [EnumRejectionTrigger.UNKNOWN]: "permission not allowed."
    },
    action: "action",
    resources: "resources",
    rules: "rules",
    reason: "reason",
    feedback: "feedback",
    effective: "effective"
  },
  search: {
    separator: "---",
    noFiles: "No files found",
    total: count => `(total: ${count} files)`,
    truncated: count => `(Results are truncated: showing first ${count} results. Consider using a more specific path or pattern.)`
  }
};
const formatRejectionMessage = input => {
  const headline = MESSAGE_TEXT.rejection.headline[input.trigger];
  const lines = [headline, `${MESSAGE_TEXT.rejection.action}: ${input.action}`, `${MESSAGE_TEXT.rejection.resources}: ${JSON.stringify(input.resources)}`];
  if (input.trigger === EnumRejectionTrigger.DENY) {
    if (input.rules.length > 0) lines.push(`${MESSAGE_TEXT.rejection.rules}: ${JSON.stringify(input.rules)}`);
    if (input.reason) lines.push(`${MESSAGE_TEXT.rejection.reason}: ${input.reason}`);
  }
  if (input.feedback) lines.push(`${MESSAGE_TEXT.rejection.feedback}: ${input.feedback}`);
  if (input.trigger === EnumRejectionTrigger.UNKNOWN) lines.push(`${MESSAGE_TEXT.rejection.effective}: ${input.effective}`);
  return lines.join("\n");
};
const formatSearchContent = input => {
  const relative = input.paths.map(absolute => toPosixRelative(input.root, absolute));
  const lines = input.format === EnumOutputFormat.LIST ? input.paths.map(absolute => absolute.split(path.sep).join("/")) : [input.root.split(path.sep).join("/"), MESSAGE_TEXT.search.separator, ...relative];
  if (input.truncated) {
    lines.push("", MESSAGE_TEXT.search.truncated(relative.length));
  } else if (relative.length === 0) {
    lines.push(MESSAGE_TEXT.search.noFiles);
  } else if (input.format !== EnumOutputFormat.LIST) {
    lines.push(MESSAGE_TEXT.search.total(relative.length));
  }
  return lines.join("\n");
};

const OPENCODE_GLOB_ACTION = "glob";
const OPENCODE_EXTERNAL_DIRECTORY_ACTION = "external_directory";
const DEFAULT_SEARCH_LIMIT = 100;

const PLUGIN_ID = "opc-arise";
const TOOL_NAME_MYGLOB = "myglob";
const PLUGIN_NAMESPACE = "arise";

/**
 * @opencode/plugin/dist/promise/index.d.ts
 */

/**
 * @opencode/plugin/dist/promise/index.d.ts
 */

/**
 * @opencode/plugin/dist/promise/plugin.d.ts
 */

/**
 * @opencode/plugin/dist/promise/tool.d.ts
 */

/**
 * @opencode/plugin/dist/promise/tool.d.ts
 *
 * 工具定義 (Tool Definition)：`editor.add` 所接受的結構，
 * 供工具實作以具名型別宣告後回傳，保留 `execute` 參數的脈絡型別推斷。
 */

function typeOpenCodeToolDefinition(tool) {
  return tool;
}
/**
 * @opencode/schema/dist/tool.d.ts
 *
 * 相較 `Tool.Error` 只收緊一處：`error` 由可省略改為必備，
 * 使拒絕路徑能直接取用內嵌詳情而不必再判斷欄位是否存在。
 */

const MyGlobInputSchema = /*#__PURE__*/effect.Schema.Struct({
  pattern: /*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched."
  })]),
  exclude: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to exclude from the results"
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded."
  })])),
  path: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  showDirectories: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Include directories in the results (default: false)."
  })),
  noShowFiles: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Exclude files from the results (default: false)."
  })),
  limit: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Number.annotate({
    description: `Maximum number of matching files to return (default: ${DEFAULT_SEARCH_LIMIT})`
  })),
  deep: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Literals([EnumOutputFormat.REPORT, EnumOutputFormat.LIST]).annotate({
    description: `Result text format: "${EnumOutputFormat.REPORT}" (search directory, separator, relative paths, total; default) or "${EnumOutputFormat.LIST}" (absolute paths, one per line).`
  }))
});
const MyGlobOutputSchema = /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
  path: effect.Schema.String
}));

const isToolError = value => asRecordEnsure(value)["_tag"] === "Tool.Error";

const resolveIntegerOption = (value, isValid) => typeof value === "number" && Number.isFinite(value) && isValid(value) ? Math.floor(value) : undefined;
const resolveLimit = value => {
  var _resolveIntegerOption;
  return (_resolveIntegerOption = resolveIntegerOption(value, limit => limit > 0)) !== null && _resolveIntegerOption !== void 0 ? _resolveIntegerOption : DEFAULT_SEARCH_LIMIT;
};
const filterStringItems = value => value.filter(item => typeof item === "string");
const resolveDeep = value => resolveIntegerOption(value, deep => deep >= 0);

var EnumIgnoreReason = /*#__PURE__*/function (EnumIgnoreReason) {
  EnumIgnoreReason["VCS"] = "vcs";
  EnumIgnoreReason["HIDDEN"] = "hidden";
  EnumIgnoreReason["EXCLUDE"] = "exclude";
  return EnumIgnoreReason;
}(EnumIgnoreReason || {});
const createGlobMatcher = resource => picomatch(resource, {
  dot: true,
  nonegate: true
});
const ruleMatches = (rule, action, resources) => {
  if (rule.action !== action && rule.action !== "*") return false;
  const matcher = createGlobMatcher(rule.resource);
  return resources.some(resource => matcher(resource));
};
const IGNORE_PATTERN_VCS = "**/.git/**";
const IGNORE_PATTERN_HIDDEN = "**/.*";
async function* search(root, options) {
  const {
    pattern,
    exclude,
    hidden,
    follow,
    deep
  } = options;
  try {
    let opts = {
      cwd: root,
      absolute: true,
      dot: hidden,
      followSymbolicLinks: follow,
      suppressErrors: true,
      objectMode: true,
      ignore: [IGNORE_PATTERN_VCS, ...(hidden ? [] : [IGNORE_PATTERN_HIDDEN]), ...exclude],
      unique: true,
      markDirectories: true
    };
    if (typeof deep === 'number') {
      opts.deep = deep;
    }
    if (options.noShowFiles && options.showDirectories) {
      opts.onlyDirectories = true;
    } else if (!options.noShowFiles && !options.showDirectories) {
      opts.onlyFiles = true;
    }
    const stream = fastGlob.globStream(pattern, opts);
    for await (const entry of stream) yield entry;
  } catch (error) {
    throw new Error(`Invalid glob in pattern ${pattern.join(", ")}: ${String(error)}`);
  }
}
const isOutsideLocation = (root, location) => {
  const relative = path.relative(location, root);
  return relative !== "" && (relative.startsWith("..") || path.isAbsolute(relative));
};
const literalDirectoryPrefix = pattern => {
  const literal = [];
  for (const segment of pattern.split(/[/\\]/)) {
    if (!segment || /[*?[\]{}()!+@]/.test(segment)) break;
    literal.push(segment);
  }
  return literal.join("/");
};
const IGNORE_REASON_DETAIL = {
  [EnumIgnoreReason.VCS]: "the .git directory is always excluded",
  [EnumIgnoreReason.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [EnumIgnoreReason.EXCLUDE]: "the directory matches an exclude pattern"
};
const ignoreReasonOf = (location, root, target, hidden, excludes) => {
  const segments = toPosixRelative(location, target).split("/");
  if (segments.some(segment => segment === ".git")) return EnumIgnoreReason.VCS;
  if (!hidden && segments.some(segment => segment.startsWith(".") && segment !== "." && segment !== "..")) {
    return EnumIgnoreReason.HIDDEN;
  }
  if (excludes.length > 0) {
    const relative = toPosixRelative(root, target);
    const excluded = excludes.some(pattern => {
      const tester = createGlobMatcher(pattern);
      return tester(relative) || tester(`${relative}/**`);
    });
    if (excluded) return EnumIgnoreReason.EXCLUDE;
  }
  return undefined;
};
const parseJsonPatternList = value => {
  if (!value.startsWith("[") && !value.startsWith('"')) return undefined;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      const items = filterStringItems(parsed);
      return items.length > 0 && items.length === parsed.length ? items : undefined;
    }
    return typeof parsed === "string" ? [parsed] : undefined;
  } catch {
    return undefined;
  }
};
const normalizePatterns = value => {
  var _parseJsonPatternList;
  if (typeof value === "string") return (_parseJsonPatternList = parseJsonPatternList(value)) !== null && _parseJsonPatternList !== void 0 ? _parseJsonPatternList : [value];
  return Array.isArray(value) ? filterStringItems(value) : [];
};
const resolveFormat = value => value === EnumOutputFormat.LIST ? EnumOutputFormat.LIST : EnumOutputFormat.REPORT;
const normalizeSearchOptions = input => {
  var _input$hidden, _input$follow, _input$showDirectorie, _input$noShowFiles;
  const {
    path,
    ...rest
  } = input;
  const requestedPath = path === "undefined" || path === "null" ? undefined : path;
  return {
    ...rest,
    path: requestedPath !== null && requestedPath !== void 0 ? requestedPath : ".",
    pattern: normalizePatterns(input.pattern),
    exclude: normalizePatterns(input.exclude),
    hidden: (_input$hidden = input.hidden) !== null && _input$hidden !== void 0 ? _input$hidden : false,
    follow: (_input$follow = input.follow) !== null && _input$follow !== void 0 ? _input$follow : false,
    showDirectories: (_input$showDirectorie = input.showDirectories) !== null && _input$showDirectorie !== void 0 ? _input$showDirectorie : false,
    noShowFiles: (_input$noShowFiles = input.noShowFiles) !== null && _input$noShowFiles !== void 0 ? _input$noShowFiles : false,
    limit: resolveLimit(input.limit),
    deep: resolveDeep(input.deep),
    format: resolveFormat(input.format)
  };
};
const createMyGlobTool = ctx => {
  const observations = new Map();
  const explainRejection = async (error, observation, action, resources, context) => {
    var _layers$agent, _layers$session, _evidence$reason;
    const evidence = readEvidence(error);
    const trigger = (observation === null || observation === void 0 ? void 0 : observation.effect) === EnumRejectionTrigger.ASK ? EnumRejectionTrigger.ASK : (observation === null || observation === void 0 ? void 0 : observation.effect) === EnumRejectionTrigger.DENY ? EnumRejectionTrigger.DENY : evidence.feedback ? EnumRejectionTrigger.ASK : evidence.rules.length > 0 ? EnumRejectionTrigger.DENY : EnumRejectionTrigger.UNKNOWN;
    const layers = await readPermissionLayers(() => ctx.agent.list(), String(context.agent), () => ctx.session.get({
      sessionID: context.sessionID
    }));
    const visible = [...((_layers$agent = layers.agent) !== null && _layers$agent !== void 0 ? _layers$agent : []), ...((_layers$session = layers.session) !== null && _layers$session !== void 0 ? _layers$session : [])];
    const evaluation = effectivePermission(layers, action, resources);
    const verdictRules = evaluation.verdicts.flatMap(verdict => verdict.rule ? [verdict.rule] : []);
    let rules = evidence.rules.filter(rule => ruleMatches(rule, action, resources));
    if (rules.length === 0) rules = visible.filter(rule => ruleMatches(rule, action, resources));
    if (rules.length === 0) rules = verdictRules;
    if (rules.length === 0) rules = evidence.rules;
    return new tool.Tool.Error({
      message: formatRejectionMessage({
        trigger,
        action,
        resources,
        rules,
        reason: (_evidence$reason = evidence.reason) !== null && _evidence$reason !== void 0 ? _evidence$reason : evidence.message,
        feedback: evidence.feedback,
        effective: evaluation.effect
      }),
      error: error.error,
      metadata: {
        action,
        resources: [...resources],
        trigger,
        rules: [...rules],
        effective: evaluation.effect,
        verdicts: [...evaluation.verdicts]
      }
    });
  };
  const definition = typeOpenCodeToolDefinition({
    name: TOOL_NAME_MYGLOB,
    description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
    options: {
      permission: OPENCODE_GLOB_ACTION,
      codemode: false
    },
    input: MyGlobInputSchema,
    output: MyGlobOutputSchema,
    execute: async (raw, context) => {
      const options = normalizeSearchOptions(raw);
      const searchPath = options.path;
      if (options.pattern.length === 0) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
      if (options.pattern.length > 1 && options.pattern.some(pattern => path.isAbsolute(pattern))) {
        throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
      }
      const resources = [...options.pattern, searchPath];
      const callID = String(context.id);
      const metadata = {
        root: searchPath,
        path: options.path,
        hidden: options.hidden,
        follow: options.follow,
        limit: options.limit
      };
      const authorize = async (action, actionResources, save) => {
        observations.delete(callID);
        try {
          await ctx.permission.assert({
            sessionID: context.sessionID,
            agent: context.agent,
            source: {
              type: "tool",
              messageID: context.messageID,
              id: context.id
            },
            action,
            resources: [...actionResources],
            ...(save ? {
              save: [...save]
            } : {}),
            metadata
          });
        } catch (error) {
          if (!isToolError(error)) throw error;
          throw await explainRejection(error, observations.get(callID), action, actionResources, context);
        }
      };
      const root = path.resolve(ctx.location.directory, searchPath);
      const stats = await promises.stat(root).catch(() => undefined);
      if (!stats) throw new Error(`Search path does not exist: ${searchPath}`);
      if (!stats.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`);
      const assertSearchable = (target, label) => {
        const reason = ignoreReasonOf(ctx.location.directory, root, target, options.hidden, options.exclude);
        if (reason) {
          throw new Error(`Search path is ignored: ${label} (${IGNORE_REASON_DETAIL[reason]})`);
        }
      };
      assertSearchable(root, searchPath);
      for (const pattern of options.pattern) {
        const prefix = literalDirectoryPrefix(pattern);
        if (!prefix) continue;
        const label = path.isAbsolute(prefix) ? prefix : searchPath === "." ? prefix : `${searchPath}/${prefix}`;
        assertSearchable(path.resolve(root, prefix), label);
      }
      if (isOutsideLocation(root, ctx.location.directory)) {
        await authorize(OPENCODE_EXTERNAL_DIRECTORY_ACTION, [root.split(path.sep).join("/")]);
      }
      await authorize(OPENCODE_GLOB_ACTION, resources, ["*"]);
      const found = [];
      let truncated = false;
      for await (const absolute of search(root, options)) {
        if (found.length >= options.limit) {
          truncated = true;
          break;
        }
        found.push(absolute.path);
      }
      const sorted = found.sort();
      return {
        output: sorted.map(absolute => ({
          path: toPosixRelative(ctx.location.directory, absolute)
        })),
        content: formatSearchContent({
          root,
          paths: sorted,
          truncated,
          format: options.format
        }),
        metadata: {
          count: sorted.length,
          truncated
        }
      };
    }
  });
  return {
    definition,
    observations
  };
};

const CONFIG_FILE_NAMES = ["opencode.json", "opencode.jsonc"];
const DEFAULT_KEYS = ["permissions", "policies"];
const EffectiveValueInputSchema = /*#__PURE__*/effect.Schema.Struct({
  key: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
});
const EffectiveValueOutputSchema = /*#__PURE__*/effect.Schema.Struct({
  sources: /*#__PURE__*/effect.Schema.Array(effect.Schema.String),
  documents: effect.Schema.Number,
  topLevel: /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
    key: effect.Schema.String,
    value: effect.Schema.String
  })),
  configuredRules: /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
    action: effect.Schema.String,
    resource: effect.Schema.String,
    effect: effect.Schema.String
  })),
  policyCount: effect.Schema.Number,
  permissionEffect: effect.Schema.String,
  permission: /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
    resource: effect.Schema.String,
    effect: effect.Schema.String,
    rule: effect.Schema.String,
    layer: effect.Schema.String
  })),
  notes: /*#__PURE__*/effect.Schema.Array(effect.Schema.String)
});
const findConfigFile = async directory => {
  let found;
  for (const name of CONFIG_FILE_NAMES) {
    const candidate = path.join(directory, name);
    const stats = await promises.stat(candidate).catch(() => undefined);
    if (stats !== null && stats !== void 0 && stats.isFile()) found = candidate;
  }
  return found;
};
const readConfigSource = async directory => {
  const filepath = await findConfigFile(directory);
  if (!filepath) return undefined;
  const text = await promises.readFile(filepath, "utf8").catch(() => undefined);
  if (!text) return undefined;
  const info = jsoncHandler.parseJSONC(text);
  if (typeof info !== "object" || !info || Array.isArray(info)) return undefined;
  return {
    entry: {
      type: "document",
      path: filepath,
      info: asRecordEnsure(info)
    },
    source: filepath
  };
};
const collectConfigEntries = async directories => {
  const entries = [];
  const sources = [];
  const notes = [];
  for (const directory of directories) {
    let source;
    try {
      source = await readConfigSource(directory);
    } catch (error) {
      notes.push(`unreadable config document in ${directory}: ${String(error)}`);
      continue;
    }
    if (!source) continue;
    entries.push(source.entry);
    sources.push(source.source);
  }
  return {
    entries,
    sources,
    notes
  };
};
const createEffectiveValueTool = ctx => typeOpenCodeToolDefinition({
  name: "effective_value",
  description: "Report effective configuration values: top-level keys (last defined document wins), " + "policy evaluation order (earliest loaded first), and the permission verdict for an action. " + "Reads only the project and global opencode.json(c) documents.",
  options: {
    codemode: true
  },
  input: EffectiveValueInputSchema,
  output: EffectiveValueOutputSchema,
  execute: async (raw, context) => {
    var _input$keys, _process$env$OPENCODE, _input$agent, _input$resources, _evaluation$effect, _evaluation$verdicts;
    const input = raw;
    const keys = (_input$keys = input.keys) !== null && _input$keys !== void 0 ? _input$keys : input.key ? [input.key] : DEFAULT_KEYS;
    const globalDirectory = (_process$env$OPENCODE = process.env["OPENCODE_CONFIG_DIR"]) !== null && _process$env$OPENCODE !== void 0 ? _process$env$OPENCODE : path.join(os.homedir(), ".config", "opencode");
    const projectDirectory = ctx.location.directory;
    const directories = globalDirectory === projectDirectory ? [projectDirectory] : [globalDirectory, projectDirectory];
    const collection = await collectConfigEntries(directories);
    const resolved = effectiveTopLevelKeys(collection.entries, keys);
    const configured = configPermissionRules(collection.entries);
    const policies = effectivePolicies(collection.entries);
    const notes = [...collection.notes];
    const readable = await readPermissionLayers(() => ctx.agent.list(), (_input$agent = input.agent) !== null && _input$agent !== void 0 ? _input$agent : String(context.agent), () => ctx.session.get({
      sessionID: context.sessionID
    }));
    const layers = readable.agent !== undefined ? readable : {
      ...readable,
      config: configured
    };
    if (readable.agent !== undefined) notes.push("configured permissions are already merged into the agent rules");
    notes.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask');
    notes.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
    const topLevel = keys.map(key => {
      const value = resolved[key];
      return {
        key,
        value: value === undefined ? "undefined" : JSON.stringify(value)
      };
    });
    const resources = (_input$resources = input.resources) !== null && _input$resources !== void 0 ? _input$resources : ["*"];
    const evaluation = input.action ? effectivePermission(layers, input.action, resources) : undefined;
    const permissionEffect = (_evaluation$effect = evaluation === null || evaluation === void 0 ? void 0 : evaluation.effect) !== null && _evaluation$effect !== void 0 ? _evaluation$effect : "none";
    const permission = ((_evaluation$verdicts = evaluation === null || evaluation === void 0 ? void 0 : evaluation.verdicts) !== null && _evaluation$verdicts !== void 0 ? _evaluation$verdicts : []).map(verdict => {
      var _verdict$layer;
      return {
        resource: verdict.resource,
        effect: verdict.effect,
        rule: verdict.rule ? JSON.stringify(verdict.rule) : "",
        layer: (_verdict$layer = verdict.layer) !== null && _verdict$layer !== void 0 ? _verdict$layer : "default"
      };
    });
    const lines = [];
    lines.push(`Effective configuration from ${collection.entries.length} document(s).`);
    if (collection.sources.length === 0) lines.push("  (no opencode.json(c) found in the project or global config directory)");
    for (const source of collection.sources) lines.push(`  - ${source}`);
    lines.push("");
    lines.push("top-level keys (last defined document wins):");
    for (const item of topLevel) lines.push(`  ${item.key} = ${item.value}`);
    lines.push("");
    lines.push(`configured permission rules (load order, ${configured.length}):`);
    if (configured.length === 0) lines.push("  (none)");
    configured.forEach((rule, index) => lines.push(`  ${index + 1}. ${JSON.stringify(rule)}`));
    lines.push("");
    lines.push(`policy items in evaluation order (earliest loaded first, ${policies.length}):`);
    lines.push(policies.length === 0 ? "  (none)" : `  ${JSON.stringify(policies)}`);
    if (evaluation) {
      lines.push("");
      lines.push(`permission for action "${input.action}":`);
      lines.push(`  resources: ${JSON.stringify(resources)}`);
      lines.push(`  effect: ${permissionEffect}`);
      for (const verdict of evaluation.verdicts) lines.push(`  ${formatPermissionVerdict(verdict)}`);
    }
    lines.push("");
    lines.push("notes:");
    for (const note of notes) lines.push(`  - ${note}`);
    return {
      output: {
        sources: [...collection.sources],
        documents: collection.entries.length,
        topLevel,
        configuredRules: configured.map(rule => ({
          action: rule.action,
          resource: rule.resource,
          effect: rule.effect
        })),
        policyCount: policies.length,
        permissionEffect,
        permission,
        notes
      },
      content: lines.join("\n"),
      metadata: {
        documents: collection.entries.length,
        keys: keys.length
      }
    };
  }
});

function overrideOpenCodeToolDefinition(definition, override) {
  if (typeof override === 'function') {
    return override(definition);
  }
  return {
    ...definition,
    ...override
  };
}

const BUILTIN_TOOL_NAME_GLOB = 'glob';
var index = /*#__PURE__*/plugin.Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    var _ctx$options;
    const pluginOptions = (_ctx$options = ctx.options) !== null && _ctx$options !== void 0 ? _ctx$options : {};
    if (pluginOptions.disable) {
      return async () => void 0;
    }
    const {
      definition,
      observations
    } = createMyGlobTool(ctx);
    const evaluate = await ctx.permission.hook('evaluate', event => {
      if (event.action !== OPENCODE_GLOB_ACTION && event.action !== OPENCODE_EXTERNAL_DIRECTORY_ACTION) return;
      if (!event.source || event.source.type !== 'tool') return;
      observations.set(String(event.source.id), {
        effect: event.effect
      });
    });
    const replaceOption = pluginOptions.replaceBuiltInTool;
    const replaceBuiltInGlob = replaceOption === true || typeof replaceOption === 'object' && replaceOption[BUILTIN_TOOL_NAME_GLOB] === true;
    const tool = await ctx.tool.transform(editor => {
      editor.namespace({
        name: PLUGIN_NAMESPACE,
        description: 'Arise namespace'
      });
      editor.add(definition);
      if (replaceBuiltInGlob) {
        editor.add(overrideOpenCodeToolDefinition(definition, definition => {
          if (replaceBuiltInGlob) {
            definition.name = BUILTIN_TOOL_NAME_GLOB;
          }
          return definition;
        }));
      }
      editor.add(createEffectiveValueTool(ctx));
    });
    return async () => {
      await tool.dispose();
      await evaluate.dispose();
    };
  }
});

exports.default = index;
//# sourceMappingURL=index.cjs.development.cjs.map
