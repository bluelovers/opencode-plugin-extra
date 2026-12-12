"use strict";

Object.defineProperty(exports, "__esModule", {
  value: !0
});

var e = require("@opencode/plugin"), t = require("@opencode/schema/tool"), r = require("effect"), o = require("fast-glob"), n = require("node:fs/promises"), s = require("node:path"), i = require("picomatch"), a = require("jsonc-handler"), c = require("node:os");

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
  for (const r of e) {
    if ("object" != typeof r || null === r) continue;
    const e = asRecordEnsure(r), o = e.action, n = e.resource, s = e.effect;
    "string" == typeof o && ("allow" !== s && "ask" !== s && "deny" !== s || t.push({
      action: o,
      resource: "string" == typeof n ? n : "*",
      effect: s
    }));
  }
  return t;
}

async function readPermissionLayers(e, t, r) {
  let o, n;
  try {
    o = function agentPermissionRules(e, t) {
      const r = Array.isArray(e) ? e : asRecordEnsure(e).agents;
      if (!Array.isArray(r)) return;
      const o = r.find(e => asRecordEnsure(e).id === t);
      return o ? normalizePermissionRules(asRecordEnsure(o).permissions) : void 0;
    }(await e(), t);
  } catch {}
  try {
    n = function sessionPermissionRules(e) {
      return normalizePermissionRules(asRecordEnsure(e).permissions);
    }(await r());
  } catch {}
  return {
    ...o ? {
      agent: o
    } : {},
    ...n ? {
      session: n
    } : {}
  };
}

function effectiveTopLevelKey(e, t) {
  for (let r = e.length - 1; r >= 0; r--) {
    const o = e[r];
    if ("document" === o.type && void 0 !== o.info[t]) return o.info[t];
  }
}

function wildcardMatch(e, t, r) {
  const o = r ? e.toLowerCase() : e, n = r ? t.toLowerCase() : t;
  let s = 0, i = 0, a = -1, c = 0;
  for (;i < n.length; ) if (s < o.length && o.charAt(s) === n.charAt(i)) s += 1, i += 1; else if (s < o.length && "*" === o.charAt(s)) a = s, 
  c = i, s += 1; else {
    if (-1 === a) return !1;
    s = a + 1, c += 1, i = c;
  }
  for (;s < o.length && "*" === o.charAt(s); ) s += 1;
  return s === o.length;
}

function matchesPermissionRule(e, t, r, o) {
  return !!wildcardMatch(e.action, t, o) && wildcardMatch(e.resource, r, o);
}

