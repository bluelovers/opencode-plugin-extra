"use strict";

Object.defineProperty(exports, "__esModule", {
  value: !0
});

var e = require("@opencode/plugin"), t = require("fast-glob"), n = require("node:fs/promises"), o = require("upath2"), r = require("node:path"), i = require("effect"), a = require("glob-parent"), s = require("picomatch"), c = require("@opencode/schema/tool"), l = require("jsonc-handler"), u = require("node:os");

const d = "external_directory";

let h = /*#__PURE__*/ function(e) {
  return e.Glob = "glob", e.Read = "read", e.Grep = "grep", e;
}({});

const p = "opc-arise";

let f = /*#__PURE__*/ function(e) {
  return e.MyGlob = "myglob", e.MyRead = "myread", e.MyGrep = "mygrep", e;
}({});

const m = {
  [f.MyGlob]: h.Glob,
  [f.MyRead]: h.Read,
  [f.MyGrep]: h.Grep
}, g = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), y = {
  allow: 0,
  ask: 1,
  deny: 2
};

function asRecordEnsure(e) {
  return "object" == typeof e && null !== e ? e : {};
}

function normalizePermissionRules(e) {
  if (!Array.isArray(e)) return [];
  const t = [];
  for (const n of e) {
    if ("object" != typeof n || null === n) continue;
    const e = asRecordEnsure(n), o = e.action, r = e.resource, i = e.effect;
    "string" == typeof o && ("allow" !== i && "ask" !== i && "deny" !== i || t.push({
      action: o,
      resource: "string" == typeof r ? r : "*",
      effect: i
    }));
  }
  return t;
}

async function readPermissionLayers(e, t, n) {
  let o, r;
  try {
    o = function agentPermissionRules(e, t) {
      const n = Array.isArray(e) ? e : asRecordEnsure(e).agents;
      if (!Array.isArray(n)) return;
      const o = n.find(e => asRecordEnsure(e).id === t);
      return o ? normalizePermissionRules(asRecordEnsure(o).permissions) : void 0;
    }(await e(), t);
  } catch {}
  try {
    r = function sessionPermissionRules(e) {
      return normalizePermissionRules(asRecordEnsure(e).permissions);
    }(await n());
  } catch {}
  return {
    ...o ? {
      agent: o
    } : {},
    ...r ? {
      session: r
    } : {}
  };
}

function effectiveTopLevelKey(e, t) {
  for (let n = e.length - 1; n >= 0; n--) {
    const o = e[n];
    if ("document" === o.type && void 0 !== o.info[t]) return o.info[t];
  }
}

function wildcardMatch(e, t, n) {
  const o = n ? e.toLowerCase() : e, r = n ? t.toLowerCase() : t;
  let i = 0, a = 0, s = -1, c = 0;
  for (;a < r.length; ) if (i < o.length && o.charAt(i) === r.charAt(a)) i += 1, a += 1; else if (i < o.length && "*" === o.charAt(i)) s = i, 
  c = a, i += 1; else {
    if (-1 === s) return !1;
    i = s + 1, c += 1, a = c;
  }
  for (;i < o.length && "*" === o.charAt(i); ) i += 1;
  return i === o.length;
}

function matchesPermissionRule(e, t, n, o) {
  return !!wildcardMatch(e.action, t, o) && wildcardMatch(e.resource, n, o);
}

function effectivePermission(e, t, n, o) {
  if (0 === n.length) return {
    effect: "allow",
    verdicts: []
  };
  const r = function ignoresPermissionCase(e, t) {
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : g.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
  }(t, o), i = n.map(n => function evaluateResource(e, t, n, o) {
    var r, i, a;
    const s = [ ...(null !== (r = e.agent) && void 0 !== r ? r : []).map(e => [ e, "agent" ]), ...(null !== (i = e.config) && void 0 !== i ? i : []).map(e => [ e, "config" ]), ...(null !== (a = e.session) && void 0 !== a ? a : []).map(e => [ e, "session" ]) ];
    let c, l;
    for (let e = s.length - 1; e >= 0; e -= 1) {
      const r = s[e];
      if (matchesPermissionRule(r[0], t, n, o)) {
        c = r[0], l = r[1];
        break;
      }
    }
    if (void 0 === c || "ask" === c.effect) {
      var u;
      const r = null !== (u = e.saved) && void 0 !== u ? u : [];
      for (let e = r.length - 1; e >= 0; e -= 1) {
        const i = r[e];
        if (matchesPermissionRule(i, t, n, o)) {
          c = i, l = "saved";
          break;
        }
      }
    }
    return void 0 === c || void 0 === l ? {
      resource: n,
      effect: "ask"
    } : {
      resource: n,
      effect: c.effect,
      rule: c,
      layer: l
    };
  }(e, t, n, r));
  let a = "allow";
  for (const e of i) y[e.effect] > y[a] && (a = e.effect);
  return {
    effect: a,
    verdicts: i
  };
}

