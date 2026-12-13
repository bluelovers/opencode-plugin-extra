import { Plugin as e } from "@opencode/plugin";

import { Tool as t } from "@opencode/schema/tool";

import { globStream as o } from "fast-glob";

import { stat as r, readFile as n } from "node:fs/promises";

import i from "node:path";

import s from "picomatch";

import { Schema as a } from "effect";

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
    const e = asRecordEnsure(o), r = e.action, n = e.resource, i = e.effect;
    "string" == typeof r && ("allow" !== i && "ask" !== i && "deny" !== i || t.push({
      action: r,
      resource: "string" == typeof n ? n : "*",
      effect: i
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
  let i = 0, s = 0, a = -1, c = 0;
  for (;s < n.length; ) if (i < r.length && r.charAt(i) === n.charAt(s)) i += 1, s += 1; else if (i < r.length && "*" === r.charAt(i)) a = i, 
  c = s, i += 1; else {
    if (-1 === a) return !1;
    i = a + 1, c += 1, s = c;
  }
  for (;i < r.length && "*" === r.charAt(i); ) i += 1;
  return i === r.length;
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
  }(t, r), i = o.map(o => function evaluateResource(e, t, o, r) {
    var n, i, s;
    const a = [ ...(null !== (n = e.agent) && void 0 !== n ? n : []).map(e => [ e, "agent" ]), ...(null !== (i = e.config) && void 0 !== i ? i : []).map(e => [ e, "config" ]), ...(null !== (s = e.session) && void 0 !== s ? s : []).map(e => [ e, "session" ]) ];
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
        const i = n[e];
        if (matchesPermissionRule(i, t, o, r)) {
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
  }(e, t, o, n));
  let s = "allow";
  for (const e of i) f[e.effect] > f[s] && (s = e.effect);
  return {
    effect: s,
    verdicts: i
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
}, m = "glob", g = "external_directory", y = /*#__PURE__*/ a.Struct({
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
  format: /*#__PURE__*/ a.optional(/*#__PURE__*/ a.Literals([ p.REPORT, p.LIST ]).annotate({
    description: `Result text format: "${p.REPORT}" (search directory, separator, relative paths, total; default) or "${p.LIST}" (absolute paths, one per line).`
  }))
}), v = /*#__PURE__*/ a.Array(/*#__PURE__*/ a.Struct({
  path: a.String
})), resolveIntegerOption = (e, t) => "number" == typeof e && Number.isFinite(e) && t(e) ? Math.floor(e) : void 0, filterStringItems = e => e.filter(e => "string" == typeof e), resolveDeep = e => resolveIntegerOption(e, e => e >= 0);

var w = /*#__PURE__*/ function(e) {
  return e.VCS = "vcs", e.HIDDEN = "hidden", e.EXCLUDE = "exclude", e;
}(w || {});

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
        const e = filterStringItems(t);
        return e.length > 0 && e.length === t.length ? e : void 0;
      }
      return "string" == typeof t ? [ t ] : void 0;
    } catch {
      return;
    }
  })(e)) && void 0 !== t ? t : [ e ] : Array.isArray(e) ? filterStringItems(e) : [];
}, resolveFormat = e => e === p.LIST ? p.LIST : p.REPORT, b = [ "opencode.json", "opencode.jsonc" ], E = [ "permissions", "policies" ], $ = /*#__PURE__*/ a.Struct({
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
}), k = /*#__PURE__*/ a.Struct({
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
    for (const o of b) {
      const n = i.join(e, o), s = await r(n).catch(() => {});
      null != s && s.isFile() && (t = n);
    }
    return t;
  })(e);
  if (!t) return;
  const o = await n(t, "utf8").catch(() => {});
  if (!o) return;
  const s = c(o);
  return "object" == typeof s && s && !Array.isArray(s) ? {
    entry: {
      type: "document",
      path: t,
      info: asRecordEnsure(s)
    },
    source: t
  } : void 0;
}, D = "glob";

