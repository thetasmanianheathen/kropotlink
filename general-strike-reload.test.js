const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const {
    requestStrike,
    cancelStrikeRequest,
    confirmStrike,
    hasActiveStrike,
    endStrike
} = require("./general-strike.js");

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