function formatPermissionVerdict(e) {
  var t;
  return `${e.resource} -> ${e.effect} (${null !== (t = e.layer) && void 0 !== t ? t : "default"})` + (e.rule ? ` ${JSON.stringify(e.rule)}` : "");
}

let S = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), v = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => r.relative(e, t).split(r.sep).join("/"), w = {
  rejection: {
    headline: {
      [S.ASK]: "permission ask rejected.",
      [S.DENY]: "denied by rule.",
      [S.UNKNOWN]: "permission not allowed."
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
    found: e => `Found ${e} matches`,
    total: e => `(total: ${e} files)`,
    truncated: e => `(Results are truncated: showing first ${e} results. Consider using a more specific path or pattern.)`
  }
}, formatRejectionMessage = e => {
  const t = [ w.rejection.headline[e.trigger], `${w.rejection.action}: ${e.action}`, `${w.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === S.DENY && (e.rules.length > 0 && t.push(`${w.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${w.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${w.rejection.feedback}: ${e.feedback}`), 
  e.trigger === S.UNKNOWN && t.push(`${w.rejection.effective}: ${e.effective}`), t.join("\n");
}, b = /*#__PURE__*/ i.Schema.Struct({
  pattern: /*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: 'Glob patterns to match files against; a path matching any pattern is matched, so several patterns can be combined in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] finds test files by name and by location).'
  }) ]),
  exclude: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: 'Glob pattern to exclude from the results (e.g. "**/*.d.ts" skips declaration files at any depth; "dist" skips the top-level directory and its contents; "**/dist/**" skips directories named dist anywhere).'
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: 'Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. ["**/*.d.ts", "dist"]).'
  }) ])),
  path: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  showDirectories: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Include directories in the results (default: false)."
  })),
  noShowFiles: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Exclude files from the results (default: false)."
  })),
  limit: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Maximum number of matching files to return (default: 100)"
  })),
  deep: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Literals([ v.REPORT, v.LIST ]).annotate({
    description: `Result text format: "${v.REPORT}" (search directory, separator, relative paths, total; default) or "${v.LIST}" (absolute paths, one per line).`
  }))
}), x = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String
})), resolveIntegerOption = (e, t) => "number" == typeof e && Number.isFinite(e) && t(e) ? Math.floor(e) : void 0, resolveLimit = e => {
  var t;
  return null !== (t = resolveIntegerOption(e, e => e > 0)) && void 0 !== t ? t : 100;
}, filterStringItems = e => e.filter(e => "string" == typeof e), normalizeStringList = e => {
  var t;
  return "string" == typeof e ? null !== (t = (e => {
    if (e.startsWith("[") || e.startsWith('"')) try {
      const t = JSON.parse(e);
      if (Array.isArray(t)) {
        const e = filterStringItems(t);
        return e.length > 0 && e.length === t.length ? e : void 0;
      }
      return "string" == typeof t ? [ t ] : void 0;
    } catch {
      return;
    }
  })(e)) && void 0 !== t ? t : [ e ] : Array.isArray(e) ? filterStringItems(e) : [];
}, createGlobMatcher = e => s(e, {
  dot: !0,
  nonegate: !0
});

let $ = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}({});

const E = "**/.git/**", k = "**/.*", R = {
  [$.VCS]: "the .git directory is always excluded",
  [$.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [$.EXCLUDE]: "the directory matches an exclude pattern"
}, ignoreReasonOf = (e, t, n, o, r) => {
  const i = toPosixRelative(e, n).split("/");
  if (i.some(e => ".git" === e)) return $.VCS;
  if (!o && i.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return $.HIDDEN;
  if (r.length > 0) {
    const e = toPosixRelative(t, n);
    if (r.some(t => {
      const n = createGlobMatcher(t);
      return n(e) || n(`${e}/**`);
    })) return $.EXCLUDE;
  }
}, patternIgnoreVerdict = (e, t, n, r, i, s) => {
  const labelOf = e => o.isAbsolute(e) || "." === n ? e : `${n}/${e}`, c = a(r);
  if ("." !== c && "/" !== c) {
    const n = ignoreReasonOf(e, t, o.resolve(t, c), i, s);
    if (n) return {
      pattern: r,
      reason: n,
      label: labelOf(c)
    };
  }
  const l = ignoreReasonOf(e, t, o.resolve(t, r), i, s);
  if (l) return {
    pattern: r,
    reason: l,
    label: labelOf(r)
  };
}, resolveFormat = e => e === v.LIST ? v.LIST : v.REPORT, j = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String
})), isOutsideLocation = (e, t) => {
  const n = o.relative(t, e);
  return "" !== n && (n.startsWith("..") || o.isAbsolute(n));
}, ruleMatches = (e, t, n) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const o = createGlobMatcher(e.resource);
  return n.some(e => o(e));
}, createPermissionAuthorizer = (e, t) => async n => {
  const {context: o, action: r, resources: i, save: a, metadata: s} = n, l = String(o.id);
  t.delete(l);
  try {
    await e.permission.assert({
      sessionID: o.sessionID,
      agent: o.agent,
      source: {
        type: "tool",
        messageID: o.messageID,
        id: o.id
      },
      action: r,
      resources: [ ...i ],
      ...a ? {
        save: [ ...a ]
      } : {},
      metadata: s
    });
  } catch (n) {
    if ("Tool.Error" !== asRecordEnsure(n)._tag) throw n;
    throw await (async (t, n, o, r, i) => {
      var a, s, l;
      const u = (e => {
        var t;
        const n = asRecordEnsure(e.error), o = asRecordEnsure(e).rules;
        return {
          rules: normalizePermissionRules(null !== (t = n.rules) && void 0 !== t ? t : o),
          reason: "string" == typeof n.reason ? n.reason : void 0,
          message: e.message,
          feedback: "string" == typeof n.feedback ? n.feedback : void 0
        };
      })(t), d = (null == n ? void 0 : n.effect) === S.ASK ? S.ASK : (null == n ? void 0 : n.effect) === S.DENY ? S.DENY : u.feedback ? S.ASK : u.rules.length > 0 ? S.DENY : S.UNKNOWN, h = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
        sessionID: i.sessionID
      })), p = [ ...null !== (a = h.agent) && void 0 !== a ? a : [], ...null !== (s = h.session) && void 0 !== s ? s : [] ], f = effectivePermission(h, o, r), m = f.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
      let g = u.rules.filter(e => ruleMatches(e, o, r));
      return 0 === g.length && (g = p.filter(e => ruleMatches(e, o, r))), 0 === g.length && (g = m), 
      0 === g.length && (g = u.rules), new c.Tool.Error({
        message: formatRejectionMessage({
          trigger: d,
          action: o,
          resources: r,
          rules: g,
          reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
          feedback: u.feedback,
          effective: f.effect
        }),
        error: t.error,
        metadata: {
          action: o,
          resources: [ ...r ],
          trigger: d,
          rules: [ ...g ],
          effective: f.effect,
          verdicts: [ ...f.verdicts ]
        }
      });
    })(n, t.get(l), r, i, o);
  }
};

function _disableCodemode(e) {
  return e.options.codemode = !1, e;
}

const A = /*#__PURE__*/ i.Schema.Struct({
  pattern: /*#__PURE__*/ i.Schema.String.annotate({
    description: "Regular expression or literal text matching"
  }),
  path: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: "File or directory path to search. Defaults to the current working directory."
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: "File or directory paths to search; each path is searched independently."
  }) ])),
  include: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.String.annotate({
    description: 'Glob pattern to filter files (e.g. "*.ts" or "*.{ts,tsx}").'
  })),
  exclude: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: 'Glob pattern to exclude from the results (e.g. "*.d.ts" skips declaration files at any depth; "dist" skips the top-level directory and its contents; "**/dist/**" skips directories named dist anywhere).'
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: 'Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. ["*.d.ts", "dist"]).'
  }) ])),
  literal: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Treat pattern as exact text instead of a regular expression (default: false)."
  })),
  caseSensitive: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Boolean.annotate({
    description: "Case-sensitive matching (default: true)."
  })),
  limit: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Maximum number of matching lines to return (default: 100)"
  }))
}), D = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String,
  line: i.Schema.Number,
  text: i.Schema.String
}));

