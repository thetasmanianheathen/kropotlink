const { test } = require("node:test");
const assert = require("node:assert/strict");

const { createRules } = require("./the-commons.js");
const {
    buildNavigationRules,
    buildReloadRule
} = require("./the-barricades.js");

const rules = createRules(
    "utm_source\nutm_medium\nutm_campaign\nsi@youtube.com",
    ""
);

test("Build no navigation rules without website permissions", () => {
    const settings = {
        origins: [],
        exemptSites: []
    };

    assert.deepEqual(buildNavigationRules(rules, settings), []);
});

test("Build a cleaning rule for incoming httpbin links", () => {
    const settings = {
        origins: ["https://httpbin.org/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(rules, settings);
    const redirects = generated.filter(rule => rule.action.type === "redirect");

    assert.equal(redirects.length, 1);

    const [rule] = redirects;

    assert.deepEqual(rule.condition.resourceTypes, ["main_frame"]);
    assert.deepEqual(rule.condition.requestMethods, ["get"]);

    const { removeParams } = rule.action.redirect.transform.queryTransform;

    assert.deepEqual(
        [...removeParams].sort(),
        ["utm_campaign", "utm_medium", "utm_source"]
    );
});
test("Build only one redirect for duplicate permissions", () => {
    const settings = {
        origins: ["https://httpbin.org/*", "https://httpbin.org/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(rules, settings);
    const redirects = generated.filter(rule => rule.action.type === "redirect");

    assert.equal(redirects.length, 1);
    assert.equal(redirects[0].condition.urlFilter, "|https://httpbin.org^*?");
    assert.deepEqual(redirects[0].condition.requestDomains, ["httpbin.org"]);
});

test("Reject malformed and unsupported website permissions", () => {
    const settings = {
        origins: [
            "this is not a bloody website",
            "ftp://example.org/*",
            "https://*.example.org/*",
            "https://example.org/private/*",
            "chrome://extensions/*"
        ],
        exemptSites: []
    };

    assert.deepEqual(buildNavigationRules(rules, settings), []);
});

test("Keep YouTube rules off subdomains and misleading hostnames", () => {
    const youtubeRules = createRules("si@youtube.com", "");

    const settings = {
        origins: [
            "https://youtube.com/*",
            "https://music.youtube.com/*",
            "https://youtube.com.example.org/*"
        ],
        exemptSites: []
    };

    const generated = buildNavigationRules(youtubeRules, settings);
    const redirects = generated.filter(rule => rule.action.type === "redirect");

    assert.equal(redirects.length, 1);
    assert.equal(redirects[0].condition.urlFilter, "|https://youtube.com^*?");
    assert.deepEqual(redirects[0].condition.requestDomains, ["youtube.com"]);
});

test("Respect parameter exceptions when building navigation rules", () => {
    const customRules = createRules(
        "utm_source\nutm_medium",
        "utm_source@httpbin.org"
    );

    const settings = {
        origins: ["https://httpbin.org/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(customRules, settings);
    const redirect = generated.find(rule => rule.action.type === "redirect");

    assert.deepEqual(
        redirect.action.redirect.transform.queryTransform.removeParams,
        ["utm_medium"]
    );
});
test("Protect signed URLs without mistaking ordinary values for signatures", () => {
    const settings = {
        origins: ["https://httpbin.org/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(rules, settings);

    const guard = generated.find(rule => rule.action.type === "allow");
    const redirect = generated.find(rule => rule.action.type === "redirect");

    assert.ok(guard, "Missing signed URL protection");
    assert.ok(guard.priority > redirect.priority);

    assert.deepEqual(guard.condition.resourceTypes, ["main_frame"]);
    assert.deepEqual(guard.condition.requestMethods, ["get"]);

    const { regexFilter, isUrlFilterCaseSensitive } = guard.condition;

    assert.ok(regexFilter);

    const pattern = new RegExp(
        regexFilter,
        isUrlFilterCaseSensitive ? "" : "i"
    );

    const base = "https://httpbin.org/get?";

    for (const query of [
        "sig=abc&utm_source=test",
        "utm_source=test&HMAC=abc",
        "utm_source=test&signature=abc",
        "utm_source=test&X-Amz-Signature=abc",
        "utm_source=test&%73ig=abc",
        "utm_source=test&signature"
    ]) {
        assert.match(base + query, pattern);
    }

    for (const query of [
        "utm_source=test&keep=1",
        "utm_source=test&sig_note=abc",
        "utm_source=test&search=signature",
        "utm_source=test&next=https://example.org/?sig=abc",
        "utm_source=test&q=Peter%20Kropotkin"
    ]) {
        assert.doesNotMatch(base + query, pattern);
    }
});
test("Protect encoded signatures without protecting ordinary values", () => {
    const settings = {
        origins: ["https://httpbin.org/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(rules, settings);
    const guards = generated.filter(rule => rule.action.type === "allow");
    const redirect = generated.find(rule => rule.action.type === "redirect");

    assert.equal(guards.length, 2);

    const patterns = guards.map(guard => {
        assert.ok(guard.priority > redirect.priority);

        const { regexFilter, isUrlFilterCaseSensitive } = guard.condition;

        return new RegExp(
            regexFilter,
            isUrlFilterCaseSensitive ? "" : "i"
        );
    });

    function isProtected(query) {
        const url = `https://httpbin.org/get?${query}`;

        return patterns.some(pattern => pattern.test(url));
    }

    for (const query of [
        "%73ignature=abc&utm_source=test",
        "utm_source=test&X-Amz-Sign%61ture=abc",
        "utm_source=test&%73%69%67%6E%61%74%75%72%65=abc",
        "utm_source=test&%53IGNATURE=abc"
    ]) {
        assert.equal(isProtected(query), true, query);
    }

    for (const query of [
        "utm_source=test&keep=1",
        "utm_source=test&search=%73ignature",
        "utm_source=test&%73ignature_note=abc",
        "utm_source=test&author=Peter%20Kropotkin"
    ]) {
        assert.equal(isProtected(query), false, query);
    }
});
for (const scheme of ["http", "https"]) {
    test(`Apply global and website rules on All sites over ${scheme}`, () => {
        const settings = {
            origins: ["https://*/*", "http://*/*"],
            exemptSites: []
        };

        const generated = buildNavigationRules(rules, settings);
        const redirects = generated.filter(
            rule => rule.action.type === "redirect"
        );

        const general = redirects.find(
            rule => rule.condition.urlFilter === `|${scheme}://*/*?`
        );

        const youtube = redirects.find(
            rule => rule.condition.urlFilter === `|${scheme}://youtube.com/*?`
        );

        assert.ok(general, "Missing global cleaning rule");
        assert.ok(youtube, "Missing YouTube cleaning rule");

        // Website rules take precedence over global rules.
        assert.ok(youtube.priority > general.priority);

        assert.deepEqual(
            [...general.action.redirect.transform.queryTransform.removeParams].sort(),
            ["utm_campaign", "utm_medium", "utm_source"]
        );

        assert.deepEqual(
            [...youtube.action.redirect.transform.queryTransform.removeParams].sort(),
            ["si", "utm_campaign", "utm_medium", "utm_source"]
        );
    });
}
for (const scheme of ["http", "https"]) {
    test(`Respect website exemptions on All sites over ${scheme}`, () => {
        const settings = {
            origins: ["https://*/*", "http://*/*"],
            exemptSites: ["youtube.com", "httpbin.org"]
        };

        const generated = buildNavigationRules(rules, settings);

        const redirects = generated.filter(
            rule => rule.action.type === "redirect"
        );

        const general = redirects.find(
            rule => rule.condition.urlFilter === `|${scheme}://*/*?`
        );

        assert.ok(general, "Missing global cleaning rule");

        // Only the two global redirects should remain.
        assert.equal(redirects.length, 2);

        for (const hostname of settings.exemptSites) {
            const exemption = generated.find(rule =>
                rule.action.type === "allow" &&
                rule.condition.urlFilter === `|${scheme}://${hostname}^*?`
            );

            assert.ok(exemption, `Missing exemption for ${hostname}`);
            assert.ok(exemption.priority > general.priority);
        }
    });

    test(`Respect parameter exceptions on All sites over ${scheme}`, () => {
        const customRules = createRules(
            "utm_source\nutm_medium",
            "utm_source@httpbin.org"
        );

        const settings = {
            origins: ["https://*/*", "http://*/*"],
            exemptSites: []
        };

        const generated = buildNavigationRules(customRules, settings);

        const general = generated.find(rule =>
            rule.action.type === "redirect" &&
            rule.condition.urlFilter === `|${scheme}://*/*?`
        );

        const local = generated.find(rule =>
            rule.action.type === "redirect" &&
            rule.condition.urlFilter === `|${scheme}://httpbin.org/*?`
        );

        const exception = generated.find(rule =>
            rule.action.type === "allow" &&
            rule.condition.urlFilter === `|${scheme}://httpbin.org^*?`
        );

        assert.ok(general, "Missing global cleaning rule");
        assert.ok(local, "Missing website cleaning rule");
        assert.ok(exception, "Missing parameter exception");

        assert.ok(local.priority > exception.priority);
        assert.ok(exception.priority > general.priority);

        assert.deepEqual(
            local.action.redirect.transform.queryTransform.removeParams,
            ["utm_medium"]
        );
    });
}
test("Allow one exact URL through the barricades on one tab", () => {
    const address =
        "https://example.org/get?utm_source=test&keep=1&keep=2#chapter";

    const rule = buildReloadRule(100, 7, address);

    assert.deepEqual(rule, {
        id: 100,
        priority: 5,
        action: { type: "allow" },
        condition: {
            tabIds: [7],
            resourceTypes: ["main_frame"],
            requestMethods: ["get"],
            isUrlFilterCaseSensitive: true,
            urlFilter: "|https://example.org/get?utm_source=test&keep=1&keep=2|"
        }
    });
});

test("Treat filtering characters in reload URLs literally", () => {
    const address = "https://example.org/get?utm_source=a*b^c|d&keep=1";
    const rule = buildReloadRule(101, 7, address);

    assert.ok(rule.condition.regexFilter);
    assert.equal(rule.condition.urlFilter, undefined);
    assert.equal(rule.condition.isUrlFilterCaseSensitive, true);

    const pattern = new RegExp(rule.condition.regexFilter);

    assert.match(address, pattern);

    for (const other of [
        address.replace("*", "anything"),
        address.replace("^", "/"),
        address.replace("|", ""),
        address.replace("a*b", "A*b"),
        address + "&extra=1",
        address.replace("example.org", "example.net")
    ]) {
        assert.doesNotMatch(other, pattern);
    }
});

test("Reject invalid reload exemptions", () => {
    const address = "https://example.org/get?utm_source=test";

    for (const invalid of [
        "this is not a bloody website",
        "ftp://example.org/",
        "chrome://extensions/",
        "https://user:password@example.org/"
    ]) {
        assert.equal(buildReloadRule(100, 7, invalid), null);
    }

    assert.equal(buildReloadRule(0, 7, address), null);
    assert.equal(buildReloadRule(100, -1, address), null);
    assert.equal(buildReloadRule(100, 1.5, address), null);
});
// Cleaning up after the revolution.
const {
    isReloadRule,
    clearAbandonedReloadRules
} = require("./the-barricades.js");

const reloadAddress = "https://example.org/get?utm_source=test";

test("Recognise both kinds of reload exemption", () => {
    const ordinary = buildReloadRule(1000000, 7, reloadAddress);
    const unusual = buildReloadRule(1000001, 8, reloadAddress + "*");

    assert.equal(isReloadRule(ordinary), true);
    assert.equal(isReloadRule(unusual), true);
});

test("Leave unrelated rules alone", () => {
    const rule = buildReloadRule(1000000, 7, reloadAddress);
    const condition = rule.condition;

    for (const other of [
        { ...rule, id: 999999 },
        { ...rule, priority: 4 },
        { ...rule, action: { type: "block" } },
        { ...rule, condition: undefined },
        { ...rule, condition: { ...condition, tabIds: [7, 8] } },
        { ...rule, condition: { ...condition, tabIds: [] } },
        { ...rule, condition: { ...condition,
            requestMethods: ["post"] } },
        { ...rule, condition: { ...condition,
            resourceTypes: ["sub_frame"] } },
        { ...rule, condition: { ...condition,
            isUrlFilterCaseSensitive: false } }
    ]) {
        assert.equal(isReloadRule(other), false);
    }
});

test("Remove only abandoned reload exemptions", async () => {
    const changes = [];

    const dnr = {
        async getSessionRules() {
            return [
                buildReloadRule(1000000, 7, reloadAddress),
                buildReloadRule(1000001, 8, reloadAddress + "*"),
                buildReloadRule(42, 9, reloadAddress)
            ];
        },

        async updateSessionRules(change) {
            changes.push(change);
        }
    };

    assert.equal(await clearAbandonedReloadRules(dnr), 2);

    assert.deepEqual(changes, [
        { removeRuleIds: [1000000, 1000001] }
    ]);
});

test("Do nothing when there are no abandoned rules", async () => {
    const dnr = {
        async getSessionRules() {
            return [];
        },

        async updateSessionRules() {
            assert.fail("Unnecessary rule update");
        }
    };

    assert.equal(await clearAbandonedReloadRules(dnr), 0);
});

test("Report a failed cleanup", async () => {
    const dnr = {
        async getSessionRules() {
            return [
                buildReloadRule(1000000, 7, reloadAddress)
            ];
        },

        async updateSessionRules() {
            throw new Error("Cleanup refused");
        }
    };

    await assert.rejects(
        clearAbandonedReloadRules(dnr),
        /Cleanup refused/
    );
});
// Making the barricades permanent.
const { refreshNavigationRules } = require("./the-barricades.js");

const siteAccess = {
    origins: ["https://httpbin.org/*"],
    exemptSites: []
};

const noAccess = {
    origins: [],
    exemptSites: []
};

function fakeDynamicRules(ids = []) {
    const changes = [];

    return {
        changes,

        async getDynamicRules() {
            return ids.map(id => ({ id }));
        },

        async updateDynamicRules(change) {
            changes.push(change);
        }
    };
}

const expectedRules = buildNavigationRules(rules, siteAccess)
    .map((rule, index) => ({
        ...rule,
        id: 200_000 + index
    }));

test("Install all navigation rules", async () => {
    const dnr = fakeDynamicRules();

    const count = await refreshNavigationRules(
        rules, siteAccess, dnr
    );

    assert.equal(count, 3);

    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [],
        addRules: expectedRules
    }]);
});

test("Replace only our navigation rules in one operation", async () => {
    const dnr = fakeDynamicRules([
        199999, 200000, 250000, 299999, 300000
    ]);

    const count = await refreshNavigationRules(
        rules, siteAccess, dnr
    );

    assert.equal(count, 3);

    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [200000, 250000, 299999],
        addRules: expectedRules
    }]);
});

test("Remove navigation rules when permission is revoked", async () => {
    const dnr = fakeDynamicRules([42, 200000, 200001]);

    const count = await refreshNavigationRules(
        rules, noAccess, dnr
    );

    assert.equal(count, 0);

    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [200000, 200001],
        addRules: []
    }]);
});

test("Avoid unnecessary dynamic rule updates", async () => {
    const dnr = fakeDynamicRules([42]);

    const count = await refreshNavigationRules(
        rules, noAccess, dnr
    );

    assert.equal(count, 0);
    assert.deepEqual(dnr.changes, []);
});

test("Report a failed navigation rule update", async () => {
    const dnr = fakeDynamicRules();

    dnr.updateDynamicRules = async () => {
        throw new Error("Installation refused");
    };

    await assert.rejects(
        refreshNavigationRules(rules, siteAccess, dnr),
        /Installation refused/
    );
});
test("Retry a failed navigation rule update", async () => {
    const dnr = fakeDynamicRules([42, 200000]);
    const update = dnr.updateDynamicRules.bind(dnr);

    let attempts = 0;

    dnr.updateDynamicRules = async change => {
        attempts++;

        if (attempts === 1) {
            throw new Error("Temporary update failure");
        }

        return update(change);
    };

    const count = await refreshNavigationRules(
        rules, siteAccess, dnr
    );

    assert.equal(count, 3);
    assert.equal(attempts, 2);

    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [200000],
        addRules: expectedRules
    }]);
});

