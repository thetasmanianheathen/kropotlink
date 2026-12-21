const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync(require.resolve("./stateless-worker.js"), "utf8");

test("Share one retry after startup cleanup fails", async () => {
    const event = { addListener() {} };
    let cleanups = 0;
    let checks = 0;

    const worker = {
        importScripts() {},
        console: { log() {}, error() {} },

        async clearAbandonedReloadRules() {
            if (++cleanups === 1) throw new Error("Cleanup failed");
            return 0;
        },

        async getExemptSites() { return []; },

        chrome: {
            alarms: fakeAlarms(),
            runtime: { onMessage: event, onInstalled: event, onStartup: event },
            tabs: { onRemoved: event },
            storage: { onChanged: event, local: { async setAccessLevel() {} } },
            permissions: {
                onAdded: event,
                onRemoved: event,

                async getAll() {
                    checks++;
                    // Stop at the permission check, before navigation.
                    return { origins: [] };
                }
            }
        }
    };

    vm.runInNewContext(script, worker);
    const reload = () => worker.reloadOnce({});

    assert.equal(cleanups, 1);
    assert.equal(await reload(), false);
    assert.equal(checks, 0);

    await Promise.all([reload(), reload()]);
    assert.equal(cleanups, 2);
    assert.equal(checks, 2);

    // A fresh sweep here could remove another tab's live exemption.
    await reload();
    assert.equal(cleanups, 2);
    assert.equal(checks, 3);
});

function siteWorker(setAccessLevel = async () => {}) {
    const event = { addListener() {} };
    const changes = [];
    let registered = true;

    const worker = {
        changes,
        importScripts() {},
        console: { log() {}, warn() {}, error() {} },
        async clearAbandonedReloadRules() {},
        async getExemptSites() { return []; },
        createRules: require("./the-commons.js").createRules,
        isExempt: require("./conscientious-objection.js").isExempt,

        async refreshNavigationRules(rules, { origins, exemptSites }) {
            changes.push(["rules", ...origins, ...exemptSites]);
        },

        chrome: {
            alarms: fakeAlarms(),
            runtime: { onMessage: event, onInstalled: event, onStartup: event },
            tabs: { onRemoved: event },
            storage: { onChanged: event, local: { setAccessLevel } },
            permissions: {
                onAdded: event,
                onRemoved: event,
                async getAll() {
                    return { origins: ["https://*/*", "http://*/*"] };
                }
            },
            scripting: {
                async getRegisteredContentScripts() {
                    return registered ? [{ id: "direct-action" }] : [];
                },
                async unregisterContentScripts({ ids }) {
                    registered = false;
                    changes.push(["remove", ...ids]);
                },
                async registerContentScripts([config]) {
                    registered = true;
                    changes.push(["register", ...config.excludeMatches]);
                }
            }
        }
    };

    vm.runInNewContext(script, worker);
    worker.loadBundledLists = async () => {
        changes.push(["lists"]);
        return { blocklist: "utm_source", exceptions: "" };
    };
    return worker;
}

test("Withdraw cleaning if permissions stay unreadable", async () => {
    const worker = siteWorker();
    let reads = 0;

    worker.chrome.permissions.getAll = async () => {
        reads++;
        throw new Error("Permissions unavailable");
    };

    await assert.rejects(worker.syncSites(), /Permissions unavailable/);
    assert.equal(reads, 2);
    assert.deepEqual(worker.changes, [
        ["rules"],
        ["remove", "direct-action"]
    ]);
});

test("Respect fresh exemptions after a failed read", async () => {
    const worker = siteWorker();
    let reads = 0;

    worker.getExemptSites = async () => {
        if (++reads === 1) throw new Error("Storage unavailable");
        return ["example.org"];
    };

    await worker.syncSites();
    assert.equal(reads, 2);
    assert.deepEqual(worker.changes, [
        ["rules"],
        ["remove", "direct-action"],
        ["lists"],
        ["rules", "https://*/*", "http://*/*", "example.org"],
        ["register", "*://example.org/*"]
    ]);
});

