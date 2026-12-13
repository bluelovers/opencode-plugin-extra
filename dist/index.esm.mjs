import { Plugin as e } from "@opencode/plugin";

import { globStream as t } from "fast-glob";

import { stat as o, readdir as n, readFile as r } from "node:fs/promises";

import i from "upath2";

import s from "node:path";

import { Schema as a } from "effect";

import c from "glob-parent";

import l from "picomatch";

import { Tool as u } from "@opencode/schema/tool";

import { parseJSONC as d } from "jsonc-handler";

import f from "node:os";

const p = "external_directory";

let h = /*#__PURE__*/ function(e) {
  return e.Glob = "glob", e.Read = "read", e;
}({}), m = /*#__PURE__*/ function(e) {
  return e.MyGlob = "myglob", e.MyRead = "myread", e;
}({});

const g = {
  [m.MyGlob]: h.Glob,
  [m.MyRead]: h.Read
}, y = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), v = {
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
  for (const o of e) {
    if ("object" != typeof o || null === o) continue;
    const e = asRecordEnsure(o), n = e.action, r = e.resource, i = e.effect;
    "string" == typeof n && ("allow" !== i && "ask" !== i && "deny" !== i || t.push({
      action: n,
      resource: "string" == typeof r ? r : "*",
      effect: i
    }));
  }
  return t;
}

async function readPermissionLayers(e, t, o) {
  let n, r;
  try {
    n = function agentPermissionRules(e, t) {
      const o = Array.isArray(e) ? e : asRecordEnsure(e).agents;
      if (!Array.isArray(o)) return;
      const n = o.find(e => asRecordEnsure(e).id === t);
      return n ? normalizePermissionRules(asRecordEnsure(n).permissions) : void 0;
    }(await e(), t);
  } catch {}
  try {
    r = function sessionPermissionRules(e) {
      return normalizePermissionRules(asRecordEnsure(e).permissions);
    }(await o());
  } catch {}
  return {
    ...n ? {
      agent: n
    } : {},
    ...r ? {
      session: r
    } : {}
  };
}

function effectiveTopLevelKey(e, t) {
  for (let o = e.length - 1; o >= 0; o--) {
    const n = e[o];
    if ("document" === n.type && void 0 !== n.info[t]) return n.info[t];
  }
}

function wildcardMatch(e, t, o) {
  const n = o ? e.toLowerCase() : e, r = o ? t.toLowerCase() : t;
  let i = 0, s = 0, a = -1, c = 0;
  for (;s < r.length; ) if (i < n.length && n.charAt(i) === r.charAt(s)) i += 1, s += 1; else if (i < n.length && "*" === n.charAt(i)) a = i, 
  c = s, i += 1; else {
    if (-1 === a) return !1;
    i = a + 1, c += 1, s = c;
  }
  for (;i < n.length && "*" === n.charAt(i); ) i += 1;
  return i === n.length;
}

function matchesPermissionRule(e, t, o, n) {
  return !!wildcardMatch(e.action, t, n) && wildcardMatch(e.resource, o, n);
}

function effectivePermission(e, t, o, n) {
  if (0 === o.length) return {
    effect: "allow",
    verdicts: []
  };
  const r = function ignoresPermissionCase(e, t) {
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : y.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
  }(t, n), i = o.map(o => function evaluateResource(e, t, o, n) {
    var r, i, s;
    const a = [ ...(null !== (r = e.agent) && void 0 !== r ? r : []).map(e => [ e, "agent" ]), ...(null !== (i = e.config) && void 0 !== i ? i : []).map(e => [ e, "config" ]), ...(null !== (s = e.session) && void 0 !== s ? s : []).map(e => [ e, "session" ]) ];
    let c, l;
    for (let e = a.length - 1; e >= 0; e -= 1) {
      const r = a[e];
      if (matchesPermissionRule(r[0], t, o, n)) {
        c = r[0], l = r[1];
        break;
      }
    }
    if (void 0 === c || "ask" === c.effect) {
      var u;
      const r = null !== (u = e.saved) && void 0 !== u ? u : [];
      for (let e = r.length - 1; e >= 0; e -= 1) {
        const i = r[e];
        if (matchesPermissionRule(i, t, o, n)) {
          c = i, l = "saved";
          break;
        }
      }
    }
    return void 0 === c || void 0 === l ? {
      resource: o,
      effect: "ask"
    } : {
      resource: o,
      effect: c.effect,
      rule: c,
      layer: l
    };
  }(e, t, o, r));
  let s = "allow";
  for (const e of i) v[e.effect] > v[s] && (s = e.effect);
  return {
    effect: s,
    verdicts: i
  };
}