test("Remove outdated rules if replacement fails twice", async () => {
    const dnr = fakeDynamicRules([
        42, 200000, 200001, 299999, 300000
    ]);

    const settings = {
        origins: ["https://*/*", "http://*/*"],
        exemptSites: ["httpbin.org"]
    };

    let attempts = 0;

    dnr.updateDynamicRules = async change => {
        if (change.addRules?.length) {
            attempts++;
            throw new Error("Replacement refused");
        }

        dnr.changes.push(change);
    };

    await assert.rejects(
        refreshNavigationRules(rules, settings, dnr),
        /Replacement refused/
    );

    assert.equal(attempts, 2);

    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [200000, 200001, 299999]
    }]);
});
test("Report replacement and cleanup failures together", async () => {
    const dnr = fakeDynamicRules([42, 200000, 300000]);

    const replacementError = new Error("Replacement refused");
    const cleanupError = new Error("Cleanup refused");

    dnr.updateDynamicRules = async change => {
        dnr.changes.push(change);

        if (change.addRules?.length) {
            throw replacementError;
        }

        throw cleanupError;
    };

    await assert.rejects(
        refreshNavigationRules(rules, siteAccess, dnr),
        error => {
            assert.ok(error instanceof AggregateError);
            assert.deepEqual(error.errors, [
                replacementError,
                cleanupError
            ]);

            return true;
        }
    );

    assert.equal(dnr.changes.length, 3);

    assert.deepEqual(dnr.changes[2], {
        removeRuleIds: [200000]
    });
});

