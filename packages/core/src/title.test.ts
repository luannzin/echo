import { expect, test } from "bun:test";
import { deriveTitle } from "./title";

test("skips blank lines and strips markdown marks", () => {
  expect(deriveTitle("\n\n## Deploy checklist\nbody")).toBe("Deploy checklist");
  expect(deriveTitle("- [ ] ship the parser")).toBe("ship the parser");
  expect(deriveTitle("> quoted thought")).toBe("quoted thought");
});

test("empty content has an empty title", () => {
  expect(deriveTitle("   \n\n")).toBe("");
});

test("long first lines are capped", () => {
  expect(deriveTitle("x".repeat(300))).toHaveLength(120);
});

test("a picture is not a title: the first words under it are", () => {
  expect(deriveTitle("![](img:0b9c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f)\n\nReceipt from Tuesday")).toBe(
    "Receipt from Tuesday",
  );
});