function formatPermissionVerdict(e) {
  var t;
  return `${e.resource} -> ${e.effect} (${null !== (t = e.layer) && void 0 !== t ? t : "default"})` + (e.rule ? ` ${JSON.stringify(e.rule)}` : "");
}

let w = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), b = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => s.relative(e, t).split(s.sep).join("/"), S = {
  rejection: {
    headline: {
      [w.ASK]: "permission ask rejected.",
      [w.DENY]: "denied by rule.",
      [w.UNKNOWN]: "permission not allowed."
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
  const t = [ S.rejection.headline[e.trigger], `${S.rejection.action}: ${e.action}`, `${S.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === w.DENY && (e.rules.length > 0 && t.push(`${S.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${S.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${S.rejection.feedback}: ${e.feedback}`), 
  e.trigger === w.UNKNOWN && t.push(`${S.rejection.effective}: ${e.effective}`), t.join("\n");
}, $ = /*#__PURE__*/ a.Struct({
  pattern: /*#__PURE__*/ a.Union([ /*#__PURE__*/ a.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ a.Array(a.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched."
  }) ]),
  exclude: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Union([ /*#__PURE__*/ a.String.annotate({
    description: "Glob pattern to exclude from the results"
  }), /*#__PURE__*/ a.Array(a.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded."
  }) ])),
  path: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  showDirectories: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Boolean.annotate({
    description: "Include directories in the results (default: false)."
  })),
  noShowFiles: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Boolean.annotate({
    description: "Exclude files from the results (default: false)."
  })),
  limit: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Number.annotate({
    description: "Maximum number of matching files to return (default: 100)"
  })),
  deep: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Literals([ b.REPORT, b.LIST ]).annotate({
    description: `Result text format: "${b.REPORT}" (search directory, separator, relative paths, total; default) or "${b.LIST}" (absolute paths, one per line).`
  }))
}), E = /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
  path: a.String
})), resolveIntegerOption = (e, t) => "number" == typeof e && Number.isFinite(e) && t(e) ? Math.floor(e) : void 0, filterStringItems = e => e.filter(e => "string" == typeof e), resolveDeep = e => resolveIntegerOption(e, e => e >= 0), createGlobMatcher = e => l(e, {
  dot: !0,
  nonegate: !0
});

let R = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}({});

const x = {
  [R.VCS]: "the .git directory is always excluded",
  [R.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [R.EXCLUDE]: "the directory matches an exclude pattern"
}, ignoreReasonOf = (e, t, o, n, r) => {
  const i = toPosixRelative(e, o).split("/");
  if (i.some(e => ".git" === e)) return R.VCS;
  if (!n && i.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return R.HIDDEN;
  if (r.length > 0) {
    const e = toPosixRelative(t, o);
    if (r.some(t => {
      const o = createGlobMatcher(t);
      return o(e) || o(`${e}/**`);
    })) return R.EXCLUDE;
  }
}, patternIgnoreVerdict = (e, t, o, n, r, s) => {
  const labelOf = e => i.isAbsolute(e) || "." === o ? e : `${o}/${e}`, a = c(n);
  if ("." !== a && "/" !== a) {
    const o = ignoreReasonOf(e, t, i.resolve(t, a), r, s);
    if (o) return {
      pattern: n,
      reason: o,
      label: labelOf(a)
    };
  }
  const l = ignoreReasonOf(e, t, i.resolve(t, n), r, s);
  if (l) return {
    pattern: n,
    reason: l,
    label: labelOf(n)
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
}, resolveFormat = e => e === b.LIST ? b.LIST : b.REPORT, k = /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
  path: a.String
})), isOutsideLocation = (e, t) => {
  const o = i.relative(t, e);
  return "" !== o && (o.startsWith("..") || i.isAbsolute(o));
}, ruleMatches = (e, t, o) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const n = createGlobMatcher(e.resource);
  return o.some(e => n(e));
}, createPermissionAuthorizer = (e, t) => async o => {
  const {context: n, action: r, resources: i, save: s, metadata: a} = o, c = String(n.id);
  t.delete(c);
  try {
    await e.permission.assert({
      sessionID: n.sessionID,
      agent: n.agent,
      source: {
        type: "tool",
        messageID: n.messageID,
        id: n.id
      },
      action: r,
      resources: [ ...i ],
      ...s ? {
        save: [ ...s ]
      } : {},
      metadata: a
    });
  } catch (o) {
    if ("Tool.Error" !== asRecordEnsure(o)._tag) throw o;
    throw await (async (t, o, n, r, i) => {
      var s, a, c;
      const l = (e => {
        var t;
        const o = asRecordEnsure(e.error), n = asRecordEnsure(e).rules;
        return {
          rules: normalizePermissionRules(null !== (t = o.rules) && void 0 !== t ? t : n),
          reason: "string" == typeof o.reason ? o.reason : void 0,
          message: e.message,
          feedback: "string" == typeof o.feedback ? o.feedback : void 0
        };
      })(t), d = (null == o ? void 0 : o.effect) === w.ASK ? w.ASK : (null == o ? void 0 : o.effect) === w.DENY ? w.DENY : l.feedback ? w.ASK : l.rules.length > 0 ? w.DENY : w.UNKNOWN, f = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
        sessionID: i.sessionID
      })), p = [ ...null !== (s = f.agent) && void 0 !== s ? s : [], ...null !== (a = f.session) && void 0 !== a ? a : [] ], h = effectivePermission(f, n, r), m = h.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
      let g = l.rules.filter(e => ruleMatches(e, n, r));
      return 0 === g.length && (g = p.filter(e => ruleMatches(e, n, r))), 0 === g.length && (g = m), 
      0 === g.length && (g = l.rules), new u.Error({
        message: formatRejectionMessage({
          trigger: d,
          action: n,
          resources: r,
          rules: g,
          reason: null !== (c = l.reason) && void 0 !== c ? c : l.message,
          feedback: l.feedback,
          effective: h.effect
        }),
        error: t.error,
        metadata: {
          action: n,
          resources: [ ...r ],
          trigger: d,
          rules: [ ...g ],
          effective: h.effect,
          verdicts: [ ...h.verdicts ]
        }
      });
    })(o, t.get(c), r, i, n);
  }
};

function _disableCodemode(e) {
  return e.options.codemode = !1, e;
}

const D = /*#__PURE__*/ a.Struct({
  path: /*#__PURE__*/ a.String.annotate({
    description: "File or directory path to read."
  }),
  offset: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Number.annotate({
    description: "Line number to start reading from (default: 1)."
  })),
  limit: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Number.annotate({
    description: "Maximum number of lines to read (defaults to and capped at 2000)."
  }))
}), N = /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
  line: a.Number,
  content: a.String
})), formatFileContent = (e, t, o, n) => {
  const r = [ `Read file ${e}, lines ${t}-${o.length > 0 ? t + o.length - 1 : t - 1}` ];
  return void 0 !== n.pastEndLines && r.push(`(offset is past the end; the file has ${n.pastEndLines} lines)`), 
  r.push(...o.map((e, o) => `${t + o}: ${e}`)), void 0 !== n.next && r.push(`[Output truncated. Continue reading with offset: ${n.next}]`), 
  r.join("\n");
}, formatDirectoryContent = (e, t, o, n) => {
  const r = [ `Read directory ${e}, entries ${t}-${o.length > 0 ? t + o.length - 1 : t - 1}`, ...o ];
  return void 0 !== n && r.push(`[Output truncated. Continue reading with offset: ${n}]`), 
  r.join("\n");
}, A = [ "opencode.json", "opencode.jsonc" ], j = [ "permissions", "policies" ], I = /*#__PURE__*/ a.Struct({
  key: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Array(a.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Array(a.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
}), L = /*#__PURE__*/ a.Struct({
  sources: /*#__PURE__*/ a.Array(a.String),
  documents: a.Number,
  topLevel: /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
    key: a.String,
    value: a.String
  })),
  configuredRules: /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
    action: a.String,
    resource: a.String,
    effect: a.String
  })),
  policyCount: a.Number,
  permissionEffect: a.String,
  permission: /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
    resource: a.String,
    effect: a.String,
    rule: a.String,
    layer: a.String
  })),
  notes: /*#__PURE__*/ a.Array(a.String)
}), readConfigSource = async e => {
  const t = await (async e => {
    let t;
    for (const n of A) {
      const r = s.join(e, n), i = await o(r).catch(() => {});
      null != i && i.isFile() && (t = r);
    }
    return t;
  })(e);
  if (!t) return;
  const n = await r(t, "utf8").catch(() => {});
  if (!n) return;
  const i = d(n);
  return "object" == typeof i && i && !Array.isArray(i) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(i)
    },
    source: t
  } : void 0;
};

