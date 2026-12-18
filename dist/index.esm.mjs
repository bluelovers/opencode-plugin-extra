import { Plugin as e } from "@opencode/plugin";

import t from "fast-glob";

import { stat as n, readFile as o, readdir as r } from "node:fs/promises";

import i from "upath2";

import s, { sep as a } from "node:path";

import { Schema as c } from "effect";

import l from "glob-parent";

import u from "picomatch";

import { Tool as d } from "@opencode/schema/tool";

import { parseJSONC as p } from "jsonc-handler";

import f from "node:os";

const h = "external_directory";

let m = /*#__PURE__*/ function(e) {
  return e.Glob = "glob", e.Read = "read", e.Grep = "grep", e;
}({});

const g = "opc-arise";

let y = /*#__PURE__*/ function(e) {
  return e.MyGlob = "myglob", e.MyRead = "myread", e.MyGrep = "mygrep", e;
}({});

const v = {
  [y.MyGlob]: m.Glob,
  [y.MyRead]: m.Read,
  [y.MyGrep]: m.Grep
}, w = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), b = {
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
  let i = 0, s = 0, a = -1, c = 0;
  for (;s < r.length; ) if (i < o.length && o.charAt(i) === r.charAt(s)) i += 1, s += 1; else if (i < o.length && "*" === o.charAt(i)) a = i, 
  c = s, i += 1; else {
    if (-1 === a) return !1;
    i = a + 1, c += 1, s = c;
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
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : w.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
  }(t, o), i = n.map(n => function evaluateResource(e, t, n, o) {
    var r, i, s;
    const a = [ ...(null !== (r = e.agent) && void 0 !== r ? r : []).map(e => [ e, "agent" ]), ...(null !== (i = e.config) && void 0 !== i ? i : []).map(e => [ e, "config" ]), ...(null !== (s = e.session) && void 0 !== s ? s : []).map(e => [ e, "session" ]) ];
    let c, l;
    for (let e = a.length - 1; e >= 0; e -= 1) {
      const r = a[e];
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
  let s = "allow";
  for (const e of i) b[e.effect] > b[s] && (s = e.effect);
  return {
    effect: s,
    verdicts: i
  };
}

function formatPermissionVerdict(e) {
  var t;
  return `${e.resource} -> ${e.effect} (${null !== (t = e.layer) && void 0 !== t ? t : "default"})` + (e.rule ? ` ${JSON.stringify(e.rule)}` : "");
}

let S = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), x = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => s.relative(e, t).split(s.sep).join("/"), $ = {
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
  const t = [ $.rejection.headline[e.trigger], `${$.rejection.action}: ${e.action}`, `${$.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === S.DENY && (e.rules.length > 0 && t.push(`${$.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${$.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${$.rejection.feedback}: ${e.feedback}`), 
  e.trigger === S.UNKNOWN && t.push(`${$.rejection.effective}: ${e.effective}`), t.join("\n");
}, E = /*#__PURE__*/ c.Struct({
  pattern: /*#__PURE__*/ c.Union([ /*#__PURE__*/ c.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ c.Array(c.String).annotate({
    description: 'Glob patterns to match files against; a path matching any pattern is matched, so several patterns can be combined in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] finds test files by name and by location).'
  }) ]),
  exclude: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Union([ /*#__PURE__*/ c.String.annotate({
    description: 'Glob pattern to exclude from the results (e.g. "**/*.d.ts" skips declaration files at any depth; "dist" skips the top-level directory and its contents; "**/dist/**" skips directories named dist anywhere).'
  }), /*#__PURE__*/ c.Array(c.String).annotate({
    description: 'Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. ["**/*.d.ts", "dist"]).'
  }) ])),
  path: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  showDirectories: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Include directories in the results (default: false)."
  })),
  noShowFiles: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Exclude files from the results (default: false)."
  })),
  limit: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Number.annotate({
    description: "Maximum number of matching files to return (default: 100)"
  })),
  deep: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Literals([ x.REPORT, x.LIST ]).annotate({
    description: `Result text format: "${x.REPORT}" (search directory, separator, relative paths, total; default) or "${x.LIST}" (absolute paths, one per line).`
  }))
}), k = /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
  path: c.String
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
}, createGlobMatcher = e => u(e, {
  dot: !0,
  nonegate: !0
});

let R = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}({});

const j = "**/.git/**", A = "**/.*", D = {
  [R.VCS]: "the .git directory is always excluded",
  [R.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [R.EXCLUDE]: "the directory matches an exclude pattern"
}, ignoreReasonOf = (e, t, n, o, r) => {
  const i = toPosixRelative(e, n).split("/");
  if (i.some(e => ".git" === e)) return R.VCS;
  if (!o && i.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return R.HIDDEN;
  if (r.length > 0) {
    const e = toPosixRelative(t, n);
    if (r.some(t => {
      const n = createGlobMatcher(t);
      return n(e) || n(`${e}/**`);
    })) return R.EXCLUDE;
  }
}, patternIgnoreVerdict = (e, t, n, o, r, s) => {
  const labelOf = e => i.isAbsolute(e) || "." === n ? e : `${n}/${e}`, a = l(o);
  if ("." !== a && "/" !== a) {
    const n = ignoreReasonOf(e, t, i.resolve(t, a), r, s);
    if (n) return {
      pattern: o,
      reason: n,
      label: labelOf(a)
    };
  }
  const c = ignoreReasonOf(e, t, i.resolve(t, o), r, s);
  if (c) return {
    pattern: o,
    reason: c,
    label: labelOf(o)
  };
}, resolveFormat = e => e === x.LIST ? x.LIST : x.REPORT, N = /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
  path: c.String
})), isOutsideLocation = (e, t) => {
  const n = i.relative(t, e);
  return "" !== n && (n.startsWith("..") || i.isAbsolute(n));
}, ruleMatches = (e, t, n) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const o = createGlobMatcher(e.resource);
  return n.some(e => o(e));
}, createPermissionAuthorizer = (e, t) => async n => {
  const {context: o, action: r, resources: i, save: s, metadata: a} = n, c = String(o.id);
  t.delete(c);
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
      ...s ? {
        save: [ ...s ]
      } : {},
      metadata: a
    });
  } catch (n) {
    if ("Tool.Error" !== asRecordEnsure(n)._tag) throw n;
    throw await (async (t, n, o, r, i) => {
      var s, a, c;
      const l = (e => {
        var t;
        const n = asRecordEnsure(e.error), o = asRecordEnsure(e).rules;
        return {
          rules: normalizePermissionRules(null !== (t = n.rules) && void 0 !== t ? t : o),
          reason: "string" == typeof n.reason ? n.reason : void 0,
          message: e.message,
          feedback: "string" == typeof n.feedback ? n.feedback : void 0
        };
      })(t), u = (null == n ? void 0 : n.effect) === S.ASK ? S.ASK : (null == n ? void 0 : n.effect) === S.DENY ? S.DENY : l.feedback ? S.ASK : l.rules.length > 0 ? S.DENY : S.UNKNOWN, p = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
        sessionID: i.sessionID
      })), f = [ ...null !== (s = p.agent) && void 0 !== s ? s : [], ...null !== (a = p.session) && void 0 !== a ? a : [] ], h = effectivePermission(p, o, r), m = h.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
      let g = l.rules.filter(e => ruleMatches(e, o, r));
      return 0 === g.length && (g = f.filter(e => ruleMatches(e, o, r))), 0 === g.length && (g = m), 
      0 === g.length && (g = l.rules), new d.Error({
        message: formatRejectionMessage({
          trigger: u,
          action: o,
          resources: r,
          rules: g,
          reason: null !== (c = l.reason) && void 0 !== c ? c : l.message,
          feedback: l.feedback,
          effective: h.effect
        }),
        error: t.error,
        metadata: {
          action: o,
          resources: [ ...r ],
          trigger: u,
          rules: [ ...g ],
          effective: h.effect,
          verdicts: [ ...h.verdicts ]
        }
      });
    })(n, t.get(c), r, i, o);
  }
};

function _disableCodemode(e) {
  return e.options.codemode = !1, e;
}

const I = /*#__PURE__*/ c.Struct({
  pattern: /*#__PURE__*/ c.String.annotate({
    description: "Regular expression or literal text matching"
  }),
  path: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Union([ /*#__PURE__*/ c.String.annotate({
    description: "File or directory path to search. Defaults to the current working directory."
  }), /*#__PURE__*/ c.Array(c.String).annotate({
    description: "File or directory paths to search; each path is searched independently."
  }) ])),
  include: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.String.annotate({
    description: 'Glob pattern to filter files (e.g. "*.ts" or "*.{ts,tsx}").'
  })),
  exclude: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Union([ /*#__PURE__*/ c.String.annotate({
    description: 'Glob pattern to exclude from the results (e.g. "*.d.ts" skips declaration files at any depth; "dist" skips the top-level directory and its contents; "**/dist/**" skips directories named dist anywhere).'
  }), /*#__PURE__*/ c.Array(c.String).annotate({
    description: 'Glob patterns to exclude from the results; a path matching any pattern is excluded (e.g. ["*.d.ts", "dist"]).'
  }) ])),
  literal: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Treat pattern as exact text instead of a regular expression (default: false)."
  })),
  caseSensitive: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Boolean.annotate({
    description: "Case-sensitive matching (default: true)."
  })),
  limit: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Number.annotate({
    description: "Maximum number of matching lines to return (default: 100)"
  }))
}), P = /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
  path: c.String,
  line: c.Number,
  text: c.String
}));

