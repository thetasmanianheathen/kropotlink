(() => {
    const links = "a[href], area[href]";
    let revision = 0;

    function cleanLink(link) {
        const href = link.getAttribute("href");

        // Nothing to expropriate.
        if (!href || !href.split("#")[0].includes("?")) return;

        const original = link.href;
        if (typeof original !== "string") return;

        const cleaned = cleanUrl(original);

        if (cleaned !== original) link.href = cleaned;
    }

    function scan(element) {
        if (element instanceof Element && element.matches(links)) {
            cleanLink(element);
        }

        for (const link of element.querySelectorAll(links)) {
            cleanLink(link);
        }
    }

    const observer = new MutationObserver(changes => {
        if (!globalThis.chrome?.runtime?.id) {
            stopCleaning();
            return;
        }

        for (const change of changes) {
            if (change.type === "attributes") {
                if (change.target.matches(links)) cleanLink(change.target);
                continue;
            }

            for (const node of change.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) {
                    scan(node);
                }
            }
        }
    });

    function stopCleaning() {
        revision++;
        observer.disconnect();
    }

    async function checkAccess() {
        stopCleaning();
        const check = revision;

        let allowed;
        try {
            allowed = await chrome.runtime.sendMessage("can-clean");
        } catch {
            return;
        }

        // An old yes shouldn't override a more recent no.
        if (check !== revision || allowed !== true) return;

        scan(document);

        observer.observe(document, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["href"]
        });
    }

    chrome.runtime.onMessage.addListener((message, sender, reply) => {
        if (message !== "check-access") return;

        checkAccess();
        reply(true);
    });

    window.addEventListener("pagehide", stopCleaning);

    window.addEventListener("pageshow", event => {
        if (event.persisted) checkAccess();
    });

    checkAccess();
})();