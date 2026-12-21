import type { Locator, Page } from "@playwright/test";

/**
 * Dropdowns use the library Select, which keeps a hidden native <select> in
 * sync for forms. Tests pick and read values through that hidden select,
 * found by the field's visible label or aria-label.
 */
export function selectField(scope: Page | Locator, label: string): Locator {
  return scope.locator(`[data-select-label="${label.replace(/"/g, '\\"')}"] select`);
}

/** The hidden select of the n-th dropdown in scope, for fields with no label. */
export function nthSelect(scope: Page | Locator, n = 0): Locator {
  return scope.locator(".sifr-select select").nth(n);
}

/** Option texts of a dropdown, without the blank option the hidden select adds. */
export async function optionTexts(select: Locator): Promise<string[]> {
  const texts = await select.locator("option").allTextContents();
  return texts.map((t) => t.replace(/\u00a0/g, " ").trim()).filter((t) => t !== "");
}
