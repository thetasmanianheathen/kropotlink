const allSites = {
    origins: ["https://*/*", "http://*/*"]
};

const controls = document.getElementById("scope");
const siteControls = document.getElementById("site-controls");
const addSite = document.getElementById("add-current-site");
const manageSites = document.getElementById("manage-sites");
const exemption = document.getElementById("toggle-exemption");
const reloadOnce = document.getElementById("reload-once");
const alwaysExempt = document.getElementById("always-exempt");
const reloadNow = document.getElementById("reload-now");
const later = document.getElementById("reload-later");
const siteStatus = document.getElementById("site-status");

let currentSite = null;
let reloadTarget = null;

function setBusy(busy) {
    controls.disabled = busy;
    siteControls.disabled = busy;
}

function showButtons(...buttons) {
    for (const button of siteControls.querySelectorAll("button")) {
        button.hidden = !buttons.includes(button);
    }

    // Keep the visual order and the keyboard order together.
    siteControls.append(...buttons);
    siteControls.hidden = buttons.length === 0;
}

async function getCurrentSite() {
    const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
    });

    if (!tab?.url || tab.pendingUrl || !Number.isInteger(tab.id) || tab.id < 0) {
        return null;
    }

    const url = new URL(tab.url);

    // Leave browser settings and restricted pages alone.
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.hostname === "chromewebstore.google.com") return null;
    if (url.hostname.includes("*") || /%2a/i.test(url.hostname)) return null;

    // Where they went on the site is none of our business.
    return { tabId: tab.id, origin: url.origin, hostname: url.hostname };
}

async function showCurrentScope(message = "") {
    setBusy(true);
    showButtons();
    currentSite = null;
    reloadTarget = null;
    siteStatus.textContent = message;

    try {
        const hasAll = await chrome.permissions.contains(allSites);
        const scope = hasAll ? "all" : "custom";

        controls.querySelector(`input[value="${scope}"]`).checked = true;

        manageSites.textContent = hasAll ? "Manage exemptions" : "Manage sites";
        exemption.textContent = "Exempt this site";

        const action = hasAll ? exemption : addSite;
        action.disabled = true;
        showButtons(action, manageSites);

        currentSite = await getCurrentSite();

        if (!currentSite) {
            siteStatus.textContent = message || "Open a regular website.";
            return;
        }

        const { hostname, origin } = currentSite;

        if (hasAll) {
            const sites = await getExemptSites();

            currentSite.exempt = sites.includes(hostname);

            if (currentSite.exempt) exemption.textContent = "Resume cleaning";

            exemption.disabled = false;

            siteStatus.textContent = message ||
                (currentSite.exempt ? `${hostname} is exempt.` : hostname);

        } else {
            const added = await chrome.permissions.contains({
                origins: [`${origin}/*`]
            });

            addSite.disabled = added;
            siteStatus.textContent = message || (added ? `Added: ${origin}` : origin);
        }

    } catch (error) {
        siteStatus.textContent = "Could not check website access.";
        console.error(error);

    } finally {
        setBusy(false);
    }
}

async function changeAccess(permission, grant) {
    setBusy(true);
    let message = "";

    try {
        const changed = grant
            ? await chrome.permissions.request(permission)
            : await chrome.permissions.remove(permission);

        if (!changed) {
            message = grant ? "Permission declined." : "Could not remove access.";
        }

    } catch (error) {
        message = "Could not change website access.";
        console.error(error);
    }

    await showCurrentScope(message);
}

async function stillCurrent() {
    if (!currentSite || !(await chrome.permissions.contains(allSites))) return false;

    const sites = await getExemptSites();

    if (sites.includes(currentSite.hostname) !== currentSite.exempt) return false;

    const tab = await getCurrentSite();

    return tab?.tabId === currentSite.tabId && tab.origin === currentSite.origin;
}

