import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  classNamesInTsx,
  cssClassSelectors,
  findUnstyledClasses,
  formatReport,
  loadAllowlist,
} from "../scripts/classNames.ts";

test("cssClassSelectors reads selectors, not declarations or comments", () => {
  const css = `
    /* .commented-out { } */
    .panel, .card:hover > .panel-body { padding: .5rem; }
    @media (max-width: 600px) { :is(.a, .b) .c::after { content: ".not-a-class"; } }
  `;
  assert.deepEqual(
    [...cssClassSelectors(css)].sort(),
    ["a", "b", "c", "card", "panel", "panel-body"],
  );
});

test("classNamesInTsx handles strings, templates and conditional expressions", () => {
  const tsx = `
    <div className="panel goal-card" />
    <b className={\`tab \${on ? "active" : ""} is-\${side}\`} />
    <i className={kind === "income" ? "green-text" : "red-text"} />
    <p className={["a", b && "c"].join(" ")} />
    <span className={className} />
  `;
  assert.deepEqual(classNamesInTsx(tsx).sort(), [
    "a",
    "active",
    "c",
    "goal-card",
    "green-text",
    "panel",
    "red-text",
    "tab",
  ]);
});

test("every className used in src has a CSS selector or an allowlist reason", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const result = findUnstyledClasses(root, loadAllowlist(root));
  assert.equal(
    formatReport(result),
    "",
    "Reuse an existing class, add the CSS, or add a pure hook to tests/fixtures/class-allowlist.json with a reason.",
  );
});
