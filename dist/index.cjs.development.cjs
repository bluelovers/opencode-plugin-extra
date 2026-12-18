'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var plugin = require('@opencode/plugin');
var fastGlob = require('fast-glob');
var promises = require('node:fs/promises');
var path$1 = require('upath2');
var path = require('node:path');
var effect = require('effect');
var globParent = require('glob-parent');
var picomatch = require('picomatch');
var tool = require('@opencode/schema/tool');
var jsoncHandler = require('jsonc-handler');
var os = require('node:os');

const OPENCODE_EXTERNAL_DIRECTORY_ACTION = "external_directory";
const DEFAULT_SEARCH_LIMIT = 100;
const DEFAULT_READ_LIMIT = 2000;
const MAX_READ_BYTES = 50 * 1024;
const TAIL_LINES = 100;
const EXCERPT_CHARS = 2000;
let EnumOpenCodeToolName = /*#__PURE__*/function (EnumOpenCodeToolName) {
  EnumOpenCodeToolName["Glob"] = "glob";
  EnumOpenCodeToolName["Read"] = "read";
  EnumOpenCodeToolName["Grep"] = "grep";
  return EnumOpenCodeToolName;
}({});

const PLUGIN_ID = "opc-arise";
let EnumMyToolName = /*#__PURE__*/function (EnumMyToolName) {
  EnumMyToolName["MyGlob"] = "myglob";
  EnumMyToolName["MyRead"] = "myread";
  EnumMyToolName["MyGrep"] = "mygrep";
  return EnumMyToolName;
}({});
const MY_TOOL_TO_BUILTIN = {
  [EnumMyToolName.MyGlob]: EnumOpenCodeToolName.Glob,
  [EnumMyToolName.MyRead]: EnumOpenCodeToolName.Read,
  [EnumMyToolName.MyGrep]: EnumOpenCodeToolName.Grep
};
const PLUGIN_NAMESPACE = "arise";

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
    noMatches: "No matches found",
    found: count => `Found ${count} matches`,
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