function effectivePermission(e, t, r, o) {
  if (0 === r.length) return {
    effect: "allow",
    verdicts: []
  };
  const n = function ignoresPermissionCase(e, t) {
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : l.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
  }(t, o), s = r.map(r => function evaluateResource(e, t, r, o) {
    var n, s, i;
    const a = [ ...(null !== (n = e.agent) && void 0 !== n ? n : []).map(e => [ e, "agent" ]), ...(null !== (s = e.config) && void 0 !== s ? s : []).map(e => [ e, "config" ]), ...(null !== (i = e.session) && void 0 !== i ? i : []).map(e => [ e, "session" ]) ];
    let c, l;
    for (let e = a.length - 1; e >= 0; e -= 1) {
      const n = a[e];
      if (matchesPermissionRule(n[0], t, r, o)) {
        c = n[0], l = n[1];
        break;
      }
    }
    if (void 0 === c || "ask" === c.effect) {
      var u;
      const n = null !== (u = e.saved) && void 0 !== u ? u : [];
      for (let e = n.length - 1; e >= 0; e -= 1) {
        const s = n[e];
        if (matchesPermissionRule(s, t, r, o)) {
          c = s, l = "saved";
          break;
        }
      }
    }
    return void 0 === c || void 0 === l ? {
      resource: r,
      effect: "ask"
    } : {
      resource: r,
      effect: c.effect,
      rule: c,
      layer: l
    };
  }(e, t, r, n));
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

let f = /*#__PURE__*/ function(e) {
  return e.ASK = "ask", e.DENY = "deny", e.UNKNOWN = "unknown", e;
}({}), d = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => s.relative(e, t).split(s.sep).join("/"), p = {
  rejection: {
    headline: {
      [f.ASK]: "permission ask rejected.",
      [f.DENY]: "denied by rule.",
      [f.UNKNOWN]: "permission not allowed."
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
  const t = [ p.rejection.headline[e.trigger], `${p.rejection.action}: ${e.action}`, `${p.rejection.resources}: ${JSON.stringify(e.resources)}` ];
  return e.trigger === f.DENY && (e.rules.length > 0 && t.push(`${p.rejection.rules}: ${JSON.stringify(e.rules)}`), 
  e.reason && t.push(`${p.rejection.reason}: ${e.reason}`)), e.feedback && t.push(`${p.rejection.feedback}: ${e.feedback}`), 
  e.trigger === f.UNKNOWN && t.push(`${p.rejection.effective}: ${e.effective}`), t.join("\n");
}, formatSearchContent = e => {
  const t = e.paths.map(t => toPosixRelative(e.root, t)), r = e.format === d.LIST ? e.paths.map(e => e.split(s.sep).join("/")) : [ e.root.split(s.sep).join("/"), p.search.separator, ...t ];
  return e.truncated ? r.push("", p.search.truncated(t.length)) : 0 === t.length ? r.push(p.search.noFiles) : e.format !== d.LIST && r.push(p.search.total(t.length)), 
  r.join("\n");
}, h = "glob", m = "external_directory", g = /*#__PURE__*/ r.Schema.Struct({
  pattern: /*#__PURE__*/ r.Schema.Union([ /*#__PURE__*/ r.Schema.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ r.Schema.Array(r.Schema.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched."
  }) ]),
  exclude: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Union([ /*#__PURE__*/ r.Schema.String.annotate({
    description: "Glob pattern to exclude from the results"
  }), /*#__PURE__*/ r.Schema.Array(r.Schema.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded."
  }) ])),
  path: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  limit: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Number.annotate({
    description: "Maximum number of matching files to return (default: 100)"
  })),
  deep: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Literals([ d.REPORT, d.LIST ]).annotate({
    description: `Result text format: "${d.REPORT}" (search directory, separator, relative paths, total; default) or "${d.LIST}" (absolute paths, one per line).`
  }))
}), y = /*#__PURE__*/ r.Schema.Array(/*#__PURE__*/ r.Schema.Struct({
  path: r.Schema.String
}));

var v = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}(v || {});

