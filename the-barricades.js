// ¡A las barricadas!

// Recognise ordinary and URL-encoded letters.
function encodedName(name) {
    return [...name.toLowerCase()].map(letter => {
        const lower = letter.charCodeAt(0).toString(16);
        const upper = letter.toUpperCase().charCodeAt(0).toString(16);

        // For example, u and U are %75 and %55.
        const hex = lower === upper
            ? lower
            : `[${upper[0]}${lower[0]}]${lower[1]}`;

        return `(?:${letter}|%${hex})`;
    }).join("");
}

// Build substitutions for global rules or one exact origin.
function parameterSubstitutions(name, origin) {
    if (origin === undefined) return querySubstitutions(name);

    let site;
    try {
        site = new URL(origin);
    } catch {
        return [];
    }

    if (!["http:", "https:"].includes(site.protocol) ||
        site.hostname.includes("*") || origin !== site.origin) {
        return [];
    }

    return querySubstitutions(name, {
        prefix: origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        restore: origin,
        path: site.port ? "/" : "(?::[0-9]+)?/"
    });
}

function querySubstitutions(name, {
    prefix = "", restore = prefix, path = "", splitCampaign = false
} = {}) {
    // Keep regular expression syntax out of rule names.
    if (typeof name !== "string" || !/^[a-z0-9_-]+$/i.test(name)) return [];

    const page = path ? path + "[^?#]*" : "[^?#]+";
    const laterPage = path ? path + "[^#]*" : page;
    const start = "^" + prefix + "(";
    const query = start + laterPage + "[?][^#]*";
    const value = "(?:=[^&#]*)?";
    const pair = encodedName(name) + value;
    const keep = restore + "\\1";

    function redirect(regexFilter, regexSubstitution = keep) {
        return { regexFilter, regexSubstitution };
    }

    // The only parameter, or the first of several.
    const patterns = [
        redirect(start + page + ")[?]" + pair + "$"),
        redirect(start + page + "[?])" + pair + "&")
    ];

    // A long port pushes the combined later-field expression over RE2's limit.
    if (splitCampaign && name.toLowerCase() === "utm_campaign") {
        const tail = encodedName("tm_campaign") + value;
        patterns.push(
            redirect(query + ")&u" + tail + "(&|$)", keep + "\\2"),
            redirect(query + ")&%[57]5" + tail + "$"),
            redirect(query + "&)%[57]5" + tail + "&")
        );
    } else {
        patterns.push(redirect(query + ")&" + pair + "(&|$)", keep + "\\2"));
    }
    return patterns;
}

// Some papers must pass through the barricades untouched.
function signedUrlFilters() {
    const start = "^[^?#]*[?](?:[^&#]*&)*";
    const end = "(?:[=&#]|$)";

    const sig = encodedName("sig");
    const hmac = encodedName("hmac");
    const signature = encodedName("signature");

    // Keep the longer encoded expression separate for RE2.
    return [
        `${start}(?:${sig}|${hmac}|[^&#=]*signature)${end}`,
        `${start}[^&#=]*${signature}${end}`
    ];
}

