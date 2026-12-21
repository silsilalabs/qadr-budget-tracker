import { expect, test } from "@playwright/test";
import { selectField } from "./selectField";

const fixture = "http://127.0.0.1:4184/e2e/fixtures/bulk-move-to-home.html";

test("move personal-card expenses to a household after a preview", async ({ page }) => {
  await page.goto(fixture);
  const dialog = page.getByRole("dialog", { name: "Edit 5 transactions" });
  await dialog.getByRole("radio", { name: "Move to Home" }).click();
  await expect(dialog).toContainText("2 expenses will move to Home.");
  await expect(dialog).toContainText("No household category with the same name: 1");
  await expect(dialog).toContainText("Income, which stays personal: 1");
  const list = dialog.getByRole("list", { name: "Transactions that will move" });
  await expect(list).toContainText("Corner shop");
  await expect(list).toContainText("Market");
  await expect(list).not.toContainText("Cinema");

  await selectField(dialog, "Household category").selectOption({ label: "Bills" });
  await expect(dialog).toContainText("3 expenses will move to Home.");
  const move = dialog.getByRole("button", { name: "Move 3 expenses" });
  await expect(move).toBeDisabled();
  await dialog.getByLabel("Move these expenses to Home").check();
  await move.click();
  await expect(page.getByText("Closed")).toBeVisible();
  const moves = await page.evaluate(
    () =>
      (window as unknown as { moves: { transactionId: string; categoryId: string; shareAmount: number }[] })
        .moves,
  );
  expect(moves.map((m) => [m.transactionId, m.categoryId, m.shareAmount])).toEqual([
    ["a", "h-bills", 2500],
    ["b", "h-bills", 4000],
    ["c", "h-bills", 2500],
  ]);
});