test("Share a storage retry and remember success", async () => {
    const levels = [];
    const worker = siteWorker(({ accessLevel }) => {
        levels.push(accessLevel);
        if (levels.length === 1) throw new Error("Storage unavailable");
        return Promise.resolve();
    });

    let reads = 0;
    worker.getExemptSites = async () => {
        reads++;
        return [];
    };

    await assert.rejects(worker.getSettings(), /not restricted/);
    assert.equal(reads, 0);

    await Promise.all([worker.getSettings(), worker.getSettings()]);
    await worker.getSettings();

    assert.equal(reads, 3);
    assert.deepEqual(levels, ["TRUSTED_CONTEXTS", "TRUSTED_CONTEXTS"]);
});

test("Keep settings unread while storage restriction fails", async () => {
    let attempts = 0;
    const worker = siteWorker(async () => {
        attempts++;
        throw new Error("Restriction refused");
    });

    let reads = 0;
    worker.getExemptSites = async () => {
        reads++;
        return [];
    };

    await assert.rejects(worker.syncSites(), /not restricted/);
    assert.equal(attempts, 2);
    assert.equal(reads, 0);
    assert.deepEqual(worker.changes, [
        ["rules"],
        ["remove", "direct-action"]
    ]);
});

function recoveryWorker(previous = {}) {
    const worker = siteWorker();
    worker.URL = URL;
    worker.canClean = async () => true;
    worker.rules = previous.rules ?? [{ id: 42 }];
    worker.config = Object.hasOwn(previous, "config")
        ? previous.config
        : { id: "direct-action" };

    // Use the actual rule builder, with an imaginary browser.
    vm.runInContext(
        fs.readFileSync(require.resolve("./the-barricades.js"), "utf8"),
        worker
    );

    worker.chrome.declarativeNetRequest = {
        async getDynamicRules() {
            worker.changes.push(["check"]);
            return worker.rules;
        },
        async updateDynamicRules({ removeRuleIds, addRules = [] }) {
            worker.changes.push(["rules"]);
            worker.rules = worker.rules.filter(r => !removeRuleIds.includes(r.id));
            worker.rules.push(...addRules);
        }
    };

    const scripting = worker.chrome.scripting;
    scripting.getRegisteredContentScripts = async () =>
        worker.config ? [worker.config] : [];

    scripting.unregisterContentScripts = async ({ ids }) => {
        worker.config = null;
        worker.changes.push(["remove", ...ids]);
    };

    scripting.registerContentScripts = async ([config]) => {
        worker.config = config;
        worker.changes.push(["register", ...config.excludeMatches]);
    };

    scripting.updateContentScripts = async ([config]) => {
        worker.config = config;
        worker.changes.push(["update", ...config.excludeMatches]);
    };

    return worker;
}

async function checkPages(worker) {
    await Promise.all([worker.listsForPage(), worker.listsForPage()]);
    await vm.runInContext("pending", worker);
}

test("Restore incoming rules once when the lists return", async () => {
    const worker = recoveryWorker();
    await worker.syncSites();
    const load = worker.loadBundledLists;

    worker.loadBundledLists = async () => {
        throw new Error("Lists unavailable");
    };

    await worker.syncSites();
    assert.equal(await worker.listsForPage(), false);
    assert.deepEqual(worker.rules, [{ id: 42 }]);

    worker.changes.length = 0;
    worker.loadBundledLists = load;
    worker.getExemptSites = async () => ["example.org"];
    await checkPages(worker);

    assert.deepEqual(worker.changes, [
        ["lists"], ["check"], ["rules"], ["update", "*://example.org/*"]
    ]);
});

test("Keep healthy rules and scripts untouched after restart", async () => {
    const first = recoveryWorker();
    await first.syncSites();
    first.rules.reverse();

    const worker = recoveryWorker(first);
    await checkPages(worker);

    assert.deepEqual(worker.changes, [["lists"], ["check"]]);
});

test("Respect revocation during recovery", async () => {
    const first = recoveryWorker();
    await first.syncSites();

    const worker = recoveryWorker(first);
    worker.chrome.permissions.getAll = async () => ({ origins: [] });

    await checkPages(worker);

    assert.deepEqual(worker.rules, [{ id: 42 }]);
    assert.deepEqual(worker.changes.at(-1), ["remove", "direct-action"]);
});