const MyGlobInputSchema = /*#__PURE__*/effect.Schema.Struct({
  pattern: /*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched, so several patterns can be combined in one call instead of running twice (e.g. [\"**/*.{test,spec}.{ts,js,mts,mjs}\", \"**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}\"] finds test files by name and by location)."
  })]),
  exclude: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to exclude from the results (e.g. \"**/*.d.ts\" skips declaration files at any depth; \"dist\" skips the top-level directory and its contents; \"**/dist/**\" skips directories named dist anywhere)."
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. [\"**/*.d.ts\", \"dist\"])."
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

const resolveIntegerOption = (value, isValid) => typeof value === "number" && Number.isFinite(value) && isValid(value) ? Math.floor(value) : undefined;
const resolveLimit = value => {
  var _resolveIntegerOption;
  return (_resolveIntegerOption = resolveIntegerOption(value, limit => limit > 0)) !== null && _resolveIntegerOption !== void 0 ? _resolveIntegerOption : DEFAULT_SEARCH_LIMIT;
};
const filterStringItems = value => value.filter(item => typeof item === "string");
const resolveDeep = value => resolveIntegerOption(value, deep => deep >= 0);
const parseJsonStringList = value => {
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
const normalizeStringList = value => {
  var _parseJsonStringList;
  if (typeof value === "string") return (_parseJsonStringList = parseJsonStringList(value)) !== null && _parseJsonStringList !== void 0 ? _parseJsonStringList : [value];
  return Array.isArray(value) ? filterStringItems(value) : [];
};

const createGlobMatcher = resource => picomatch(resource, {
  dot: true,
  nonegate: true
});

let EnumIgnoreReason = /*#__PURE__*/function (EnumIgnoreReason) {
  EnumIgnoreReason["VCS"] = "vcs";
  EnumIgnoreReason["HIDDEN"] = "hidden";
  EnumIgnoreReason["EXCLUDE"] = "exclude";
  return EnumIgnoreReason;
}({});
const IGNORE_PATTERN_VCS = "**/.git/**";
const IGNORE_PATTERN_HIDDEN = "**/.*";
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
const assertSearchable = (location, root, target, label, hidden, excludes) => {
  const reason = ignoreReasonOf(location, root, target, hidden, excludes);
  if (reason) {
    throw new Error(`Search path is ignored: ${label} (${IGNORE_REASON_DETAIL[reason]})`);
  }
};
const patternIgnoreVerdict = (location, root, searchPath, pattern, hidden, excludes) => {
  const labelOf = target => path$1.isAbsolute(target) ? target : searchPath === "." ? target : `${searchPath}/${target}`;
  const parent = globParent(pattern);
  if (parent !== "." && parent !== "/") {
    const reason = ignoreReasonOf(location, root, path$1.resolve(root, parent), hidden, excludes);
    if (reason) return {
      pattern,
      reason,
      label: labelOf(parent)
    };
  }
  const reason = ignoreReasonOf(location, root, path$1.resolve(root, pattern), hidden, excludes);
  if (reason) return {
    pattern,
    reason,
    label: labelOf(pattern)
  };
  return undefined;
};
const resolveSearchPatterns = (location, root, searchPath, patterns, hidden, excludes) => {
  const searchable = [];
  const ignored = [];
  for (const pattern of patterns) {
    const verdict = patternIgnoreVerdict(location, root, searchPath, pattern, hidden, excludes);
    if (verdict) ignored.push(verdict);else searchable.push(pattern);
  }
  if (searchable.length === 0 && ignored.length > 0) {
    const first = ignored[0];
    throw new Error(`Search path is ignored: ${first.label} (${IGNORE_REASON_DETAIL[first.reason]})`);
  }
  return {
    searchable,
    ignored
  };
};
const assertSearchablePatterns = patterns => {
  if (patterns.length === 0) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
  if (patterns.length > 1 && patterns.some(pattern => path$1.isAbsolute(pattern))) {
    throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
  }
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
    pattern: normalizeStringList(input.pattern),
    exclude: normalizeStringList(input.exclude),
    hidden: (_input$hidden = input.hidden) !== null && _input$hidden !== void 0 ? _input$hidden : false,
    follow: (_input$follow = input.follow) !== null && _input$follow !== void 0 ? _input$follow : false,
    showDirectories: (_input$showDirectorie = input.showDirectories) !== null && _input$showDirectorie !== void 0 ? _input$showDirectorie : false,
    noShowFiles: (_input$noShowFiles = input.noShowFiles) !== null && _input$noShowFiles !== void 0 ? _input$noShowFiles : false,
    limit: resolveLimit(input.limit),
    deep: resolveDeep(input.deep),
    format: resolveFormat(input.format)
  };
};
const collectSearchEntries = async (entries, limit) => {
  const found = [];
  let truncated = false;
  for await (const entry of entries) {
    if (found.length >= limit) {
      truncated = true;
      break;
    }
    found.push(entry.path);
  }
  return {
    found: found.sort(),
    truncated
  };
};
const SearchToolResultOutputSchema = /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
  path: effect.Schema.String
}));
const buildSearchResult = (location, root, collection, format, ignored) => {
  const base = formatSearchContent({
    root,
    paths: collection.found,
    truncated: collection.truncated,
    format
  });
  const content = ignored.length > 0 ? `${base}\n[Ignored patterns (invalid): ${ignored.map(verdict => `${verdict.pattern} (${IGNORE_REASON_DETAIL[verdict.reason]})`).join(", ")}]` : base;
  return {
    output: collection.found.map(absolute => ({
      path: toPosixRelative(location, absolute)
    })),
    content,
    metadata: {
      count: collection.found.length,
      truncated: collection.truncated,
      ignored
    }
  };
};

const isOutsideLocation = (target, location) => {
  const relative = path$1.relative(location, target);
  return relative !== "" && (relative.startsWith("..") || path$1.isAbsolute(relative));
};

const isToolError = value => asRecordEnsure(value)["_tag"] === "Tool.Error";

