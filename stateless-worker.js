importScripts(
    "conscientious-objection.js",
    "general-strike.js",
    "the-commons.js",
    "the-barricades.js",
    "seasonal-worker.js",
    "night-shift.js"
);

console.log("Workers of the web, initialise!");

const scriptId = "direct-action";
const filter = { ids: [scriptId] };
let storageReady;
ensureStorageRestricted();
let reloadRulesReady = prepareReloadRules();

// The previous shift may have left some barricades behind.
async function prepareReloadRules() {
    try {
        await clearAbandonedReloadRules();
        return true;
    } catch {
        reloadRulesReady = null;
        console.error("Could not clear abandoned reload exemptions.");
        return false;
    }
}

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

// Share an attempt between callers. Only remember success.
function ensureStorageRestricted() {
    storageReady ??= restrictStorage().then(ready => {
        if (!ready) storageReady = null;
        return ready;
    });

    return storageReady;
}

async function getSettings() {
    if (!(await ensureStorageRestricted())) {
        throw new Error("Local storage access was not restricted.");
    }

    const [{ origins = [] }, exemptSites] = await Promise.all([
        chrome.permissions.getAll(),
        getExemptSites()
    ]);

    return { origins, exemptSites };
}

async function syncSites(recoveredLists) {
    let settings;

    try {
        settings = await getSettings();
    } catch {
        console.warn("Could not verify site access. Withdrawing link cleaning before retrying.");
        await applySites({ origins: [], exemptSites: [] });
        settings = await getSettings();
    }

    await applySites(settings, recoveredLists);
}

async function applySites({ origins, exemptSites }, recoveredLists) {
    const matches = origins.filter(isWebsite);
    let lists = { blocklist: "", exceptions: "" };

    if (matches.length) {
        try {
            lists = recoveredLists ?? await loadBundledLists();
            listRequest = Promise.resolve(lists);
        } catch {
            listRequest = undefined;
            console.error("Could not load bundled lists. Trying to withdraw incoming URL rules.");
        }
    }

    try {
        await refreshNavigationRules(
            createRules(lists.blocklist, lists.exceptions),
            { origins: matches, exemptSites, includeFallbacks: true }
        );
    } catch {
        listRequest = undefined;
        console.error("Could not update incoming URL rules.");
    }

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
        const current = {
            ...registered,
            excludeMatches: registered.excludeMatches ?? []
        };

        if (Object.keys(script).every(key => sameRuleData(current[key], script[key]))) {
            return;
        }

        await chrome.scripting.updateContentScripts([script]);
    } else {
        await chrome.scripting.registerContentScripts([script]);
    }
}

// Finish one permission change before dealing with the next.
let pending = Promise.resolve();

const siteRetryAlarm = "site-sync-retry";

function queueSiteSync(lists, isRetry = false) {
    pending = pending.then(async () => {
        let failed = false;

        try {
            await syncSites(lists);
        } catch (error) {
            failed = true;
            listRequest = undefined;
            console.error("Could not update link cleaning:", error);
        }

        // A retry must never schedule another retry.
        if (isRetry) return;

        const scheduled = await chrome.alarms.get(siteRetryAlarm);

        if (failed && !scheduled) {
            await chrome.alarms.create(siteRetryAlarm, { delayInMinutes: 1 });
        } else if (!failed && scheduled) {
            await chrome.alarms.clear(siteRetryAlarm);
        }
    }).catch(error => {
        console.error("Could not manage the site retry alarm:", error);
    });
}

chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === siteRetryAlarm) queueSiteSync(undefined, true);
});

function updateSites() {
    queueSiteSync();
}

function hasAllSites(origins) {
    return origins.includes("https://*/*") &&
           origins.includes("http://*/*");
}

// If a strike is authorised, is it even a strike?
async function reloadOnce({ tabId, documentId, origin, key }, respond) {
    // Share one retry after a failed cleanup. Keep a successful result.
    reloadRulesReady ??= prepareReloadRules();
    if (!(await reloadRulesReady)) return false;
    const { origins, exemptSites } = await getSettings();
    if (!hasAllSites(origins)) return false;

    const query = { active: true, lastFocusedWindow: true };
    const [tab] = await chrome.tabs.query(query);

    if (!tab?.url || tab.id !== tabId || tab.pendingUrl) return false;

    const url = new URL(tab.url);

    if (url.origin !== origin || !isWebsite(`${origin}/*`)) return false;
    if (isExempt(url.hostname, origins, exemptSites)) return false;

    const target = { tab, frameId: 0, documentId };
    if (!requestStrike(target, key)) return false;

    const request = pendingReloads.get(tabId);
    const finished = waitForStrikeEnd(tabId);

    async function start() {
        // The tab may have changed while the rule was installed.
        const [current] = await chrome.tabs.query(query);

        if (current?.id !== tabId || current.pendingUrl ||
            current.url !== tab.url) return false;

        if (pendingReloads.get(tabId) !== request) return false;

        const age = Date.now() - request.requestedAt;
        if (age < 0 || age >= reloadLimitMs) return false;

        const message = { type: "start-reload", key };
        return chrome.tabs.sendMessage(tabId, message, { documentId });
    }

    async function run() {
        const started = await Promise.race([
            start(),
            finished.then(() => false)
        ]);

        if (started !== true) return false;

        // Let the popup close while the strike continues.
        respond(true);
        await finished;
        return true;
    }

    try {
        if (!url.search) return await run();

        return await withReloadRule(tabId, tab.url, run);
    } finally {
        if (pendingReloads.get(tabId) === request) {
            cancelStrikeRequest(tabId);
        }
    }
}

async function canClean(sender, message) {
    const site = `${sender.origin}/*`;
    if (!sender.tab || sender.frameId !== 0 || !isWebsite(site)) return false;

    const { hostname } = new URL(sender.origin);
    const storage = chrome.storage.session;
    const restored = message === "page-restored";
    let settings;

    async function reloadAllowed() {
        settings = await getSettings();
        return hasAllSites(settings.origins) &&
            !isExempt(hostname, settings.origins, settings.exemptSites);
    }

    // Consume a navigation before waiting for settings.
    // Routine access checks leave pending reloads alone.
    if (restored) {
        await hasActiveStrike(sender, storage, { restored });
    } else if (message?.type === "page-loaded") {
        const confirmed = await confirmStrike(
            sender, message.navigation, storage, reloadAllowed
        );
        if (confirmed) return false;
    }

    const { origins, exemptSites } = settings ?? await getSettings();
    if (isExempt(hostname, origins, exemptSites)) return false;

    if (!restored && hasAllSites(origins) &&
        await hasActiveStrike(sender, storage)) return false;

    return chrome.permissions.contains({ origins: [site] });
}

let listRequest;

async function loadPageLists() {
    const lists = await loadBundledLists();
    queueSiteSync(lists);
    return lists;
}

async function listsForPage(sender, message) {
    if (!(await canClean(sender, message))) return false;

    // Tabs can share the same request, even while the files are loading.
    if (!listRequest) {
        listRequest = loadPageLists().catch(error => {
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

        let replied = false;

        function respond(started) {
            if (replied) return;

            replied = true;
            reply(started === true);
        }

        reloadOnce(message, respond).then(respond, () => {
            console.error("Could not complete the temporary reload.");
            respond(false);
        });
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