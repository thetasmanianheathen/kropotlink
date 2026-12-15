const test = require("node:test");
const assert = require("node:assert/strict");

const { getStrikeTarget, isOnStrike } = require("./general-strike.js");

const page = {
    tab: { id: 7 },
    frameId: 0,
    documentId: "document-a",
    origin: "https://example.com",
    url: "https://example.com/articles?keep=42"
};

const strike = {
    tabId: 7,
    documentId: "document-a"
};

test("Keep only the tab and document IDs", () => {
    assert.deepEqual(getStrikeTarget(page), strike);
});

test("Recognise the exempted document", () => {
    assert.equal(isOnStrike(strike, page), true);
});

test("Keep cleaning in another tab", () => {
    const otherTab = { ...page, tab: { id: 8 } };

    assert.equal(isOnStrike(strike, otherTab), false);
});

test("End the strike when the same URL is reloaded", () => {
    const reloaded = { ...page, documentId: "document-b" };

    assert.equal(isOnStrike(strike, reloaded), false);
});

test("Ignore embedded frames", () => {
    const frame = { ...page, frameId: 1 };

    assert.equal(getStrikeTarget(frame), null);
    assert.equal(isOnStrike(strike, frame), false);
});

test("Require a frame ID", () => {
    assert.equal(getStrikeTarget({ ...page, frameId: undefined }), null);
});

test("Handle a missing sender", () => {
    assert.equal(getStrikeTarget(undefined), null);
    assert.equal(isOnStrike(strike, undefined), false);
});

test("Handle a missing strike", () => {
    assert.equal(isOnStrike(null, page), false);
});

test("Require a browser tab", () => {
    assert.equal(getStrikeTarget({ ...page, tab: undefined }), null);
});

test("Reject invalid tab IDs", () => {
    for (const id of [-1, 1.5, "7", undefined]) {
        assert.equal(getStrikeTarget({ ...page, tab: { id } }), null);
    }
});

test("Accept zero as a tab ID", () => {
    const firstTab = { ...page, tab: { id: 0 } };

    assert.deepEqual(getStrikeTarget(firstTab), {
        tabId: 0,
        documentId: "document-a"
    });
});

test("Reject missing, blank or non-text document IDs", () => {
    for (const documentId of [undefined, null, "", "   ", 42]) {
        assert.equal(getStrikeTarget({ ...page, documentId }), null);
    }
});
// Temporary storage

const { saveStrike, hasActiveStrike, endStrike } = require("./general-strike.js");

function mockStorage() {
    const data = {};

    return {
        async get(key) {
            if (key === null) return { ...data };
            return Object.hasOwn(data, key) ? { [key]: data[key] } : {};
        },

        async set(items) {
            Object.assign(data, items);
        },

        async remove(key) {
            delete data[key];
        }
    };
}

const reloadedPage = { ...page, documentId: "document-b" };
const secondTab = { ...page, tab: { id: 8 }, documentId: "document-c" };

test("Start with no active strike", async () => {
    const storage = mockStorage();

    assert.equal(await hasActiveStrike(page, storage), false);
});

test("Save only the tab and document IDs", async () => {
    const storage = mockStorage();

    assert.equal(await saveStrike(page, storage), true);
    assert.deepEqual(await storage.get(null), { "strike:7": strike });
});

test("Keep the strike active when access is checked again", async () => {
    const storage = mockStorage();
    await saveStrike(page, storage);

    assert.equal(await hasActiveStrike(page, storage), true);
    assert.equal(await hasActiveStrike(page, storage), true);
});

test("Apply the strike to one document between two reloads", async () => {
    const storage = mockStorage();
    const nextReload = { ...page, documentId: "document-d" };

    await saveStrike(reloadedPage, storage);

    assert.equal(await hasActiveStrike(page, storage), false);
    assert.equal(await hasActiveStrike(reloadedPage, storage), true);
    assert.equal(await hasActiveStrike(nextReload, storage), false);
});

test("Refuse a strike from an embedded frame", async () => {
    const storage = mockStorage();
    const frame = { ...page, frameId: 1 };

    assert.equal(await saveStrike(frame, storage), false);
    assert.deepEqual(await storage.get(null), {});
});

test("Leave another tab unaffected", async () => {
    const storage = mockStorage();
    await saveStrike(page, storage);

    assert.equal(await hasActiveStrike(secondTab, storage), false);
});

test("Replace an earlier strike in the same tab", async () => {
    const storage = mockStorage();
    await saveStrike(page, storage);
    await saveStrike(reloadedPage, storage);

    assert.equal(await hasActiveStrike(page, storage), false);
    assert.equal(await hasActiveStrike(reloadedPage, storage), true);
});

test("End one strike without ending another", async () => {
    const storage = mockStorage();
    await saveStrike(page, storage);
    await saveStrike(secondTab, storage);

    await endStrike(7, storage);

    assert.equal(await hasActiveStrike(page, storage), false);
    assert.equal(await hasActiveStrike(secondTab, storage), true);
});

test("Preserve unrelated session data", async () => {
    const storage = mockStorage();
    await storage.set({ theme: "cream" });
    await saveStrike(page, storage);
    await endStrike(7, storage);

    assert.deepEqual(await storage.get(null), { theme: "cream" });
});

test("Reject a text tab ID when ending a strike", async () => {
    const storage = mockStorage();
    await saveStrike(page, storage);
    await endStrike("7", storage);

    assert.equal(await hasActiveStrike(page, storage), true);
});

test("Report a failed save", async () => {
    const storage = {
        async set() {
            throw new Error("Storage unavailable");
        }
    };

    await assert.rejects(saveStrike(page, storage), /Storage unavailable/);
});
test("Going back to a cached page ends its temporary exemption", async () => {
    const storage = mockStorage();
    await saveStrike(reloadedPage, storage);

    assert.equal(await hasActiveStrike(reloadedPage, storage), true);

    const active = await hasActiveStrike(reloadedPage, storage, {
        restored: true
    });

    assert.equal(active, false);
    assert.equal(await hasActiveStrike(reloadedPage, storage), false);
});