async function* discoverGrepFiles(e, n) {
  const o = {
    cwd: e,
    absolute: !0,
    dot: !1,
    suppressErrors: !0,
    ignore: [ E, k, ...n ],
    unique: !0,
    onlyFiles: !0
  }, r = t.globStream("**/*", o);
  for await (const e of r) yield e;
}

const formatGrepContent = (e, t, n) => {
  const o = [];
  if (0 === e.length) o.push(w.search.noMatches); else {
    let t;
    o.push(w.search.found(e.length));
    for (const n of e) n.path !== t && (t = n.path, o.push(n.path.split("/").join(r.sep), w.search.separator)), 
    o.push(`Line ${n.line}: ${n.text}`);
  }
  return t && o.push("", w.search.truncated(e.length)), n.length > 0 && o.push(`[Ignored paths (invalid): ${n.map(e => `${e.pattern} (${R[e.reason]})`).join(", ")}]`), 
  o.join("\n");
}, N = /*#__PURE__*/ i.Schema.Struct({
  path: /*#__PURE__*/ i.Schema.String.annotate({
    description: "File or directory path to read."
  }),
  offset: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Line number to start reading from (default: 1)."
  })),
  limit: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Maximum number of lines to read (defaults to and capped at 2000)."
  }))
}), I = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  line: i.Schema.Number,
  content: i.Schema.String
})), formatFileContent = (e, t, n, o) => {
  const r = [ `Read file ${e}, lines ${t}-${n.length > 0 ? t + n.length - 1 : t - 1}` ];
  return void 0 !== o.pastEndLines && r.push(`(offset is past the end; the file has ${o.pastEndLines} lines)`), 
  r.push(...n.map((e, n) => `${t + n}: ${e}`)), void 0 !== o.next && r.push(`[Output truncated. Continue reading with offset: ${o.next}]`), 
  r.join("\n");
}, formatDirectoryContent = (e, t, n, o) => {
  const r = [ `Read directory ${e}, entries ${t}-${n.length > 0 ? t + n.length - 1 : t - 1}`, ...n ];
  return void 0 !== o && r.push(`[Output truncated. Continue reading with offset: ${o}]`), 
  r.join("\n");
}, P = [ "opencode.json", "opencode.jsonc" ], M = [ "permissions", "policies" ], F = /*#__PURE__*/ i.Schema.Struct({
  key: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
}), L = /*#__PURE__*/ i.Schema.Struct({
  sources: /*#__PURE__*/ i.Schema.Array(i.Schema.String),
  documents: i.Schema.Number,
  topLevel: /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
    key: i.Schema.String,
    value: i.Schema.String
  })),
  configuredRules: /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
    action: i.Schema.String,
    resource: i.Schema.String,
    effect: i.Schema.String
  })),
  policyCount: i.Schema.Number,
  permissionEffect: i.Schema.String,
  permission: /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
    resource: i.Schema.String,
    effect: i.Schema.String,
    rule: i.Schema.String,
    layer: i.Schema.String
  })),
  notes: /*#__PURE__*/ i.Schema.Array(i.Schema.String)
}), readConfigSource = async e => {
  const t = await (async e => {
    let t;
    for (const o of P) {
      const i = r.join(e, o), a = await n.stat(i).catch(() => {});
      null != a && a.isFile() && (t = i);
    }
    return t;
  })(e);
  if (!t) return;
  const o = await n.readFile(t, "utf8").catch(() => {});
  if (!o) return;
  const i = l.parseJSONC(o);
  return "object" == typeof i && i && !Array.isArray(i) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(i)
    },
    source: t
  } : void 0;
};

