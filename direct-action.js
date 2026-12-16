(() => {
    const links = "a[href], area[href]";
    let revision = 0;
    let pageCheck;
    let rules;

    function cleanLink(link) {
        const href = link.getAttribute("href");

        // Nothing to expropriate.
        if (!href || !href.split("#")[0].includes("?")) return;

        const original = link.href;
        if (typeof original !== "string") return;

        const cleaned = cleanUrl(original, rules);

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

    async function checkAccess(message = "can-clean") {
        stopCleaning();
        const check = revision;

        let lists;
        try {
            // Let the worker decide on a new page before checking it again.
            if (message === "can-clean") await pageCheck;
            if (check !== revision) return;

            lists = await chrome.runtime.sendMessage(message);
        } catch {
            return;
        }

        // An old yes shouldn't override a more recent no.
        if (check !== revision) return;
        if (typeof lists?.blocklist !== "string" ||
            typeof lists?.exceptions !== "string") return;

        rules = createRules(lists.blocklist, lists.exceptions);

        scan(document);

        observer.observe(document, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["href"]
        });
    }

    async function getReloadTarget() {
        const nav = window.navigation;
        const key = nav?.currentEntry?.key;

        if (!key || document.hidden || typeof nav.reload !== "function") {
            return null;
        }

        const page = await chrome.runtime.sendMessage("strike-target");

        if (!page || nav.currentEntry?.key !== key) return null;

        return { ...page, origin: location.origin, key };
    }

    async function cancelReload() {
        try {
            await chrome.runtime.sendMessage("reload-cancelled");
        } catch {
            // The worker also checks the 15-second limit.
        }
    }

    function startReload(key) {
        const nav = window.navigation;

        if (!key || document.hidden || nav?.currentEntry?.key !== key) {
            return false;
        }

        try {
            const { committed, finished } = nav.reload();

            // A full reload leaves this document behind.
            // If it stays here, the site intercepted the reload or it failed.
            Promise.race([committed, finished]).then(cancelReload, cancelReload);

            return true;
        } catch {
            return false;
        }
    }

    chrome.runtime.onMessage.addListener((message, sender, reply) => {
        if (sender.id !== chrome.runtime.id) return;

        if (message === "check-access") {
            checkAccess();
            reply(true);
            return;
        }

        if (message === "strike-target" &&
            sender.url === chrome.runtime.getURL("popup.html")) {
            getReloadTarget().then(reply, () => reply(null));
            return true;
        }

        if (message?.type === "start-reload" &&
            sender.url === chrome.runtime.getURL("stateless-worker.js")) {
            reply(startReload(message.key));
        }
    });

    window.addEventListener("pagehide", event => {
        if (event.isTrusted) stopCleaning();
    });

    window.addEventListener("pageshow", event => {
        if (event.isTrusted && event.persisted) {
            pageCheck = checkAccess("page-restored");
        }
    });

    const [entry] = performance.getEntriesByType("navigation");

    const navigation = entry?.type === "reload"
        ? { type: "reload", key: window.navigation?.currentEntry?.key }
        : null;

    pageCheck = checkAccess({ type: "page-loaded", navigation });
})();