test("Retry a rejected rule update on the next authorised page", async () => {
    const worker = recoveryWorker();
    const refresh = worker.refreshNavigationRules;
    let attempts = 0;

    worker.refreshNavigationRules = async (...args) => {
        if (++attempts === 1) throw new Error("Update refused");
        return refresh(...args);
    };

    await worker.syncSites();
    assert.equal(attempts, 1);

    await checkPages(worker);
    assert.equal(attempts, 2);
});

test("Replace a stale exemption even when the rule count matches", async () => {
    const first = recoveryWorker();
    first.getExemptSites = async () => ["old.example"];
    await first.syncSites();

    const worker = recoveryWorker(first);
    worker.getExemptSites = async () => ["new.example"];
    await checkPages(worker);

    assert.equal(worker.rules.length, first.rules.length);
    assert.ok(worker.rules.some(r => r.id === 42));

    const filters = worker.rules.map(r => r.condition?.urlFilter);

    for (const scheme of ["http", "https"]) {
        assert.ok(filters.includes(`|${scheme}://new.example^*?`));
        assert.ok(!filters.includes(`|${scheme}://old.example^*?`));
    }

    assert.deepEqual([...worker.config.excludeMatches], ["*://new.example/*"]);
});

test("Repair a stale script without rewriting healthy rules", async () => {
    const first = recoveryWorker();
    await first.syncSites();
    first.config.excludeMatches = ["*://old.example/*"];

    const worker = recoveryWorker(first);
    await checkPages(worker);

    assert.deepEqual(worker.changes, [["lists"], ["check"], ["update"]]);
});

test("Recover on a page request after two failed settings reads", async () => {
    const worker = recoveryWorker();
    await worker.syncSites();

    const permissions = worker.chrome.permissions;
    const read = permissions.getAll;
    permissions.getAll = async () => { throw new Error("Unavailable"); };

    worker.updateSites();
    await vm.runInContext("pending", worker);

    assert.deepEqual(worker.rules, [{ id: 42 }]);
    assert.equal(worker.config, null);

    permissions.getAll = read;
    await checkPages(worker);

    assert.ok(worker.rules.some(r => r.id === 200000));
    assert.equal(worker.config.id, "direct-action");
});

test("Keep working ordinary rules when the regex quota is low", async () => {
    const first = recoveryWorker();
    first.chrome.declarativeNetRequest.MAX_NUMBER_OF_REGEX_RULES = 2;
    await first.syncSites();

    assert.ok(first.rules.some(r => r.action?.redirect?.transform));
    assert.ok(!first.rules.some(r => r.action?.redirect?.regexSubstitution));

    const worker = recoveryWorker(first);
    worker.chrome.declarativeNetRequest.MAX_NUMBER_OF_REGEX_RULES = 2;
    await checkPages(worker);

    assert.deepEqual(worker.changes, [["lists"], ["check"]]);
});

function reloadWorker() {
    const worker = siteWorker();
    const saved = {};
    worker.URL = URL;
    worker.setTimeout = setTimeout;
    worker.clearTimeout = clearTimeout;
    worker.chrome.permissions.contains = async () => true;
    worker.chrome.storage.session = {
        async get(key) { return { [key]: saved[key] }; },
        async set(items) { Object.assign(saved, items); },
        async remove(key) { delete saved[key]; }
    };

    vm.runInContext(
        fs.readFileSync(require.resolve("./general-strike.js"), "utf8"),
        worker
    );

    const page = {
        tab: { id: 7 },
        frameId: 0,
        origin: "https://example.org",
        documentId: "before"
    };
    const navigation = { type: "reload", key: "entry" };
    const loaded = { type: "page-loaded", navigation };

    worker.requestStrike(page, navigation.key);
    const next = { ...page, documentId: "after" };
    const later = { ...page, documentId: "later" };
    return { worker, next, later, loaded, saved };
}