function registerToolAuto(e, t, n) {
  const o = n.options, r = t.name;
  switch (e.add(_disableCodemode(t)), r) {
   case f.MyGlob:
   case f.MyRead:
   case f.MyGrep:
    const n = m[r];
    (function shouldReplaceBuiltInTool(e, t) {
      return !0 === e || "object" == typeof e && !0 === e[t];
    })(o.replaceBuiltInTool, n) && e.add(function overrideOpenCodeToolDefinition(e, t) {
      return "function" == typeof t ? t(e) : {
        ...e,
        ...t
      };
    }(t, e => _disableCodemode({
      ...e,
      name: n
    })));
  }
}

function registerPlugin(i) {
  return e.Plugin.define({
    id: null != i ? i : p,
    async setup(e) {
      var i;
      if ((null !== (i = e.options) && void 0 !== i ? i : {}).disable) return async () => {};
      const {definition: a, observations: s} = (e => {
        const i = new Map, a = createPermissionAuthorizer(e, i);
        return {
          definition: {
            name: f.MyGlob,
            description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). Pass an array to combine several patterns in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] matches test files by name and by location). Narrow results with exclude (e.g. "**/*.d.ts", "dist"). ',
            options: {
              permission: h.Glob,
              codemode: {
                output: j
              }
            },
            input: b,
            output: x,
            execute: async (i, s) => {
              const c = (e => {
                var t, n, o, r;
                const {path: i, ...a} = e, s = "undefined" === i || "null" === i ? void 0 : i;
                return {
                  ...a,
                  path: null != s ? s : ".",
                  pattern: normalizeStringList(e.pattern),
                  exclude: normalizeStringList(e.exclude),
                  hidden: null !== (t = e.hidden) && void 0 !== t && t,
                  follow: null !== (n = e.follow) && void 0 !== n && n,
                  showDirectories: null !== (o = e.showDirectories) && void 0 !== o && o,
                  noShowFiles: null !== (r = e.noShowFiles) && void 0 !== r && r,
                  limit: resolveLimit(e.limit),
                  deep: (c = e.deep, resolveIntegerOption(c, e => e >= 0)),
                  format: resolveFormat(e.format)
                };
                var c;
              })(i), l = c.path;
              (e => {
                if (0 === e.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
                if (e.length > 1 && e.some(e => o.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
              })(c.pattern);
              const u = o.resolve(e.location.directory, l), p = await n.stat(u).catch(() => null);
              if (!p) throw new Error(`Search path does not exist: ${l}`);
              if (!p.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
              ((e, t, n, o, r, i) => {
                const a = ignoreReasonOf(e, t, n, r, i);
                if (a) throw new Error(`Search path is ignored: ${o} (${R[a]})`);
              })(e.location.directory, u, u, l, c.hidden, c.exclude);
              const {searchable: f, ignored: m} = ((e, t, n, o, r, i) => {
                const a = [], s = [];
                for (const c of o) {
                  const o = patternIgnoreVerdict(e, t, n, c, r, i);
                  o ? s.push(o) : a.push(c);
                }
                if (0 === a.length && s.length > 0) {
                  const e = s[0];
                  throw new Error(`Search path is ignored: ${e.label} (${R[e.reason]})`);
                }
                return {
                  searchable: a,
                  ignored: s
                };
              })(e.location.directory, u, l, c.pattern, c.hidden, c.exclude), g = [ ...f, l ], y = {
                root: l,
                path: c.path,
                hidden: c.hidden,
                follow: c.follow,
                limit: c.limit
              };
              isOutsideLocation(u, e.location.directory) && await a({
                context: s,
                action: d,
                resources: [ u.split(o.sep).join("/") ],
                metadata: y
              }), await a({
                context: s,
                action: h.Glob,
                resources: g,
                save: [ "*" ],
                metadata: y
              });
              const S = await (async (e, t) => {
                const n = [];
                let o = !1;
                for await (const r of e) {
                  if (n.length >= t) {
                    o = !0;
                    break;
                  }
                  n.push(r.path);
                }
                return {
                  found: n.sort(),
                  truncated: o
                };
              })(async function* search(e, n) {
                const {pattern: o, exclude: r, hidden: i, follow: a, deep: s} = n;
                try {
                  let c = {
                    cwd: e,
                    absolute: !0,
                    dot: i,
                    followSymbolicLinks: a,
                    suppressErrors: !0,
                    objectMode: !0,
                    ignore: [ E, ...i ? [] : [ k ], ...r ],
                    unique: !0,
                    markDirectories: !0
                  };
                  "number" == typeof s && (c.deep = s), n.noShowFiles && n.showDirectories ? c.onlyDirectories = !0 : n.noShowFiles || n.showDirectories || (c.onlyFiles = !0);
                  const l = t.globStream(o, c);
                  for await (const e of l) yield e;
                } catch (e) {
                  throw new Error(`Invalid glob in pattern ${o.join(", ")}: ${String(e)}`);
                }
              }(u, {
                ...c,
                pattern: f
              }), c.limit);
              return ((e, t, n, o, i) => {
                const a = (e => {
                  const t = e.paths.map(t => toPosixRelative(e.root, t)), n = e.format === v.LIST ? e.paths.map(e => e.split(r.sep).join("/")) : [ e.root.split(r.sep).join("/"), w.search.separator, ...t ];
                  return e.truncated ? n.push("", w.search.truncated(t.length)) : 0 === t.length ? n.push(w.search.noFiles) : e.format !== v.LIST && n.push(w.search.total(t.length)), 
                  n.join("\n");
                })({
                  root: t,
                  paths: n.found,
                  truncated: n.truncated,
                  format: o
                }), s = i.length > 0 ? `${a}\n[Ignored patterns (invalid): ${i.map(e => `${e.pattern} (${R[e.reason]})`).join(", ")}]` : a;
                return {
                  output: n.found.map(t => ({
                    path: toPosixRelative(e, t)
                  })),
                  content: s,
                  metadata: {
                    count: n.found.length,
                    truncated: n.truncated,
                    ignored: i
                  }
                };
              })(e.location.directory, u, S, c.format, m);
            }
          },
          observations: i
        };
      })(e), {definition: c, observations: l} = (e => {
        const t = new Map, i = createPermissionAuthorizer(e, t), a = {
          name: f.MyRead,
          description: "Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.",
          options: {
            permission: h.Read,
            codemode: {
              output: I
            }
          },
          input: N,
          output: I,
          execute: async (t, a) => {
            const s = t;
            if (0 === s.limit) throw new Error("limit must be greater than 0");
            const c = (e => {
              var t, n;
              return {
                path: e.path,
                offset: null !== (t = resolveIntegerOption(e.offset, e => e >= 1 || e < 0)) && void 0 !== t ? t : 1,
                limit: null !== (n = resolveIntegerOption(e.limit, e => e >= 1)) && void 0 !== n ? n : 2e3
              };
            })(s), l = c.path, u = {
              path: l,
              offset: c.offset,
              limit: c.limit
            }, p = o.resolve(e.location.directory, l), f = await n.stat(p).catch(() => null);
            if (!f) throw new Error(`File does not exist: ${l}`);
            if (isOutsideLocation(p, e.location.directory) && await i({
              context: a,
              action: d,
              resources: [ p.split(o.sep).join("/") ],
              metadata: u
            }), await i({
              context: a,
              action: h.Read,
              resources: [ l ],
              metadata: u
            }), f.isDirectory()) {
              const e = (m = await n.readdir(p, {
                withFileTypes: !0
              }), [ ...m ].sort((e, t) => e.isDirectory() === t.isDirectory() ? e.name.localeCompare(t.name) : e.isDirectory() ? -1 : 1).map(e => e.isDirectory() ? `${e.name}${r.sep}` : e.name)), {start: t, selected: o, next: i} = ((e, t, n) => {
                const o = Math.max(1, t), r = ((e, t, n) => e.slice(t - 1, t - 1 + n))(e, o, n);
                return {
                  start: o,
                  selected: r,
                  next: o - 1 + n < e.length ? o + r.length : void 0
                };
              })(e, c.offset, c.limit);
              return {
                output: o.map((e, n) => ({
                  line: t + n,
                  content: e
                })),
                content: formatDirectoryContent(l, t, o, i),
                metadata: {
                  count: o.length,
                  offset: t,
                  next: i,
                  truncated: void 0 !== i,
                  oversized: !1
                }
              };
            }
            var m;
            const {start: g, pastEndLines: y, selected: S, next: v, oversized: w} = ((e, t, n, o) => {
              const r = e.length, i = t > r, a = t < 0 || i ? Math.max(1, r + 1 - Math.min(n, 100)) : t, s = [];
              let c, l = 0, u = !1;
              for (let t = a - 1; t < r; t++) {
                const r = e[t];
                if (s.length >= n) {
                  c = t + 1;
                  break;
                }
                const i = Buffer.byteLength(r, "utf8"), a = i + 1;
                if (s.length > 0 && l + a > 51200) {
                  c = t + 1;
                  break;
                }
                if (r.includes("\0")) throw new Error(`File is binary: ${o}`);
                if (0 === s.length && i > 51200) {
                  s.push(r.slice(0, 2e3)), u = !0, c = t + 2;
                  break;
                }
                s.push(r), l += a;
              }
              return {
                start: a,
                pastEndLines: i ? r : void 0,
                selected: s,
                next: c,
                oversized: u
              };
            })((e => {
              const t = e.replace(/^\uFEFF/, "").split(/\r?\n/);
              return t.length > 0 && "" === t[t.length - 1] && t.pop(), t;
            })(await n.readFile(p, "utf8")), c.offset, c.limit, l);
            return {
              output: S.map((e, t) => ({
                line: g + t,
                content: e
              })),
              content: formatFileContent(l, g, S, {
                pastEndLines: y,
                next: v
              }),
              metadata: {
                count: S.length,
                offset: g,
                next: v,
                truncated: void 0 !== v || w,
                oversized: w
              }
            };
          }
        };
        return {
          definition: a,
          observations: t
        };
      })(e), {definition: p, observations: m} = (e => {
        const t = new Map, r = createPermissionAuthorizer(e, t);
        return {
          definition: {
            name: f.MyGrep,
            description: "Search file contents using regular expression or literal text matching. Use it to locate specific code, symbols, or text patterns, and narrow searches with path, include or exclude.",
            options: {
              permission: h.Grep,
              codemode: {
                output: D
              }
            },
            input: A,
            output: D,
            execute: async (t, i) => {
              const a = (e => {
                var t, n;
                const o = normalizeStringList(e.path).filter(e => "undefined" !== e && "null" !== e);
                return {
                  ...e,
                  path: o.length > 0 ? o : [ "." ],
                  exclude: normalizeStringList(e.exclude),
                  literal: null !== (t = e.literal) && void 0 !== t && t,
                  caseSensitive: null === (n = e.caseSensitive) || void 0 === n || n,
                  limit: resolveLimit(e.limit)
                };
              })(t);
              if (!a.pattern) throw new Error("Invalid pattern: expected a non-empty string.");
              const s = [], c = [], l = [];
              for (const t of a.path) {
                const r = o.resolve(e.location.directory, t), i = await n.stat(r).catch(() => null);
                if (!i) throw new Error(`Search path does not exist: ${t}`);
                const u = ignoreReasonOf(e.location.directory, r, r, !1, a.exclude);
                u ? l.push({
                  pattern: t,
                  reason: u,
                  label: t
                }) : (s.push({
                  root: r,
                  isFile: !i.isDirectory()
                }), c.push(t));
              }
              if (0 === s.length && l.length > 0) {
                const e = l[0];
                throw new Error(`Search path is ignored: ${e.label} (${R[e.reason]})`);
              }
              const u = {
                path: a.path,
                limit: a.limit
              };
              for (const t of s) isOutsideLocation(t.root, e.location.directory) && await r({
                context: i,
                action: d,
                resources: [ t.root.split(o.sep).join("/") ],
                metadata: u
              });
              await r({
                context: i,
                action: h.Grep,
                resources: c,
                save: [ "*" ],
                metadata: u
              });
              const p = await (async (e, t) => {
                const r = ((e, t, n) => {
                  try {
                    return new RegExp(t ? e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : e, n ? "" : "i");
                  } catch (t) {
                    throw new Error(`Invalid regular expression in pattern ${e}: ${String(t)}`);
                  }
                })(t.pattern, t.literal, t.caseSensitive), i = t.include ? createGlobMatcher(t.include) : void 0, a = t.exclude.map(e => createGlobMatcher(e)), s = [];
                let c = !1;
                const searchFile = async (e, l) => {
                  if (c || !((e, t) => {
                    const n = ((e, t) => e.isFile ? o.basename(t) : toPosixRelative(e.root, t))(e, t), r = o.basename(t);
                    return !(i && !i(n) && !i(r) || a.some(e => e(n) || e(r)));
                  })(e, l)) return;
                  const u = await n.readFile(l, "utf8").catch(() => null);
                  if (null === u || u.includes("\0")) return;
                  const d = u.split(/\r?\n/);
                  for (let e = 0; e < d.length; e++) if (r.test(d[e])) {
                    if (s.length >= t.limit) return void (c = !0);
                    s.push({
                      path: l,
                      line: e + 1,
                      text: d[e]
                    });
                  }
                };
                for (const n of e) {
                  if (c) break;
                  if (n.isFile) await searchFile(n, n.root); else for await (const e of discoverGrepFiles(n.root, t.exclude)) if (await searchFile(n, e), 
                  c) break;
                }
                return {
                  matches: s,
                  truncated: c
                };
              })(s, a);
              return ((e, t, n) => ({
                output: t.matches.map(t => ({
                  path: toPosixRelative(e, t.path),
                  line: t.line,
                  text: t.text
                })),
                content: formatGrepContent(t.matches, t.truncated, n),
                metadata: {
                  count: t.matches.length,
                  truncated: t.truncated,
                  ignored: n
                }
              }))(e.location.directory, p, l);
            }
          },
          observations: t
        };
      })(e), g = await e.permission.hook("evaluate", e => {
        if (!e.source || "tool" !== e.source.type) return;
        const t = String(e.source.id);
        e.action !== h.Glob && e.action !== d || s.set(t, {
          effect: e.effect
        }), e.action !== h.Read && e.action !== d || l.set(t, {
          effect: e.effect
        }), e.action !== h.Grep && e.action !== d || m.set(t, {
          effect: e.effect
        });
      }), y = await e.tool.transform(t => {
        t.namespace({
          name: "arise",
          description: "Arise namespace"
        }), registerToolAuto(t, a, e), registerToolAuto(t, c, e), registerToolAuto(t, p, e), 
        t.add((e => ({
          name: "effective_value",
          description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
          options: {
            codemode: {
              output: L
            }
          },
          input: F,
          output: L,
          execute: async (t, n) => {
            var o, i, a, s, c, l;
            const d = t, h = null !== (o = d.keys) && void 0 !== o ? o : d.key ? [ d.key ] : M, p = null !== (i = process.env.OPENCODE_CONFIG_DIR) && void 0 !== i ? i : r.join(u.homedir(), ".config", "opencode"), f = e.location.directory, m = p === f ? [ f ] : [ p, f ], g = await (async e => {
              const t = [], n = [], o = [];
              for (const r of e) {
                let e;
                try {
                  e = await readConfigSource(r);
                } catch (e) {
                  o.push(`unreadable config document in ${r}: ${String(e)}`);
                  continue;
                }
                e && (t.push(e.entry), n.push(e.source));
              }
              return {
                entries: t,
                sources: n,
                notes: o
              };
            })(m), y = function effectiveTopLevelKeys(e, t) {
              const n = {};
              for (const o of t) n[o] = effectiveTopLevelKey(e, o);
              return n;
            }(g.entries, h), S = function configPermissionRules(e) {
              const t = [];
              for (const n of e) "document" === n.type && t.push(...normalizePermissionRules(n.info.permissions));
              return t;
            }(g.entries), v = function effectivePolicies(e) {
              return e.flatMap(e => {
                var t;
                return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
              });
            }(g.entries), w = [ ...g.notes ], b = await readPermissionLayers(() => e.agent.list(), null !== (a = d.agent) && void 0 !== a ? a : String(n.agent), () => e.session.get({
              sessionID: n.sessionID
            })), x = void 0 !== b.agent ? b : {
              ...b,
              config: S
            };
            void 0 !== b.agent && w.push("configured permissions are already merged into the agent rules"), 
            w.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
            w.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
            const $ = h.map(e => {
              const t = y[e];
              return {
                key: e,
                value: void 0 === t ? "undefined" : JSON.stringify(t)
              };
            }), E = null !== (s = d.resources) && void 0 !== s ? s : [ "*" ], k = d.action ? effectivePermission(x, d.action, E) : void 0, R = null !== (c = null == k ? void 0 : k.effect) && void 0 !== c ? c : "none", j = (null !== (l = null == k ? void 0 : k.verdicts) && void 0 !== l ? l : []).map(e => {
              var t;
              return {
                resource: e.resource,
                effect: e.effect,
                rule: e.rule ? JSON.stringify(e.rule) : "",
                layer: null !== (t = e.layer) && void 0 !== t ? t : "default"
              };
            }), A = [];
            A.push(`Effective configuration from ${g.entries.length} document(s).`), 0 === g.sources.length && A.push("  (no opencode.json(c) found in the project or global config directory)");
            for (const e of g.sources) A.push(`  - ${e}`);
            A.push(""), A.push("top-level keys (last defined document wins):");
            for (const e of $) A.push(`  ${e.key} = ${e.value}`);
            if (A.push(""), A.push(`configured permission rules (load order, ${S.length}):`), 
            0 === S.length && A.push("  (none)"), S.forEach((e, t) => A.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
            A.push(""), A.push(`policy items in evaluation order (earliest loaded first, ${v.length}):`), 
            A.push(0 === v.length ? "  (none)" : `  ${JSON.stringify(v)}`), k) {
              A.push(""), A.push(`permission for action "${d.action}":`), A.push(`  resources: ${JSON.stringify(E)}`), 
              A.push(`  effect: ${R}`);
              for (const e of k.verdicts) A.push(`  ${formatPermissionVerdict(e)}`);
            }
            A.push(""), A.push("notes:");
            for (const e of w) A.push(`  - ${e}`);
            return {
              output: {
                sources: [ ...g.sources ],
                documents: g.entries.length,
                topLevel: $,
                configuredRules: S.map(e => ({
                  action: e.action,
                  resource: e.resource,
                  effect: e.effect
                })),
                policyCount: v.length,
                permissionEffect: R,
                permission: j,
                notes: w
              },
              content: A.join("\n"),
              metadata: {
                documents: g.entries.length,
                keys: h.length
              }
            };
          }
        }))(e));
      });
      return async () => {
        await y.dispose(), await g.dispose();
      };
    }
  });
}

var G = /*#__PURE__*/ registerPlugin();

exports.PLUGIN_ID = p, exports.default = G, exports.registerPlugin = registerPlugin;
//# sourceMappingURL=index.cjs.production.min.cjs.map
