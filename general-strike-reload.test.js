const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const {
    requestStrike,
    waitForStrikeEnd,
    cancelStrikeRequest,
    confirmStrike,
    hasActiveStrike,
    endStrike
} = require("./general-strike.js");

const { withReloadRule } = require("./the-barricades.js");

const page = {
    tab: { id: 7 },
    frameId: 0,
    documentId: "before"
};

const reloaded = { ...page, documentId: "after" };
const reload = { type: "reload", key: "entry-a" };

let saved;

const storage = {
    async get(key) {
        return { [key]: saved[key] };
    },

    async set(items) {
        Object.assign(saved, items);
    },

    async remove(key) {
        delete saved[key];
    }
};

beforeEach(() => {
    saved = {};
    cancelStrikeRequest(page.tab.id);
});

function request() {
    assert.equal(requestStrike(page, reload.key), true);
}

function confirm(sender = reloaded, navigation = reload) {
    return confirmStrike(sender, navigation, storage);
}

test("Leave ordinary reloads alone", async () => {
    assert.equal(await confirm(), false);
});

test("Exempt the new document once", async () => {
    request();
    assert.deepEqual(saved, {});

    assert.equal(await confirm(), true);
    assert.equal(await confirm(), false);

    assert.deepEqual(saved, {
        "strike:7": { tabId: 7, documentId: "after" }
    });
});

test("Reject a request without a valid history key", () => {
    for (const key of [undefined, null, "", "   ", 42]) {
        assert.equal(requestStrike(page, key), false);
    }
});

test("Ignore other tabs and embedded frames", async () => {
    request();

    assert.equal(await confirm({ ...reloaded, tab: { id: 8 } }), false);
    assert.equal(await confirm({ ...reloaded, frameId: 1 }), false);
    assert.equal(await confirm(), true);
});

test("The original document cannot claim the reload", async () => {
    request();

    assert.equal(await confirm(page), false);
    assert.equal(await confirm(), false);
});

test("A different navigation uses up the request", async () => {
    for (const navigation of [
        { ...reload, type: "navigate" },
        { ...reload, type: "back_forward" },
        { ...reload, key: "entry-b" },
        { ...reload, restored: true }
    ]) {
        request();
        assert.equal(await confirm(reloaded, navigation), false);
        assert.equal(await confirm(), false);
    }
});

test("Returning from the cache cancels a pending request", async () => {
    request();
    await hasActiveStrike(page, storage, { restored: true });

    assert.equal(await confirm(), false);
});

test("Respect a cancelled request", async () => {
    request();
    cancelStrikeRequest(page.tab.id);

    assert.equal(await confirm(), false);
});

test("Closing a tab cancels its request", async () => {
    request();
    await endStrike(page.tab.id, storage);

    assert.equal(await confirm(), false);
});

test("Expire the request at exactly 15 seconds", async t => {
    let now = 0;
    t.mock.method(Date, "now", () => now);

    request();
    now += 14999;
    assert.equal(await confirm(), true);
    await endStrike(page.tab.id, storage);

    request();
    now += 15000;
    assert.equal(await confirm(), false);
    assert.deepEqual(saved, {});
});

test("Only one simultaneous claim can succeed", async () => {
    request();
    const results = await Promise.all([confirm(), confirm()]);

    assert.deepEqual(results, [true, false]);
});

test("A failed save cannot be retried without a new request", async () => {
    const unavailable = {
        async set() {
            throw new Error("Storage unavailable");
        }
    };

    request();
    await assert.rejects(
        confirmStrike(reloaded, reload, unavailable),
        /Storage unavailable/
    );

    assert.equal(await confirm(), false);
});
test("End an abandoned strike after 15 seconds", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });

    request();

    t.mock.timers.tick(15000);

    assert.equal(await confirm(), false);
    assert.deepEqual(saved, {});
});

test("An old deadline cannot cancel a newer strike", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });

    request();

    t.mock.timers.tick(10000);

    request();

    // The first strike would have expired by now.
    t.mock.timers.tick(5000);

    assert.equal(await confirm(), true);
});
for (const [reason, finish] of [
    ["confirmation", () => confirm()],
    ["cancellation", () => cancelStrikeRequest(page.tab.id)],
    ["expiry", t => t.mock.timers.tick(15000)],
    ["tab closure", () => endStrike(page.tab.id, storage)],
    ["another navigation", () => confirm(reloaded, {
        ...reload,
        type: "navigate"
    })],
    ["cache restoration", () => hasActiveStrike(page, storage, {
        restored: true
    })]
]) {
    test(`Signal the end of a strike after ${reason}`, async t => {
        t.mock.timers.enable({ apis: ["setTimeout"] });

        request();

        let signals = 0;

        waitForStrikeEnd(page.tab.id).then(() => {
            signals++;
        });

        await Promise.resolve();
        assert.equal(signals, 0);

        await finish(t);
        assert.equal(signals, 1);

        // Nobody needs to ring the bell twice.
        cancelStrikeRequest(page.tab.id);
        await Promise.resolve();

        assert.equal(signals, 1);
    });
}

