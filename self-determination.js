// Kropotlink — Self-determination
// Manage the user's choice of website access.

const allSites = {
    origins: [
        "https://*/*",
        "http://*/*"
    ]
};

const controls = document.querySelector(".direct-action fieldset");

// Check existing website permissions.

async function showCurrentScope() {
    controls.disabled = true;

    try {
        const hasAllSites = await chrome.permissions.contains(allSites);

        const scope = hasAllSites ? "all" : "custom";

        controls.querySelector(
            `input[name="scope"][value="${scope}"]`
        ).checked = true;

        controls.disabled = false;

    } catch (error) {
        console.error("Unable to check website permissions:", error);
    }
}

// Respond when the user changes their selection.

controls.addEventListener("change", async (event) => {

    if (event.target.name !== "scope") return;

    controls.disabled = true;

    try {
        if (event.target.value === "all") {
            await chrome.permissions.request(allSites);
        } else {
            await chrome.permissions.remove(allSites);
        }

    } catch (error) {
        console.error("Unable to change website permissions:", error);
    }

    await showCurrentScope();
});

// Initialise the popup.

showCurrentScope();