async function getReloadTarget(site) {
    try {
        const target = await chrome.tabs.sendMessage(
            site.tabId, "strike-target", { frameId: 0 }
        );

        if (target?.tabId !== site.tabId || target.origin !== site.origin) {
            return null;
        }

        const { documentId, key } = target;

        if (typeof documentId !== "string" || !documentId.trim()) return null;
        if (typeof key !== "string" || !key.trim()) return null;

        return { documentId, key };

    } catch {
        // The tab may have been open before Kropotlink was enabled.
        return null;
    }
}

async function chooseExemption() {
    setBusy(true);

    try {
        if (!(await stillCurrent())) return showCurrentScope();

        // Remember the page they chose, even if the tab moves on.
        reloadTarget = await getReloadTarget(currentSite);
        reloadOnce.disabled = !reloadTarget;

        showButtons(reloadOnce, alwaysExempt);

        siteStatus.textContent = reloadTarget
            ? `Skip cleaning on ${currentSite.hostname} once or always?`
            : `Reload once unavailable. Refresh ${currentSite.hostname} and try again.`;

        setBusy(false);

        if (reloadTarget) reloadOnce.focus();

    } catch (error) {
        console.error(error);
        await showCurrentScope("Could not check this website.");
    }
}

reloadOnce.addEventListener("click", async () => {
    if (!reloadTarget || siteControls.disabled) return;

    setBusy(true);

    try {
        if (!(await stillCurrent())) return showCurrentScope();

        const started = await chrome.runtime.sendMessage({
            type: "reload-once",
            tabId: currentSite.tabId,
            origin: currentSite.origin,
            documentId: reloadTarget.documentId,
            key: reloadTarget.key
        });

        if (started === true) {
            window.close();
            return;
        }

        await showCurrentScope("Could not start the reload. Try again.");

    } catch (error) {
        console.error(error);
        await showCurrentScope("Could not contact the worker.");
    }
});

async function changeExemption(exempt) {
    setBusy(true);

    try {
        if (!(await stillCurrent())) return showCurrentScope();

        const { hostname } = currentSite;

        if (exempt) {
            await addExemption(hostname);
        } else {
            await removeExemption(hostname);
        }

        currentSite.exempt = exempt;
        reloadTarget = null;

        siteStatus.textContent = exempt
            ? `${hostname} is exempt. Reload to refresh the links.`
            : `Cleaning enabled for ${hostname}. Reload to apply.`;

        showButtons(reloadNow, later);
        setBusy(false);
        later.focus();

    } catch (error) {
        console.error(error);
        await showCurrentScope("Could not change the exemption.");
    }
}

exemption.addEventListener("click", () => {
    if (currentSite?.exempt) {
        changeExemption(false);
    } else {
        chooseExemption();
    }
});

alwaysExempt.addEventListener("click", () => changeExemption(true));

later.addEventListener("click", () => showCurrentScope());

reloadNow.addEventListener("click", async () => {
    setBusy(true);

    try {
        if (!(await stillCurrent())) return showCurrentScope();

        // The worker may still be updating the exemption list.
        const [script] = await chrome.scripting.getRegisteredContentScripts({
            ids: ["direct-action"]
        });

        const pattern = `*://${currentSite.hostname}/*`;
        const excluded = (script?.excludeMatches || []).includes(pattern);

        if (!script || excluded !== currentSite.exempt) {
            siteStatus.textContent = "Still applying the change. Try again shortly.";
            setBusy(false);
            return;
        }

        await chrome.tabs.reload(currentSite.tabId);
        window.close();

    } catch (error) {
        console.error(error);
        siteStatus.textContent = "Could not reload this page.";
        setBusy(false);
    }
});

controls.addEventListener("change", (event) => {
    if (event.target.name !== "scope") return;

    changeAccess(allSites, event.target.value === "all");
});

addSite.addEventListener("click", () => {
    if (currentSite) changeAccess({ origins: [`${currentSite.origin}/*`] }, true);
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