test("Stop after two failed permission revocation attempts", async () => {
    const dnr = fakeDynamicRules([42, 200000, 300000]);

    dnr.updateDynamicRules = async change => {
        dnr.changes.push(change);
        throw new Error("Removal refused");
    };

    await assert.rejects(
        refreshNavigationRules(rules, noAccess, dnr),
        /Removal refused/
    );

    assert.equal(dnr.changes.length, 2);

    for (const change of dnr.changes) {
        assert.deepEqual(change, {
            removeRuleIds: [200000],
            addRules: []
        });
    }
});
test("Respect an explicitly authorised port", () => {
    const settings = {
        origins: ["https://example.org:8443/*"],
        exemptSites: []
    };

    const generated = buildNavigationRules(rules, settings);

    const redirects = generated.filter(
        rule => rule.action.type === "redirect"
    );

    assert.equal(redirects.length, 1);

    assert.equal(
        redirects[0].condition.urlFilter,
        "|https://example.org:8443/*?"
    );
});
// Mixed-case and encoded tracking parameters.
const { parameterSubstitutions } = require("./the-barricades.js");

function substituteOnce(name, url, origin) {
    for (const rule of parameterSubstitutions(name, origin)) {
        const pattern = new RegExp(rule.regexFilter, "i");
        if (!pattern.test(url)) continue;

        // Convert Brave's backreferences to JavaScript's.
        const replacement = rule.regexSubstitution.replaceAll("\\", "$");
        return url.replace(pattern, replacement);
    }

    return null;
}

