// Exemptions are no longer the exclusive preserve of the ruling class.
const exemptionPrefix = "exempt:";

function isExempt(hostname, origins, exemptSites) {
    const allSites = origins.includes("https://*/*") &&
                     origins.includes("http://*/*");

    return allSites && exemptSites.includes(hostname);
}

function exemptionKey(hostname) {
    const host = hostname.trim().toLowerCase();

    // Accept just a hostname or a bracketed IPv6 address.
    if (!/^(?:[a-z0-9._-]+|\[[a-f0-9:]+\])$/.test(host)) {
        throw new Error("Expected a hostname such as example.com");
    }

    return exemptionPrefix + host;
}

function addExemption(hostname) {
    const key = exemptionKey(hostname);
    return chrome.storage.local.set({ [key]: true });
}

function removeExemption(hostname) {
    return chrome.storage.local.remove(exemptionKey(hostname));
}

async function getExemptSites() {
    const storage = chrome.storage.local;
    const keys = storage.getKeys
        ? await storage.getKeys()
        : Object.keys(await storage.get(null));

    return keys
        .filter(key => key.startsWith(exemptionPrefix))
        .map(key => key.slice(exemptionPrefix.length))
        .sort();
}

if (typeof module !== "undefined") {
    module.exports = { isExempt, addExemption, removeExemption, getExemptSites };
}