importScripts("conscientious-objection.js");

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
        js: ["expropriation.js", "direct-action.js"],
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

// Already open pages need to check again when settings change.
async function canClean(origin) {
    const site = `${origin}/*`;
    if (!isWebsite(site)) return false;

    const { hostname } = new URL(origin);
    const { origins, exemptSites } = await getSettings();

    if (isExempt(hostname, origins, exemptSites)) return false;

    return chrome.permissions.contains({ origins: [site] });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message !== "can-clean") return;

    canClean(sender.origin).then(reply, () => reply(false));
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

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (Object.keys(changes).some(key => key.startsWith(exemptionPrefix))) {
        accessChanged();
    }
});