for (const origin of [
    "https://youtube.com",
    "https://www.youtube.com",
    "https://youtu.be"
]) {
    test(`Clean si variants on ${origin}`, () => {
        const page = origin + "/watch";

        for (const [query, expected] of [
            ["?SI=x", ""],
            ["?%73i=x&v=abc", "?v=abc"],
            ["?v=abc&S%49=x&t=90", "?v=abc&t=90"],
            ["?v=abc&%73%69=x", "?v=abc"]
        ]) {
            assert.equal(
                substituteOnce("si", page + query, origin),
                page + expected,
                query
            );
        }
    });
}

test("Keep each substitution on its exact website and scheme", () => {
    const origin = "https://youtube.com";

    for (const other of [
        "http://youtube.com",
        "https://www.youtube.com",
        "https://music.youtube.com",
        "https://youtubeXcom",
        "https://youtube.com.example.org"
    ]) {
        for (const query of ["?SI=x", "?SI=x&v=1", "?v=1&SI=x"]) {
            const url = other + "/watch" + query;
            assert.equal(substituteOnce("si", url, origin), null, url);
        }
    }
});

test("Respect an explicitly authorised port in substitutions", () => {
    const host = "https://example.org";
    const port = host + ":8443";
    const url = port + "/?UTM_TERM=x";

    assert.equal(substituteOnce("utm_term", url, host), port + "/");
    assert.equal(substituteOnce("utm_term", url, port), port + "/");
    assert.equal(substituteOnce("utm_term", url, host + ":9443"), null);
    assert.equal(substituteOnce("utm_term", host + "/?UTM_TERM=x", port), null);
});

