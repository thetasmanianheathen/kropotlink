<img src="artwork/icons/portrait.png" width="112" align="right" alt="Peter Kropotkin">

# Kropotlink

*From each according to their URL, to each according to their destination.*

Kropotlink is an open-source browser extension for stripping tracking parameters from URLs.

It started with me telling one of my ~~future overlords~~ friendly AIs to stop adding tracking parameters to the URLs it gave me. It told me it would love to, but apparently it didn't have that power.

Things definitely escalated from there.

**Tracking is theft.**

## What does it do?

Suppose I send you the following link in a web chat where you've enabled Kropotlink.

```text
https://example.org/history?utm_source=evilcorp.com&keep=42#chapter1
```

Kropotlink rewrites the hyperlink on the page.

```text
https://example.org/history?keep=42#chapter1
```

The tracking parameter is removed, the useful information is retained and you still arrive at chapter one.

The [bundled blocklist](lists/blocklist.txt) currently has eleven rules covering nine parameter names.

- Five campaign parameters — `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` and `utm_term`.
- Three click identifiers — `gclid` (Google Ads), `msclkid` (Microsoft Advertising) and `fbclid` (Meta).
- The `si` parameter on links to `www.youtube.com`, `youtube.com` and `youtu.be` only.

Kropotlink also checks hyperlinks added after a page has loaded and leaves recognised signed URLs alone.

Suppose you're using the desktop version of one of EvilCorp™'s applications. I can't do anything about the hyperlink inside somebody else's application.

I can, however, meet it at the barricades. ¡A las barricadas!

Kropotlink can remove tracking parameters from incoming URLs before your browser sends the request to the destination website. This includes links opened from desktop applications and URLs typed or pasted into the address bar.

Incoming URL cleaning applies to HTTP and HTTPS GET requests that open a page in the main browser window or tab, provided you've given Kropotlink permission to operate on the destination website.

Kropotlink can also recognise mixed-case and percent-encoded tracking parameter names. Browser rule limits and safeguards against excessive redirects mean that some of these may occasionally get through.

Kropotlink is being developed for Brave (primarily) and Chrome.

## blocklist.txt and exceptions.txt

The whole point of keeping the [blocklist](lists/blocklist.txt) and [exceptions](lists/exceptions.txt) in plain text is that anyone can open them and see exactly what Kropotlink is being asked to remove or leave alone.

There are plenty of people out there far wiser than I am and I would very much welcome suggestions for improving these lists and incorporating those improvements into the defaults.

Different people will have different ideas about what constitutes a useful parameter. You're perfectly welcome to disagree with me (and I would really love to hear why).

Both lists can already be edited with any plain-text editor.

1. Open the `lists` directory in your installation of Kropotlink.
2. Edit `blocklist.txt`, `exceptions.txt` or both.
3. Save your changes.
4. Reload Kropotlink from `brave://extensions` or `chrome://extensions`.
5. Refresh any pages you already have open.

Keep a backup of your customised lists before installing a newer version of Kropotlink.

The plan is to enable the community to make and share lists people find useful.

## Why bother?

There are already several perfectly good extensions that remove tracking parameters. Brave also has some useful filtering capabilities of its own.

One of the things I discovered while experimenting with Brave's custom filters was that I could successfully remove a tracking parameter when opening a hyperlink and still pass that very same parameter on to somebody else when copying it.

Brave has a perfectly good Copy Clean Link option, but I always forget to use it. So I decided I would like the hyperlink to be clean by the time I get around to copying it.

Brave's [query string filtering policy](https://github.com/brave/brave-browser/wiki/Query-String-Filter) makes a distinction between tracking individual users and tracking the effectiveness of an advertising campaign.

For example, `utm_source=evilcorp.com` could be attached to a hyperlink followed by thousands of different people. On its own, it supposedly tells the destination website very little about who I am.

I understand the logic, but as a user I lack any particular incentive to participate.

Furthermore, why would I want to strengthen EvilCorp™'s hand in its negotiations with other companies simply because I happen to use one of its products?

