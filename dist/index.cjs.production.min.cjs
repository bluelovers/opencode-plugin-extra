"use strict";

Object.defineProperty(exports, "__esModule", {
  value: !0
});

var e = require("@opencode/plugin"), t = require("@opencode/schema/tool"), o = require("fast-glob"), r = require("node:fs/promises"), n = require("node:path"), s = require("picomatch"), i = require("effect"), a = require("jsonc-handler"), c = require("node:os");

const l = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), u = {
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
    const e = asRecordEnsure(o), r = e.action, n = e.resource, s = e.effect;
    "string" == typeof r && ("allow" !== s && "ask" !== s && "deny" !== s || t.push({
      action: r,
      resource: "string" == typeof n ? n : "*",
      effect: s
    }));
  }
  return t;
}

async function readPermissionLayers(e, t, o) {
  let r, n;
  try {
    r = function agentPermissionRules(e, t) {
      const o = Array.isArray(e) ? e : asRecordEnsure(e).agents;
      if (!Array.isArray(o)) return;
      const r = o.find(e => asRecordEnsure(e).id === t);
      return r ? normalizePermissionRules(asRecordEnsure(r).permissions) : void 0;
    }(await e(), t);
  } catch {}
  try {
    n = function sessionPermissionRules(e) {
      return normalizePermissionRules(asRecordEnsure(e).permissions);
    }(await o());
  } catch {}
  return {
    ...r ? {
      agent: r
    } : {},
    ...n ? {
      session: n
    } : {}
  };
}

function effectiveTopLevelKey(e, t) {
  for (let o = e.length - 1; o >= 0; o--) {
    const r = e[o];
    if ("document" === r.type && void 0 !== r.info[t]) return r.info[t];
  }
}

function wildcardMatch(e, t, o) {
  const r = o ? e.toLowerCase() : e, n = o ? t.toLowerCase() : t;
  let s = 0, i = 0, a = -1, c = 0;
  for (;i < n.length; ) if (s < r.length && r.charAt(s) === n.charAt(i)) s += 1, i += 1; else if (s < r.length && "*" === r.charAt(s)) a = s, 
  c = i, s += 1; else {
    if (-1 === a) return !1;
    s = a + 1, c += 1, i = c;
  }
  for (;s < r.length && "*" === r.charAt(s); ) s += 1;
  return s === r.length;
}

function matchesPermissionRule(e, t, o, r) {
  return !!wildcardMatch(e.action, t, r) && wildcardMatch(e.resource, o, r);
}

