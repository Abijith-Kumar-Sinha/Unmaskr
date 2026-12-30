# Unmaskr — Privacy Policy

_Last updated: 2026-12-30_

**Short version: Unmaskr does everything on your device and uploads nothing.
There are no servers, no accounts, no tracking, and no third parties. Your browsing
never leaves your browser.**

Unmaskr is a Chrome extension that warns you when a website is a look-alike of a
trusted brand (including invisible Unicode "homoglyph" disguises). To do that it has
to look at the address of the page you are on. This policy explains exactly what it
looks at, what it stores, and what it does **not** do.

---

## What Unmaskr accesses, and why

- **The address of pages you visit.** Unmaskr reads the domain of the current page and
  of links on the page (and, on sign-in pages, the full address, to see where the
  sign-in sends you), compares it against a built-in list of
  protected brands using string algorithms, and shows a verdict (safe / suspicious /
  dangerous). This analysis happens **entirely in your browser, in real time.**
- **A few page signals, to catch fake login pages.** On the page you are viewing it
  checks: the page **title** (does a page that names a bank actually belong to that
  bank?), **whether** a password / OTP / card field is present — *never what you type
  in it* —, the **text of links** (does a link that says `hdfcbank.com` really go
  there?), and the addresses of embedded frames and pop-up "sign-in windows". On sites
  that are not well known it also reads the page's **own words** (headings, button and field
  labels, the first 1,500 characters) to judge whether it reads like a fake. These
  checks run locally and nothing they see is stored or sent.
- **A message or link you paste into the popup.** It is checked for web addresses on
  your device and forgotten when the popup closes.
- **"Tell us" in the popup** opens an email in your own mail app with the site's name and
  Unmaskr's answer filled in. You see all of it, and nothing leaves unless you send it.
- It does **not** read what you type, your passwords, cookies, files or browsing
  history.
- The detection engine ships with **offline reference lists** inside the extension:
  the Unicode confusable-character table, the Public Suffix List, the 100,000 most
  popular sites (so well-known sites are not flagged), and the protected brands with
  their known companion sites. They are read from the extension's own files and are
  never fetched or updated over the network.

## What is stored, and where

All of it is in Chrome's own extension storage, **on your device only**:

- **Only if you turn it on** ("Also protect sites I visit often" under Details in the
  popup, off by default): the names of up to 300 sites you open, and on how many days.
  After a few days a site becomes one of "your sites", and Unmaskr also warns about
  look-alikes of it. Turning the switch off deletes the list. Sites opened in private
  (incognito) windows are never recorded.
- **Counters** (sites checked, fakes stopped) and **the last 8 fakes stopped**.
- **Sites you marked as safe**, removable one by one in the popup, and your settings.
- **For the current browser session only:** the address of a page that was stopped, so
  "Go back" and "Open it anyway" work. Chrome drops this when it closes.
- This data **never leaves your device.** It is not synced, transmitted, or backed up
  by Unmaskr.

## What Unmaskr does NOT do

- ❌ No network requests, ever. Unmaskr makes **no** HTTP/HTTPS, WebSocket, or
  any other outbound connections. (You can verify this in the open-source code.)
- ❌ No analytics, telemetry, or tracking.
- ❌ No accounts, no sign-in, no cloud.
- ❌ No selling or sharing of data with anyone. There is no one to share it with —
  nothing is collected off your device.

## Permissions, explained

- **Access to the sites you visit** (`host_permissions`) — required so Unmaskr can
  read each page's address (and the addresses of links on it) to check for look-alikes
  in real time. This access is used *only* for on-device detection; no page data is
  transmitted. Unmaskr does **not** request the `tabs` permission.
- **`storage`** — to keep the lists and settings described above on your device.

## Your control

- **Turn it off anytime** with the on/off switch in the popup.
- **Clear your history** (the list of sites, counters, recent fakes) with "Clear my history"
  under Details in the popup.
- **Erase everything** by removing the extension. Clearing Chrome's browsing data does
  *not* erase it.

## Chrome Web Store policy

Unmaskr's use of information complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Changes & contact

If this policy changes, the updated version will be published in this repository.
Questions or concerns: **Abijith Kumar Sinha** — unmaskr.support@gmail.com ·
project repository: https://github.com/Abijith-Kumar-Sinha/Unmaskr

Unmaskr is open-source — you are welcome to read the code and confirm that every
claim above is true.
