// The commons belong to everyone.

function parseRuleList(text) {
    const rules = new Set();

    for (const line of text.split("\n")) {
        const rule = line.trim().toLowerCase();

        if (!rule || rule.startsWith("#")) continue;

        rules.add(rule);
    }

    return rules;
}

function createRules(blocklist, exceptionList) {
    const blocked = parseRuleList(blocklist);
    const exceptions = parseRuleList(exceptionList);

    function shouldRemove(parameter, hostname) {
        // A literal @ in a parameter name could be mistaken for a site rule.
        if (parameter.includes("@")) return false;

        const name = parameter.toLowerCase();
        const siteRule = `${name}@${hostname.toLowerCase()}`;

        if (exceptions.has(name) || exceptions.has(siteRule)) return false;

        return blocked.has(name) || blocked.has(siteRule);
    }

    return { shouldRemove };
}

if (typeof module !== "undefined") {
    module.exports = { createRules };
}