test("Invalid origins must never produce global substitutions", () => {
    for (const origin of [
        null, "", "invalid", "ftp://example.org",
        "https://*.example.org", "https://example.org/private",
        "https://user@example.org"
    ]) {
        assert.deepEqual(parameterSubstitutions("si", origin), []);
    }
});

for (const name of [
    "utm_source", "utm_medium", "utm_campaign", "utm_content",
    "utm_term", "gclid", "msclkid", "fbclid", "si"
]) {
    test(`Remove variants of ${name} in every query position`, () => {
        const base = "https://example.org/get";
        const upper = name.toUpperCase();
        const mixed = upper[0] + name.slice(1);
        const encoded = [...upper]
            .map(c => "%" + c.charCodeAt(0).toString(16))
            .join("");

        const cases = [
            [`?${upper}=only`, ""],
            [`?${mixed}=first&keep=1`, "?keep=1"],
            [`?keep=1&${encoded}=middle&keep=2`, "?keep=1&keep=2"],
            [`?q=A%26B+C&${upper}`, "?q=A%26B+C"]
        ];

        for (const [query, expected] of cases) {
            assert.equal(
                substituteOnce(name, base + query),
                base + expected,
                query
            );
        }
    });
}

test("Remove repeated tracking parameters one at a time", () => {
    const base = "https://example.org/get?keep=1";
    const url = base + "&%75tm_term=one&keep=2&UTM_TERM=two";
    const once = substituteOnce("utm_term", url);

    assert.equal(once, base + "&%75tm_term=one&keep=2");
    assert.equal(substituteOnce("utm_term", once), base + "&keep=2");
});

