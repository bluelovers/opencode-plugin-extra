export function overrideOpenCodeToolDefinition(definition, override) {
    if (typeof override === 'function') {
        return override(definition);
    }
    return {
        ...definition,
        ...override,
    };
}
//# sourceMappingURL=plugints.js.map