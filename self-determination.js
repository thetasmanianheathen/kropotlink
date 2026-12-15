const allSites = {
    origins: ["https://*/*", "http://*/*"]
};

const controls = document.querySelector(".direct-action fieldset");
const siteControls = document.getElementById("site-controls");
const addSite = document.getElementById("add-current-site");
const manageSites = document.getElementById("manage-sites");
const siteStatus = document.getElementById("site-status");

let sitePermission = null;

async function getCurrentSite() {
    const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
    });

    if (!tab?.url) return null;

    const url = new URL(tab.url);

    // Leave browser settings and restricted pages alone.
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.hostname === "chromewebstore.google.com") return null;
    if (url.hostname.includes("*") || /%2a/i.test(url.hostname)) return null;

    // We only need the origin -- where they went on the site
    // is none of our business.
    return url.origin;
}

async function showCurrentScope(message = "") {
    controls.disabled = true;
    addSite.disabled = true;
    sitePermission = null;
    siteStatus.textContent = message;

    try {
        const hasAll = await chrome.permissions.contains(allSites);
        const scope = hasAll ? "all" : "custom";

        controls.querySelector(`input[value="${scope}"]`).checked = true;
        siteControls.hidden = hasAll;

        const site = hasAll ? null : await getCurrentSite();

        if (site) {
            sitePermission = { origins: [`${site}/*`] };

            const added = await chrome.permissions.contains(sitePermission);

            addSite.disabled = added;
            siteStatus.textContent = message || (added ? `Added: ${site}` : site);

        } else if (!hasAll) {
            siteStatus.textContent = message || "Open a regular website to add it.";
        }

        controls.disabled = false;

    } catch (error) {
        siteStatus.textContent = "Could not check website access.";
        console.error(error);
    }
}

async function changeAccess(permission, grant) {
    controls.disabled = true;
    addSite.disabled = true;

    let message = "";

    try {
        if (grant) {
            const allowed = await chrome.permissions.request(permission);

            if (!allowed) message = "Permission declined.";

        } else {
            const removed = await chrome.permissions.remove(permission);

            if (!removed) message = "Could not remove access.";
        }

    } catch (error) {
        message = "Could not change website access.";
        console.error(error);
    }

    // They might have clicked deny -- check what we actually got.
    await showCurrentScope(message);
}

controls.addEventListener("change", (event) => {
    if (event.target.name !== "scope") return;

    changeAccess(allSites, event.target.value === "all");
});

addSite.addEventListener("click", () => {
    if (sitePermission) changeAccess(sitePermission, true);
});

manageSites.addEventListener("click", async () => {
    try {
        await chrome.tabs.create({
            url: chrome.runtime.getURL("sites.html")
        });

    } catch (error) {
        siteStatus.textContent = "Could not open site management.";
        console.error(error);
    }
});

manageSites.disabled = false;

showCurrentScope();