test("Leave paths, nested URLs and similar names alone", () => {
    const url = "https://example.org/a&utm_term=path?utm_term_note=1" +
        "&next=/p?utm_term=inner&utm%7Fterm=2&keep=utm_term";

    assert.equal(substituteOnce("utm_term", url), null);
});

test("Reject unsupported parameter names", () => {
    for (const name of ["", null, "a.b", "a|b", ".*", "a@b"]) {
        assert.deepEqual(parameterSubstitutions(name), []);
    }
});
// Keep the live Brave cases covered by the Node suite.
test("Remove the only campaign field without losing a custom port", () => {
    const origin = "https://example.org";
    const base = origin + ":8443/get";

    assert.equal(
        substituteOnce("utm_campaign", base + "?UTM_CAMPAIGN=only", origin),
        base
    );
});

test("Remove a bare campaign field without changing similar names or values", () => {
    const origin = "https://httpbin.org";
    const base = origin + "/get?keep=1";
    const tail = "&utm_campaign-extra=ok&note=a%26utm_campaign%3Db";

    assert.equal(
        substituteOnce("utm_campaign", base + "&UtM_CaMpAiGn" + tail, origin),
        base + tail
    );
});

test("Preserve a nested URL and duplicate fields across campaign redirects", () => {
    const origin = "https://httpbin.org";
    const base = origin + "/get";
    let url = base + "?UtM_CaMpAiGn=first&keep=1&next=/p?utm_campaign=inner" +
        "&%75tm_campaign=middle&keep=2&UTM_CAMPAIGN=last";

    for (let i = 0; i < 3; i++) {
        const next = substituteOnce("utm_campaign", url, origin);
        assert.ok(next, "Expected another campaign field");
        url = next;
    }

    assert.equal(url, base + "?keep=1&next=/p?utm_campaign=inner&keep=2");
    assert.equal(substituteOnce("utm_campaign", url, origin), null);
});
// Custom sites and their shared redirect guard.
const previewRules = createRules(
    "utm_campaign\nsi@youtube.com",
    "utm_campaign@youtube.com"
);

function previewSites(origins, list = previewRules) {
    return buildNavigationRules(list, {
        origins, exemptSites: [], includeFallbacks: true
    });
}

const customPreview = previewSites([
    "https://example.org:8443/*",
    "https://youtube.com/*",
    "https://example.org:8443/*"
]);

const fallbacks = customPreview.filter(r => r.action.redirect?.regexSubstitution);
const guards = customPreview.filter(r => r.action.type === "allow" && r.priority === 2);

test("Share one guard across Custom sites without duplicate rules", () => {
    assert.equal(fallbacks.length, 6);
    assert.equal(guards.length, 1);
    assert.equal(new Set(customPreview.map(r => r.id)).size, customPreview.length);

    for (const rule of customPreview) {
        assert.deepEqual(rule.condition.resourceTypes, ["main_frame"]);
        assert.deepEqual(rule.condition.requestMethods, ["get"]);
    }
});

test("Keep bulk cleaning and signed URL protection above the guard", () => {
    const bulk = customPreview.filter(r => r.action.redirect?.transform);
    const signed = customPreview.filter(r =>
        r.action.type === "allow" && r.priority !== 2
    );

    assert.deepEqual(bulk.map(r => r.priority), [3, 3]);
    assert.deepEqual(signed.map(r => r.priority), [4, 4]);
    assert.ok(fallbacks.every(r => r.priority === 1));
});

test("Stop at eight candidate names without counting values", () => {
    assert.equal(guards[0].condition.isUrlFilterCaseSensitive, true);
    const guard = new RegExp(guards[0].condition.regexFilter);
    const base = "https://example.org:8443/get?";
    const seven = base + "UTM_CAMPAIGN=x&keep=A%20B&".repeat(7);

    assert.doesNotMatch(seven + "keep=1", guard);
    assert.match(seven + "%75tm_campaign=x", guard);
    assert.match(seven + "utm_campaigN=x", guard);
    assert.doesNotMatch(base + "keep=A%20B&".repeat(25), guard);
});

