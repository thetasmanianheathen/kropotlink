const test = require("node:test");
const assert = require("node:assert/strict");

const { createRules } = require("./the-commons.js");

test("Remove a globally blocked parameter", () => {
    const rules = createRules("utm_source", "");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), true);
});

test("Leave an unlisted parameter alone", () => {
    const rules = createRules("utm_source", "");

    assert.equal(rules.shouldRemove("keep", "example.com"), false);
});

test("Remove a parameter on a specified website", () => {
    const rules = createRules("tag@example.com", "");

    assert.equal(rules.shouldRemove("tag", "example.com"), true);
});

test("Leave the same parameter alone elsewhere", () => {
    const rules = createRules("tag@example.com", "");

    assert.equal(rules.shouldRemove("tag", "example.org"), false);
});

test("Do not automatically include subdomains", () => {
    const rules = createRules("tag@example.com", "");

    assert.equal(rules.shouldRemove("tag", "shop.example.com"), false);
});

test("Do not match similar domain names", () => {
    const rules = createRules("tag@example.com", "");

    assert.equal(rules.shouldRemove("tag", "notexample.com"), false);
});

test("Give exceptions precedence over global rules", () => {
    const rules = createRules("utm_source", "utm_source@example.com");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), false);
    assert.equal(rules.shouldRemove("utm_source", "example.org"), true);
});

test("Give global exceptions precedence over website rules", () => {
    const rules = createRules("tag@example.com", "tag");

    assert.equal(rules.shouldRemove("tag", "example.com"), false);
});

test("Ignore comments and blank lines", () => {
    const rules = createRules("# Tracking parameters\n\nutm_source\n", "");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), true);
    assert.equal(rules.shouldRemove("# Tracking parameters", "example.com"), false);
});

test("Ignore surrounding whitespace", () => {
    const rules = createRules("  utm_source  ", "");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), true);
});

test("Recognise uppercase parameters and hostnames", () => {
    const rules = createRules("TAG@EXAMPLE.COM", "");

    assert.equal(rules.shouldRemove("tag", "example.com"), true);
    assert.equal(rules.shouldRemove("TAG", "EXAMPLE.COM"), true);
});

test("Accept Windows line endings", () => {
    const rules = createRules("utm_source\r\nutm_medium\r\n", "");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), true);
    assert.equal(rules.shouldRemove("utm_medium", "example.com"), true);
});

test("Handle empty lists", () => {
    const rules = createRules("", "");

    assert.equal(rules.shouldRemove("utm_source", "example.com"), false);
});
test("List tracking parameters for an incoming httpbin link", () => {
    const rules = createRules(
        "utm_source\nutm_medium\nutm_campaign\nsi@youtube.com",
        ""
    );

    assert.deepEqual(
        rules.parametersFor("httpbin.org").sort(),
        ["utm_campaign", "utm_medium", "utm_source"]
    );
});

test("Respect website rules and exceptions when listing parameters", () => {
    const rules = createRules(
        "utm_source\nsi@youtube.com",
        "utm_source@youtube.com"
    );

    assert.deepEqual(
        rules.parametersFor("youtube.com"),
        ["si"]
    );

    assert.deepEqual(
        rules.parametersFor("music.youtube.com"),
        ["utm_source"]
    );
});
test("List global parameters while respecting global exceptions", () => {
    const rules = createRules(
        "utm_source\nutm_medium\nfbclid\nsi@youtube.com",
        "fbclid\nutm_source@httpbin.org"
    );

    assert.deepEqual(
        rules.globalParameters().sort(),
        ["utm_medium", "utm_source"]
    );
});

test("List unique hostnames from both rules and exceptions", () => {
    const rules = createRules(
        "utm_source\nsi@youtube.com\nsi@youtu.be\ntag@youtube.com",
        "utm_source@httpbin.org\nutm_medium@youtube.com"
    );

    assert.deepEqual(
        rules.siteHostnames().sort(),
        ["httpbin.org", "youtu.be", "youtube.com"]
    );
});

test("Return no website hostnames for purely global rules", () => {
    const rules = createRules(
        "utm_source\nutm_medium\nfbclid",
        ""
    );

    assert.deepEqual(rules.siteHostnames(), []);
});