const ruleMatches = (rule, action, resources) => {
  if (rule.action !== action && rule.action !== "*") return false;
  const matcher = createGlobMatcher(rule.resource);
  return resources.some(resource => matcher(resource));
};
const createPermissionAuthorizer = (ctx, observations) => {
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
  return async input => {
    const {
      context,
      action,
      resources,
      save,
      metadata
    } = input;
    const callID = String(context.id);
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
        resources: [...resources],
        ...(save ? {
          save: [...save]
        } : {}),
        metadata
      });
    } catch (error) {
      if (!isToolError(error)) throw error;
      throw await explainRejection(error, observations.get(callID), action, resources, context);
    }
  };
};

function overrideOpenCodeToolDefinition(definition, override) {
  if (typeof override === 'function') {
    return override(definition);
  }
  return {
    ...definition,
    ...override
  };
}
function shouldReplaceBuiltInTool(replace, toolName) {
  return replace === true || typeof replace === 'object' && replace[toolName] === true;
}
function typeOpenCodeToolDefinition(tool) {
  return tool;
}
function typeOpenCodeToolDefinitionWithCodemode(tool) {
  return tool;
}
function _disableCodemode(definition) {
  definition.options.codemode = false;
  return definition;
}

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
const createMyGlobTool = ctx => {
  const observations = new Map();
  const authorize = createPermissionAuthorizer(ctx, observations);
  const definition = typeOpenCodeToolDefinitionWithCodemode({
    name: EnumMyToolName.MyGlob,
    description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). Pass an array to combine several patterns in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] matches test files by name and by location). Narrow results with exclude (e.g. "**/*.d.ts", "dist"). ',
    options: {
      permission: EnumOpenCodeToolName.Glob,
      codemode: {
        output: SearchToolResultOutputSchema
      }
    },
    input: MyGlobInputSchema,
    output: MyGlobOutputSchema,
    execute: async (raw, context) => {
      const options = normalizeSearchOptions(raw);
      const searchPath = options.path;
      assertSearchablePatterns(options.pattern);
      const root = path$1.resolve(ctx.location.directory, searchPath);
      const stats = await promises.stat(root).catch(() => null);
      if (!stats) throw new Error(`Search path does not exist: ${searchPath}`);
      if (!stats.isDirectory()) throw new Error(`Search path is not a directory: ${searchPath}`);
      assertSearchable(ctx.location.directory, root, root, searchPath, options.hidden, options.exclude);
      const {
        searchable,
        ignored
      } = resolveSearchPatterns(ctx.location.directory, root, searchPath, options.pattern, options.hidden, options.exclude);
      const resources = [...searchable, searchPath];
      const metadata = {
        root: searchPath,
        path: options.path,
        hidden: options.hidden,
        follow: options.follow,
        limit: options.limit
      };
      if (isOutsideLocation(root, ctx.location.directory)) {
        await authorize({
          context,
          action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
          resources: [root.split(path$1.sep).join("/")],
          metadata
        });
      }
      await authorize({
        context,
        action: EnumOpenCodeToolName.Glob,
        resources,
        save: ["*"],
        metadata
      });
      const collection = await collectSearchEntries(search(root, {
        ...options,
        pattern: searchable
      }), options.limit);
      return buildSearchResult(ctx.location.directory, root, collection, options.format, ignored);
    }
  });
  return {
    definition,
    observations
  };
};

const MyGrepInputSchema = /*#__PURE__*/effect.Schema.Struct({
  pattern: /*#__PURE__*/effect.Schema.String.annotate({
    description: "Regular expression or literal text matching"
  }),
  path: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "File or directory path to search. Defaults to the current working directory."
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "File or directory paths to search; each path is searched independently."
  })])),
  include: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to filter files (e.g. \"*.ts\" or \"*.{ts,tsx}\")."
  })),
  exclude: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Union([/*#__PURE__*/effect.Schema.String.annotate({
    description: "Glob pattern to exclude from the results (e.g. \"*.d.ts\" skips declaration files at any depth; \"dist\" skips the top-level directory and its contents; \"**/dist/**\" skips directories named dist anywhere)."
  }), /*#__PURE__*/effect.Schema.Array(effect.Schema.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. [\"*.d.ts\", \"dist\"])."
  })])),
  literal: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Treat pattern as exact text instead of a regular expression (default: false)."
  })),
  caseSensitive: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Boolean.annotate({
    description: "Case-sensitive matching (default: true)."
  })),
  limit: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Number.annotate({
    description: `Maximum number of matching lines to return (default: ${DEFAULT_SEARCH_LIMIT})`
  }))
});
const MyGrepOutputSchema = /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
  path: effect.Schema.String,
  line: effect.Schema.Number,
  text: effect.Schema.String
}));

