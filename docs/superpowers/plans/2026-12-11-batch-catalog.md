# Batch Cataloging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Batch capture (one at a time + table photo), Identify all with ? review, Needs review everywhere.
**Architecture:** Pure logic in `js/ai/table.js` (table-photo request/parse) and `js/ai/batch.js` (queue, estimate, run loop
with injected identify/priceFor/save); UI in `js/ui/batchui.js` + routes in `js/app.js`.
**Spec:** docs/superpowers/specs/2026-12-11-batch-catalog-design.md

## Global Constraints
- Same confidence rule as the three-step flow (MODERATE or better prices automatically).
- Estimate shown and confirmed before any batch spend; guard checked per call. ~18¢ per photo toy, ~15¢ per table toy, table split ~8¢.

## Review Focus
1. Declining the cap sheet mid-run: stops, nothing lost, finished toys stay saved.
2. Offline mid-run: stops; the current toy stays a draft; Identify all resumes later.
3. Table photo with 0 toys found / unreadable answer / 40+ toys.
4. Stop tapped mid-call: the current toy finishes (or is left a draft), no double save.
5. Old Group-mode drafts ("Draft N of M", shared photo) are skipped by Identify all.

### Task 1: logic (table.js, batch.js, flow.js clears review) — tests first.
Produces: buildTableRequest(image, hint); parseTable(resp)→{toys:[{spot,candidates}]}|null (≤40);
batchQueue(items)→drafts to run; estimateBatch(queue)→dollars; runBatch(queue,{identify,priceFor,save,onProgress,shouldStop})→
{saved, review, stopped:null|'budget'|'offline'|'stopped'}; markReview(item,reason,cands)→item.
### Task 2: UI — Batch tab (one at a time, table photo), Identify all screen, review surfaces; headless check incl. Review Focus.
### Task 3: Ship — sw v7 + new modules in SHELL, npm test, final review, merge, push, verify.
