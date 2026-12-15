console.log("Workers of the web, initialise!");

const scriptId = "direct-action";
const filter = { ids: [scriptId] };

function isWebsite(site) {
    if (site === "https://*/*" || site === "http://*/*") return true;

    // Reject encoded wildcards in individual hostnames.
    return /^https?:\/\/[^/*%]+\/\*$/.test(site);
}

async function syncSites() {
    const { origins = [] } = await chrome.permissions.getAll();
    const matches = origins.filter(isWebsite);

    const [registered] = await chrome.scripting.getRegisteredContentScripts(filter);

    if (!matches.length) {
        if (registered) {
            await chrome.scripting.unregisterContentScripts(filter);
        }
        return;
    }

    const script = {
        id: scriptId,
        matches,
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

// The browser tells us which site asked -- only reply with yes or no.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message !== "can-clean") return;

    const site = `${sender.origin}/*`;

    if (!isWebsite(site)) {
        reply(false);
        return;
    }

    chrome.permissions.contains({ origins: [site] })
        .then(reply, () => reply(false));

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