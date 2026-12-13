"use strict";

Object.defineProperty(exports, "__esModule", {
  value: !0
});

var e = require("@opencode/plugin"), t = require("fast-glob"), n = require("node:fs/promises"), o = require("upath2"), r = require("node:path"), i = require("effect"), s = require("glob-parent"), a = require("picomatch"), c = require("@opencode/schema/tool"), l = require("jsonc-handler"), u = require("node:os");

const d = "external_directory";

let f = /*#__PURE__*/ function(e) {
  return e.Glob = "glob", e.Read = "read", e;
}({}), h = /*#__PURE__*/ function(e) {
  return e.MyGlob = "myglob", e.MyRead = "myread", e;
}({});

const p = {
  [h.MyGlob]: f.Glob,
  [h.MyRead]: f.Read
}, m = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), g = {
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
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : m.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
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
  for (const e of i) g[e.effect] > g[s] && (s = e.effect);
  return {
    effect: s,
    verdicts: i
  };
}

function formatPermissionVerdict(e) {
  var t;
  return `${e.resource} -> ${e.effect} (${null !== (t = e.layer) && void 0 !== t ? t : "default"})` + (e.rule ? ` ${JSON.stringify(e.rule)}` : "");
}

let y = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), S = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => r.relative(e, t).split(r.sep).join("/"), v = {
  rejection: {
    headline: {
      [y.ASK]: "permission ask rejected.",
      [y.DENY]: "denied by rule.",
      [y.UNKNOWN]: "permission not allowed."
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
    total: e => `(total: ${e} files)`,
    truncated: e => `(Results are truncated: showing first ${e} results. Consider using a more specific path or pattern.)`
  }
}, formatRejectionMessage = e => {
  const t = [ v.rejection.headline[e.trigger], `${v.rejection.action}: ${e.action}`, `${v.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === y.DENY && (e.rules.length > 0 && t.push(`${v.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${v.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${v.rejection.feedback}: ${e.feedback}`), 
  e.trigger === y.UNKNOWN && t.push(`${v.rejection.effective}: ${e.effective}`), t.join("\n");
}, w = /*#__PURE__*/ i.Schema.Struct({
  pattern: /*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched."
  }) ]),
  exclude: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Union([ /*#__PURE__*/ i.Schema.String.annotate({
    description: "Glob pattern to exclude from the results"
  }), /*#__PURE__*/ i.Schema.Array(i.Schema.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded."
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
  format: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Literals([ S.REPORT, S.LIST ]).annotate({
    description: `Result text format: "${S.REPORT}" (search directory, separator, relative paths, total; default) or "${S.LIST}" (absolute paths, one per line).`
  }))
}), b = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String
})), resolveIntegerOption = (e, t) => "number" == typeof e && Number.isFinite(e) && t(e) ? Math.floor(e) : void 0, filterStringItems = e => e.filter(e => "string" == typeof e), resolveDeep = e => resolveIntegerOption(e, e => e >= 0), createGlobMatcher = e => a(e, {
  dot: !0,
  nonegate: !0
});

let $ = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}({});

const E = {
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
}, patternIgnoreVerdict = (e, t, n, r, i, a) => {
  const labelOf = e => o.isAbsolute(e) || "." === n ? e : `${n}/${e}`, c = s(r);
  if ("." !== c && "/" !== c) {
    const n = ignoreReasonOf(e, t, o.resolve(t, c), i, a);
    if (n) return {
      pattern: r,
      reason: n,
      label: labelOf(c)
    };
  }
  const l = ignoreReasonOf(e, t, o.resolve(t, r), i, a);
  if (l) return {
    pattern: r,
    reason: l,
    label: labelOf(r)
  };
}, normalizePatterns = e => {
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
}, resolveFormat = e => e === S.LIST ? S.LIST : S.REPORT, x = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String
})), isOutsideLocation = (e, t) => {
  const n = o.relative(t, e);
  return "" !== n && (n.startsWith("..") || o.isAbsolute(n));
}, ruleMatches = (e, t, n) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const o = createGlobMatcher(e.resource);
  return n.some(e => o(e));
}, createPermissionAuthorizer = (e, t) => async n => {
  const {context: o, action: r, resources: i, save: s, metadata: a} = n, l = String(o.id);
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
      ...s ? {
        save: [ ...s ]
      } : {},
      metadata: a
    });
  } catch (n) {
    if ("Tool.Error" !== asRecordEnsure(n)._tag) throw n;
    throw await (async (t, n, o, r, i) => {
      var s, a, l;
      const u = (e => {
        var t;
        const n = asRecordEnsure(e.error), o = asRecordEnsure(e).rules;
        return {
          rules: normalizePermissionRules(null !== (t = n.rules) && void 0 !== t ? t : o),
          reason: "string" == typeof n.reason ? n.reason : void 0,
          message: e.message,
          feedback: "string" == typeof n.feedback ? n.feedback : void 0
        };
      })(t), d = (null == n ? void 0 : n.effect) === y.ASK ? y.ASK : (null == n ? void 0 : n.effect) === y.DENY ? y.DENY : u.feedback ? y.ASK : u.rules.length > 0 ? y.DENY : y.UNKNOWN, f = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
        sessionID: i.sessionID
      })), h = [ ...null !== (s = f.agent) && void 0 !== s ? s : [], ...null !== (a = f.session) && void 0 !== a ? a : [] ], p = effectivePermission(f, o, r), m = p.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
      let g = u.rules.filter(e => ruleMatches(e, o, r));
      return 0 === g.length && (g = h.filter(e => ruleMatches(e, o, r))), 0 === g.length && (g = m), 
      0 === g.length && (g = u.rules), new c.Tool.Error({
        message: formatRejectionMessage({
          trigger: d,
          action: o,
          resources: r,
          rules: g,
          reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
          feedback: u.feedback,
          effective: p.effect
        }),
        error: t.error,
        metadata: {
          action: o,
          resources: [ ...r ],
          trigger: d,
          rules: [ ...g ],
          effective: p.effect,
          verdicts: [ ...p.verdicts ]
        }
      });
    })(n, t.get(l), r, i, o);
  }
};

function _disableCodemode(e) {
  return e.options.codemode = !1, e;
}

const R = /*#__PURE__*/ i.Schema.Struct({
  path: /*#__PURE__*/ i.Schema.String.annotate({
    description: "File or directory path to read."
  }),
  offset: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Line number to start reading from (default: 1)."
  })),
  limit: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Number.annotate({
    description: "Maximum number of lines to read (defaults to and capped at 2000)."
  }))
}), k = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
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
}, D = [ "opencode.json", "opencode.jsonc" ], N = [ "permissions", "policies" ], A = /*#__PURE__*/ i.Schema.Struct({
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
}), j = /*#__PURE__*/ i.Schema.Struct({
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
    for (const o of D) {
      const i = r.join(e, o), s = await n.stat(i).catch(() => {});
      null != s && s.isFile() && (t = i);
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

var I = /*#__PURE__*/ e.Plugin.define({
  id: "opc-arise",
  async setup(e) {
    var i;
    const s = null !== (i = e.options) && void 0 !== i ? i : {};
    if (s.disable) return async () => {};
    const {definition: a, observations: c} = (e => {
      const i = new Map, s = createPermissionAuthorizer(e, i);
      return {
        definition: {
          name: h.MyGlob,
          description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
          options: {
            permission: f.Glob,
            codemode: {
              output: x
            }
          },
          input: w,
          output: b,
          execute: async (i, a) => {
            const c = (e => {
              var t, n, o, r;
              const {path: i, ...s} = e, a = "undefined" === i || "null" === i ? void 0 : i;
              return {
                ...s,
                path: null != a ? a : ".",
                pattern: normalizePatterns(e.pattern),
                exclude: normalizePatterns(e.exclude),
                hidden: null !== (t = e.hidden) && void 0 !== t && t,
                follow: null !== (n = e.follow) && void 0 !== n && n,
                showDirectories: null !== (o = e.showDirectories) && void 0 !== o && o,
                noShowFiles: null !== (r = e.noShowFiles) && void 0 !== r && r,
                limit: (c = e.limit, null !== (l = resolveIntegerOption(c, e => e > 0)) && void 0 !== l ? l : 100),
                deep: resolveDeep(e.deep),
                format: resolveFormat(e.format)
              };
              var c, l;
            })(i), l = c.path;
            (e => {
              if (0 === e.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
              if (e.length > 1 && e.some(e => o.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
            })(c.pattern);
            const u = o.resolve(e.location.directory, l), h = await n.stat(u).catch(() => null);
            if (!h) throw new Error(`Search path does not exist: ${l}`);
            if (!h.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
            ((e, t, n, o, r, i) => {
              const s = ignoreReasonOf(e, t, n, r, i);
              if (s) throw new Error(`Search path is ignored: ${o} (${E[s]})`);
            })(e.location.directory, u, u, l, c.hidden, c.exclude);
            const {searchable: p, ignored: m} = ((e, t, n, o, r, i) => {
              const s = [], a = [];
              for (const c of o) {
                const o = patternIgnoreVerdict(e, t, n, c, r, i);
                o ? a.push(o) : s.push(c);
              }
              if (0 === s.length && a.length > 0) {
                const e = a[0];
                throw new Error(`Search path is ignored: ${e.label} (${E[e.reason]})`);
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
            isOutsideLocation(u, e.location.directory) && await s({
              context: a,
              action: d,
              resources: [ u.split(o.sep).join("/") ],
              metadata: y
            }), await s({
              context: a,
              action: f.Glob,
              resources: g,
              save: [ "*" ],
              metadata: y
            });
            const w = await (async (e, t) => {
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
                  ignore: [ "**/.git/**", ...i ? [] : [ "**/.*" ], ...r ],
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
            return ((e, t, n, o, i) => {
              const s = (e => {
                const t = e.paths.map(t => toPosixRelative(e.root, t)), n = e.format === S.LIST ? e.paths.map(e => e.split(r.sep).join("/")) : [ e.root.split(r.sep).join("/"), v.search.separator, ...t ];
                return e.truncated ? n.push("", v.search.truncated(t.length)) : 0 === t.length ? n.push(v.search.noFiles) : e.format !== S.LIST && n.push(v.search.total(t.length)), 
                n.join("\n");
              })({
                root: t,
                paths: n.found,
                truncated: n.truncated,
                format: o
              }), a = i.length > 0 ? `${s}\n[Ignored patterns (invalid): ${i.map(e => `${e.pattern} (${E[e.reason]})`).join(", ")}]` : s;
              return {
                output: n.found.map(t => ({
                  path: toPosixRelative(e, t)
                })),
                content: a,
                metadata: {
                  count: n.found.length,
                  truncated: n.truncated,
                  ignored: i
                }
              };
            })(e.location.directory, u, w, c.format, m);
          }
        },
        observations: i
      };
    })(e), {definition: l, observations: m} = (e => {
      const t = new Map, i = createPermissionAuthorizer(e, t), s = {
        name: h.MyRead,
        description: "Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.",
        options: {
          permission: f.Read,
          codemode: {
            output: k
          }
        },
        input: R,
        output: k,
        execute: async (t, s) => {
          const a = t;
          if (0 === a.limit) throw new Error("limit must be greater than 0");
          const c = (e => {
            var t, n;
            return {
              path: e.path,
              offset: null !== (t = resolveIntegerOption(e.offset, e => e >= 1 || e < 0)) && void 0 !== t ? t : 1,
              limit: null !== (n = resolveIntegerOption(e.limit, e => e >= 1)) && void 0 !== n ? n : 2e3
            };
          })(a), l = c.path, u = {
            path: l,
            offset: c.offset,
            limit: c.limit
          }, h = o.resolve(e.location.directory, l), p = await n.stat(h).catch(() => null);
          if (!p) throw new Error(`File does not exist: ${l}`);
          if (isOutsideLocation(h, e.location.directory) && await i({
            context: s,
            action: d,
            resources: [ h.split(o.sep).join("/") ],
            metadata: u
          }), await i({
            context: s,
            action: f.Read,
            resources: [ l ],
            metadata: u
          }), p.isDirectory()) {
            const e = (m = await n.readdir(h, {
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
          })(await n.readFile(h, "utf8")), c.offset, c.limit, l);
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
        definition: s,
        observations: t
      };
    })(e), g = await e.permission.hook("evaluate", e => {
      if (!e.source || "tool" !== e.source.type) return;
      const t = String(e.source.id);
      e.action !== f.Glob && e.action !== d || c.set(t, {
        effect: e.effect
      }), e.action !== f.Read && e.action !== d || m.set(t, {
        effect: e.effect
      });
    }), y = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(_disableCodemode(a)), t.add(_disableCodemode(l)), function shouldReplaceBuiltInTool(e, t) {
        return !0 === e || "object" == typeof e && !0 === e[t];
      }(s.replaceBuiltInTool, f.Glob) && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(a, e => (e.name = p[h.MyGlob], _disableCodemode(e)))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: {
            output: j
          }
        },
        input: A,
        output: j,
        execute: async (t, n) => {
          var o, i, s, a, c, l;
          const d = t, f = null !== (o = d.keys) && void 0 !== o ? o : d.key ? [ d.key ] : N, h = null !== (i = process.env.OPENCODE_CONFIG_DIR) && void 0 !== i ? i : r.join(u.homedir(), ".config", "opencode"), p = e.location.directory, m = h === p ? [ p ] : [ h, p ], g = await (async e => {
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
          }(g.entries, f), S = function configPermissionRules(e) {
            const t = [];
            for (const n of e) "document" === n.type && t.push(...normalizePermissionRules(n.info.permissions));
            return t;
          }(g.entries), v = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(g.entries), w = [ ...g.notes ], b = await readPermissionLayers(() => e.agent.list(), null !== (s = d.agent) && void 0 !== s ? s : String(n.agent), () => e.session.get({
            sessionID: n.sessionID
          })), $ = void 0 !== b.agent ? b : {
            ...b,
            config: S
          };
          void 0 !== b.agent && w.push("configured permissions are already merged into the agent rules"), 
          w.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
          w.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
          const E = f.map(e => {
            const t = y[e];
            return {
              key: e,
              value: void 0 === t ? "undefined" : JSON.stringify(t)
            };
          }), x = null !== (a = d.resources) && void 0 !== a ? a : [ "*" ], R = d.action ? effectivePermission($, d.action, x) : void 0, k = null !== (c = null == R ? void 0 : R.effect) && void 0 !== c ? c : "none", D = (null !== (l = null == R ? void 0 : R.verdicts) && void 0 !== l ? l : []).map(e => {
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
          for (const e of E) A.push(`  ${e.key} = ${e.value}`);
          if (A.push(""), A.push(`configured permission rules (load order, ${S.length}):`), 
          0 === S.length && A.push("  (none)"), S.forEach((e, t) => A.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          A.push(""), A.push(`policy items in evaluation order (earliest loaded first, ${v.length}):`), 
          A.push(0 === v.length ? "  (none)" : `  ${JSON.stringify(v)}`), R) {
            A.push(""), A.push(`permission for action "${d.action}":`), A.push(`  resources: ${JSON.stringify(x)}`), 
            A.push(`  effect: ${k}`);
            for (const e of R.verdicts) A.push(`  ${formatPermissionVerdict(e)}`);
          }
          A.push(""), A.push("notes:");
          for (const e of w) A.push(`  - ${e}`);
          return {
            output: {
              sources: [ ...g.sources ],
              documents: g.entries.length,
              topLevel: E,
              configuredRules: S.map(e => ({
                action: e.action,
                resource: e.resource,
                effect: e.effect
              })),
              policyCount: v.length,
              permissionEffect: k,
              permission: D,
              notes: w
            },
            content: A.join("\n"),
            metadata: {
              documents: g.entries.length,
              keys: f.length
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

exports.default = I;
//# sourceMappingURL=index.cjs.production.min.cjs.map
