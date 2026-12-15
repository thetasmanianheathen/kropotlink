const test = require("node:test");
const assert = require("node:assert/strict");

const { isExempt } = require("./conscientious-objection.js");

const allSites = ["https://*/*", "http://*/*"];
const customSites = ["https://example.com/*"];
const exemptSites = ["example.com"];

test("Exempt a listed website", () => {
    assert.equal(isExempt("example.com", allSites, exemptSites), true);
});

test("Continue cleaning unlisted websites", () => {
    assert.equal(isExempt("example.org", allSites, exemptSites), false);
});

test("Do not automatically exempt subdomains", () => {
    assert.equal(isExempt("shop.example.com", allSites, exemptSites), false);
});

test("Do not exempt similar domain names", () => {
    assert.equal(isExempt("notexample.com", allSites, exemptSites), false);
});

test("Ignore exemptions in Custom sites mode", () => {
    assert.equal(isExempt("example.com", customSites, exemptSites), false);
});

test("Handle an empty exemption list", () => {
    assert.equal(isExempt("example.com", allSites, []), false);
});

test("Require both HTTP and HTTPS for All sites mode", () => {
    assert.equal(isExempt("example.com", ["https://*/*"], exemptSites), false);
    assert.equal(isExempt("example.com", ["http://*/*"], exemptSites), false);
});