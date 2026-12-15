const { test } = require("node:test");
const assert = require("node:assert/strict");
const { cleanUrl } = require("./expropriation.js");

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