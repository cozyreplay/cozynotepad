import { describe, expect, it } from "vitest";
import { caretPosition, countWords, documentKind, documentTitle, timeAndDate, TITLE_LIMIT, trimTrailing, urlAt } from "./text";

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

describe("urlAt", () => {
  const text = "see https://a.com/x?y=1, or (http://b.org/p_(q)). Done";

  it("finds the link under the caret, edges included", () => {
    expect(urlAt(text, 4)).toBe("https://a.com/x?y=1");
    expect(urlAt(text, 20)).toBe("https://a.com/x?y=1");
    expect(urlAt(text, 30)).toBe("http://b.org/p_(q)");
  });

  it("leaves out trailing punctuation", () => {
    expect(urlAt(text, 24)).toBeNull();
    expect(urlAt("https://a.com.", 14)).toBeNull();
  });

  it("is null away from links", () => {
    expect(urlAt(text, 1)).toBeNull();
    expect(urlAt("https://\nx", 3)).toBeNull();
    expect(urlAt("\nhttps://a.com", 0)).toBeNull();
    expect(urlAt("", 0)).toBeNull();
  });

  it("stays on its own line", () => {
    expect(urlAt("a\nhttp://b.c\nd", 5)).toBe("http://b.c");
  });
});

describe("trimTrailing", () => {
  it("removes spaces and tabs before each line break and at the end", () => {
    expect(trimTrailing("a  \n \t\nb\t")!.text).toBe("a\n\nb");
    expect(trimTrailing("a b\n c")).toBeNull();
    expect(trimTrailing("")).toBeNull();
  });

  it("maps offsets onto the trimmed text", () => {
    const { map } = trimTrailing("a  \nb  ")!;
    expect([0, 1, 2, 3, 4, 5, 7].map(map)).toEqual([0, 1, 1, 1, 2, 3, 3]);
  });
});

describe("documentKind", () => {
  it("knows word processor documents by their extension", () => {
    expect(documentKind("Letter.ODT")).toBe("ODT");
    expect(documentKind("a.b.docx")).toBe("DOCX");
    for (const name of [null, "note.txt", "odt", "note.odt.txt"]) expect(documentKind(name)).toBeNull();
  });
});
