const form = document.getElementById("add-site-form");
const address = document.getElementById("site-address");
const addButton = form.querySelector("button");
const siteList = document.getElementById("site-list");
const siteStatus = document.getElementById("site-status");
const removeAll = document.getElementById("remove-all");

let sites = [];

function getOrigin(input) {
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

        return `${url.origin}/*`;

    } catch {
        return null;
    }
}

function createSiteRow(site) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const button = document.createElement("button");

    name.textContent = new URL(site).origin;

    button.type = "button";
    button.textContent = "Revoke";
    button.setAttribute("aria-label", `Revoke access to ${name.textContent}`);

    button.addEventListener("click", () => {
        revokeAccess([site]);
    });

    row.append(name, button);

    return row;
}

async function loadSites() {
    try {
        const permissions = await chrome.permissions.getAll();
        const origins = permissions.origins || [];

        // Blanket permissions don't belong in the individual site list.
        const allSites = origins.some(site =>
            site === "<all_urls>" || site.includes("://*/")
        );

        sites = origins
            .filter(site => /^https?:\/\/[^/*]+\/\*$/.test(site))
            .sort();

        siteList.replaceChildren();

        address.disabled = allSites;
        addButton.disabled = allSites;
        removeAll.disabled = allSites || sites.length === 0;

        if (allSites) {
            const row = document.createElement("li");
            row.textContent = "Switch to Custom sites to manage individual permissions.";
            siteList.append(row);
            return;
        }

        if (sites.length === 0) {
            const row = document.createElement("li");
            row.textContent = "No websites have been authorised.";
            siteList.append(row);
            return;
        }

        for (const site of sites) {
            siteList.append(createSiteRow(site));
        }

    } catch (error) {
        siteStatus.textContent = "Could not retrieve website permissions.";
        console.error(error);
    }
}

async function revokeAccess(origins) {
    try {
        const removed = await chrome.permissions.remove({ origins });

        siteStatus.textContent = removed
            ? "Website access revoked."
            : "Could not revoke website access.";

        await loadSites();

    } catch (error) {
        siteStatus.textContent = "Could not revoke website access.";
        console.error(error);
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const site = getOrigin(address.value);

    if (!site) {
        siteStatus.textContent = "Please enter a valid website address.";
        return;
    }

    if (sites.includes(site)) {
        siteStatus.textContent = "This website is already authorised.";
        return;
    }

    try {
        const granted = await chrome.permissions.request({
            origins: [site]
        });

        if (granted) {
            siteStatus.textContent = "Website added.";
            address.value = "";
        } else {
            siteStatus.textContent = "Permission declined.";
        }

        await loadSites();

    } catch (error) {
        siteStatus.textContent = "Could not add this website.";
        console.error(error);
    }
});

removeAll.addEventListener("click", () => {
    if (!sites.length) return;

    // Collective disassociation requires a little more consideration.
    const confirmed = window.confirm(
        "Revoke access to all authorised websites?"
    );

    if (confirmed) revokeAccess(sites);
});

chrome.permissions.onAdded.addListener(loadSites);
chrome.permissions.onRemoved.addListener(loadSites);

loadSites();