function effectivePermission(e, t, o, r) {
  if (0 === o.length) return {
    effect: "allow",
    verdicts: []
  };
  const n = function ignoresPermissionCase(e, t) {
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : l.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
  }(t, r), s = o.map(o => function evaluateResource(e, t, o, r) {
    var n, s, i;
    const a = [ ...(null !== (n = e.agent) && void 0 !== n ? n : []).map(e => [ e, "agent" ]), ...(null !== (s = e.config) && void 0 !== s ? s : []).map(e => [ e, "config" ]), ...(null !== (i = e.session) && void 0 !== i ? i : []).map(e => [ e, "session" ]) ];
    let c, l;
    for (let e = a.length - 1; e >= 0; e -= 1) {
      const n = a[e];
      if (matchesPermissionRule(n[0], t, o, r)) {
        c = n[0], l = n[1];
        break;
      }
    }
    if (void 0 === c || "ask" === c.effect) {
      var u;
      const n = null !== (u = e.saved) && void 0 !== u ? u : [];
      for (let e = n.length - 1; e >= 0; e -= 1) {
        const s = n[e];
        if (matchesPermissionRule(s, t, o, r)) {
          c = s, l = "saved";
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
  }(e, t, o, n));
  let i = "allow";
  for (const e of s) u[e.effect] > u[i] && (i = e.effect);
  return {
    effect: i,
    verdicts: s
  };
}

function formatPermissionVerdict(e) {
  var t;
  return `${e.resource} -> ${e.effect} (${null !== (t = e.layer) && void 0 !== t ? t : "default"})` + (e.rule ? ` ${JSON.stringify(e.rule)}` : "");
}

let d = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), f = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => n.relative(e, t).split(n.sep).join("/"), h = {
  rejection: {
    headline: {
      [d.ASK]: "permission ask rejected.",
      [d.DENY]: "denied by rule.",
      [d.UNKNOWN]: "permission not allowed."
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
  const t = [ h.rejection.headline[e.trigger], `${h.rejection.action}: ${e.action}`, `${h.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === d.DENY && (e.rules.length > 0 && t.push(`${h.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${h.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${h.rejection.feedback}: ${e.feedback}`), 
  e.trigger === d.UNKNOWN && t.push(`${h.rejection.effective}: ${e.effective}`), t.join("\n");
}, formatSearchContent = e => {
  const t = e.paths.map(t => toPosixRelative(e.root, t)), o = e.format === f.LIST ? e.paths.map(e => e.split(n.sep).join("/")) : [ e.root.split(n.sep).join("/"), h.search.separator, ...t ];
  return e.truncated ? o.push("", h.search.truncated(t.length)) : 0 === t.length ? o.push(h.search.noFiles) : e.format !== f.LIST && o.push(h.search.total(t.length)), 
  o.join("\n");
}, p = "glob", m = "external_directory", g = /*#__PURE__*/ i.Schema.Struct({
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
  format: /*#__PURE__*/ i.Schema.optional(/*#__PURE__*/ i.Schema.Literals([ f.REPORT, f.LIST ]).annotate({
    description: `Result text format: "${f.REPORT}" (search directory, separator, relative paths, total; default) or "${f.LIST}" (absolute paths, one per line).`
  }))
}), y = /*#__PURE__*/ i.Schema.Array(/*#__PURE__*/ i.Schema.Struct({
  path: i.Schema.String
})), resolveIntegerOption = (e, t) => "number" == typeof e && Number.isFinite(e) && t(e) ? Math.floor(e) : void 0, filterStringItems = e => e.filter(e => "string" == typeof e), resolveDeep = e => resolveIntegerOption(e, e => e >= 0);

var S = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}(S || {});

const createGlobMatcher = e => s(e, {
  dot: !0,
  nonegate: !0
}), ruleMatches = (e, t, o) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const r = createGlobMatcher(e.resource);
  return o.some(e => r(e));
}, literalDirectoryPrefix = e => {
  const t = [];
  for (const o of e.split(/[/\\]/)) {
    if (!o || /[*?[\]{}()!+@]/.test(o)) break;
    t.push(o);
  }
  return t.join("/");
}, v = {
  [S.VCS]: "the .git directory is always excluded",
  [S.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [S.EXCLUDE]: "the directory matches an exclude pattern"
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
}, resolveFormat = e => e === f.LIST ? f.LIST : f.REPORT, createMyGlobTool = e => {
  const s = new Map;
  return {
    definition: {
      name: "myglob",
      description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
      options: {
        permission: p,
        codemode: !1
      },
      input: g,
      output: y,
      execute: async (i, a) => {
        const c = (e => {
          var t, o, r, n;
          const {path: s, ...i} = e, a = "undefined" === s || "null" === s ? void 0 : s;
          return {
            ...i,
            path: null != a ? a : ".",
            pattern: normalizePatterns(e.pattern),
            exclude: normalizePatterns(e.exclude),
            hidden: null !== (t = e.hidden) && void 0 !== t && t,
            follow: null !== (o = e.follow) && void 0 !== o && o,
            showDirectories: null !== (r = e.showDirectories) && void 0 !== r && r,
            noShowFiles: null !== (n = e.noShowFiles) && void 0 !== n && n,
            limit: (c = e.limit, null !== (l = resolveIntegerOption(c, e => e > 0)) && void 0 !== l ? l : 100),
            deep: resolveDeep(e.deep),
            format: resolveFormat(e.format)
          };
          var c, l;
        })(i), l = c.path;
        if (0 === c.pattern.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
        if (c.pattern.length > 1 && c.pattern.some(e => n.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
        const u = [ ...c.pattern, l ], f = String(a.id), h = {
          root: l,
          path: c.path,
          hidden: c.hidden,
          follow: c.follow,
          limit: c.limit
        }, authorize = async (o, r, n) => {
          s.delete(f);
          try {
            await e.permission.assert({
              sessionID: a.sessionID,
              agent: a.agent,
              source: {
                type: "tool",
                messageID: a.messageID,
                id: a.id
              },
              action: o,
              resources: [ ...r ],
              ...n ? {
                save: [ ...n ]
              } : {},
              metadata: h
            });
          } catch (n) {
            if ("Tool.Error" !== asRecordEnsure(n)._tag) throw n;
            throw await (async (o, r, n, s, i) => {
              var a, c, l;
              const u = (e => {
                var t;
                const o = asRecordEnsure(e.error), r = asRecordEnsure(e).rules;
                return {
                  rules: normalizePermissionRules(null !== (t = o.rules) && void 0 !== t ? t : r),
                  reason: "string" == typeof o.reason ? o.reason : void 0,
                  message: e.message,
                  feedback: "string" == typeof o.feedback ? o.feedback : void 0
                };
              })(o), f = (null == r ? void 0 : r.effect) === d.ASK ? d.ASK : (null == r ? void 0 : r.effect) === d.DENY ? d.DENY : u.feedback ? d.ASK : u.rules.length > 0 ? d.DENY : d.UNKNOWN, h = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
                sessionID: i.sessionID
              })), p = [ ...null !== (a = h.agent) && void 0 !== a ? a : [], ...null !== (c = h.session) && void 0 !== c ? c : [] ], m = effectivePermission(h, n, s), g = m.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
              let y = u.rules.filter(e => ruleMatches(e, n, s));
              return 0 === y.length && (y = p.filter(e => ruleMatches(e, n, s))), 0 === y.length && (y = g), 
              0 === y.length && (y = u.rules), new t.Tool.Error({
                message: formatRejectionMessage({
                  trigger: f,
                  action: n,
                  resources: s,
                  rules: y,
                  reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
                  feedback: u.feedback,
                  effective: m.effect
                }),
                error: o.error,
                metadata: {
                  action: n,
                  resources: [ ...s ],
                  trigger: f,
                  rules: [ ...y ],
                  effective: m.effect,
                  verdicts: [ ...m.verdicts ]
                }
              });
            })(n, s.get(f), o, r, a);
          }
        }, g = n.resolve(e.location.directory, l), y = await r.stat(g).catch(() => {});
        if (!y) throw new Error(`Search path does not exist: ${l}`);
        if (!y.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
        const assertSearchable = (t, o) => {
          const r = ((e, t, o, r, n) => {
            const s = toPosixRelative(e, o).split("/");
            if (s.some(e => ".git" === e)) return S.VCS;
            if (!r && s.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return S.HIDDEN;
            if (n.length > 0) {
              const e = toPosixRelative(t, o);
              if (n.some(t => {
                const o = createGlobMatcher(t);
                return o(e) || o(`${e}/**`);
              })) return S.EXCLUDE;
            }
          })(e.location.directory, g, t, c.hidden, c.exclude);
          if (r) throw new Error(`Search path is ignored: ${o} (${v[r]})`);
        };
        assertSearchable(g, l);
        for (const e of c.pattern) {
          const t = literalDirectoryPrefix(e);
          if (!t) continue;
          const o = n.isAbsolute(t) || "." === l ? t : `${l}/${t}`;
          assertSearchable(n.resolve(g, t), o);
        }
        ((e, t) => {
          const o = n.relative(t, e);
          return "" !== o && (o.startsWith("..") || n.isAbsolute(o));
        })(g, e.location.directory) && await authorize(m, [ g.split(n.sep).join("/") ]), 
        await authorize(p, u, [ "*" ]);
        const w = [];
        let b = !1;
        for await (const e of async function* search(e, t) {
          const {pattern: r, exclude: n, hidden: s, follow: i, deep: a} = t;
          try {
            let c = {
              cwd: e,
              absolute: !0,
              dot: s,
              followSymbolicLinks: i,
              suppressErrors: !0,
              objectMode: !0,
              ignore: [ "**/.git/**", ...s ? [] : [ "**/.*" ], ...n ],
              unique: !0,
              markDirectories: !0
            };
            "number" == typeof a && (c.deep = a), t.noShowFiles && t.showDirectories ? c.onlyDirectories = !0 : t.noShowFiles || t.showDirectories || (c.onlyFiles = !0);
            const l = o.globStream(r, c);
            for await (const e of l) yield e;
          } catch (e) {
            throw new Error(`Invalid glob in pattern ${r.join(", ")}: ${String(e)}`);
          }
        }(g, c)) {
          if (w.length >= c.limit) {
            b = !0;
            break;
          }
          w.push(e.path);
        }
        const E = w.sort();
        return {
          output: E.map(t => ({
            path: toPosixRelative(e.location.directory, t)
          })),
          content: formatSearchContent({
            root: g,
            paths: E,
            truncated: b,
            format: c.format
          }),
          metadata: {
            count: E.length,
            truncated: b
          }
        };
      }
    },
    observations: s
  };
}, w = [ "opencode.json", "opencode.jsonc" ], b = [ "permissions", "policies" ], E = /*#__PURE__*/ i.Schema.Struct({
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
}), $ = /*#__PURE__*/ i.Schema.Struct({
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
    for (const o of w) {
      const s = n.join(e, o), i = await r.stat(s).catch(() => {});
      null != i && i.isFile() && (t = s);
    }
    return t;
  })(e);
  if (!t) return;
  const o = await r.readFile(t, "utf8").catch(() => {});
  if (!o) return;
  const s = a.parseJSONC(o);
  return "object" == typeof s && s && !Array.isArray(s) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(s)
    },
    source: t
  } : void 0;
}, k = "glob";