async function* discoverGrepFiles(e, n) {
  const o = {
    cwd: e,
    absolute: !0,
    dot: !1,
    suppressErrors: !0,
    ignore: [ j, A, ...n ],
    unique: !0,
    onlyFiles: !0
  }, r = t.globStream("**/*", o);
  for await (const e of r) yield e;
}

const formatGrepContent = (e, t, n) => {
  const o = [];
  if (0 === e.length) o.push($.search.noMatches); else {
    let t;
    o.push($.search.found(e.length));
    for (const n of e) n.path !== t && (t = n.path, o.push(n.path.split("/").join(a), $.search.separator)), 
    o.push(`Line ${n.line}: ${n.text}`);
  }
  return t && o.push("", $.search.truncated(e.length)), n.length > 0 && o.push(`[Ignored paths (invalid): ${n.map(e => `${e.pattern} (${D[e.reason]})`).join(", ")}]`), 
  o.join("\n");
}, M = /*#__PURE__*/ c.Struct({
  path: /*#__PURE__*/ c.String.annotate({
    description: "File or directory path to read."
  }),
  offset: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Number.annotate({
    description: "Line number to start reading from (default: 1)."
  })),
  limit: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Number.annotate({
    description: "Maximum number of lines to read (defaults to and capped at 2000)."
  }))
}), L = /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
  line: c.Number,
  content: c.String
})), formatFileContent = (e, t, n, o) => {
  const r = [ `Read file ${e}, lines ${t}-${n.length > 0 ? t + n.length - 1 : t - 1}` ];
  return void 0 !== o.pastEndLines && r.push(`(offset is past the end; the file has ${o.pastEndLines} lines)`), 
  r.push(...n.map((e, n) => `${t + n}: ${e}`)), void 0 !== o.next && r.push(`[Output truncated. Continue reading with offset: ${o.next}]`), 
  r.join("\n");
}, formatDirectoryContent = (e, t, n, o) => {
  const r = [ `Read directory ${e}, entries ${t}-${n.length > 0 ? t + n.length - 1 : t - 1}`, ...n ];
  return void 0 !== o && r.push(`[Output truncated. Continue reading with offset: ${o}]`), 
  r.join("\n");
}, F = [ "opencode.json", "opencode.jsonc" ], G = [ "permissions", "policies" ], T = /*#__PURE__*/ c.Struct({
  key: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Array(c.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.Array(c.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/ c.optional(/*#__PURE__*/ c.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
}), O = /*#__PURE__*/ c.Struct({
  sources: /*#__PURE__*/ c.Array(c.String),
  documents: c.Number,
  topLevel: /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
    key: c.String,
    value: c.String
  })),
  configuredRules: /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
    action: c.String,
    resource: c.String,
    effect: c.String
  })),
  policyCount: c.Number,
  permissionEffect: c.String,
  permission: /*#__PURE__*/ c.Array(/*#__PURE__*/ c.Struct({
    resource: c.String,
    effect: c.String,
    rule: c.String,
    layer: c.String
  })),
  notes: /*#__PURE__*/ c.Array(c.String)
}), readConfigSource = async e => {
  const t = await (async e => {
    let t;
    for (const o of F) {
      const r = s.join(e, o), i = await n(r).catch(() => {});
      null != i && i.isFile() && (t = r);
    }
    return t;
  })(e);
  if (!t) return;
  const r = await o(t, "utf8").catch(() => {});
  if (!r) return;
  const i = p(r);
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
   case y.MyGlob:
   case y.MyRead:
   case y.MyGrep:
    const n = v[r];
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

function registerPlugin(a) {
  return e.define({
    id: null != a ? a : g,
    async setup(e) {
      var a;
      if ((null !== (a = e.options) && void 0 !== a ? a : {}).disable) return async () => {};
      const {definition: c, observations: l} = (e => {
        const o = new Map, r = createPermissionAuthorizer(e, o);
        return {
          definition: {
            name: y.MyGlob,
            description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). Pass an array to combine several patterns in one call instead of running twice (e.g. ["**/*.{test,spec}.{ts,js,mts,mjs}", "**/{__tests__,test,tests}/**/*.{ts,js,mts,mjs}"] matches test files by name and by location). Narrow results with exclude (e.g. "**/*.d.ts", "dist"). ',
            options: {
              permission: m.Glob,
              codemode: {
                output: N
              }
            },
            input: E,
            output: k,
            execute: async (o, a) => {
              const c = (e => {
                var t, n, o, r;
                const {path: i, ...s} = e, a = "undefined" === i || "null" === i ? void 0 : i;
                return {
                  ...s,
                  path: null != a ? a : ".",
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
              })(o), l = c.path;
              (e => {
                if (0 === e.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
                if (e.length > 1 && e.some(e => i.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
              })(c.pattern);
              const u = i.resolve(e.location.directory, l), d = await n(u).catch(() => null);
              if (!d) throw new Error(`Search path does not exist: ${l}`);
              if (!d.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
              ((e, t, n, o, r, i) => {
                const s = ignoreReasonOf(e, t, n, r, i);
                if (s) throw new Error(`Search path is ignored: ${o} (${D[s]})`);
              })(e.location.directory, u, u, l, c.hidden, c.exclude);
              const {searchable: p, ignored: f} = ((e, t, n, o, r, i) => {
                const s = [], a = [];
                for (const c of o) {
                  const o = patternIgnoreVerdict(e, t, n, c, r, i);
                  o ? a.push(o) : s.push(c);
                }
                if (0 === s.length && a.length > 0) {
                  const e = a[0];
                  throw new Error(`Search path is ignored: ${e.label} (${D[e.reason]})`);
                }
                return {
                  searchable: s,
                  ignored: a
                };
              })(e.location.directory, u, l, c.pattern, c.hidden, c.exclude), g = [ ...p, l ], y = {
                root: l,
                path: c.path,
                hidden: c.hidden,
                follow: c.follow,
                limit: c.limit
              };
              isOutsideLocation(u, e.location.directory) && await r({
                context: a,
                action: h,
                resources: [ u.split(i.sep).join("/") ],
                metadata: y
              }), await r({
                context: a,
                action: m.Glob,
                resources: g,
                save: [ "*" ],
                metadata: y
              });
              const v = await (async (e, t) => {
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
                const {pattern: o, exclude: r, hidden: i, follow: s, deep: a} = n;
                try {
                  let c = {
                    cwd: e,
                    absolute: !0,
                    dot: i,
                    followSymbolicLinks: s,
                    suppressErrors: !0,
                    objectMode: !0,
                    ignore: [ j, ...i ? [] : [ A ], ...r ],
                    unique: !0,
                    markDirectories: !0
                  };
                  "number" == typeof a && (c.deep = a), n.noShowFiles && n.showDirectories ? c.onlyDirectories = !0 : n.noShowFiles || n.showDirectories || (c.onlyFiles = !0);
                  const l = t.globStream(o, c);
                  for await (const e of l) yield e;
                } catch (e) {
                  throw new Error(`Invalid glob in pattern ${o.join(", ")}: ${String(e)}`);
                }
              }(u, {
                ...c,
                pattern: p
              }), c.limit);
              return ((e, t, n, o, r) => {
                const i = (e => {
                  const t = e.paths.map(t => toPosixRelative(e.root, t)), n = e.format === x.LIST ? e.paths.map(e => e.split(s.sep).join("/")) : [ e.root.split(s.sep).join("/"), $.search.separator, ...t ];
                  return e.truncated ? n.push("", $.search.truncated(t.length)) : 0 === t.length ? n.push($.search.noFiles) : e.format !== x.LIST && n.push($.search.total(t.length)), 
                  n.join("\n");
                })({
                  root: t,
                  paths: n.found,
                  truncated: n.truncated,
                  format: o
                }), a = r.length > 0 ? `${i}\n[Ignored patterns (invalid): ${r.map(e => `${e.pattern} (${D[e.reason]})`).join(", ")}]` : i;
                return {
                  output: n.found.map(t => ({
                    path: toPosixRelative(e, t)
                  })),
                  content: a,
                  metadata: {
                    count: n.found.length,
                    truncated: n.truncated,
                    ignored: r
                  }
                };
              })(e.location.directory, u, v, c.format, f);
            }
          },
          observations: o
        };
      })(e), {definition: u, observations: d} = (e => {
        const t = new Map, a = createPermissionAuthorizer(e, t), c = {
          name: y.MyRead,
          description: "Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.",
          options: {
            permission: m.Read,
            codemode: {
              output: L
            }
          },
          input: M,
          output: L,
          execute: async (t, c) => {
            const l = t;
            if (0 === l.limit) throw new Error("limit must be greater than 0");
            const u = (e => {
              var t, n;
              return {
                path: e.path,
                offset: null !== (t = resolveIntegerOption(e.offset, e => e >= 1 || e < 0)) && void 0 !== t ? t : 1,
                limit: null !== (n = resolveIntegerOption(e.limit, e => e >= 1)) && void 0 !== n ? n : 2e3
              };
            })(l), d = u.path, p = {
              path: d,
              offset: u.offset,
              limit: u.limit
            }, f = i.resolve(e.location.directory, d), g = await n(f).catch(() => null);
            if (!g) throw new Error(`File does not exist: ${d}`);
            if (isOutsideLocation(f, e.location.directory) && await a({
              context: c,
              action: h,
              resources: [ f.split(i.sep).join("/") ],
              metadata: p
            }), await a({
              context: c,
              action: m.Read,
              resources: [ d ],
              metadata: p
            }), g.isDirectory()) {
              const e = (y = await r(f, {
                withFileTypes: !0
              }), [ ...y ].sort((e, t) => e.isDirectory() === t.isDirectory() ? e.name.localeCompare(t.name) : e.isDirectory() ? -1 : 1).map(e => e.isDirectory() ? `${e.name}${s.sep}` : e.name)), {start: t, selected: n, next: o} = ((e, t, n) => {
                const o = Math.max(1, t), r = ((e, t, n) => e.slice(t - 1, t - 1 + n))(e, o, n);
                return {
                  start: o,
                  selected: r,
                  next: o - 1 + n < e.length ? o + r.length : void 0
                };
              })(e, u.offset, u.limit);
              return {
                output: n.map((e, n) => ({
                  line: t + n,
                  content: e
                })),
                content: formatDirectoryContent(d, t, n, o),
                metadata: {
                  count: n.length,
                  offset: t,
                  next: o,
                  truncated: void 0 !== o,
                  oversized: !1
                }
              };
            }
            var y;
            const {start: v, pastEndLines: w, selected: b, next: S, oversized: x} = ((e, t, n, o) => {
              const r = e.length, i = t > r, s = t < 0 || i ? Math.max(1, r + 1 - Math.min(n, 100)) : t, a = [];
              let c, l = 0, u = !1;
              for (let t = s - 1; t < r; t++) {
                const r = e[t];
                if (a.length >= n) {
                  c = t + 1;
                  break;
                }
                const i = Buffer.byteLength(r, "utf8"), s = i + 1;
                if (a.length > 0 && l + s > 51200) {
                  c = t + 1;
                  break;
                }
                if (r.includes("\0")) throw new Error(`File is binary: ${o}`);
                if (0 === a.length && i > 51200) {
                  a.push(r.slice(0, 2e3)), u = !0, c = t + 2;
                  break;
                }
                a.push(r), l += s;
              }
              return {
                start: s,
                pastEndLines: i ? r : void 0,
                selected: a,
                next: c,
                oversized: u
              };
            })((e => {
              const t = e.replace(/^\uFEFF/, "").split(/\r?\n/);
              return t.length > 0 && "" === t[t.length - 1] && t.pop(), t;
            })(await o(f, "utf8")), u.offset, u.limit, d);
            return {
              output: b.map((e, t) => ({
                line: v + t,
                content: e
              })),
              content: formatFileContent(d, v, b, {
                pastEndLines: w,
                next: S
              }),
              metadata: {
                count: b.length,
                offset: v,
                next: S,
                truncated: void 0 !== S || x,
                oversized: x
              }
            };
          }
        };
        return {
          definition: c,
          observations: t
        };
      })(e), {definition: p, observations: g} = (e => {
        const t = new Map, r = createPermissionAuthorizer(e, t);
        return {
          definition: {
            name: y.MyGrep,
            description: "Search file contents using regular expression or literal text matching. Use it to locate specific code, symbols, or text patterns, and narrow searches with path, include or exclude.",
            options: {
              permission: m.Grep,
              codemode: {
                output: P
              }
            },
            input: I,
            output: P,
            execute: async (t, s) => {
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
              const c = [], l = [], u = [];
              for (const t of a.path) {
                const o = i.resolve(e.location.directory, t), r = await n(o).catch(() => null);
                if (!r) throw new Error(`Search path does not exist: ${t}`);
                const s = ignoreReasonOf(e.location.directory, o, o, !1, a.exclude);
                s ? u.push({
                  pattern: t,
                  reason: s,
                  label: t
                }) : (c.push({
                  root: o,
                  isFile: !r.isDirectory()
                }), l.push(t));
              }
              if (0 === c.length && u.length > 0) {
                const e = u[0];
                throw new Error(`Search path is ignored: ${e.label} (${D[e.reason]})`);
              }
              const d = {
                path: a.path,
                limit: a.limit
              };
              for (const t of c) isOutsideLocation(t.root, e.location.directory) && await r({
                context: s,
                action: h,
                resources: [ t.root.split(i.sep).join("/") ],
                metadata: d
              });
              await r({
                context: s,
                action: m.Grep,
                resources: l,
                save: [ "*" ],
                metadata: d
              });
              const p = await (async (e, t) => {
                const n = ((e, t, n) => {
                  try {
                    return new RegExp(t ? e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : e, n ? "" : "i");
                  } catch (t) {
                    throw new Error(`Invalid regular expression in pattern ${e}: ${String(t)}`);
                  }
                })(t.pattern, t.literal, t.caseSensitive), r = t.include ? createGlobMatcher(t.include) : void 0, s = t.exclude.map(e => createGlobMatcher(e)), a = [];
                let c = !1;
                const searchFile = async (e, l) => {
                  if (c || !((e, t) => {
                    const n = ((e, t) => e.isFile ? i.basename(t) : toPosixRelative(e.root, t))(e, t), o = i.basename(t);
                    return !(r && !r(n) && !r(o) || s.some(e => e(n) || e(o)));
                  })(e, l)) return;
                  const u = await o(l, "utf8").catch(() => null);
                  if (null === u || u.includes("\0")) return;
                  const d = u.split(/\r?\n/);
                  for (let e = 0; e < d.length; e++) if (n.test(d[e])) {
                    if (a.length >= t.limit) return void (c = !0);
                    a.push({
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
                  matches: a,
                  truncated: c
                };
              })(c, a);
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
              }))(e.location.directory, p, u);
            }
          },
          observations: t
        };
      })(e), v = await e.permission.hook("evaluate", e => {
        if (!e.source || "tool" !== e.source.type) return;
        const t = String(e.source.id);
        e.action !== m.Glob && e.action !== h || l.set(t, {
          effect: e.effect
        }), e.action !== m.Read && e.action !== h || d.set(t, {
          effect: e.effect
        }), e.action !== m.Grep && e.action !== h || g.set(t, {
          effect: e.effect
        });
      }), w = await e.tool.transform(t => {
        t.namespace({
          name: "arise",
          description: "Arise namespace"
        }), registerToolAuto(t, c, e), registerToolAuto(t, u, e), registerToolAuto(t, p, e), 
        t.add((e => ({
          name: "effective_value",
          description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
          options: {
            codemode: {
              output: O
            }
          },
          input: T,
          output: O,
          execute: async (t, n) => {
            var o, r, i, a, c, l;
            const u = t, d = null !== (o = u.keys) && void 0 !== o ? o : u.key ? [ u.key ] : G, p = null !== (r = process.env.OPENCODE_CONFIG_DIR) && void 0 !== r ? r : s.join(f.homedir(), ".config", "opencode"), h = e.location.directory, m = p === h ? [ h ] : [ p, h ], g = await (async e => {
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
            }(g.entries, d), v = function configPermissionRules(e) {
              const t = [];
              for (const n of e) "document" === n.type && t.push(...normalizePermissionRules(n.info.permissions));
              return t;
            }(g.entries), w = function effectivePolicies(e) {
              return e.flatMap(e => {
                var t;
                return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
              });
            }(g.entries), b = [ ...g.notes ], S = await readPermissionLayers(() => e.agent.list(), null !== (i = u.agent) && void 0 !== i ? i : String(n.agent), () => e.session.get({
              sessionID: n.sessionID
            })), x = void 0 !== S.agent ? S : {
              ...S,
              config: v
            };
            void 0 !== S.agent && b.push("configured permissions are already merged into the agent rules"), 
            b.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
            b.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
            const $ = d.map(e => {
              const t = y[e];
              return {
                key: e,
                value: void 0 === t ? "undefined" : JSON.stringify(t)
              };
            }), E = null !== (a = u.resources) && void 0 !== a ? a : [ "*" ], k = u.action ? effectivePermission(x, u.action, E) : void 0, R = null !== (c = null == k ? void 0 : k.effect) && void 0 !== c ? c : "none", j = (null !== (l = null == k ? void 0 : k.verdicts) && void 0 !== l ? l : []).map(e => {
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
            if (A.push(""), A.push(`configured permission rules (load order, ${v.length}):`), 
            0 === v.length && A.push("  (none)"), v.forEach((e, t) => A.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
            A.push(""), A.push(`policy items in evaluation order (earliest loaded first, ${w.length}):`), 
            A.push(0 === w.length ? "  (none)" : `  ${JSON.stringify(w)}`), k) {
              A.push(""), A.push(`permission for action "${u.action}":`), A.push(`  resources: ${JSON.stringify(E)}`), 
              A.push(`  effect: ${R}`);
              for (const e of k.verdicts) A.push(`  ${formatPermissionVerdict(e)}`);
            }
            A.push(""), A.push("notes:");
            for (const e of b) A.push(`  - ${e}`);
            return {
              output: {
                sources: [ ...g.sources ],
                documents: g.entries.length,
                topLevel: $,
                configuredRules: v.map(e => ({
                  action: e.action,
                  resource: e.resource,
                  effect: e.effect
                })),
                policyCount: w.length,
                permissionEffect: R,
                permission: j,
                notes: b
              },
              content: A.join("\n"),
              metadata: {
                documents: g.entries.length,
                keys: d.length
              }
            };
          }
        }))(e));
      });
      return async () => {
        await w.dispose(), await v.dispose();
      };
    }
  });
}

var C = /*#__PURE__*/ registerPlugin();

export { g as PLUGIN_ID, C as default, registerPlugin };
//# sourceMappingURL=index.esm.mjs.map