var P = /*#__PURE__*/ e.define({
  id: "opc-arise",
  async setup(e) {
    var a;
    const c = null !== (a = e.options) && void 0 !== a ? a : {};
    if (c.disable) return async () => {};
    const {definition: l, observations: u} = (e => {
      const n = new Map, r = createPermissionAuthorizer(e, n);
      return {
        definition: {
          name: m.MyGlob,
          description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
          options: {
            permission: h.Glob,
            codemode: {
              output: k
            }
          },
          input: $,
          output: E,
          execute: async (n, a) => {
            const c = (e => {
              var t, o, n, r;
              const {path: i, ...s} = e, a = "undefined" === i || "null" === i ? void 0 : i;
              return {
                ...s,
                path: null != a ? a : ".",
                pattern: normalizePatterns(e.pattern),
                exclude: normalizePatterns(e.exclude),
                hidden: null !== (t = e.hidden) && void 0 !== t && t,
                follow: null !== (o = e.follow) && void 0 !== o && o,
                showDirectories: null !== (n = e.showDirectories) && void 0 !== n && n,
                noShowFiles: null !== (r = e.noShowFiles) && void 0 !== r && r,
                limit: (c = e.limit, null !== (l = resolveIntegerOption(c, e => e > 0)) && void 0 !== l ? l : 100),
                deep: resolveDeep(e.deep),
                format: resolveFormat(e.format)
              };
              var c, l;
            })(n), l = c.path;
            (e => {
              if (0 === e.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
              if (e.length > 1 && e.some(e => i.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
            })(c.pattern);
            const u = i.resolve(e.location.directory, l), d = await o(u).catch(() => null);
            if (!d) throw new Error(`Search path does not exist: ${l}`);
            if (!d.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
            ((e, t, o, n, r, i) => {
              const s = ignoreReasonOf(e, t, o, r, i);
              if (s) throw new Error(`Search path is ignored: ${n} (${x[s]})`);
            })(e.location.directory, u, u, l, c.hidden, c.exclude);
            const {searchable: f, ignored: m} = ((e, t, o, n, r, i) => {
              const s = [], a = [];
              for (const c of n) {
                const n = patternIgnoreVerdict(e, t, o, c, r, i);
                n ? a.push(n) : s.push(c);
              }
              if (0 === s.length && a.length > 0) {
                const e = a[0];
                throw new Error(`Search path is ignored: ${e.label} (${x[e.reason]})`);
              }
              return {
                searchable: s,
                ignored: a
              };
            })(e.location.directory, u, l, c.pattern, c.hidden, c.exclude), g = [ ...f, l ], y = {
              root: l,
              path: c.path,
              hidden: c.hidden,
              follow: c.follow,
              limit: c.limit
            };
            isOutsideLocation(u, e.location.directory) && await r({
              context: a,
              action: p,
              resources: [ u.split(i.sep).join("/") ],
              metadata: y
            }), await r({
              context: a,
              action: h.Glob,
              resources: g,
              save: [ "*" ],
              metadata: y
            });
            const v = await (async (e, t) => {
              const o = [];
              let n = !1;
              for await (const r of e) {
                if (o.length >= t) {
                  n = !0;
                  break;
                }
                o.push(r.path);
              }
              return {
                found: o.sort(),
                truncated: n
              };
            })(async function* search(e, o) {
              const {pattern: n, exclude: r, hidden: i, follow: s, deep: a} = o;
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
                "number" == typeof a && (c.deep = a), o.noShowFiles && o.showDirectories ? c.onlyDirectories = !0 : o.noShowFiles || o.showDirectories || (c.onlyFiles = !0);
                const l = t(n, c);
                for await (const e of l) yield e;
              } catch (e) {
                throw new Error(`Invalid glob in pattern ${n.join(", ")}: ${String(e)}`);
              }
            }(u, {
              ...c,
              pattern: f
            }), c.limit);
            return ((e, t, o, n, r) => {
              const i = (e => {
                const t = e.paths.map(t => toPosixRelative(e.root, t)), o = e.format === b.LIST ? e.paths.map(e => e.split(s.sep).join("/")) : [ e.root.split(s.sep).join("/"), S.search.separator, ...t ];
                return e.truncated ? o.push("", S.search.truncated(t.length)) : 0 === t.length ? o.push(S.search.noFiles) : e.format !== b.LIST && o.push(S.search.total(t.length)), 
                o.join("\n");
              })({
                root: t,
                paths: o.found,
                truncated: o.truncated,
                format: n
              }), a = r.length > 0 ? `${i}\n[Ignored patterns (invalid): ${r.map(e => `${e.pattern} (${x[e.reason]})`).join(", ")}]` : i;
              return {
                output: o.found.map(t => ({
                  path: toPosixRelative(e, t)
                })),
                content: a,
                metadata: {
                  count: o.found.length,
                  truncated: o.truncated,
                  ignored: r
                }
              };
            })(e.location.directory, u, v, c.format, m);
          }
        },
        observations: n
      };
    })(e), {definition: d, observations: y} = (e => {
      const t = new Map, a = createPermissionAuthorizer(e, t), c = {
        name: m.MyRead,
        description: "Read the contents of a file or directory. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content.",
        options: {
          permission: h.Read,
          codemode: {
            output: N
          }
        },
        input: D,
        output: N,
        execute: async (t, c) => {
          const l = t;
          if (0 === l.limit) throw new Error("limit must be greater than 0");
          const u = (e => {
            var t, o;
            return {
              path: e.path,
              offset: null !== (t = resolveIntegerOption(e.offset, e => e >= 1 || e < 0)) && void 0 !== t ? t : 1,
              limit: null !== (o = resolveIntegerOption(e.limit, e => e >= 1)) && void 0 !== o ? o : 2e3
            };
          })(l), d = u.path, f = {
            path: d,
            offset: u.offset,
            limit: u.limit
          }, m = i.resolve(e.location.directory, d), g = await o(m).catch(() => null);
          if (!g) throw new Error(`File does not exist: ${d}`);
          if (isOutsideLocation(m, e.location.directory) && await a({
            context: c,
            action: p,
            resources: [ m.split(i.sep).join("/") ],
            metadata: f
          }), await a({
            context: c,
            action: h.Read,
            resources: [ d ],
            metadata: f
          }), g.isDirectory()) {
            const e = (y = await n(m, {
              withFileTypes: !0
            }), [ ...y ].sort((e, t) => e.isDirectory() === t.isDirectory() ? e.name.localeCompare(t.name) : e.isDirectory() ? -1 : 1).map(e => e.isDirectory() ? `${e.name}${s.sep}` : e.name)), {start: t, selected: o, next: r} = ((e, t, o) => {
              const n = Math.max(1, t), r = ((e, t, o) => e.slice(t - 1, t - 1 + o))(e, n, o);
              return {
                start: n,
                selected: r,
                next: n - 1 + o < e.length ? n + r.length : void 0
              };
            })(e, u.offset, u.limit);
            return {
              output: o.map((e, o) => ({
                line: t + o,
                content: e
              })),
              content: formatDirectoryContent(d, t, o, r),
              metadata: {
                count: o.length,
                offset: t,
                next: r,
                truncated: void 0 !== r,
                oversized: !1
              }
            };
          }
          var y;
          const {start: v, pastEndLines: w, selected: b, next: S, oversized: $} = ((e, t, o, n) => {
            const r = e.length, i = t > r, s = t < 0 || i ? Math.max(1, r + 1 - Math.min(o, 100)) : t, a = [];
            let c, l = 0, u = !1;
            for (let t = s - 1; t < r; t++) {
              const r = e[t];
              if (a.length >= o) {
                c = t + 1;
                break;
              }
              const i = Buffer.byteLength(r, "utf8"), s = i + 1;
              if (a.length > 0 && l + s > 51200) {
                c = t + 1;
                break;
              }
              if (r.includes("\0")) throw new Error(`File is binary: ${n}`);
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
          })(await r(m, "utf8")), u.offset, u.limit, d);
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
              truncated: void 0 !== S || $,
              oversized: $
            }
          };
        }
      };
      return {
        definition: c,
        observations: t
      };
    })(e), v = await e.permission.hook("evaluate", e => {
      if (!e.source || "tool" !== e.source.type) return;
      const t = String(e.source.id);
      e.action !== h.Glob && e.action !== p || u.set(t, {
        effect: e.effect
      }), e.action !== h.Read && e.action !== p || y.set(t, {
        effect: e.effect
      });
    }), w = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(_disableCodemode(l)), t.add(_disableCodemode(d)), function shouldReplaceBuiltInTool(e, t) {
        return !0 === e || "object" == typeof e && !0 === e[t];
      }(c.replaceBuiltInTool, h.Glob) && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(l, e => (e.name = g[m.MyGlob], _disableCodemode(e)))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: {
            output: L
          }
        },
        input: I,
        output: L,
        execute: async (t, o) => {
          var n, r, i, a, c, l;
          const u = t, d = null !== (n = u.keys) && void 0 !== n ? n : u.key ? [ u.key ] : j, p = null !== (r = process.env.OPENCODE_CONFIG_DIR) && void 0 !== r ? r : s.join(f.homedir(), ".config", "opencode"), h = e.location.directory, m = p === h ? [ h ] : [ p, h ], g = await (async e => {
            const t = [], o = [], n = [];
            for (const r of e) {
              let e;
              try {
                e = await readConfigSource(r);
              } catch (e) {
                n.push(`unreadable config document in ${r}: ${String(e)}`);
                continue;
              }
              e && (t.push(e.entry), o.push(e.source));
            }
            return {
              entries: t,
              sources: o,
              notes: n
            };
          })(m), y = function effectiveTopLevelKeys(e, t) {
            const o = {};
            for (const n of t) o[n] = effectiveTopLevelKey(e, n);
            return o;
          }(g.entries, d), v = function configPermissionRules(e) {
            const t = [];
            for (const o of e) "document" === o.type && t.push(...normalizePermissionRules(o.info.permissions));
            return t;
          }(g.entries), w = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(g.entries), b = [ ...g.notes ], S = await readPermissionLayers(() => e.agent.list(), null !== (i = u.agent) && void 0 !== i ? i : String(o.agent), () => e.session.get({
            sessionID: o.sessionID
          })), $ = void 0 !== S.agent ? S : {
            ...S,
            config: v
          };
          void 0 !== S.agent && b.push("configured permissions are already merged into the agent rules"), 
          b.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
          b.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
          const E = d.map(e => {
            const t = y[e];
            return {
              key: e,
              value: void 0 === t ? "undefined" : JSON.stringify(t)
            };
          }), R = null !== (a = u.resources) && void 0 !== a ? a : [ "*" ], x = u.action ? effectivePermission($, u.action, R) : void 0, k = null !== (c = null == x ? void 0 : x.effect) && void 0 !== c ? c : "none", D = (null !== (l = null == x ? void 0 : x.verdicts) && void 0 !== l ? l : []).map(e => {
            var t;
            return {
              resource: e.resource,
              effect: e.effect,
              rule: e.rule ? JSON.stringify(e.rule) : "",
              layer: null !== (t = e.layer) && void 0 !== t ? t : "default"
            };
          }), N = [];
          N.push(`Effective configuration from ${g.entries.length} document(s).`), 0 === g.sources.length && N.push("  (no opencode.json(c) found in the project or global config directory)");
          for (const e of g.sources) N.push(`  - ${e}`);
          N.push(""), N.push("top-level keys (last defined document wins):");
          for (const e of E) N.push(`  ${e.key} = ${e.value}`);
          if (N.push(""), N.push(`configured permission rules (load order, ${v.length}):`), 
          0 === v.length && N.push("  (none)"), v.forEach((e, t) => N.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          N.push(""), N.push(`policy items in evaluation order (earliest loaded first, ${w.length}):`), 
          N.push(0 === w.length ? "  (none)" : `  ${JSON.stringify(w)}`), x) {
            N.push(""), N.push(`permission for action "${u.action}":`), N.push(`  resources: ${JSON.stringify(R)}`), 
            N.push(`  effect: ${k}`);
            for (const e of x.verdicts) N.push(`  ${formatPermissionVerdict(e)}`);
          }
          N.push(""), N.push("notes:");
          for (const e of b) N.push(`  - ${e}`);
          return {
            output: {
              sources: [ ...g.sources ],
              documents: g.entries.length,
              topLevel: E,
              configuredRules: v.map(e => ({
                action: e.action,
                resource: e.resource,
                effect: e.effect
              })),
              policyCount: w.length,
              permissionEffect: k,
              permission: D,
              notes: b
            },
            content: N.join("\n"),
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

export { P as default };
//# sourceMappingURL=index.esm.mjs.map
