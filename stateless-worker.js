importScripts(
    "conscientious-objection.js",
    "general-strike.js",
    "seasonal-worker.js",
    "night-shift.js"
);

console.log("Workers of the web, initialise!");

const scriptId = "direct-action";
const filter = { ids: [scriptId] };
const storageReady = restrictStorage();

async function restrictStorage() {
    try {
        await chrome.storage.local.setAccessLevel({
            accessLevel: "TRUSTED_CONTEXTS"
        });

        return true;
    } catch (error) {
        console.error("Could not restrict local storage:", error);
        return false;
    }
}

async function readList(filename) {
    const url = chrome.runtime.getURL(`lists/${filename}`);
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`Could not read ${filename} (${response.status})`);
    }

    return response.text();
}

async function loadBundledLists() {
    const [blocklist, exceptions] = await Promise.all([
        readList("blocklist.txt"),
        readList("exceptions.txt")
    ]);

    return { blocklist, exceptions };
}

function isWebsite(site) {
    if (site === "https://*/*" || site === "http://*/*") return true;

    // Reject encoded wildcards in individual hostnames.
    return /^https?:\/\/[^/*%]+\/\*$/.test(site);
}

async function getSettings() {
    if (!(await storageReady)) {
        throw new Error("Local storage access was not restricted.");
    }

    const [{ origins = [] }, exemptSites] = await Promise.all([
        chrome.permissions.getAll(),
        getExemptSites()
    ]);

    return { origins, exemptSites };
}

async function syncSites() {
    const { origins, exemptSites } = await getSettings();
    const matches = origins.filter(isWebsite);

    const [registered] = await chrome.scripting.getRegisteredContentScripts(filter);

    if (!matches.length) {
        if (registered) {
            await chrome.scripting.unregisterContentScripts(filter);
        }
        return;
    }

    // Keep the scripts off exempt pages when they load.
    const excludeMatches = exemptSites
        .filter(host => isExempt(host, origins, exemptSites))
        .map(host => `*://${host}/*`);

    const script = {
        id: scriptId,
        matches,
        excludeMatches,
        js: ["the-commons.js", "expropriation.js", "direct-action.js"],
        runAt: "document_idle",
        persistAcrossSessions: true
    };

    if (registered) {
        await chrome.scripting.updateContentScripts([script]);
    } else {
        await chrome.scripting.registerContentScripts([script]);
    }
}

// Finish one permission change before dealing with the next.
let pending = Promise.resolve();

function updateSites() {
    pending = pending.then(syncSites).catch(error => {
        console.error("Could not update link cleaning:", error);
    });
}

function hasAllSites(origins) {
    return origins.includes("https://*/*") &&
           origins.includes("http://*/*");
}

// If a strike is authorised, is it even a strike?
async function reloadOnce({ tabId, documentId, origin, key }) {
    const { origins, exemptSites } = await getSettings();
    if (!hasAllSites(origins)) return false;

    const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true
    });

    if (!tab?.url || tab.id !== tabId || tab.pendingUrl) return false;

    const url = new URL(tab.url);

    if (url.origin !== origin || !isWebsite(`${origin}/*`)) return false;
    if (isExempt(url.hostname, origins, exemptSites)) return false;

    const target = { tab, frameId: 0, documentId };
    if (!requestStrike(target, key)) return false;

    const request = pendingReloads.get(tabId);
    const message = { type: "start-reload", key };

    let started = false;

    try {
        // The tab might now contain a different page.
        started = await chrome.tabs.sendMessage(tabId, message, { documentId });
        return started === true;
    } finally {
        if (started !== true && pendingReloads.get(tabId) === request) {
            cancelStrikeRequest(tabId);
        }
    }
}

async function canClean(sender, message) {
    const site = `${sender.origin}/*`;
    if (!sender.tab || sender.frameId !== 0 || !isWebsite(site)) return false;

    const { hostname } = new URL(sender.origin);
    const { origins, exemptSites } = await getSettings();

    const allSites = hasAllSites(origins);
    const exempt = isExempt(hostname, origins, exemptSites);
    const restored = message === "page-restored";

    // A routine access check must never use up a reload request.
    if (message?.type === "page-loaded") {
        if (!allSites || exempt) {
            cancelStrikeRequest(sender.tab.id);
        } else if (await confirmStrike(sender, message.navigation)) {
            return false;
        }
    }

    if (allSites || restored) {
        const onStrike = await hasActiveStrike(sender, chrome.storage.session, { restored });
        if (onStrike) return false;
    }

    if (exempt) return false;

    return chrome.permissions.contains({ origins: [site] });
}

let listRequest;

async function listsForPage(sender, message) {
    if (!(await canClean(sender, message))) return false;

    // Tabs can share the same request, even while the files are loading.
    if (!listRequest) {
        listRequest = loadBundledLists().catch(error => {
            listRequest = undefined;
            console.error("Could not load bundled lists:", error);
            return false;
        });
    }

    return listRequest;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message === "strike-target") {
        reply(getStrikeTarget(sender));
        return;
    }

    if (message?.type === "reload-once") {
        const popup = chrome.runtime.getURL("popup.html");

        if (sender.id !== chrome.runtime.id || sender.url !== popup) {
            reply(false);
            return;
        }

        reloadOnce(message).then(reply, () => reply(false));
        return true;
    }

    if (message === "reload-cancelled") {
        const page = getStrikeTarget(sender);

        if (page && pendingReloads.get(page.tabId)?.documentId === page.documentId) {
            cancelStrikeRequest(page.tabId);
        }

        reply(true);
        return;
    }

    if (message !== "can-clean" && message !== "page-restored" &&
        message?.type !== "page-loaded") return;

    listsForPage(sender, message).then(reply, () => reply(false));
    return true;
});

async function notifyTabs() {
    const tabs = await chrome.tabs.query({});

    const messages = tabs
        .filter(tab => tab.id >= 0)
        .map(tab => chrome.tabs.sendMessage(tab.id, "check-access"));

    // Most tabs won't have Kropotlink running in them.
    await Promise.allSettled(messages);
}

function accessChanged() {
    updateSites();
    notifyTabs().catch(console.error);
}

chrome.runtime.onInstalled.addListener(updateSites);
chrome.runtime.onStartup.addListener(updateSites);
chrome.permissions.onAdded.addListener(accessChanged);
chrome.permissions.onRemoved.addListener(accessChanged);

chrome.tabs.onRemoved.addListener(tabId => {
    endStrike(tabId).catch(console.error);
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (Object.keys(changes).some(key => key.startsWith(exemptionPrefix))) {
        accessChanged();
    }
});