function buildNavigationRules(rules, settings) {
    const generated = [];
    const origins = new Set(settings.origins);

    const allSites = origins.has("https://*/*") &&
                     origins.has("http://*/*");

    function addRule(priority, action, condition) {
        generated.push({
            id: generated.length + 1,
            priority,
            action,
            condition: {
                ...condition,
                resourceTypes: ["main_frame"],
                requestMethods: ["get"]
            }
        });
    }

    function addRedirect(origin, removeParams, priority, anyPortHost = null) {
        if (removeParams.length === 0) return;

        const condition = {
            urlFilter: `|${origin}/*?`
        };

        // An unspecified port permits all ports on this website.
        if (anyPortHost) {
            condition.urlFilter = `|${origin}^*?`;
            condition.requestDomains = [anyPortHost];
        }

        addRule(
            priority,
            {
                type: "redirect",
                redirect: {
                    transform: {
                        queryTransform: {
                            removeParams
                        }
                    }
                }
            },
            condition
        );
    }

    let sharedGuardAdded = false;

    function addFallbacks(parameters, origin, hasException = false) {
        if (settings.includeFallbacks !== true) return;

        const patterns = parameters.flatMap(name =>
            parameterSubstitutions(name, origin)
        );
        if (!patterns.length) return;

        const scope = origin === undefined
            ? {}
            : { requestDomains: [new URL(origin).hostname] };
        addSubstitutions(patterns, scope, hasException ? origin : undefined);
    }

    function addSubstitutions(patterns, scope, origin) {
        const hasException = origin !== undefined;

        // Sites with exceptions must clean only their permitted names.
        // Their guard must also stay on the exact site.
        if (hasException || !sharedGuardAdded) {
            const prefix = hasException
                ? origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[:/]"
                : "";

            const key = String.raw`[\x2D-\x39\x5F-\x7A]*[A-Z%]`;
            const regexFilter = "^" + prefix + "[^?#]*[?](?:[^#]*&)?" +
                key + "(?:[^#]*&" + key + "){7}";

            // At equal priority an allow beats a redirect.
            addRule(hasException ? 4 : 2, { type: "allow" }, {
                regexFilter,
                isUrlFilterCaseSensitive: true
            });

            if (!hasException) sharedGuardAdded = true;
        }

        for (const { regexFilter, regexSubstitution } of patterns) {
            addRule(hasException ? 4 : 1, {
                type: "redirect",
                redirect: { regexSubstitution }
            }, {
                ...scope,
                regexFilter,
                isUrlFilterCaseSensitive: false
            });
        }
    }

    function sharedSubstitutions(name, site) {
        return querySubstitutions(name, {
            prefix: site.protocol + "//",
            path: site.port ? `[^/]+:${site.port}/` : "",
            splitCampaign: site.port.length >= 4
        });
    }

    function addCustomSites() {
        const maxDepth = 8;
        const hosts = new Set();
        const groups = new Map();

        for (const pattern of origins) {
            let site;
            try {
                site = new URL(pattern);
            } catch {
                continue;
            }

            const { protocol, hostname, port, origin } = site;
            if (!["http:", "https:"].includes(protocol)) continue;
            if (hostname.includes("*") || pattern !== origin + "/*") continue;

            const parameters = rules.parametersFor(hostname);
            addRedirect(origin, parameters, 3, port ? null : hostname);
            if (settings.includeFallbacks !== true) continue;

            hosts.add(hostname);
            const depth = hostname.split(".").length;
            const dnsName = /^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(hostname);
            const ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
            if (!dnsName || ipv4 || depth > maxDepth) {
                addFallbacks(parameters, origin);
                continue;
            }

            // Only share a name among sites with the same scheme and port.
            for (const name of parameters) {
                const key = JSON.stringify([protocol, port, depth, name]);
                if (!groups.has(key)) {
                    groups.set(key, { site, depth, name, domains: [] });
                }
                groups.get(key).domains.push(hostname);
            }
        }

        // A listed child must follow its own permissions and exceptions.
        const children = new Map();
        for (const host of hosts) {
            const labels = host.split(".");
            for (let n = 2; n < labels.length && n <= maxDepth; n++) {
                const parent = labels.slice(-n).join(".");
                if (!hosts.has(parent)) continue;
                if (!children.has(parent)) children.set(parent, []);
                children.get(parent).push(host);
            }
        }

        const scopes = new Map();
        for (const { site, depth, name, domains } of groups.values()) {
            if (domains.length === 1) {
                addFallbacks([name], site.origin);
                continue;
            }

            const patterns = sharedSubstitutions(name, site);
            if (!patterns.length) continue;

            const key = JSON.stringify(domains);
            if (!scopes.has(key)) {
                const scope = { requestDomains: domains };
                const excluded = domains.flatMap(host => children.get(host) ?? []);
                if (excluded.length) scope.excludedRequestDomains = excluded;

                // requestDomains includes subdomains. Leave those and
                // URLs containing credentials alone.
                addRule(2, { type: "allow" }, {
                    ...scope,
                    regexFilter: `^https?://(?:[^/]*@|(?:[^./]*[.]){${depth}})`,
                    isUrlFilterCaseSensitive: false
                });
                scopes.set(key, scope);
            }
            addSubstitutions(patterns, scopes.get(key));
        }
    }

    const previewAll = allSites && settings.includeFallbacks === true;
    const protection = previewAll ? 5 : 4;

    function addAllSites() {
        const general = rules.globalParameters();
        const exempt = new Set(settings.exemptSites);
        const hostnames = new Set([...rules.siteHostnames(), ...exempt]);

        // One set of global substitutions covers both schemes.
        addFallbacks(general);

        for (const scheme of ["http", "https"]) {
            addRedirect(scheme + "://*", general, previewAll ? 3 : 1);

            for (const hostname of hostnames) {
                if (!/^(?:[a-z0-9._-]+|\[[a-f0-9:]+\])$/.test(hostname)) {
                    continue;
                }

                const origin = scheme + "://" + hostname;
                const site = { urlFilter: "|" + origin + "^*?" };

                if (exempt.has(hostname)) {
                    addRule(protection, { type: "allow" }, site);
                    continue;
                }

                const parameters = rules.parametersFor(hostname);
                const hasException = general.some(
                    name => !parameters.includes(name)
                );

                if (hasException && previewAll) {
                    // A bulk rule can hide a urlFilter even when it removes
                    // nothing. Keep this exception with the regex fallbacks.
                    const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

                    addRule(3, { type: "allow" }, {
                        regexFilter: "^" + escaped + "(?::[0-9]+)?/[^?#]*[?]",
                        isUrlFilterCaseSensitive: false
                    });
                } else if (hasException) {
                    addRule(2, { type: "allow" }, site);
                }

                const priority = previewAll ? (hasException ? 5 : 4) : 3;
                addRedirect(origin, parameters, priority);
                addRedirect(origin + ":*", parameters, priority);

                // Reuse global substitutions unless the exception blocks them.
                const local = hasException
                    ? parameters
                    : parameters.filter(name => !general.includes(name));

                addFallbacks(local, origin, hasException);
            }
        }
    }

    if (allSites) {
        addAllSites();
    } else {
        addCustomSites();
    }

    if (!generated.some(rule => rule.action.type === "redirect")) {
        return [];
    }

    // Signed URLs and Reload once win any tie with a redirect.
    for (const regexFilter of signedUrlFilters()) {
        addRule(protection, { type: "allow" }, {
            regexFilter,
            isUrlFilterCaseSensitive: false
        });
    }

    return generated;
}

