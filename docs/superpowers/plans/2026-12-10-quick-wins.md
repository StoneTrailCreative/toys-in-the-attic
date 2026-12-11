# Quick Wins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Vault sorting, multiples, share a listing, Stats dashboard, rename to Grandpa's Toy Shop.
**Architecture:** Pure logic in a new `js/vault.js` (tested); UI wiring in `js/app.js`; values via `store.valuation`.
**Tech Stack:** vanilla ES modules, node --test, Playwright headless check.
**Spec:** docs/superpowers/specs/2026-12-10-quick-wins-design.md

## Global Constraints
- Estimates and asking prices never count in Vault value. No AI calls. Name: "Grandpa's Toy Shop", short "Toy Shop".

## Review Focus
1. Years like "1960s", "c. 1978", "late 70s", blank: sort and decade grouping must not crash or misplace.
2. How many blank/0/negative/"abc" treated as 1.
3. Share on a device without navigator.share or without file sharing falls back cleanly.
4. Names with quotes/HTML in shared text and Stats tiles are escaped on screen.
5. Sold items in sort, multiples (excluded) and Stats.

### Task 1: vault.js logic
Files: Create js/vault.js, tests/vault.test.js; Modify js/store.js (totals × qty), tests.
Produces: parseYear(str)→number|null; qty(item)→int≥1; sortItems(items,key) keys value-desc|value-asc|oldest|newest|recent|name;
multipleIds(items)→Set of ids; statsFor(items)→{value,owned,pieces,legacy,needPrice,drafts,sold,received,realized,top3,decades,multiples};
shareText(item, asking)→string.
- [ ] tests first, watch fail, implement, pass, commit.

### Task 2: UI
Sort select (URL &s=), Multiples chip, How many field, Share sheet (navigator.share with file → text → clipboard), Stats tab replacing Market, rename.
- [ ] headless check incl. Review Focus 3–4, commit.

### Task 3: Ship
sw.js → attic-v6 + js/vault.js in SHELL; npm test; final review; merge; push; verify live.