const normalizeGrepOptions = input => {
  var _input$literal, _input$caseSensitive;
  const paths = normalizeStringList(input.path).filter(item => item !== "undefined" && item !== "null");
  return {
    ...input,
    path: paths.length > 0 ? paths : ["."],
    exclude: normalizeStringList(input.exclude),
    literal: (_input$literal = input.literal) !== null && _input$literal !== void 0 ? _input$literal : false,
    caseSensitive: (_input$caseSensitive = input.caseSensitive) !== null && _input$caseSensitive !== void 0 ? _input$caseSensitive : true,
    limit: resolveLimit(input.limit)
  };
};
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const createGrepMatcher = (pattern, literal, caseSensitive) => {
  try {
    return new RegExp(literal ? escapeRegExp(pattern) : pattern, caseSensitive ? "" : "i");
  } catch (error) {
    throw new Error(`Invalid regular expression in pattern ${pattern}: ${String(error)}`);
  }
};
async function* discoverGrepFiles(root, exclude) {
  const opts = {
    cwd: root,
    absolute: true,
    dot: false,
    suppressErrors: true,
    ignore: [IGNORE_PATTERN_VCS, IGNORE_PATTERN_HIDDEN, ...exclude],
    unique: true,
    onlyFiles: true
  };
  const stream = fastGlob.globStream("**/*", opts);
  for await (const entry of stream) yield entry;
}
const collectGrepMatches = async (targets, options) => {
  const lineMatcher = createGrepMatcher(options.pattern, options.literal, options.caseSensitive);
  const include = options.include ? createGlobMatcher(options.include) : undefined;
  const excludeMatchers = options.exclude.map(pattern => createGlobMatcher(pattern));
  const relativeOf = (target, absolute) => target.isFile ? path$1.basename(absolute) : toPosixRelative(target.root, absolute);
  const accepted = (target, absolute) => {
    const relative = relativeOf(target, absolute);
    const base = path$1.basename(absolute);
    if (include && !include(relative) && !include(base)) return false;
    return !excludeMatchers.some(matcher => matcher(relative) || matcher(base));
  };
  const matches = [];
  let truncated = false;
  const searchFile = async (target, absolute) => {
    if (truncated || !accepted(target, absolute)) return;
    const text = await promises.readFile(absolute, "utf8").catch(() => null);
    if (text === null || text.includes("\0")) return;
    const lines = text.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      if (!lineMatcher.test(lines[index])) continue;
      if (matches.length >= options.limit) {
        truncated = true;
        return;
      }
      matches.push({
        path: absolute,
        line: index + 1,
        text: lines[index]
      });
    }
  };
  for (const target of targets) {
    if (truncated) break;
    if (target.isFile) {
      await searchFile(target, target.root);
      continue;
    }
    for await (const absolute of discoverGrepFiles(target.root, options.exclude)) {
      await searchFile(target, absolute);
      if (truncated) break;
    }
  }
  return {
    matches,
    truncated
  };
};
const formatGrepContent = (matches, truncated, ignored) => {
  const lines = [];
  if (matches.length === 0) {
    lines.push(MESSAGE_TEXT.search.noMatches);
  } else {
    lines.push(MESSAGE_TEXT.search.found(matches.length));
    let currentPath;
    for (const match of matches) {
      if (match.path !== currentPath) {
        currentPath = match.path;
        lines.push(match.path.split("/").join(path.sep), MESSAGE_TEXT.search.separator);
      }
      lines.push(`Line ${match.line}: ${match.text}`);
    }
  }
  if (truncated) {
    lines.push("", MESSAGE_TEXT.search.truncated(matches.length));
  }
  if (ignored.length > 0) {
    lines.push(`[Ignored paths (invalid): ${ignored.map(verdict => `${verdict.pattern} (${IGNORE_REASON_DETAIL[verdict.reason]})`).join(", ")}]`);
  }
  return lines.join("\n");
};
const buildGrepResult = (location, collection, ignored) => {
  return {
    output: collection.matches.map(match => ({
      path: toPosixRelative(location, match.path),
      line: match.line,
      text: match.text
    })),
    content: formatGrepContent(collection.matches, collection.truncated, ignored),
    metadata: {
      count: collection.matches.length,
      truncated: collection.truncated,
      ignored
    }
  };
};