// A temporary right of passage through the barricades.
function buildReloadRule(id, tabId, address) {
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) return null;
    if (!Number.isInteger(tabId) || tabId < 0 || tabId > 2147483647) return null;

    let url;

    try {
        url = new URL(address);
    } catch {
        return null;
    }

    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.username || url.password) return null;

    // Fragments stay in the browser.
    url.hash = "";

    const condition = {
        tabIds: [tabId],
        resourceTypes: ["main_frame"],
        requestMethods: ["get"],
        isUrlFilterCaseSensitive: true
    };

    // Don't mistake ordinary characters for filtering instructions.
    if (/[*^|]/.test(url.href)) {
        const escaped = url.href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        condition.regexFilter = `^${escaped}$`;
    } else {
        condition.urlFilter = `|${url.href}|`;
    }

    return {
        id,
        priority: 5,
        action: { type: "allow" },
        condition
    };
}

// Every strike gets its own right of passage.
const firstReloadRuleId = 1_000_000;
let nextReloadRuleId = firstReloadRuleId;

// Recognise our temporary rights of passage.
function isReloadRule(rule) {
    if (!Number.isInteger(rule.id)) return false;
    if (rule.id < firstReloadRuleId) return false;
    if (rule.priority !== 5) return false;
    if (rule.action?.type !== "allow") return false;

    const condition = rule.condition;
    if (!condition) return false;

    const {
        tabIds,
        resourceTypes,
        requestMethods,
        urlFilter,
        regexFilter
    } = condition;

    if (tabIds?.length !== 1) return false;
    if (!Number.isInteger(tabIds[0]) || tabIds[0] < 0) return false;

    if (resourceTypes?.length !== 1 ||
        resourceTypes[0] !== "main_frame") return false;

    if (requestMethods?.length !== 1 ||
        requestMethods[0] !== "get") return false;

    if (condition.isUrlFilterCaseSensitive !== true) return false;

    if (typeof urlFilter === "string") {
        return /^\|https?:\/\/.+\|$/.test(urlFilter);
    }

    if (typeof regexFilter === "string") {
        return /^\^https?:\/\/.+\$$/.test(regexFilter);
    }

    return false;
}