test("Respect exact sites, ports and parameter exceptions in fallbacks", () => {
    function clean(url) {
        for (const { action, condition } of fallbacks) {
            assert.equal(condition.isUrlFilterCaseSensitive, false);
            const pattern = new RegExp(condition.regexFilter, "i");
            if (!pattern.test(url)) continue;

            assert.deepEqual(condition.requestDomains, [new URL(url).hostname]);
            const replacement = action.redirect.regexSubstitution.replaceAll("\\", "$");
            return url.replace(pattern, replacement);
        }
        return url;
    }

    const page = "https://example.org:8443/get";
    const video = "https://youtube.com/watch?v=1";
    assert.equal(clean(page + "?%75tm_campaign=x&keep=1"), page + "?keep=1");
    assert.equal(clean(video + "&SI=x"), video);

    for (const url of [
        video + "&UTM_CAMPAIGN=x",
        page + "?SI=x",
        "https://example.org:9443/get?UTM_CAMPAIGN=x",
        "https://music.youtube.com/watch?SI=x",
        "http://youtube.com/watch?SI=x"
    ]) {
        assert.equal(clean(url), url);
    }
});

test("Skip the guard when there is nothing to clean", () => {
    const list = createRules("utm_campaign", "utm_campaign@youtube.com");
    assert.deepEqual(previewSites([]), []);
    assert.deepEqual(previewSites(["https://youtube.com/*"], list), []);
});
// All sites must honour exceptions even when bulk cleaning does nothing.
for (const scheme of ["http", "https"]) {
    test(`Protect parameter exceptions from global fallbacks over ${scheme}`, () => {
        const list = createRules("utm_source\nutm_medium", "utm_source@example.org");
        const generated = previewSites(["http://*/*", "https://*/*"], list);
        const origin = scheme + "://example.org";
        const page = origin + "/get?";

        function matches(rule, url) {
            const { regexFilter, isUrlFilterCaseSensitive } = rule.condition;
            return regexFilter && new RegExp(
                regexFilter, isUrlFilterCaseSensitive ? "" : "i"
            ).test(url);
        }

        const exception = generated.find(r =>
            r.priority === 3 && r.action.type === "allow" &&
            matches(r, page + "utm_source=x")
        );

        assert.ok(exception, "Missing exact-site regex exception");
        assert.ok(matches(exception, origin + ":8443/get?%75tm_source=x"));

        for (const host of ["sub.example.org", "exampleXorg", "example.org.evil"]) {
            assert.ok(!matches(exception, scheme + "://" + host + "/?utm_source=x"));
        }

        const other = scheme === "http" ? "https" : "http";
        assert.ok(!matches(exception, other + "://example.org/?utm_source=x"));

        const local = generated.filter(r =>
            r.action.redirect?.regexSubstitution && r.priority > exception.priority
        );

        for (const key of ["utm_source", "UTM_SOURCE", "%75tm_source"]) {
            const url = page + key + "=x";
            assert.ok(matches(exception, url));
            assert.ok(!local.some(r => matches(r, url)));
            assert.ok(local.some(r => matches(r, url + "&UTM_MEDIUM=y")));
        }
    });
}
test("Keep ordinary cleaning when expanded rules exceed the quota", async () => {
    const dnr = fakeDynamicRules([42, 200000]);
    dnr.MAX_NUMBER_OF_REGEX_RULES = 2;

    const count = await refreshNavigationRules(
        rules, { ...siteAccess, includeFallbacks: true }, dnr
    );

    assert.equal(count, 3);
    assert.deepEqual(dnr.changes, [{
        removeRuleIds: [200000],
        addRules: expectedRules
    }]);
});

test("Recover from two rejected expanded updates without a removal gap", async () => {
    const dnr = fakeDynamicRules([42, 200000, 200001]);

    dnr.updateDynamicRules = async change => {
        dnr.changes.push(change);
        if (change.addRules?.some(r => r.action.redirect?.regexSubstitution)) {
            throw new Error("Expanded rules refused");
        }
    };

    const count = await refreshNavigationRules(
        rules, { ...siteAccess, includeFallbacks: true }, dnr
    );

    assert.equal(count, 3);
    assert.equal(dnr.changes.length, 3);
    assert.deepEqual(dnr.changes[2], {
        removeRuleIds: [200000, 200001],
        addRules: expectedRules
    });
});

