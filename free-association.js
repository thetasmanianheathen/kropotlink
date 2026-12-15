const managerTitle = document.getElementById("manager-title");
const description = document.getElementById("manager-description");
const listTitle = document.getElementById("list-title");
const form = document.getElementById("add-site-form");
const address = document.getElementById("site-address");
const addButton = form.querySelector("button");
const siteList = document.getElementById("site-list");
const siteStatus = document.getElementById("site-status");
const removeAll = document.getElementById("remove-all");

let sites = [];
let exemptions = false;
let revision = 0;
let saving = false;

function getSite(input) {
    const value = input.trim();

    if (!value || /\s/.test(value)) return null;

    try {
        // Assume HTTPS unless told otherwise.
        const url = new URL(
            value.includes("://") ? value : `https://${value}`
        );

        if (!["http:", "https:"].includes(url.protocol)) return null;
        if (url.username || url.password) return null;
        if (url.hostname.includes("*") || /%2a/i.test(url.hostname)) return null;
        if (url.hostname === "chromewebstore.google.com") return null;

        return exemptions ? url.hostname : `${url.origin}/*`;

    } catch {
        return null;
    }
}

function updateLabels() {
    managerTitle.textContent = exemptions ? "Manage exemptions" : "Manage sites";
    document.title = `Kropotlink — ${managerTitle.textContent}`;

    description.textContent = exemptions
        ? "Skip cleaning on these exact hostnames. Website access stays enabled."
        : "Choose which websites Kropotlink can access.";

    addButton.textContent = exemptions ? "Add exemption" : "Add site";
    listTitle.textContent = exemptions ? "Exempt websites" : "Authorised sites";
    removeAll.textContent = exemptions ? "Remove all exemptions" : "Revoke all site permissions";
}

function setBusy(busy) {
    address.disabled = busy;
    addButton.disabled = busy;
    siteList.inert = busy;
    removeAll.disabled = busy || sites.length === 0;
}

function createSiteRow(site) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const button = document.createElement("button");

    name.textContent = exemptions ? site : new URL(site).origin;

    button.type = "button";
    button.textContent = exemptions ? "Remove" : "Revoke";

    const label = exemptions
        ? `Remove exemption for ${site}`
        : `Revoke access to ${name.textContent}`;

    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => removeSites([site]));

    row.append(name, button);

    return row;
}

async function loadSites() {
    if (saving) return;

    const check = ++revision;
    setBusy(true);

    try {
        const { origins = [] } = await chrome.permissions.getAll();

        const allSites = origins.includes("https://*/*") &&
                         origins.includes("http://*/*");

        const list = allSites
            ? await getExemptSites()
            : origins.filter(site => /^https?:\/\/[^/*%]+\/\*$/.test(site)).sort();

        // The popup may have changed the mode while we were waiting.
        if (check !== revision) return;

        if (allSites !== exemptions) {
            address.value = "";
            siteStatus.textContent = "";
        }

        exemptions = allSites;
        sites = list;

        updateLabels();
        siteList.replaceChildren();

        if (sites.length === 0) {
            const row = document.createElement("li");

            row.textContent = exemptions
                ? "No websites are exempt."
                : "No websites have been authorised.";

            siteList.append(row);
        }

        for (const site of sites) {
            siteList.append(createSiteRow(site));
        }

        setBusy(false);

    } catch (error) {
        if (check !== revision) return;

        siteList.replaceChildren();
        siteStatus.textContent = "Could not load websites. Reload this page to retry.";
        console.error(error);
    }
}

async function saveChange(action) {
    if (addButton.disabled) return;

    saving = true;
    setBusy(true);

    try {
        siteStatus.textContent = await action();

    } catch (error) {
        siteStatus.textContent = "Could not save the change.";
        console.error(error);

    } finally {
        saving = false;
        await loadSites();
    }
}

form.addEventListener("submit", event => {
    event.preventDefault();

    const site = getSite(address.value);

    if (!site) {
        siteStatus.textContent = "Please enter a valid website address.";
        return;
    }

    if (sites.includes(site)) {
        siteStatus.textContent = exemptions
            ? "This website is already exempt."
            : "This website is already authorised.";

        return;
    }

    saveChange(async () => {
        if (exemptions) {
            await addExemption(site);

        } else {
            const granted = await chrome.permissions.request({
                origins: [site]
            });

            if (!granted) return "Permission declined.";
        }

        address.value = "";

        return exemptions ? "Exemption added." : "Website added.";
    });
});

function removeSites(selected) {
    saveChange(async () => {
        if (exemptions) {
            // Leave the rest of local storage alone.
            await chrome.storage.local.remove(selected.map(exemptionKey));

            return selected.length === 1
                ? "Exemption removed."
                : "Exemptions removed.";
        }

        const removed = await chrome.permissions.remove({
            origins: selected
        });

        return removed
            ? "Website access revoked."
            : "Could not revoke website access.";
    });
}

removeAll.addEventListener("click", () => {
    if (!sites.length) return;

    // Collective disassociation requires a little more consideration.
    const question = exemptions
        ? "Remove all exemptions and resume cleaning on these websites?"
        : "Revoke access to all authorised websites?";

    if (window.confirm(question)) removeSites(sites);
});

chrome.permissions.onAdded.addListener(loadSites);
chrome.permissions.onRemoved.addListener(loadSites);

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (Object.keys(changes).some(key => key.startsWith(exemptionPrefix))) {
        loadSites();
    }
});

loadSites();