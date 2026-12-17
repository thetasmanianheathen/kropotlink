const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const { cleanUrl } = require("./expropriation.js");
const { createRules } = require("./the-commons.js");

const bundledRules = createRules(
    readFileSync(join(__dirname, "lists", "blocklist.txt"), "utf8"),
    readFileSync(join(__dirname, "lists", "exceptions.txt"), "utf8")
);

test("Remove tracking parameters using the bundled lists", () => {
    const url = "https://example.com/?keep=42&utm_source=chatgpt.com&utm_medium=link&utm_campaign=test&utm_content=example&utm_term=demo#chapter1";

    assert.equal(cleanUrl(url, bundledRules), "https://example.com/?keep=42#chapter1");
});

test("Leave signed downloads alone", () => {
    const url = "https://example.com/download?utm_source=chatgpt.com&signature=demo";

    assert.equal(cleanUrl(url, bundledRules), url);
});

test("Leave clean URLs alone", () => {
    const url = "https://example.com/articles/history";

    assert.equal(cleanUrl(url, bundledRules), url);
});

test("Remove duplicate tracking parameters", () => {
    const url = "https://example.com/?utm_source=one&utm_source=two";

    assert.equal(cleanUrl(url, bundledRules), "https://example.com/");
});

test("Recognise uppercase tracking parameters", () => {
    const url = "https://example.com/?UTM_SOURCE=chatgpt.com";

    assert.equal(cleanUrl(url, bundledRules), "https://example.com/");
});

test("Preserve search terms and their encoding", () => {
    const url = "https://example.com/?q=Peter%20Kropotkin&utm_source=test";

    assert.equal(cleanUrl(url, bundledRules), "https://example.com/?q=Peter%20Kropotkin");
});

test("Leave invalid URLs alone", () => {
    const url = "this is not a bloody URL";

    assert.equal(cleanUrl(url, bundledRules), url);
});

test("Leave the link alone when no rules are available", () => {
    const url = "https://example.com/?utm_source=test&keep=42";

    assert.equal(cleanUrl(url), url);
    assert.equal(cleanUrl(url, null), url);
    assert.equal(cleanUrl(url, {}), url);
});

test("Respect an empty blocklist", () => {
    const rules = createRules("", "");
    const url = "https://example.com/?utm_source=test&keep=42";

    assert.equal(cleanUrl(url, rules), url);
});

test("Apply a custom blocklist without changing the bundled rules", () => {
    const rules = createRules("click_id", "");
    const url = "https://example.com/?click_id=123&keep=42";

    assert.equal(cleanUrl(url, rules), "https://example.com/?keep=42");
    assert.equal(cleanUrl(url, bundledRules), url);
});

test("Apply rules to the exact destination hostname", () => {
    const rules = createRules("tag@example.com", "");

    const first = "https://example.com/?tag=abc";
    const second = "https://example.org/?tag=abc";
    const third = "https://shop.example.com/?tag=abc";

    assert.equal(cleanUrl(first, rules), "https://example.com/");
    assert.equal(cleanUrl(second, rules), second);
    assert.equal(cleanUrl(third, rules), third);
});

test("Respect exceptions while removing other tracking parameters", () => {
    const rules = createRules(
        "utm_source\nutm_medium",
        "utm_source@example.com"
    );

    const url = "https://example.com/?utm_source=test&utm_medium=email&keep=42#chapter1";

    assert.equal(
        cleanUrl(url, rules),
        "https://example.com/?utm_source=test&keep=42#chapter1"
    );
});

test("Protect signed downloads from custom rules", () => {
    const rules = createRules("click_id", "");
    const url = "https://example.com/download?click_id=123&signature=demo";

    assert.equal(cleanUrl(url, rules), url);
});

for (const name of ["gclid", "msclkid", "fbclid"]) {
    test(`Remove ${name} and preserve similar parameter names`, () => {
        const url = `https://example.org/search?q=Peter%20Kropotkin&${name}=abc&${name}_note=keep#results`;
        const expected = `https://example.org/search?q=Peter%20Kropotkin&${name}_note=keep#results`;

        assert.equal(cleanUrl(url, bundledRules), expected);
    });

    test(`Leave ${name} alone on a signed download`, () => {
        const url = `https://example.org/book.pdf?${name}=abc&signature=demo`;

        assert.equal(cleanUrl(url, bundledRules), url);
    });
}

test("Remove si from a YouTube link and keep the video and playlist", () => {
    const url = "https://www.youtube.com/watch?v=Kropotlink1&si=abc&list=PLdemo&index=3";
    const expected = "https://www.youtube.com/watch?v=Kropotlink1&list=PLdemo&index=3";

    assert.equal(cleanUrl(url, bundledRules), expected);
});

test("Remove si from a short YouTube link and keep the start time", () => {
    const url = "https://youtu.be/Kropotlink1?si=abc&t=90#chapter1";
    const expected = "https://youtu.be/Kropotlink1?t=90#chapter1";

    assert.equal(cleanUrl(url, bundledRules), expected);
});

test("Remove si from a YouTube Short without www", () => {
    const url = "https://youtube.com/shorts/Kropotlink1?si=abc";
    const expected = "https://youtube.com/shorts/Kropotlink1";

    assert.equal(cleanUrl(url, bundledRules), expected);
});

test("Remove si from youtube.com and preserve the playlist and start time", () => {
    const url = "https://youtube.com/watch?v=Kropotlink1&si=abc&list=PLdemo&index=3&t=90#chapter1";
    const expected = "https://youtube.com/watch?v=Kropotlink1&list=PLdemo&index=3&t=90#chapter1";

    assert.equal(cleanUrl(url, bundledRules), expected);
});

for (const host of [
    "music.youtube.com",
    "m.youtube.com",
    "youtube.com.example.org",
    "www.youtube.com.example.org",
    "example.org"
]) {
    test(`Keep si on ${host} while removing utm_source`, () => {
        const url = `https://${host}/watch?v=Kropotlink1&si=abc&utm_source=test`;
        const expected = `https://${host}/watch?v=Kropotlink1&si=abc`;

        assert.equal(cleanUrl(url, bundledRules), expected);
    });
}

for (const host of ["www.youtube.com", "youtube.com"]) {
    test(`Leave a signed ${host} link alone`, () => {
        const url = `https://${host}/watch?v=Kropotlink1&si=abc&signature=demo`;

        assert.equal(cleanUrl(url, bundledRules), url);
    });
}