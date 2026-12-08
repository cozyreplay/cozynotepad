import { describe, expect, it } from "vitest";
import { caretPosition, countWords, documentTitle, timeAndDate, TITLE_LIMIT } from "./text";

describe("documentTitle", () => {
  it("prefers the file name", () => {
    expect(documentTitle("note.txt", "Shopping")).toBe("note.txt");
  });

  it("uses the first line with text on it", () => {
    expect(documentTitle(null, "Shopping list\nmilk")).toBe("Shopping list");
    expect(documentTitle(null, "\n \n\t Shopping \t list  \nmilk")).toBe("Shopping list");
  });

  it("is Untitled while there is no text", () => {
    expect(documentTitle(null, "")).toBe("Untitled");
    expect(documentTitle(null, " \n\t\n")).toBe("Untitled");
  });

  it("stops at the limit", () => {
    const full = "a".repeat(TITLE_LIMIT);
    expect(documentTitle(null, full)).toBe(full);
    expect(documentTitle(null, `${full}b`)).toBe(`${full}…`);
    expect(documentTitle(null, "a".repeat(10_000))).toBe(`${full}…`);
  });

  it("does not split an emoji", () => {
    expect(documentTitle(null, "🙂".repeat(100))).toBe(`${"🙂".repeat(TITLE_LIMIT)}…`);
  });
});

describe("countWords", () => {
  it("ignores surrounding and repeated whitespace", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  \n\t ")).toBe(0);
    expect(countWords("  one  two\nthree ")).toBe(3);
  });
});

describe("timeAndDate", () => {
  it("is the time without seconds, then the date", () => {
    expect(timeAndDate(new Date(2026, 0, 5, 14, 7, 9), "en-GB")).toBe("14:07 05/01/2026");
  });
});

describe("caretPosition", () => {
  it("is 1-based", () => {
    expect(caretPosition("", 0)).toEqual({ line: 1, column: 1 });
  });

  it("counts lines and columns", () => {
    expect(caretPosition("ab\ncd", 2)).toEqual({ line: 1, column: 3 });
    expect(caretPosition("ab\ncd", 3)).toEqual({ line: 2, column: 1 });
    expect(caretPosition("ab\ncd", 5)).toEqual({ line: 2, column: 3 });
  });
});