var A = /*#__PURE__*/ e.define({
  id: "opc-arise",
  async setup(e) {
    var n;
    const s = null !== (n = e.options) && void 0 !== n ? n : {};
    if (s.disable) return async () => {};
    const {definition: a, observations: c} = (e => {
      const n = new Map;
      return {
        definition: {
          name: "myglob",
          description: 'Search file paths using a glob pattern (examples: "**/*.ts", "src/**/*.tsx"). ',
          options: {
            permission: m,
            codemode: !1
          },
          input: y,
          output: v,
          execute: async (s, a) => {
            const c = (e => {
              var t, o, r, n;
              const {path: i, ...s} = e, a = "undefined" === i || "null" === i ? void 0 : i;
              return {
                ...s,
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
            })(s), l = c.path;
            if (0 === c.pattern.length) throw new Error("Invalid pattern: expected a non-empty string or an array of glob strings.");
            if (c.pattern.length > 1 && c.pattern.some(e => i.isAbsolute(e))) throw new Error("Invalid pattern: an absolute pattern must be a single string or an array with exactly one value.");
            const u = [ ...c.pattern, l ], f = String(a.id), p = {
              root: l,
              path: c.path,
              hidden: c.hidden,
              follow: c.follow,
              limit: c.limit
            }, authorize = async (o, r, i) => {
              n.delete(f);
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
                  ...i ? {
                    save: [ ...i ]
                  } : {},
                  metadata: p
                });
              } catch (i) {
                if ("Tool.Error" !== asRecordEnsure(i)._tag) throw i;
                throw await (async (o, r, n, i, s) => {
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
                  })(o), f = (null == r ? void 0 : r.effect) === d.ASK ? d.ASK : (null == r ? void 0 : r.effect) === d.DENY ? d.DENY : u.feedback ? d.ASK : u.rules.length > 0 ? d.DENY : d.UNKNOWN, p = await readPermissionLayers(() => e.agent.list(), String(s.agent), () => e.session.get({
                    sessionID: s.sessionID
                  })), h = [ ...null !== (a = p.agent) && void 0 !== a ? a : [], ...null !== (c = p.session) && void 0 !== c ? c : [] ], m = effectivePermission(p, n, i), g = m.verdicts.flatMap(e => e.rule ? [ e.rule ] : []);
                  let y = u.rules.filter(e => ruleMatches(e, n, i));
                  return 0 === y.length && (y = h.filter(e => ruleMatches(e, n, i))), 0 === y.length && (y = g), 
                  0 === y.length && (y = u.rules), new t.Error({
                    message: formatRejectionMessage({
                      trigger: f,
                      action: n,
                      resources: i,
                      rules: y,
                      reason: null !== (l = u.reason) && void 0 !== l ? l : u.message,
                      feedback: u.feedback,
                      effective: m.effect
                    }),
                    error: o.error,
                    metadata: {
                      action: n,
                      resources: [ ...i ],
                      trigger: f,
                      rules: [ ...y ],
                      effective: m.effect,
                      verdicts: [ ...m.verdicts ]
                    }
                  });
                })(i, n.get(f), o, r, a);
              }
            }, h = i.resolve(e.location.directory, l), y = await r(h).catch(() => {});
            if (!y) throw new Error(`Search path does not exist: ${l}`);
            if (!y.isDirectory()) throw new Error(`Search path is not a directory: ${l}`);
            const assertSearchable = (t, o) => {
              const r = ((e, t, o, r, n) => {
                const i = toPosixRelative(e, o).split("/");
                if (i.some(e => ".git" === e)) return w.VCS;
                if (!r && i.some(e => e.startsWith(".") && "." !== e && ".." !== e)) return w.HIDDEN;
                if (n.length > 0) {
                  const e = toPosixRelative(t, o);
                  if (n.some(t => {
                    const o = createGlobMatcher(t);
                    return o(e) || o(`${e}/**`);
                  })) return w.EXCLUDE;
                }
              })(e.location.directory, h, t, c.hidden, c.exclude);
              if (r) throw new Error(`Search path is ignored: ${o} (${S[r]})`);
            };
            assertSearchable(h, l);
            for (const e of c.pattern) {
              const t = literalDirectoryPrefix(e);
              if (!t) continue;
              const o = i.isAbsolute(t) || "." === l ? t : `${l}/${t}`;
              assertSearchable(i.resolve(h, t), o);
            }
            ((e, t) => {
              const o = i.relative(t, e);
              return "" !== o && (o.startsWith("..") || i.isAbsolute(o));
            })(h, e.location.directory) && await authorize(g, [ h.split(i.sep).join("/") ]), 
            await authorize(m, u, [ "*" ]);
            const v = [];
            let b = !1;
            for await (const e of async function* search(e, t) {
              const {pattern: r, exclude: n, hidden: i, follow: s, deep: a} = t;
              try {
                let c = {
                  cwd: e,
                  absolute: !0,
                  dot: i,
                  followSymbolicLinks: s,
                  suppressErrors: !0,
                  objectMode: !0,
                  ignore: [ "**/.git/**", ...i ? [] : [ "**/.*" ], ...n ],
                  unique: !0,
                  markDirectories: !0
                };
                "number" == typeof a && (c.deep = a), t.noShowFiles && t.showDirectories ? c.onlyDirectories = !0 : t.noShowFiles || t.showDirectories || (c.onlyFiles = !0);
                const l = o(r, c);
                for await (const e of l) yield e;
              } catch (e) {
                throw new Error(`Invalid glob in pattern ${r.join(", ")}: ${String(e)}`);
              }
            }(h, c)) {
              if (v.length >= c.limit) {
                b = !0;
                break;
              }
              v.push(e.path);
            }
            const E = v.sort();
            return {
              output: E.map(t => ({
                path: toPosixRelative(e.location.directory, t)
              })),
              content: formatSearchContent({
                root: h,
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
        observations: n
      };
    })(e), u = await e.permission.hook("evaluate", e => {
      e.action !== m && e.action !== g || e.source && "tool" === e.source.type && c.set(String(e.source.id), {
        effect: e.effect
      });
    }), f = s.replaceBuiltInTool, p = !0 === f || "object" == typeof f && !0 === f[D], h = await e.tool.transform(t => {
      t.namespace({
        name: "arise",
        description: "Arise namespace"
      }), t.add(a), p && t.add(function overrideOpenCodeToolDefinition(e, t) {
        return "function" == typeof t ? t(e) : {
          ...e,
          ...t
        };
      }(a, e => (p && (e.name = D), e))), t.add((e => ({
        name: "effective_value",
        description: "Report effective configuration values: top-level keys (last defined document wins), policy evaluation order (earliest loaded first), and the permission verdict for an action. Reads only the project and global opencode.json(c) documents.",
        options: {
          codemode: !0
        },
        input: $,
        output: k,
        execute: async (t, o) => {
          var r, n, s, a, c, u;
          const f = t, d = null !== (r = f.keys) && void 0 !== r ? r : f.key ? [ f.key ] : E, p = null !== (n = process.env.OPENCODE_CONFIG_DIR) && void 0 !== n ? n : i.join(l.homedir(), ".config", "opencode"), h = e.location.directory, m = p === h ? [ h ] : [ p, h ], g = await (async e => {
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
          }(g.entries, d), v = function configPermissionRules(e) {
            const t = [];
            for (const o of e) "document" === o.type && t.push(...normalizePermissionRules(o.info.permissions));
            return t;
          }(g.entries), w = function effectivePolicies(e) {
            return e.flatMap(e => {
              var t;
              return "document" === e.type && null !== (t = e.info.policies) && void 0 !== t ? t : [];
            });
          }(g.entries), S = [ ...g.notes ], b = await readPermissionLayers(() => e.agent.list(), null !== (s = f.agent) && void 0 !== s ? s : String(o.agent), () => e.session.get({
            sessionID: o.sessionID
          })), $ = void 0 !== b.agent ? b : {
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
          }), D = null !== (a = f.resources) && void 0 !== a ? a : [ "*" ], A = f.action ? effectivePermission($, f.action, D) : void 0, N = null !== (c = null == A ? void 0 : A.effect) && void 0 !== c ? c : "none", R = (null !== (u = null == A ? void 0 : A.verdicts) && void 0 !== u ? u : []).map(e => {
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
          if (j.push(""), j.push(`configured permission rules (load order, ${v.length}):`), 
          0 === v.length && j.push("  (none)"), v.forEach((e, t) => j.push(`  ${t + 1}. ${JSON.stringify(e)}`)), 
          j.push(""), j.push(`policy items in evaluation order (earliest loaded first, ${w.length}):`), 
          j.push(0 === w.length ? "  (none)" : `  ${JSON.stringify(w)}`), A) {
            j.push(""), j.push(`permission for action "${f.action}":`), j.push(`  resources: ${JSON.stringify(D)}`), 
            j.push(`  effect: ${N}`);
            for (const e of A.verdicts) j.push(`  ${formatPermissionVerdict(e)}`);
          }
          j.push(""), j.push("notes:");
          for (const e of S) j.push(`  - ${e}`);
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
              policyCount: w.length,
              permissionEffect: N,
              permission: R,
              notes: S
            },
            content: j.join("\n"),
            metadata: {
              documents: g.entries.length,
              keys: d.length
            }
          };
        }
      }))(e));
    });
    return async () => {
      await h.dispose(), await u.dispose();
    };
  }
});

export { A as default };
//# sourceMappingURL=index.esm.mjs.map
