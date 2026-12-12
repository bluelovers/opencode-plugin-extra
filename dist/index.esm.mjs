import { Plugin as e } from "@opencode/plugin";

import { Tool as t } from "@opencode/schema/tool";

import { Schema as o } from "effect";

import { globStream as r } from "fast-glob";

import { stat as n, readFile as s } from "node:fs/promises";

import i from "node:path";

import a from "picomatch";

import { parseJSONC as c } from "jsonc-handler";

import l from "node:os";

const u = /*#__PURE__*/ new Set([ "external_directory", "read", "edit" ]), f = {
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
    return void 0 !== (null == t ? void 0 : t.caseInsensitive) ? t.caseInsensitive : u.has(e) ? "win32" === process.platform || "darwin" === process.platform : "win32" === process.platform;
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
  for (const e of s) f[e.effect] > f[i] && (i = e.effect);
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
}({}), p = /*#__PURE__*/ function(e) {
  return e.REPORT = "report", e.LIST = "list", e;
}({});

const toPosixRelative = (e, t) => i.relative(e, t).split(i.sep).join("/"), h = {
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
  const t = e.paths.map(t => toPosixRelative(e.root, t)), o = e.format === p.LIST ? e.paths.map(e => e.split(i.sep).join("/")) : [ e.root.split(i.sep).join("/"), h.search.separator, ...t ];
  return e.truncated ? o.push("", h.search.truncated(t.length)) : 0 === t.length ? o.push(h.search.noFiles) : e.format !== p.LIST && o.push(h.search.total(t.length)), 
  o.join("\n");
}, g = "glob", m = "external_directory", y = /*#__PURE__*/ o.Struct({
  pattern: /*#__PURE__*/ o.Union([ /*#__PURE__*/ o.String.annotate({
    description: "Glob pattern to match files against"
  }), /*#__PURE__*/ o.Array(o.String).annotate({
    description: "Glob patterns to match files against; a path matching any pattern is matched."
  }) ]),
  exclude: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Union([ /*#__PURE__*/ o.String.annotate({
    description: "Glob pattern to exclude from the results"
  }), /*#__PURE__*/ o.Array(o.String).annotate({
    description: "Glob patterns to exclude from the results; a path matching any pattern is excluded."
  }) ])),
  path: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.String.annotate({
    description: "Directory to search. Defaults to the current working directory."
  })),
  hidden: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Boolean.annotate({
    description: "Include hidden files and directories (default: false)."
  })),
  follow: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Boolean.annotate({
    description: "Follow symbolic links (default: false)."
  })),
  limit: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Number.annotate({
    description: "Maximum number of matching files to return (default: 100)"
  })),
  deep: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Number.annotate({
    description: "Maximum directory depth to search relative to the start directory; invalid values fall back to the default (unlimited)."
  })),
  format: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Literals([ p.REPORT, p.LIST ]).annotate({
    description: `Result text format: "${p.REPORT}" (search directory, separator, relative paths, total; default) or "${p.LIST}" (absolute paths, one per line).`
  }))
}), v = /*#__PURE__*/ o.Array(/*#__PURE__*/ o.Struct({
  path: o.String
}));

var w = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}(w || {});