const createMyGrepTool = ctx => {
  const observations = new Map();
  const authorize = createPermissionAuthorizer(ctx, observations);
  const definition = typeOpenCodeToolDefinitionWithCodemode({
    name: EnumMyToolName.MyGrep,
    description: 'Search file contents using regular expression or literal text matching. Use it to locate specific code, symbols, or text patterns, and narrow searches with path, include or exclude.',
    options: {
      permission: EnumOpenCodeToolName.Grep,
      codemode: {
        output: MyGrepOutputSchema
      }
    },
    input: MyGrepInputSchema,
    output: MyGrepOutputSchema,
    execute: async (raw, context) => {
      const options = normalizeGrepOptions(raw);
      if (!options.pattern) throw new Error("Invalid pattern: expected a non-empty string.");
      const targets = [];
      const labels = [];
      const ignored = [];
      for (const label of options.path) {
        const root = path$1.resolve(ctx.location.directory, label);
        const stats = await promises.stat(root).catch(() => null);
        if (!stats) throw new Error(`Search path does not exist: ${label}`);
        const reason = ignoreReasonOf(ctx.location.directory, root, root, false, options.exclude);
        if (reason) ignored.push({
          pattern: label,
          reason,
          label
        });else {
          targets.push({
            root,
            isFile: !stats.isDirectory()
          });
          labels.push(label);
        }
      }
      if (targets.length === 0 && ignored.length > 0) {
        const first = ignored[0];
        throw new Error(`Search path is ignored: ${first.label} (${IGNORE_REASON_DETAIL[first.reason]})`);
      }
      const metadata = {
        path: options.path,
        limit: options.limit
      };
      for (const target of targets) {
        if (isOutsideLocation(target.root, ctx.location.directory)) {
          await authorize({
            context,
            action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
            resources: [target.root.split(path$1.sep).join("/")],
            metadata
          });
        }
      }
      await authorize({
        context,
        action: EnumOpenCodeToolName.Grep,
        resources: labels,
        save: ["*"],
        metadata
      });
      const collection = await collectGrepMatches(targets, options);
      return buildGrepResult(ctx.location.directory, collection, ignored);
    }
  });
  return {
    definition,
    observations
  };
};

const MyReadInputSchema = /*#__PURE__*/effect.Schema.Struct({
  path: /*#__PURE__*/effect.Schema.String.annotate({
    description: "File or directory path to read."
  }),
  offset: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Number.annotate({
    description: "Line number to start reading from (default: 1)."
  })),
  limit: /*#__PURE__*/effect.Schema.optional(/*#__PURE__*/effect.Schema.Number.annotate({
    description: `Maximum number of lines to read (defaults to and capped at ${DEFAULT_READ_LIMIT}).`
  }))
});
const MyReadOutputSchema = /*#__PURE__*/effect.Schema.Array(/*#__PURE__*/effect.Schema.Struct({
  line: effect.Schema.Number,
  content: effect.Schema.String
}));

