// Don't be a scab. STRIKE! -- but this one does have limits.

const pendingReloads = new Map();
const reloadLimitMs = 15000;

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

function requestStrike(sender, key) {
    const page = getStrikeTarget(sender);
    if (!page || typeof key !== "string" || !key.trim()) return false;

    const { tabId, documentId } = page;

    // A new strike replaces the previous one.
    cancelStrikeRequest(tabId);

    const request = {
        documentId,
        key,
        requestedAt: Date.now()
    };
    // Each strike has its own finishing bell.
    request.finished = new Promise(resolve => {
        request.finish = resolve;
    });

    // Even a general strike must eventually end.
    request.timer = setTimeout(() => {
        // An old deadline must never cancel a newer strike.
        if (pendingReloads.get(tabId) === request) {
            cancelStrikeRequest(tabId);
        }
    }, reloadLimitMs);

    pendingReloads.set(tabId, request);

    return true;
}

function waitForStrikeEnd(tabId) {
    return pendingReloads.get(tabId)?.finished ?? Promise.resolve();
}

function cancelStrikeRequest(tabId) {
    const request = pendingReloads.get(tabId);
    if (!request) return;

    clearTimeout(request.timer);
    pendingReloads.delete(tabId);

    // Ring the bell.
    request.finish();
}
// Only the first page load gets a chance to claim the request.
async function confirmStrike(sender, navigation,
    storage = chrome.storage.session, canSave = null) {

    const page = getStrikeTarget(sender);
    if (!page) return false;

    const request = pendingReloads.get(page.tabId);
    if (!request) return false;

    // Release the temporary rule before checking permissions.
    cancelStrikeRequest(page.tabId);

    const age = Date.now() - request.requestedAt;
    if (age < 0 || age >= reloadLimitMs) return false;
    if (page.documentId === request.documentId) return false;
    if (navigation?.type !== "reload" || navigation.restored === true) return false;
    if (navigation.key !== request.key) return false;

    if (canSave && !(await canSave())) return false;

    return saveStrike(sender, storage);
}

async function saveStrike(sender, storage = chrome.storage.session) {
    const page = getStrikeTarget(sender);
    if (!page) return false;

    await storage.set({ [strikeKey(page.tabId)]: page });
    return true;
}

async function hasActiveStrike(sender, storage = chrome.storage.session, options = {}) {
    const page = getStrikeTarget(sender);
    if (!page) return false;

    if (options.restored === true) cancelStrikeRequest(page.tabId);

    const key = strikeKey(page.tabId);
    const saved = await storage.get(key);

    if (!isOnStrike(saved[key], sender)) return false;

    if (options.restored === true) {
        await storage.remove(key);
        return false;
    }

    return true;
}

async function endStrike(tabId, storage = chrome.storage.session) {
    if (!Number.isInteger(tabId) || tabId < 0) return;

    cancelStrikeRequest(tabId);
    await storage.remove(strikeKey(tabId));
}

if (typeof module !== "undefined") {
    module.exports = {
        getStrikeTarget,
        isOnStrike,
        requestStrike,
        waitForStrikeEnd,
        cancelStrikeRequest,
        confirmStrike,
        saveStrike,
        hasActiveStrike,
        endStrike
    };
}