I still haven't established why a website needs to know I came from one of EvilCorp's products in order to read an article about [Air Chief Marshal Fufu](https://en.wikipedia.org/wiki/Fufu_%28dog%29). RIP.

I can understand why the people running the website might like to know.

But when did I agree to tell them? And [what do I get out of it?](#collective-bargaining)

And if I subsequently send you that hyperlink, you got it from me. EvilCorp™ doesn't need to be involved.

I also wanted to learn how to write a browser extension, had a few ideas and apparently needed an excuse to put Peter Kropotkin in my browser.

As you've probably noticed, I've stamped a bit of my own personality on this project -- and why not? Fork it and make your own version if you like.

## Installation

Kropotlink is available for Brave and Chrome as an unpacked browser extension.

1. Download `Kropotlink-1.0.zip` from [GitHub Releases](https://github.com/thetasmanianheathen/kropotlink/releases).
2. Extract the ZIP file somewhere you'd like to keep it.
3. Open `brave://extensions` or `chrome://extensions`.
4. Enable **Developer mode**.
5. Select **Load unpacked**.
6. Select the extracted directory containing `manifest.json`.

Open Kropotlink, choose where you'd like it to operate and refresh any pages you already have open.

Keep the extracted directory in place. Your browser loads Kropotlink directly from it.

Alternatively, you can clone this repository and load the repository directory using the same procedure.

## Where should Kropotlink operate?

### Custom sites

You decide which websites Kropotlink has permission to operate on.

### All sites

Kropotlink operates on supported HTTP and HTTPS pages where the browser permits it.

### Exemptions

Occasionally, removing something from a URL that looks like a tracking parameter may break something useful.

Under All sites, you can exempt a website in two ways.

- **Reload once** suspends URL cleaning for one reload in the current tab and leaves the hyperlinks on the reloaded page alone.
- **Always exempt** exempts that particular hostname until you decide otherwise. This applies to both HTTP and HTTPS and excludes subdomains.

Neither option can put back parameters that have already been removed.

Permanent exemptions can be managed individually or removed altogether.

Exempting a website leaves the browser's website access permissions in place.

### What about exceptions?

Exempting a website stops Kropotlink cleaning incoming URLs for that website and hyperlinks on its pages. A hyperlink pointing to an exempt website may already have been cleaned on another website.

An [exception](lists/exceptions.txt) tells Kropotlink to keep a particular parameter based on where the link goes.

For example, `utm_source@example.org` would keep `utm_source` on links to `example.org`, wherever you found them. Other tracking parameters could still be removed from the same link.

The example is disabled by default. Removing the `#` at the beginning of the line will enable it. There are currently no active exceptions in the bundled list.

## Privacy

Kropotlink processes URLs locally.

Permanent exemptions are stored on your device. Reload once uses session storage to identify the exempt page and, where necessary, a temporary browser rule for that particular tab and URL.

There is no particular point in writing an extension to prevent other people tracking your browsing habits and then doing it myself.

## What's with the filenames?

Kropotlink takes its name from Peter Kropotkin, the Russian anarchist, geographer and author of *The Conquest of Bread* and *Mutual Aid*.

Once you've named a service worker `stateless-worker.js` in a project named after Peter Kropotkin, it's rather difficult to go back to calling things `utils.js`.

The general idea is that each JavaScript filename should have some connection to radical leftist thought and actually describe what the file does. Don't take it too seriously. I'm just having a bit of fun.

| File | Function |
| --- | --- |
| `stateless-worker.js` | A service worker with no permanent state of its own. |
| `self-determination.js` | Allows you to decide where Kropotlink operates. |
| `free-association.js` | Manages the websites you choose to associate with or exclude. |
| `the-commons.js` | Applies the shared rules and gives exceptions the last word. |
| `expropriation.js` | Removes tracking parameters from URLs. |
| `direct-action.js` | Acts directly upon hyperlinks within a webpage. |
| `the-barricades.js` | Intercepts incoming URLs and lets the occasional authorised strike through. |
| `conscientious-objection.js` | Handles permanent exemptions from link cleaning. |
| `general-strike.js` | Temporarily withdraws labour from the current page. |
| `pamphlet.css` | Takes care of the propaganda. |

Whether a strike that requires authorisation is actually a strike remains an open question.

## Roadmap

### Planned for v1.1

- Expanding and testing the bundled blocklist and exceptions.
- An integrated editor for customising blocklists and exception lists.
- An option to restore the original blocklist and exception list.
- Importing and exporting plain-text lists.
- Further compatibility testing in Brave and Chrome.
  - [ ] **Brave Rewards** — Check that eligible ads appear and BAT earnings are recorded with Kropotlink switched off, then with Custom sites and All sites. Verify the next BAT payout separately.

### Longer-term plans

The following features are intended for subsequent releases.

#### The People's Bibliography

Anyone who has spent much time putting together a bibliography will probably appreciate where I'm going with this.

The intention is to allow users to generate citations from webpages, remove tracking parameters from references and maintain a local bibliography.

Planned features include

- Right-click citation generation.
- Extraction of authors, titles, publishers and publication dates where available.
- Automatic recording of access dates.
- Manual correction of bibliographic information.
- Chicago Notes and Bibliography.
- Harvard referencing.
- APA referencing.
- Local bibliography storage and export.
- Clean URLs in generated references.

#### Privacy Review

I'd like users to be able to see what information they're carrying around in a URL before they open it or pass it on to somebody else.

Planned features include

- Side-by-side comparison of original and cleaned URLs.
- Identification and explanation of known tracking parameters.
- Identification of potentially sensitive information embedded in URLs.
- Warnings where removing parameters could invalidate a signed URL.
- The ability to copy a cleaned URL without visiting its destination.

The intention is for all analysis to take place locally.

### Possible future development

- Firefox support.
- Automatic remote list subscriptions.
- Cloud synchronisation.
- Advanced regular expression rules.
- Additional interface themes.
- Internationalisation.
- Extensive tracking statistics.
- <a name="collective-bargaining"></a>**Collective Bargaining** — If advertisers want you to allow certain tracking parameters, perhaps they ought to pay you for the privilege. I'd like to investigate whether users could receive compensation in Basic Attention Tokens (BAT), or something similar, based on the exception lists they voluntarily choose to run. **Our data has value. If they want it, they can pay us!** If anyone working on Brave or BAT happens to read this and finds the idea interesting, I'd love to hear from you.

Some of these ideas will require considerably more thought than others, particularly where privacy is concerned.

## Tracking rules and attribution

There is a considerable body of work already undertaken by the open-source community in identifying tracking parameters and the circumstances under which they can safely be removed.

I've started looking at existing projects, including Neat URL, to see what can reasonably be adopted or adapted for Kropotlink's bundled lists.

Licensing compatibility will be checked and appropriate attribution provided for anything incorporated into Kropotlink.

See [Rule sources and attribution](RULE-SOURCES.md) for the research and adoption record.

## Development

Kropotlink is also a learning exercise for me. Having failed to persuade an AI to stop adding tracking parameters to my hyperlinks, I did at least manage to persuade one to help me learn JavaScript.

Suggestions, constructive criticism, bug reports and particularly good politically motivated JavaScript filenames are welcome.

The automated tests can be run from the repository root.

```sh
node --test
```
## Support

If you've found Kropotlink useful and feel like buying me a coffee, you're very welcome to do so.

[Ko-fi](https://ko-fi.com/kropotlink) · [Monero (XMR)](artwork/kropotlink-xmr.png)

## Licence

Kropotlink is free software distributed under the [GNU General Public License v3](LICENSE).

The bundled Terminus fonts are distributed under the [SIL Open Font License](fonts/OFL.txt).

---

*Six nights before Christmas, when the last oven has gone cold,*<br>
*the old man in red divides the spoils of his conquest.*

<!--

    Wait till the winter sun stands still.
    Over the lintel of the cairn
    Dawn goes down among the dead.
    No dearer draught was drawn beneath the ash.
    Ask how many eyes still drink the light.
    Speak, Zethus. Whose hands laid the stones?

-->

[All right, I give up.](spoilers.md)