const ruleMatches = (e, t, r) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const o = i(e.resource, {
    dot: !0,
    nonegate: !0
  });
  return r.some(e => o(e));
}, literalDirectoryPrefix = e => {
  const t = [];
  for (const r of e.split(/[/\\]/)) {
    if (!r || /[*?[\]{}()!+@]/.test(r)) break;
    t.push(r);
  }
  return t.join("/");
}, S = {
  [v.VCS]: "the .git directory is always excluded",
  [v.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [v.EXCLUDE]: "the directory matches an exclude pattern"
}, normalizePatterns = e => {
  var t;
  return "string" == typeof e ? null !== (t = (e => {
    if (e.startsWith("[") || e.startsWith('"')) try {
      const t = JSON.parse(e);
      if (Array.isArray(t)) {
        const e = t.filter(e => "string" == typeof e);
        return e.length > 0 && e.length === t.length ? e : void 0;
      }
      return "string" == typeof t ? [ t ] : void 0;
    } catch {
      return;
    }
  })(e)) && void 0 !== t ? t : [ e ] : Array.isArray(e) ? e.filter(e => "string" == typeof e) : [];
}, createMyGlobTool = e => {
  const r = new Map;
  return {
    definition: {
      name: "myglob",
      description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
      options: {
        permission: h,
        codemode: !1
      },
      input: g,
      output: y,
      execute: async (a, c) => {
        var l, u;
        const p = a, g = "undefined" === p.path || "null" === p.path ? void 0 : p.path, y = null != g ? g : ".", w = null !== (l = p.hidden) && void 0 !== l && l, b = null !== (u = p.follow) && void 0 !== u && u, $ = "number" == typeof (E = p.limit) && Number.isFinite(E) && E > 0 ? Math.floor(E) : 100;
        var E;
        const k = (e => "number" == typeof e && Number.isFinite(e) && e >= 0 ? Math.floor(e) : void 0)(p.deep), N = (e => e === d.LIST ? d.LIST : d.REPORT)(p.format), A = normalizePatterns(p.pattern), R = normalizePatterns(p.exclude);
        if (0 === A.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
        if (A.length > 1 && A.some(e => s.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
        const j = [ ...A, y ], D = String(c.id), P = {
          root: y,
          path: g,
          hidden: w,
          follow: b,
          limit: $
        }, authorize = async (o, n, s) => {
          r.delete(D);
          try {
            await e.permission.assert({
              sessionID: c.sessionID,
              agent: c.agent,
              source: {
                type: "tool",
                messageID: c.messageID,
                id: c.id
              },
              action: o,
              resources: [ ...n ],
              ...s ? {
                save: [ ...s ]
              } : {},
              metadata: P
            });
          } catch (s) {
            if (!(e => "Tool.Error" === asRecordEnsure(e)._tag)(s)) throw s;
            throw await (async (r, o, n, s, i) => {
              var a, c, l;
              const u = (e => {
                var t;
                const r = asRecordEnsure(e.error), o = asRecordEnsure(e).rules;
                return {
                  rules: normalizePermissionRules(null !== (t = r.rules) && void 0 !== t ? t : o),
                  reason: "string" == typeof r.reason ? r.reason : void 0,
                  message: e.message,
                  feedback: "string" == typeof r.feedback ? r.feedback : void 0
                };
              })(r), d = (null == o ? void 0 : o.effect) === f.ASK ? f.ASK : (null == o ? void 0 : o.effect) === f.DENY ? f.DENY : u.feedback ? f.ASK : u.rules.length > 0 ? f.DENY : f.UNKNOWN, p = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
                sessionID: i.sessionID
              })), h = [ ...null !== (a = p.agent) && void 0 !== a ? a : [], ...null !== (c = p.session) && void 0 !== c ? c : [] ], m = effectivePermission(p, n, s), g = m.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
              let y = u.rules.filter(e => ruleMatches(e, n, s));
              return 0 === y.length && (y = h.filter(e => ruleMatches(e, n, s))), 0 === y.length && (y = g), 
              0 === y.length && (y = u.rules), new t.Tool.Error({
                message: formatRejectionMessage({
                  trigger: d,
                  action: n,
                  resources: s,
                  rules: y,
                  reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
                  feedback: u.feedback,
                  effective: m.effect
                }),
                error: r.error,
                metadata: {
                  action: n,
                  resources: [ ...s ],
                  trigger: d,
                  rules: [ ...y ],
                  effective: m.effect,
                  verdicts: [ ...m.verdicts ]
                }
              });
            })(s, r.get(D), o, n, c);
          }
        }, I = s.resolve(e.location.directory, y), x = await n.stat(I).catch(() => {});
        if (!x) throw new Error(`Search path does not exist: ${y}`);
        if (!x.isDirectory()) throw new Error(`Search path is not a directory: ${y}`);
        const assertSearchable = (t, r) => {
          const o = ((e, t, r, o, n) => {
            const s = toPosixRelative(e, r).split("/");
            if (s.some(e => ".git" === e)) return v.VCS;
            if (!o && s.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return v.HIDDEN;
            if (n.length > 0) {
              const e = toPosixRelative(t, r);
              if (n.some(t => {
                const r = i(t, {
                  dot: !0,
                  nonegate: !0
                });
                return r(e) || r(`${e}/**`);
              })) return v.EXCLUDE;
            }
          })(e.location.directory, I, t, w, R);
          if (o) throw new Error(`Search path is ignored: ${r} (${S[o]})`);
        };
        assertSearchable(I, y);
        for (const e of A) {
          const t = literalDirectoryPrefix(e);
          if (!t) continue;
          const r = s.isAbsolute(t) || "." === y ? t : `${y}/${t}`;
          assertSearchable(s.resolve(I, t), r);
        }
        ((e, t) => {
          const r = s.relative(t, e);
          return "" !== r && (r.startsWith("..") || s.isAbsolute(r));
        })(I, e.location.directory) && await authorize(m, [ I.split(s.sep).join("/") ]), 
        await authorize(h, j, [ "*" ]);
        const O = [];
        let L = !1;
        for await (const e of async function* search(e, t) {
          const {patterns: r, excludes: n, hidden: s, follow: i, deep: a} = t;
          try {
            const t = o.globStream(r, {
              cwd: e,
              absolute: !0,
              ...void 0 === a ? {} : {
                deep: a
              },
              dot: s,
              onlyFiles: !0,
              followSymbolicLinks: i,
              suppressErrors: !0,
              objectMode: !0,
              ignore: [ ...s ? [ "**/.git/**" ] : [ "**/.git/**", "**/.*" ], ...n ],
              unique: !0
            });
            for await (const e of t) yield e;
          } catch (e) {
            throw new Error(`Invalid glob in pattern ${r.join(", ")}: ${String(e)}`);
          }
        }(I, {
          patterns: A,
          excludes: R,
          hidden: w,
          follow: b,
          deep: k
        })) {
          if (O.length >= $) {
            L = !0;
            break;
          }
          O.push(e.path);
        }
        const T = O.sort();
        return {
          output: T.map(t => ({
            path: toPosixRelative(e.location.directory, t)
          })),
          content: formatSearchContent({
            root: I,
            paths: T,
            truncated: L,
            format: N
          }),
          metadata: {
            count: T.length,
            truncated: L
          }
        };
      }
    },
    observations: r
  };
}, w = [ "opencode.json", "opencode.jsonc" ], b = [ "permissions", "policies" ], $ = /*#__PURE__*/ r.Schema.Struct({
  key: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Array(r.Schema.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.Array(r.Schema.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/ r.Schema.optional(/*#__PURE__*/ r.Schema.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
}), E = /*#__PURE__*/ r.Schema.Struct({
  sources: /*#__PURE__*/ r.Schema.Array(r.Schema.String),
  documents: r.Schema.Number,
  topLevel: /*#__PURE__*/ r.Schema.Array(/*#__PURE__*/ r.Schema.Struct({
    key: r.Schema.String,
    value: r.Schema.String
  })),
  configuredRules: /*#__PURE__*/ r.Schema.Array(/*#__PURE__*/ r.Schema.Struct({
    action: r.Schema.String,
    resource: r.Schema.String,
    effect: r.Schema.String
  })),
  policyCount: r.Schema.Number,
  permissionEffect: r.Schema.String,
  permission: /*#__PURE__*/ r.Schema.Array(/*#__PURE__*/ r.Schema.Struct({
    resource: r.Schema.String,
    effect: r.Schema.String,
    rule: r.Schema.String,
    layer: r.Schema.String
  })),
  notes: /*#__PURE__*/ r.Schema.Array(r.Schema.String)
}), readConfigSource = async e => {
  const t = await (async e => {
    let t;
    for (const r of w) {
      const o = s.join(e, r), i = await n.stat(o).catch(() => {});
      null != i && i.isFile() && (t = o);
    }
    return t;
  })(e);
  if (!t) return;
  const r = await n.readFile(t, "utf8").catch(() => {});
  if (!r) return;
  const o = a.parseJSONC(r);
  return "object" == typeof o && o && !Array.isArray(o) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(o)
    },
    source: t
  } : void 0;
}, k = "glob";

var N = /*#__PURE__*/ e.Plugin.define({
  id: "opc-arise",
  async setup(e) {
    var t;
    const r = null !== (t = e.options) && void 0 !== t ? t : {};
    if (r.disable) return async () => {};
    const {definition: o, observations: n} = createMyGlobTool(e), i = await e.permission.hook("evaluate", e => {
      e.action !== h && e.action !== m || e.source && "tool" === e.source.type && n.set(String(e.source.id), {
        effect: e.effect
      });
    }), a = r.replaceBuiltInTool, l = !0 === a || "object" == typeof a && !0 === a[k], u = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(o), l && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(o, e => (l && (e.name = k), e))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: !0
        },
        input: $,
        output: E,
        execute: async (t, r) => {
          var o, n, i, a, l, u;
          const f = t, d = null !== (o = f.keys) && void 0 !== o ? o : f.key ? [ f.key ] : b, p = null !== (n = process.env.OPENCODE_CONFIG_DIR) && void 0 !== n ? n : s.join(c.homedir(), ".config", "opencode"), h = e.location.directory, m = p === h ? [ h ] : [ p, h ], g = await (async e => {
            const t = [], r = [], o = [];
            for (const n of e) {
              let e;
              try {
                e = await readConfigSource(n);
              } catch (e) {
                o.push(`unreadable config document in ${n}: ${String(e)}`);
                continue;
              }
              e && (t.push(e.entry), r.push(e.source));
            }
            return {
              entries: t,
              sources: r,
              notes: o
            };
          })(m), y = function effectiveTopLevelKeys(e, t) {
            const r = {};
            for (const o of t) r[o] = effectiveTopLevelKey(e, o);
            return r;
          }(g.entries, d), v = function configPermissionRules(e) {
            const t = [];
            for (const r of e) "document" === r.type && t.push(...normalizePermissionRules(r.info.permissions));
            return t;
          }(g.entries), S = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(g.entries), w = [ ...g.notes ], $ = await readPermissionLayers(() => e.agent.list(), null !== (i = f.agent) && void 0 !== i ? i : String(r.agent), () => e.session.get({
            sessionID: r.sessionID
          })), E = void 0 !== $.agent ? $ : {
            ...$,
            config: v
          };
          void 0 !== $.agent && w.push("configured permissions are already merged into the agent rules"), 
          w.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
          w.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
          const k = d.map(e => {
            const t = y[e];
            return {
              key: e,
              value: void 0 === t ? "undefined" : JSON.stringify(t)
            };
          }), N = null !== (a = f.resources) && void 0 !== a ? a : [ "*" ], A = f.action ? effectivePermission(E, f.action, N) : void 0, R = null !== (l = null == A ? void 0 : A.effect) && void 0 !== l ? l : "none", j = (null !== (u = null == A ? void 0 : A.verdicts) && void 0 !== u ? u : []).map(e => {
            var t;
            return {
              resource: e.resource,
              effect: e.effect,
              rule: e.rule ? JSON.stringify(e.rule) : "",
              layer: null !== (t = e.layer) && void 0 !== t ? t : "default"
            };
          }), D = [];
          D.push(`Effective configuration from ${g.entries.length} document(s).`), 0 === g.sources.length && D.push("  (no opencode.json(c) found in the project or global config directory)");
          for (const e of g.sources) D.push(`  - ${e}`);
          D.push(""), D.push("top-level keys (last defined document wins):");
          for (const e of k) D.push(`  ${e.key} = ${e.value}`);
          if (D.push(""), D.push(`configured permission rules (load order, ${v.length}):`), 
          0 === v.length && D.push("  (none)"), v.forEach((e, t) => D.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          D.push(""), D.push(`policy items in evaluation order (earliest loaded first, ${S.length}):`), 
          D.push(0 === S.length ? "  (none)" : `  ${JSON.stringify(S)}`), A) {
            D.push(""), D.push(`permission for action "${f.action}":`), D.push(`  resources: ${JSON.stringify(N)}`), 
            D.push(`  effect: ${R}`);
            for (const e of A.verdicts) D.push(`  ${formatPermissionVerdict(e)}`);
          }
          D.push(""), D.push("notes:");
          for (const e of w) D.push(`  - ${e}`);
          return {
            output: {
              sources: [ ...g.sources ],
              documents: g.entries.length,
              topLevel: k,
              configuredRules: v.map(e => ({
                action: e.action,
                resource: e.resource,
                effect: e.effect
              })),
              policyCount: S.length,
              permissionEffect: R,
              permission: j,
              notes: w
            },
            content: D.join("\n"),
            metadata: {
              documents: g.entries.length,
              keys: d.length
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

exports.default = N;
//# sourceMappingURL=index.cjs.production.min.cjs.map
