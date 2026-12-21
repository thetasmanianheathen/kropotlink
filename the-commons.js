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

    function parametersFor(hostname) {
        const names = new Set();

        for (const rule of blocked) {
            const [name] = rule.split("@", 1);

            if (name) names.add(name);
        }

        // The same rules apply on both sides of the barricades.
        return [...names].filter(name => shouldRemove(name, hostname));
    }

    function globalParameters() {
        return [...blocked].filter(name =>
            !name.includes("@") && !exceptions.has(name)
        );
    }

    function siteHostnames() {
        const hostnames = new Set();

        // Exceptions deserve representation too.
        for (const rule of [...blocked, ...exceptions]) {
            const [name, hostname, extra] = rule.split("@");

            if (!name || !hostname || extra !== undefined) continue;

            // Only accept individual hostnames.
            if (!/^(?:[a-z0-9._-]+|\[[a-f0-9:]+\])$/.test(hostname)) continue;

            hostnames.add(hostname);
        }

        return [...hostnames];
    }

    return {
        shouldRemove,
        parametersFor,
        globalParameters,
        siteHostnames
    };
}

if (typeof module !== "undefined") {
    module.exports = { createRules };
}