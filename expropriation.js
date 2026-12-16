// Tracking has no worth.

const defaultBlocklist = `
utm_source
utm_medium
utm_campaign
utm_content
utm_term
`;

// Brave and Chrome load the-commons.js first. Node loads it here.
const defaultRules = typeof module === "undefined"
    ? createRules(defaultBlocklist, "")
    : require("./the-commons.js").createRules(defaultBlocklist, "");

function cleanUrl(address, rules = defaultRules) {
    if (typeof address !== "string") return address;

    let url;

    try {
        url = new URL(address);
    } catch {
        return address;
    }

    if (!["http:", "https:"].includes(url.protocol)) return address;
    if (!url.search) return address;

    const start = address.indexOf("?");
    const hash = address.indexOf("#");
    const end = hash === -1 ? address.length : hash;

    const parameters = address.slice(start + 1, end).split("&");
    const keep = [];

    for (const parameter of parameters) {
        const [rawName] = parameter.split("=", 1);

        let name;

        try {
            name = decodeURIComponent(rawName).toLowerCase();
        } catch {
            return address;
        }

        // Leave signed links alone -- modifying them can break downloads.
        if (
            name === "sig" ||
            name === "hmac" ||
            name.endsWith("signature")
        ) {
            return address;
        }

        if (!rules.shouldRemove(name, url.hostname)) {
            keep.push(parameter);
        }
    }

    if (keep.length === parameters.length) return address;

    // Preserve the original encoding of everything we've kept.
    const query = keep.join("&");

    return address.slice(0, start)
        + (query ? `?${query}` : "")
        + address.slice(end);
}

// Allow us to test the cleaner independently using Node.js.
if (typeof module !== "undefined") {
    module.exports = { cleanUrl };
}