for (const message of ["page-loaded", "page-restored"]) {
    test(`A failed settings read on ${message} ends the reload`, async t => {
        const { worker, next, later, loaded, saved } = reloadWorker();
        t.after(() => worker.cancelStrikeRequest(7));

        const event = message === "page-loaded" ? loaded : message;
        let reads = 0;
        worker.getExemptSites = async () => {
            if (++reads === 1) throw new Error("Settings unavailable");
            return [];
        };

        await assert.rejects(worker.canClean(next, event), /Settings unavailable/);
        assert.equal(vm.runInContext("pendingReloads.size", worker), 0);
        assert.equal(await worker.canClean(later, loaded), true);
        assert.deepEqual(saved, {});
    });
}

test("An access check leaves the intended reload intact", async t => {
    const { worker, next, loaded, saved } = reloadWorker();
    t.after(() => worker.cancelStrikeRequest(7));

    assert.equal(await worker.canClean(next, "can-clean"), true);
    assert.equal(await worker.canClean(next, loaded), false);
    assert.equal(saved["strike:7"].documentId, "after");
});

test("Revoked access prevents saving a reload exemption", async t => {
    const { worker, next, loaded, saved } = reloadWorker();
    t.after(() => worker.cancelStrikeRequest(7));

    worker.chrome.permissions.getAll = async () => ({ origins: [] });
    worker.chrome.permissions.contains = async () => false;

    assert.equal(await worker.canClean(next, loaded), false);
    assert.equal(vm.runInContext("pendingReloads.size", worker), 0);
    assert.deepEqual(saved, {});
});

function fakeAlarms() {
    const alarms = new Map();
    let listener;

    return {
        onAlarm: { addListener(fn) { listener = fn; } },
        async get(name) { return alarms.get(name); },
        async create(name, options) { alarms.set(name, { name, ...options }); },
        async clear(name) { return alarms.delete(name); },
        fire(alarm) {
            alarms.delete(alarm.name);
            listener(alarm);
        }
    };
}

const retryName = "site-sync-retry";

async function failedSiteSync() {
    const worker = recoveryWorker();
    await worker.syncSites();

    worker.chrome.permissions.getAll = async () => {
        throw new Error("Settings unavailable");
    };

    worker.updateSites();
    await vm.runInContext("pending", worker);

    assert.deepEqual(worker.rules, [{ id: 42 }]);
    assert.equal(worker.config, null);

    const alarm = await worker.chrome.alarms.get(retryName);
    assert.deepEqual(alarm, { name: retryName, delayInMinutes: 1 });
    return { worker, alarm };
}

test("Restore cleaning after a worker restart without a page request", async () => {
    const { worker, alarm } = await failedSiteSync();
    const restarted = recoveryWorker(worker);
    assert.equal(restarted.config, null);

    restarted.chrome.alarms.fire(alarm);
    await vm.runInContext("pending", restarted);

    assert.ok(restarted.rules.some(r => r.id === 200000));
    assert.equal(restarted.config.id, "direct-action");
});

test("The retry respects newly revoked access", async () => {
    const { worker, alarm } = await failedSiteSync();
    worker.chrome.permissions.getAll = async () => ({ origins: [] });

    worker.chrome.alarms.fire(alarm);
    await vm.runInContext("pending", worker);

    assert.deepEqual(worker.rules, [{ id: 42 }]);
    assert.equal(worker.config, null);
    assert.equal(await worker.chrome.alarms.get(retryName), undefined);
});

test("Repeated failures neither postpone nor repeat the alarm", async () => {
    const { worker, alarm } = await failedSiteSync();
    const alarms = worker.chrome.alarms;

    worker.updateSites();
    await vm.runInContext("pending", worker);
    assert.equal(await alarms.get(retryName), alarm);

    alarms.fire(alarm);
    await vm.runInContext("pending", worker);
    assert.equal(await alarms.get(retryName), undefined);
    assert.equal(worker.config, null);
});

test("Earlier recovery cancels only the site retry", async () => {
    const { worker } = await failedSiteSync();
    const alarms = worker.chrome.alarms;
    await alarms.create("night-shift", { when: 12345 });
    worker.chrome.permissions.getAll = async () => ({ origins: [] });

    worker.updateSites();
    await vm.runInContext("pending", worker);

    assert.equal(await alarms.get(retryName), undefined);
    assert.ok(await alarms.get("night-shift"));
});