const ruleMatches = (e, t, o) => {
  if (e.action !== t && "*" !== e.action) return !1;
  const r = a(e.resource, {
    dot: !0,
    nonegate: !0
  });
  return o.some(e => r(e));
}, literalDirectoryPrefix = e => {
  const t = [];
  for (const o of e.split(/[/\\]/)) {
    if (!o || /[*?[\]{}()!+@]/.test(o)) break;
    t.push(o);
  }
  return t.join("/");
}, S = {
  [w.VCS]: "the .git directory is always excluded",
  [w.HIDDEN]: "the directory is hidden; pass hidden: true to search dot paths",
  [w.EXCLUDE]: "the directory matches an exclude pattern"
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
}, b = [ "opencode.json", "opencode.jsonc" ], $ = [ "permissions", "policies" ], E = /*#__PURE__*/ o.Struct({
  key: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.String.annotate({
    description: "Single top-level configuration key to resolve."
  })),
  keys: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Array(o.String).annotate({
    description: "Top-level keys to resolve. Defaults to permissions and policies."
  })),
  action: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.String.annotate({
    description: 'Permission action to evaluate, for example "glob" or "edit".'
  })),
  resources: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.Array(o.String).annotate({
    description: 'Resources evaluated against the action. Defaults to ["*"].'
  })),
  agent: /*#__PURE__*/ o.optional(/*#__PURE__*/ o.String.annotate({
    description: "Agent id whose permission rules are used. Defaults to the current session agent."
  }))
}), k = /*#__PURE__*/ o.Struct({
  sources: /*#__PURE__*/ o.Array(o.String),
  documents: o.Number,
  topLevel: /*#__PURE__*/ o.Array(/*#__PURE__*/ o.Struct({
    key: o.String,
    value: o.String
  })),
  configuredRules: /*#__PURE__*/ o.Array(/*#__PURE__*/ o.Struct({
    action: o.String,
    resource: o.String,
    effect: o.String
  })),
  policyCount: o.Number,
  permissionEffect: o.String,
  permission: /*#__PURE__*/ o.Array(/*#__PURE__*/ o.Struct({
    resource: o.String,
    effect: o.String,
    rule: o.String,
    layer: o.String
  })),
  notes: /*#__PURE__*/ o.Array(o.String)
}), readConfigSource = async e => {
  const t = await (async e => {
    let t;
    for (const o of b) {
      const r = i.join(e, o), s = await n(r).catch(() => {});
      null != s && s.isFile() && (t = r);
    }
    return t;
  })(e);
  if (!t) return;
  const o = await s(t, "utf8").catch(() => {});
  if (!o) return;
  const r = c(o);
  return "object" == typeof r && r && !Array.isArray(r) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(r)
    },
    source: t
  } : void 0;
}, N = "glob";