var D = /*#__PURE__*/ e.Plugin.define({
  id: "opc-arise",
  async setup(e) {
    var t;
    const o = null !== (t = e.options) && void 0 !== t ? t : {};
    if (o.disable) return async () => {};
    const {definition: r, observations: s} = createMyGlobTool(e), i = await e.permission.hook("evaluate", e => {
      e.action !== p && e.action !== m || e.source && "tool" === e.source.type && s.set(String(e.source.id), {
        effect: e.effect
      });
    }), a = o.replaceBuiltInTool, l = !0 === a || "object" == typeof a && !0 === a[k], u = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(r), l && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(r, e => (l && (e.name = k), e))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: !0
        },
        input: E,
        output: $,
        execute: async (t, o) => {
          var r, s, i, a, l, u;
          const d = t, f = null !== (r = d.keys) && void 0 !== r ? r : d.key ? [ d.key ] : b, h = null !== (s = process.env.OPENCODE_CONFIG_DIR) && void 0 !== s ? s : n.join(c.homedir(), ".config", "opencode"), p = e.location.directory, m = h === p ? [ p ] : [ h, p ], g = await (async e => {
            const t = [], o = [], r = [];
            for (const n of e) {
              let e;
              try {
                e = await readConfigSource(n);
              } catch (e) {
                r.push(`unreadable config document in ${n}: ${String(e)}`);
                continue;
              }
              e && (t.push(e.entry), o.push(e.source));
            }
            return {
              entries: t,
              sources: o,
              notes: r
            };
          })(m), y = function effectiveTopLevelKeys(e, t) {
            const o = {};
            for (const r of t) o[r] = effectiveTopLevelKey(e, r);
            return o;
          }(g.entries, f), S = function configPermissionRules(e) {
            const t = [];
            for (const o of e) "document" === o.type && t.push(...normalizePermissionRules(o.info.permissions));
            return t;
          }(g.entries), v = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(g.entries), w = [ ...g.notes ], E = await readPermissionLayers(() => e.agent.list(), null !== (i = d.agent) && void 0 !== i ? i : String(o.agent), () => e.session.get({
            sessionID: o.sessionID
          })), $ = void 0 !== E.agent ? E : {
            ...E,
            config: S
          };
          void 0 !== E.agent && w.push("configured permissions are already merged into the agent rules"), 
          w.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
          w.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
          const k = f.map(e => {
            const t = y[e];
            return {
              key: e,
              value: void 0 === t ? "undefined" : JSON.stringify(t)
            };
          }), D = null !== (a = d.resources) && void 0 !== a ? a : [ "*" ], N = d.action ? effectivePermission($, d.action, D) : void 0, A = null !== (l = null == N ? void 0 : N.effect) && void 0 !== l ? l : "none", R = (null !== (u = null == N ? void 0 : N.verdicts) && void 0 !== u ? u : []).map(e => {
            var t;
            return {
              resource: e.resource,
              effect: e.effect,
              rule: e.rule ? JSON.stringify(e.rule) : "",
              layer: null !== (t = e.layer) && void 0 !== t ? t : "default"
            };
          }), j = [];
          j.push(`Effective configuration from ${g.entries.length} document(s).`), 0 === g.sources.length && j.push("  (no opencode.json(c) found in the project or global config directory)");
          for (const e of g.sources) j.push(`  - ${e}`);
          j.push(""), j.push("top-level keys (last defined document wins):");
          for (const e of k) j.push(`  ${e.key} = ${e.value}`);
          if (j.push(""), j.push(`configured permission rules (load order, ${S.length}):`), 
          0 === S.length && j.push("  (none)"), S.forEach((e, t) => j.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          j.push(""), j.push(`policy items in evaluation order (earliest loaded first, ${v.length}):`), 
          j.push(0 === v.length ? "  (none)" : `  ${JSON.stringify(v)}`), N) {
            j.push(""), j.push(`permission for action "${d.action}":`), j.push(`  resources: ${JSON.stringify(D)}`), 
            j.push(`  effect: ${A}`);
            for (const e of N.verdicts) j.push(`  ${formatPermissionVerdict(e)}`);
          }
          j.push(""), j.push("notes:");
          for (const e of w) j.push(`  - ${e}`);
          return {
            output: {
              sources: [ ...g.sources ],
              documents: g.entries.length,
              topLevel: k,
              configuredRules: S.map(e => ({
                action: e.action,
                resource: e.resource,
                effect: e.effect
              })),
              policyCount: v.length,
              permissionEffect: A,
              permission: R,
              notes: w
            },
            content: j.join("\n"),
            metadata: {
              documents: g.entries.length,
              keys: f.length
            }
          };
        }
      }))(e));
    });
    return async () => {
      await u.dispose(), await i.dispose();
    };
  }
});

exports.default = D;
//# sourceMappingURL=index.cjs.production.min.cjs.map