test("Replacing a strike ends only the earlier strike", async () => {
    request();

    const first = waitForStrikeEnd(page.tab.id);

    request();

    const second = waitForStrikeEnd(page.tab.id);

    assert.notEqual(first, second);

    let secondFinished = false;

    second.then(() => {
        secondFinished = true;
    });

    await first;

    assert.equal(secondFinished, false);
    assert.equal(await confirm(), true);
    assert.equal(secondFinished, true);
});
// A miniature browser for testing our barricades.
const address = "https://example.org/get?utm_source=test&keep=1";

function mockBarricades() {
    const active = new Map();

    return {
        active,

        async updateSessionRules({
            addRules = [],
            removeRuleIds = []
        }) {
            for (const id of removeRuleIds) {
                active.delete(id);
            }

            for (const rule of addRules) {
                if (active.has(rule.id)) {
                    throw new Error("Duplicate rule ID");
                }

                active.set(rule.id, rule);
            }
        }
    };
}
test("Keep the exemption until the strike ends", async () => {
    const dnr = mockBarricades();

    request();

    const finished = waitForStrikeEnd(page.tab.id);

    const result = await withReloadRule(7, address, async () => {
        await Promise.resolve();

        assert.equal(dnr.active.size, 1);

        const [rule] = dnr.active.values();

        assert.equal(rule.action.type, "allow");
        assert.deepEqual(rule.condition.tabIds, [7]);

        const confirmed = await confirm();

        await finished;

        return confirmed;
    }, dnr);

    assert.equal(result, true);
    assert.equal(dnr.active.size, 0);
});
test("Dismantle the exemption when a reload fails", async () => {
    const dnr = mockBarricades();

    await assert.rejects(
        withReloadRule(7, address, async () => {
            assert.equal(dnr.active.size, 1);

            throw new Error("Reload failed");
        }, dnr),
        /Reload failed/
    );

    assert.equal(dnr.active.size, 0);
});
test("Keep simultaneous exemptions independent", async () => {
    const dnr = mockBarricades();

    await withReloadRule(7, address, async () => {
        const [first] = dnr.active.keys();

        await withReloadRule(8, address, async () => {
            assert.equal(dnr.active.size, 2);
        }, dnr);

        assert.deepEqual([...dnr.active.keys()], [first]);
    }, dnr);

    assert.equal(dnr.active.size, 0);
});
test("Never remove a rule we failed to install", async () => {
    const changes = [];

    const dnr = {
        async updateSessionRules(change) {
            changes.push(change);
            throw new Error("Installation refused");
        }
    };

    let started = false;

    await assert.rejects(
        withReloadRule(7, address, async () => {
            started = true;
        }, dnr),
        /Installation refused/
    );

    assert.equal(started, false);
    assert.equal(changes.length, 1);
    assert.ok(changes[0].addRules);
});
test("Retry removal of a temporary exemption", async () => {
    const dnr = mockBarricades();
    const update = dnr.updateSessionRules.bind(dnr);
    const removals = [];

    let installedId;

    dnr.updateSessionRules = async change => {
        if (change.removeRuleIds) {
            removals.push([...change.removeRuleIds]);

            if (removals.length === 1) {
                throw new Error("Temporary removal failure");
            }
        }

        return update(change);
    };

    const result = await withReloadRule(7, address, async () => {
        [installedId] = dnr.active.keys();

        assert.equal(dnr.active.size, 1);

        return true;
    }, dnr);

    assert.equal(result, true);
    assert.equal(dnr.active.size, 0);

    assert.deepEqual(removals, [
        [installedId],
        [installedId]
    ]);
});

test("Retry two failed removals without disturbing another tab", async () => {
    const dnr = mockBarricades();
    const update = dnr.updateSessionRules.bind(dnr);
    const removals = [];
    let runs = 0;

    dnr.updateSessionRules = async change => {
        if (change.removeRuleIds) {
            removals.push([...change.removeRuleIds]);
            if (removals.length <= 2) throw new Error("Temporary failure");
        }
        return update(change);
    };

    await withReloadRule(7, address, async () => {
        const [first] = dnr.active.keys();
        let second;

        await withReloadRule(8, address, async () => {
            runs++;
            second = [...dnr.active.keys()].find(id => id !== first);
        }, dnr);

        assert.equal(runs, 1);
        assert.deepEqual(removals, [[second], [second], [second]]);
        assert.deepEqual([...dnr.active.keys()], [first]);
    }, dnr);

    assert.equal(dnr.active.size, 0);
});

test("Recover from temporary startup cleanup failures", async () => {
    const { clearAbandonedReloadRules, buildReloadRule } = require("./the-barricades.js");
    const dnr = mockBarricades();
    const update = dnr.updateSessionRules.bind(dnr);
    let reads = 0;
    let removals = 0;

    dnr.active.set(42, { id: 42 });
    dnr.active.set(1000000, buildReloadRule(1000000, 7, address));

    dnr.getSessionRules = async () => {
        if (++reads === 1) throw new Error("Read failed");
        return [...dnr.active.values()];
    };

    dnr.updateSessionRules = async change => {
        if (++removals === 1) throw new Error("Removal failed");
        return update(change);
    };

    assert.equal(await clearAbandonedReloadRules(dnr), 1);
    assert.equal(reads, 2);
    assert.equal(removals, 2);
    assert.deepEqual([...dnr.active.keys()], [42]);
});