// Retry cleanup only. Never repeat the reload itself.
async function retryReloadCleanup(operation) {
    let lastError;

    for (const delay of [0, 0, 250, 1000]) {
        if (delay) {
            await new Promise(resolve => setTimeout(resolve, delay));
        }

        try {
            return await operation();
        } catch (error) {
            lastError = error;
        }
    }

    throw lastError;
}

async function withReloadRule(tabId, address, run,
    dnr = chrome.declarativeNetRequest) {

    const rule = buildReloadRule(
        nextReloadRuleId++, tabId, address
    );

    if (!rule) return false;

    // Only dismantle barricades we successfully erected.
    await dnr.updateSessionRules({ addRules: [rule] });

    try {
        return await run();
    } finally {
        await retryReloadCleanup(() =>
            dnr.updateSessionRules({ removeRuleIds: [rule.id] })
        );
    }
}

// Clear abandoned exemptions before any new strikes begin.
async function clearAbandonedReloadRules(
    dnr = chrome.declarativeNetRequest
) {
    const rules = await retryReloadCleanup(() => dnr.getSessionRules());

    const removeRuleIds = rules
        .filter(isReloadRule)
        .map(rule => rule.id);

    if (removeRuleIds.length === 0) return 0;

    await retryReloadCleanup(() =>
        dnr.updateSessionRules({ removeRuleIds })
    );

    return removeRuleIds.length;
}

// Compare JSON data without depending on the order of object keys.
function sameRuleData(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;

    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length &&
        keys.every(key => Object.hasOwn(b, key) && sameRuleData(a[key], b[key]));
}

// Reserve IDs 200000–299999 for incoming URL rules.
async function refreshNavigationRules(
    rules, settings, dnr = chrome.declarativeNetRequest
) {
    const firstId = 200_000;
    const lastId = 299_999;

    const generated = buildNavigationRules(rules, settings);
    const existing = await dnr.getDynamicRules();
    const installed = new Map();
    let otherRegexes = 0;

    for (const rule of existing) {
        if (rule.id >= firstId && rule.id <= lastId) {
            installed.set(rule.id, rule);
        } else if (rule.condition?.regexFilter) {
            otherRegexes++;
        }
    }

    const removeRuleIds = [...installed.keys()];
    if (!generated.length && !removeRuleIds.length) return 0;

    async function install(candidate) {
        if (candidate.length > lastId - firstId + 1) {
            throw new Error("Too many navigation rules.");
        }

        const addRules = candidate.map((rule, index) => ({
            ...rule,
            id: firstId + index
        }));

        // Rule IDs and counts can stay the same when exemptions change.
        if (installed.size === addRules.length &&
            addRules.every(rule => sameRuleData(installed.get(rule.id), rule))) {
            return addRules.length;
        }

        const change = { removeRuleIds, addRules };

        // Give the barricades two chances to go up.
        try {
            await dnr.updateDynamicRules(change);
        } catch {
            await dnr.updateDynamicRules(change);
        }

        return addRules.length;
    }

    const expanded = generated.some(rule =>
        rule.action.redirect?.regexSubstitution
    );

    if (expanded) {
        const needed = generated.filter(rule => rule.condition.regexFilter).length;
        const limit = dnr.MAX_NUMBER_OF_REGEX_RULES ?? Infinity;

        if (otherRegexes + needed <= limit) {
            try {
                return await install(generated);
            } catch {
                console.warn("Expanded rules rejected. Trying ordinary cleaning.");
            }
        } else {
            console.warn("Regex limit exceeded. Trying ordinary cleaning.");
        }
    }

    try {
        // Rebuild from current permissions and exemptions.
        const ordinary = expanded
            ? buildNavigationRules(rules, { ...settings, includeFallbacks: false })
            : generated;

        return await install(ordinary);
    } catch (error) {
        // Withdraw outdated rules only if replacement failed.
        if (generated.length && removeRuleIds.length) {
            try {
                await dnr.updateDynamicRules({ removeRuleIds });
            } catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    "Could not replace or remove navigation rules."
                );
            }
        }

        throw error;
    }
}

if (typeof module !== "undefined") {
    module.exports = {
        parameterSubstitutions,
        buildNavigationRules,
        buildReloadRule,
        withReloadRule,
        isReloadRule,
        clearAbandonedReloadRules,
        refreshNavigationRules
    };
}