var A = /*#__PURE__*/ e.define({
  id: "opc-arise",
  async setup(e) {
    var o;
    const s = null !== (o = e.options) && void 0 !== o ? o : {};
    if (s.disable) return async () => {};
    const {definition: c, observations: u} = (e => {
      const o = new Map;
      return {
        definition: {
          name: "myglob",
          description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
          options: {
            permission: g,
            codemode: !1
          },
          input: y,
          output: v,
          execute: async (s, c) => {
            var l, u;
            const f = s, h = "undefined" === f.path || "null" === f.path ? void 0 : f.path, y = null != h ? h : ".", v = null !== (l = f.hidden) && void 0 !== l && l, b = null !== (u = f.follow) && void 0 !== u && u, $ = "number" == typeof (E = f.limit) && Number.isFinite(E) && E > 0 ? Math.floor(E) : 100;
            var E;
            const k = (e => "number" == typeof e && Number.isFinite(e) && e >= 0 ? Math.floor(e) : void 0)(f.deep), N = (e => e === p.LIST ? p.LIST : p.REPORT)(f.format), A = normalizePatterns(f.pattern), R = normalizePatterns(f.exclude);
            if (0 === A.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
            if (A.length > 1 && A.some(e => i.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
            const j = [ ...A, y ], D = String(c.id), I = {
              root: y,
              path: h,
              hidden: v,
              follow: b,
              limit: $
            }, authorize = async (r, n, s) => {
              o.delete(D);
              try {
                await e.permission.assert({
                  sessionID: c.sessionID,
                  agent: c.agent,
                  source: {
                    type: "tool",
                    messageID: c.messageID,
                    id: c.id
                  },
                  action: r,
                  resources: [ ...n ],
                  ...s ? {
                    save: [ ...s ]
                  } : {},
                  metadata: I
                });
              } catch (s) {
                if (!(e => "Tool.Error" === asRecordEnsure(e)._tag)(s)) throw s;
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
                  })(o), f = (null == r ? void 0 : r.effect) === d.ASK ? d.ASK : (null == r ? void 0 : r.effect) === d.DENY ? d.DENY : u.feedback ? d.ASK : u.rules.length > 0 ? d.DENY : d.UNKNOWN, p = await readPermissionLayers(() => e.agent.list(), String(i.agent), () => e.session.get({
                    sessionID: i.sessionID
                  })), h = [ ...null !== (a = p.agent) && void 0 !== a ? a : [], ...null !== (c = p.session) && void 0 !== c ? c : [] ], g = effectivePermission(p, n, s), m = g.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
                  let y = u.rules.filter(e => ruleMatches(e, n, s));
                  return 0 === y.length && (y = h.filter(e => ruleMatches(e, n, s))), 0 === y.length && (y = m), 
                  0 === y.length && (y = u.rules), new t.Error({
                    message: formatRejectionMessage({
                      trigger: f,
                      action: n,
                      resources: s,
                      rules: y,
                      reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
                      feedback: u.feedback,
                      effective: g.effect
                    }),
                    error: o.error,
                    metadata: {
                      action: n,
                      resources: [ ...s ],
                      trigger: f,
                      rules: [ ...y ],
                      effective: g.effect,
                      verdicts: [ ...g.verdicts ]
                    }
                  });
                })(s, o.get(D), r, n, c);
              }
            }, P = i.resolve(e.location.directory, y), x = await n(P).catch(() => {});
            if (!x) throw new Error(`Search path does not exist: ${y}`);
            if (!x.isDirectory()) throw new Error(`Search path is not a directory: ${y}`);
            const assertSearchable = (t, o) => {
              const r = ((e, t, o, r, n) => {
                const s = toPosixRelative(e, o).split("/");
                if (s.some(e => ".git" === e)) return w.VCS;
                if (!r && s.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return w.HIDDEN;
                if (n.length > 0) {
                  const e = toPosixRelative(t, o);
                  if (n.some(t => {
                    const o = a(t, {
                      dot: !0,
                      nonegate: !0
                    });
                    return o(e) || o(`${e}/**`);
                  })) return w.EXCLUDE;
                }
              })(e.location.directory, P, t, v, R);
              if (r) throw new Error(`Search path is ignored: ${o} (${S[r]})`);
            };
            assertSearchable(P, y);
            for (const e of A) {
              const t = literalDirectoryPrefix(e);
              if (!t) continue;
              const o = i.isAbsolute(t) || "." === y ? t : `${y}/${t}`;
              assertSearchable(i.resolve(P, t), o);
            }
            ((e, t) => {
              const o = i.relative(t, e);
              return "" !== o && (o.startsWith("..") || i.isAbsolute(o));
            })(P, e.location.directory) && await authorize(m, [ P.split(i.sep).join("/") ]), 
            await authorize(g, j, [ "*" ]);
            const L = [];
            let O = !1;
            for await (const e of async function* search(e, t) {
              const {patterns: o, excludes: n, hidden: s, follow: i, deep: a} = t;
              try {
                const t = r(o, {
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
                throw new Error(`Invalid glob in pattern ${o.join(", ")}: ${String(e)}`);
              }
            }(P, {
              patterns: A,
              excludes: R,
              hidden: v,
              follow: b,
              deep: k
            })) {
              if (L.length >= $) {
                O = !0;
                break;
              }
              L.push(e.path);
            }
            const T = L.sort();
            return {
              output: T.map(t => ({
                path: toPosixRelative(e.location.directory, t)
              })),
              content: formatSearchContent({
                root: P,
                paths: T,
                truncated: O,
                format: N
              }),
              metadata: {
                count: T.length,
                truncated: O
              }
            };
          }
        },
        observations: o
      };
    })(e), f = await e.permission.hook("evaluate", e => {
      e.action !== g && e.action !== m || e.source && "tool" === e.source.type && u.set(String(e.source.id), {
        effect: e.effect
      });
    }), h = s.replaceBuiltInTool, b = !0 === h || "object" == typeof h && !0 === h[N], A = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(c), b && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(c, e => (b && (e.name = N), e))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: !0
        },
        input: E,
        output: k,
        execute: async (t, o) => {
          var r, n, s, a, c, u;
          const f = t, d = null !== (r = f.keys) && void 0 !== r ? r : f.key ? [ f.key ] : $, p = null !== (n = process.env.OPENCODE_CONFIG_DIR) && void 0 !== n ? n : i.join(l.homedir(), ".config", "opencode"), h = e.location.directory, g = p === h ? [ h ] : [ p, h ], m = await (async e => {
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
          })(g), y = function effectiveTopLevelKeys(e, t) {
            const o = {};
            for (const r of t) o[r] = effectiveTopLevelKey(e, r);
            return o;
          }(m.entries, d), v = function configPermissionRules(e) {
            const t = [];
            for (const o of e) "document" === o.type && t.push(...normalizePermissionRules(o.info.permissions));
            return t;
          }(m.entries), w = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(m.entries), S = [ ...m.notes ], b = await readPermissionLayers(() => e.agent.list(), null !== (s = f.agent) && void 0 !== s ? s : String(o.agent), () => e.session.get({
            sessionID: o.sessionID
          })), E = void 0 !== b.agent ? b : {
            ...b,
            config: v
          };
          void 0 !== b.agent && S.push("configured permissions are already merged into the agent rules"), 
          S.push('saved "Allow always" rules are not readable from the plugin API; they only settle ask'), 
          S.push("managed, integration, wellknown and overlay sources are not discovered; only project and global opencode.json(c) are read");
          const k = d.map(e => {
            const t = y[e];
            return {
              key: e,
              value: void 0 === t ? "undefined" : JSON.stringify(t)
            };
          }), N = null !== (a = f.resources) && void 0 !== a ? a : [ "*" ], A = f.action ? effectivePermission(E, f.action, N) : void 0, R = null !== (c = null == A ? void 0 : A.effect) && void 0 !== c ? c : "none", j = (null !== (u = null == A ? void 0 : A.verdicts) && void 0 !== u ? u : []).map(e => {
            var t;
            return {
              resource: e.resource,
              effect: e.effect,
              rule: e.rule ? JSON.stringify(e.rule) : "",
              layer: null !== (t = e.layer) && void 0 !== t ? t : "default"
            };
          }), D = [];
          D.push(`Effective configuration from ${m.entries.length} document(s).`), 0 === m.sources.length && D.push("  (no opencode.json(c) found in the project or global config directory)");
          for (const e of m.sources) D.push(`  - ${e}`);
          D.push(""), D.push("top-level keys (last defined document wins):");
          for (const e of k) D.push(`  ${e.key} = ${e.value}`);
          if (D.push(""), D.push(`configured permission rules (load order, ${v.length}):`), 
          0 === v.length && D.push("  (none)"), v.forEach((e, t) => D.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          D.push(""), D.push(`policy items in evaluation order (earliest loaded first, ${w.length}):`), 
          D.push(0 === w.length ? "  (none)" : `  ${JSON.stringify(w)}`), A) {
            D.push(""), D.push(`permission for action "${f.action}":`), D.push(`  resources: ${JSON.stringify(N)}`), 
            D.push(`  effect: ${R}`);
            for (const e of A.verdicts) D.push(`  ${formatPermissionVerdict(e)}`);
          }
          D.push(""), D.push("notes:");
          for (const e of S) D.push(`  - ${e}`);
          return {
            output: {
              sources: [ ...m.sources ],
              documents: m.entries.length,
              topLevel: k,
              configuredRules: v.map(e => ({
                action: e.action,
                resource: e.resource,
                effect: e.effect
              })),
              policyCount: w.length,
              permissionEffect: R,
              permission: j,
              notes: S
            },
            content: D.join("\n"),
            metadata: {
              documents: m.entries.length,
              keys: d.length
            }
          };
        }
      }))(e));
    });
    return async () => {
      await A.dispose(), await f.dispose();
    };
  }
});

export { A as default };
//# sourceMappingURL=index.esm.mjs.map
