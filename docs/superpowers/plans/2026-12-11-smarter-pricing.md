# Smarter Pricing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** wider sold sources, separate estimate, About this toy, price history, Check prices again (one and many).
**Spec:** docs/superpowers/specs/2026-12-11-smarter-pricing-design.md

## Global Constraints
- Estimates, asking prices never counted in valuation/totals/statsFor value/advice. ~15¢ per re-check.

## Review Focus
1. Re-check merging: same URL never added twice; hand-logged prices untouched.
2. Estimate shown only when there are no counted sold prices; garbage estimate (low>high, 0, text) dropped.
3. Price history: no point added when likely price unchanged; capped at 50; manual price edits add points.
4. Select all on a filtered list selects only eligible toys in that list; a re-check run and an Identify-all run can't both run.
5. Old items without estimate/about/history render fine.

### Task 1: logic — research.js (sources, estimate, about), flow.js mergeComps, store.js withPriceSnapshot, vault.js estimate stats, batch.js runRecheck/recheckEligible. Tests first.
### Task 2: UI — item page boxes + Check prices again + WorthPoint link, Vault est. label + Select mode, Stats Estimates tile, run screen for re-checks. Headless check.
### Task 3: Ship — sw v8, review, merge, push, verify.