const DEFAULT_READ_OFFSET = 1;
const normalizeReadOptions = input => {
  var _resolveIntegerOption, _resolveIntegerOption2;
  return {
    path: input.path,
    offset: (_resolveIntegerOption = resolveIntegerOption(input.offset, offset => offset >= 1 || offset < 0)) !== null && _resolveIntegerOption !== void 0 ? _resolveIntegerOption : DEFAULT_READ_OFFSET,
    limit: (_resolveIntegerOption2 = resolveIntegerOption(input.limit, limit => limit >= 1)) !== null && _resolveIntegerOption2 !== void 0 ? _resolveIntegerOption2 : DEFAULT_READ_LIMIT
  };
};
const sliceLines = (lines, start, limit) => lines.slice(start - 1, start - 1 + limit);
const toTextLines = text => {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
};
const resolveTextPage = (lines, offset, limit, target) => {
  const total = lines.length;
  const pastEnd = offset > total;
  const start = offset < 0 || pastEnd ? Math.max(DEFAULT_READ_OFFSET, total + 1 - Math.min(limit, TAIL_LINES)) : offset;
  const selected = [];
  let size = 0;
  let next;
  let oversized = false;
  for (let index = start - 1; index < total; index++) {
    const line = lines[index];
    if (selected.length >= limit) {
      next = index + 1;
      break;
    }
    const lineBytes = Buffer.byteLength(line, "utf8");
    const cost = lineBytes + 1;
    if (selected.length > 0 && size + cost > MAX_READ_BYTES) {
      next = index + 1;
      break;
    }
    if (line.includes("\u0000")) throw new Error(`File is binary: ${target}`);
    if (selected.length === 0 && lineBytes > MAX_READ_BYTES) {
      selected.push(line.slice(0, EXCERPT_CHARS));
      oversized = true;
      next = index + 2;
      break;
    }
    selected.push(line);
    size += cost;
  }
  return {
    start,
    pastEndLines: pastEnd ? total : undefined,
    selected,
    next,
    oversized
  };
};
const resolveDirectoryPage = (names, offset, limit) => {
  const start = Math.max(DEFAULT_READ_OFFSET, offset);
  const selected = sliceLines(names, start, limit);
  const next = start - 1 + limit < names.length ? start + selected.length : undefined;
  return {
    start,
    selected,
    next
  };
};
const listDirectoryNames = entries => {
  const sorted = [...entries].sort((a, b) => a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1);
  return sorted.map(entry => entry.isDirectory() ? `${entry.name}${path.sep}` : entry.name);
};
const formatFileContent = (target, start, selected, notice) => {
  const end = selected.length > 0 ? start + selected.length - 1 : start - 1;
  const header = `Read file ${target}, lines ${start}-${end}`;
  const segments = [header];
  if (notice.pastEndLines !== undefined) {
    segments.push(`(offset is past the end; the file has ${notice.pastEndLines} lines)`);
  }
  segments.push(...selected.map((content, index) => `${start + index}: ${content}`));
  if (notice.next !== undefined) {
    segments.push(`[Output truncated. Continue reading with offset: ${notice.next}]`);
  }
  return segments.join("\n");
};
const formatDirectoryContent = (target, start, selected, next) => {
  const end = selected.length > 0 ? start + selected.length - 1 : start - 1;
  const segments = [`Read directory ${target}, entries ${start}-${end}`, ...selected];
  if (next !== undefined) {
    segments.push(`[Output truncated. Continue reading with offset: ${next}]`);
  }
  return segments.join("\n");
};