// Check the URL produced by one Custom sites fallback.
// Ordinary bulk redirects are tested separately.
function applyCustomFallback(generated, url) {
    const host = new URL(url).hostname;
    const covers = domain => host === domain || host.endsWith("." + domain);
    const ordered = [...generated].sort((a, b) => b.priority - a.priority);

    for (const { condition, action } of ordered) {
        if (!condition.regexFilter) continue;
        if (condition.requestDomains && !condition.requestDomains.some(covers)) continue;
        if (condition.excludedRequestDomains?.some(covers)) continue;

        const flags = condition.isUrlFilterCaseSensitive ? "" : "i";
        const pattern = new RegExp(condition.regexFilter, flags);
        if (!pattern.test(url)) continue;
        if (action.type === "allow") return url;

        const replacement = action.redirect.regexSubstitution.replaceAll("\\", "$");
        return url.replace(pattern, replacement);
    }

    return url;
}

for (const [scheme, port] of [["https", 8443], ["http", 65535]]) {
    test(`Keep neighbouring fields on ${scheme} port ${port}`, () => {
        const sites = ["a.test", "b.test"].map(host => `${scheme}://${host}:${port}`);
        const generated = previewSites(sites.map(site => site + "/*"));

        for (const site of sites) {
            const start = site + "/get?keep=1";
            for (const field of ["UtM_campaign=x", "%75tm_campaign=x", "%55tm_campaign"]) {
                for (const tail of ["", "&keep=2&next=/p?utm_campaign=inner"]) {
                    const url = start + "&" + field + tail;
                    assert.equal(applyCustomFallback(generated, url), start + tail, url);
                }
            }
        }
    });
}

test("Keep expanded cleaning for 100 individually authorised sites", async () => {
    const origins = Array.from({ length: 100 }, (_, i) => `https://site${i}.test/*`);
    const list = createRules("utm_source\nutm_medium\nutm_campaign\ngclid", "");
    const dnr = fakeDynamicRules([]);
    dnr.MAX_NUMBER_OF_REGEX_RULES = 1000;

    await refreshNavigationRules(list, {
        origins, exemptSites: [], includeFallbacks: true
    }, dnr);

    const installed = dnr.changes[0].addRules;
    for (const origin of origins) {
        const base = new URL("/get?keep=1", origin).href;
        assert.equal(applyCustomFallback(installed, base + "&%75tm_campaign=x"), base);
    }

    const child = "https://sub.site99.test/get?keep=1&%75tm_campaign=x";
    assert.equal(applyCustomFallback(installed, child), child);

    // Four names in three positions, plus four protection rules.
    assert.ok(installed.filter(r => r.condition.regexFilter).length <= 16);
});

test("Share campaign fallbacks only within the authorised port", () => {
    const sites = ["a.test:8443", "b.test:8443", "c.test:65535", "d.test:65535"];
    const generated = previewSites(sites.map(site => `https://${site}/*`));
    const redirects = generated.filter(r => r.action.redirect?.regexSubstitution);
    assert.ok(redirects.length > 0);
    for (const rule of redirects) {
        assert.equal(rule.condition.requestDomains.length, 2);
    }

    for (const host of ["a.test", "b.test", "c.test", "d.test"]) {
        for (const port of [8443, 65535]) {
            const site = `${host}:${port}`;
            const base = `https://${site}/get?keep=1`;
            const url = base + "&%75tm_campaign=a&UTM_CAMPAIGN=b&keep=2&%55tm_campaign=c";
            let result = url;
            for (let i = 0; i < 3; i++) result = applyCustomFallback(generated, result);
            assert.equal(result, sites.includes(site) ? base + "&keep=2" : url, site);
        }
    }
});

test("Respect independent rules on authorised parent and child websites", () => {
    const list = createRules(
        "utm_campaign\ngclid\nsi@shop.a.test",
        "utm_campaign@shop.a.test"
    );

    const origins = [
        "https://a.test/*",
        "https://b.test/*",
        "https://shop.a.test/*",
        "https://shop.b.test/*"
    ];

    const generated = previewSites(origins, list);

    const cases = [
        ["a.test", "%75tm_campaign", true],
        ["b.test", "%75tm_campaign", true],
        ["shop.a.test", "%75tm_campaign", false],
        ["shop.b.test", "%75tm_campaign", true],
        ["shop.a.test", "GCLID", true],
        ["shop.a.test", "SI", true],
        ["shop.b.test", "SI", false],
        ["a.test", "SI", false],
        ["other.a.test", "GCLID", false],
        ["deep.shop.a.test", "GCLID", false]
    ];

    for (const [host, key, remove] of cases) {
        const base = `https://${host}/get?keep=1`;
        const url = `${base}&${key}=x&keep=2`;
        const expected = remove ? base + "&keep=2" : url;

        assert.equal(applyCustomFallback(generated, url), expected, url);
    }
});