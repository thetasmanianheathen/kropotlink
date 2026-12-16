const { test } = require("node:test");
const assert = require("node:assert/strict");

const { cleanUrl } = require("./expropriation.js");
const { createRules } = require("./the-commons.js");

test("Remove tracking parameters", () => {
    const url = "https://example.com/?keep=42&utm_source=chatgpt.com&utm_medium=link&utm_campaign=test&utm_content=example&utm_term=demo#chapter1";

    assert.equal(cleanUrl(url), "https://example.com/?keep=42#chapter1");
});

test("Leave signed downloads alone", () => {
    const url = "https://example.com/download?utm_source=chatgpt.com&signature=demo";

    assert.equal(cleanUrl(url), url);
});

test("Leave clean URLs alone", () => {
    const url = "https://example.com/articles/history";

    assert.equal(cleanUrl(url), url);
});

test("Remove duplicate tracking parameters", () => {
    const url = "https://example.com/?utm_source=one&utm_source=two";

    assert.equal(cleanUrl(url), "https://example.com/");
});

test("Recognise uppercase tracking parameters", () => {
    const url = "https://example.com/?UTM_SOURCE=chatgpt.com";

    assert.equal(cleanUrl(url), "https://example.com/");
});

test("Preserve search terms and their encoding", () => {
    const url = "https://example.com/?q=Peter%20Kropotkin&utm_source=test";

    assert.equal(cleanUrl(url), "https://example.com/?q=Peter%20Kropotkin");
});

test("Leave invalid URLs alone", () => {
    const url = "this is not a bloody URL";

    assert.equal(cleanUrl(url), url);
});

test("Apply a custom blocklist without changing the defaults", () => {
    const rules = createRules("click_id", "");
    const url = "https://example.com/?click_id=123&keep=42";

    assert.equal(cleanUrl(url, rules), "https://example.com/?keep=42");
    assert.equal(cleanUrl(url), url);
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