const createMyReadTool = ctx => {
  const observations = new Map();
  const authorize = createPermissionAuthorizer(ctx, observations);
  const definition = typeOpenCodeToolDefinitionWithCodemode({
    name: EnumMyToolName.MyRead,
    description: 'Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.',
    options: {
      permission: EnumOpenCodeToolName.Read,
      codemode: {
        output: MyReadOutputSchema
      }
    },
    input: MyReadInputSchema,
    output: MyReadOutputSchema,
    execute: async (raw, context) => {
      const input = raw;
      if (input.limit === 0) throw new Error("limit must be greater than 0");
      const options = normalizeReadOptions(input);
      const target = options.path;
      const metadata = {
        path: target,
        offset: options.offset,
        limit: options.limit
      };
      const absolute = path$1.resolve(ctx.location.directory, target);
      const stats = await promises.stat(absolute).catch(() => null);
      if (!stats) throw new Error(`File does not exist: ${target}`);
      if (isOutsideLocation(absolute, ctx.location.directory)) {
        await authorize({
          context,
          action: OPENCODE_EXTERNAL_DIRECTORY_ACTION,
          resources: [absolute.split(path$1.sep).join("/")],
          metadata
        });
      }
      await authorize({
        context,
        action: EnumOpenCodeToolName.Read,
        resources: [target],
        metadata
      });
      if (stats.isDirectory()) {
        const entries = await promises.readdir(absolute, {
          withFileTypes: true
        });
        const names = listDirectoryNames(entries);
        const {
          start,
          selected,
          next
        } = resolveDirectoryPage(names, options.offset, options.limit);
        return {
          output: selected.map((content, index) => ({
            line: start + index,
            content
          })),
          content: formatDirectoryContent(target, start, selected, next),
          metadata: {
            count: selected.length,
            offset: start,
            next,
            truncated: next !== undefined,
            oversized: false
          }
        };
      }
      const {
        start,
        pastEndLines,
        selected,
        next,
        oversized
      } = resolveTextPage(toTextLines(await promises.readFile(absolute, "utf8")), options.offset, options.limit, target);
      return {
        output: selected.map((content, index) => ({
          line: start + index,
          content
        })),
        content: formatFileContent(target, start, selected, {
          pastEndLines,
          next
        }),
        metadata: {
          count: selected.length,
          offset: start,
          next,
          truncated: next !== undefined || oversized,
          oversized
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
    codemode: {
      output: EffectiveValueOutputSchema
    }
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
    if (collection.sources.length === 0) {
      lines.push("  (no opencode.json(c) found in the project or global config directory)");
    }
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

function registerToolAuto(editor, definition, ctx) {
  const pluginOptions = ctx.options;
  const name = definition.name;
  editor.add(_disableCodemode(definition));
  switch (name) {
    case EnumMyToolName.MyGlob:
    case EnumMyToolName.MyRead:
    case EnumMyToolName.MyGrep:
      const builtinName = MY_TOOL_TO_BUILTIN[name];
      if (shouldReplaceBuiltInTool(pluginOptions.replaceBuiltInTool, builtinName)) {
        editor.add(overrideOpenCodeToolDefinition(definition, definition => {
          return _disableCodemode({
            ...definition,
            name: builtinName
          });
        }));
      }
      break;
  }
}

function registerPlugin(pluginID) {
  return plugin.Plugin.define({
    id: pluginID !== null && pluginID !== void 0 ? pluginID : PLUGIN_ID,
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
      const {
        definition: readDefinition,
        observations: readObservations
      } = createMyReadTool(ctx);
      const {
        definition: grepDefinition,
        observations: grepObservations
      } = createMyGrepTool(ctx);
      const evaluate = await ctx.permission.hook('evaluate', event => {
        if (!event.source || event.source.type !== 'tool') return;
        const callID = String(event.source.id);
        if (event.action === EnumOpenCodeToolName.Glob || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION) {
          observations.set(callID, {
            effect: event.effect
          });
        }
        if (event.action === EnumOpenCodeToolName.Read || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION) {
          readObservations.set(callID, {
            effect: event.effect
          });
        }
        if (event.action === EnumOpenCodeToolName.Grep || event.action === OPENCODE_EXTERNAL_DIRECTORY_ACTION) {
          grepObservations.set(callID, {
            effect: event.effect
          });
        }
      });
      const tool = await ctx.tool.transform(editor => {
        editor.namespace({
          name: PLUGIN_NAMESPACE,
          description: 'Arise namespace'
        });
        registerToolAuto(editor, definition, ctx);
        registerToolAuto(editor, readDefinition, ctx);
        registerToolAuto(editor, grepDefinition, ctx);
        editor.add(createEffectiveValueTool(ctx));
      });
      return async () => {
        await tool.dispose();
        await evaluate.dispose();
      };
    }
  });
}

var index = /*#__PURE__*/registerPlugin();

exports.PLUGIN_ID = PLUGIN_ID;
exports.default = index;
exports.registerPlugin = registerPlugin;
//# sourceMappingURL=index.cjs.development.cjs.map
