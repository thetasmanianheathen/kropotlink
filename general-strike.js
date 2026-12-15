// Don't be a scab. STRIKE! -- but this one does have limits.

function getStrikeTarget(sender) {
    const tabId = sender?.tab?.id;
    const documentId = sender?.documentId;

    // Only the main page can go on strike.
    if (sender?.frameId !== 0) return null;
    if (!Number.isInteger(tabId) || tabId < 0) return null;
    if (typeof documentId !== "string" || !documentId.trim()) return null;

    return { tabId, documentId };
}

function isOnStrike(strike, sender) {
    if (!strike) return false;

    const page = getStrikeTarget(sender);
    if (!page) return false;

    return strike.tabId === page.tabId &&
           strike.documentId === page.documentId;
}

function strikeKey(tabId) {
    return `strike:${tabId}`;
}

// Only call this once the worker has confirmed the requested reload.
async function saveStrike(sender, storage = chrome.storage.session) {
    const page = getStrikeTarget(sender);
    if (!page) return false;

    await storage.set({ [strikeKey(page.tabId)]: page });
    return true;
}

async function hasActiveStrike(sender, storage = chrome.storage.session, options = {}) {
    const page = getStrikeTarget(sender);
    if (!page) return false;

    const key = strikeKey(page.tabId);
    const saved = await storage.get(key);

    if (!isOnStrike(saved[key], sender)) return false;

    if (options.restored === true) {
        await endStrike(page.tabId, storage);
        return false;
    }

    return true;
}

async function endStrike(tabId, storage = chrome.storage.session) {
    if (!Number.isInteger(tabId) || tabId < 0) return;

    await storage.remove(strikeKey(tabId));
}

if (typeof module !== "undefined") {
    module.exports = {
        getStrikeTarget,
        isOnStrike,
        saveStrike,
        hasActiveStrike,
        endStrike
    };
}