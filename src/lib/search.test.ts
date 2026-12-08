import { describe, expect, it } from "vitest";
import { findMatches, lineStart, matchFrom, replaceAllEdit } from "./search";

const plain = { matchCase: false, wholeWord: false };
const starts = (text: string, query: string, options = plain) =>
  findMatches(text, query, options).map((m) => m.start);

describe("findMatches", () => {
  it("returns nothing for an empty query", () => {
    expect(starts("abc", "")).toEqual([]);
  });

  it("ignores case unless asked", () => {
    expect(starts("Tea tea TEA", "tea")).toEqual([0, 4, 8]);
    expect(starts("Tea tea TEA", "tea", { ...plain, matchCase: true })).toEqual([4]);
  });

  it("treats the query literally", () => {
    expect(starts("a.c abc (x) \\d $1", "a.c")).toEqual([0]);
    for (const query of ["(x)", "\\d", "$1", "[", "*", "{", "|", "^", "-", "/"]) {
      expect(() => starts("text", query)).not.toThrow();
    }
  });

  it("matches whole words, including accented ones", () => {
    const options = { ...plain, wholeWord: true };
    expect(starts("cat concat cat_ cat.", "cat", options)).toEqual([0, 16]);
    expect(starts("été étés", "été", options)).toEqual([0]);
  });

  it("does not overlap", () => {
    expect(starts("aaaa", "aa")).toEqual([0, 2]);
  });
});

describe("matchFrom", () => {
  const matches = findMatches("x..x..x", "x", plain);

  it("picks the next match and wraps", () => {
    expect(matchFrom(matches, 0)).toBe(0);
    expect(matchFrom(matches, 1)).toBe(1);
    expect(matchFrom(matches, 7)).toBe(0);
    expect(matchFrom([], 0)).toBe(-1);
  });
});

describe("replaceAllEdit", () => {
  const apply = (text: string, query: string, replacement: string) => {
    const edit = replaceAllEdit(text, findMatches(text, query, plain), replacement);
    return edit && text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  };

  it("replaces every match literally", () => {
    expect(apply("a-b-a", "a", "$&")).toBe("$&-b-$&");
    expect(apply("one one", "one", "")).toBe(" ");
    expect(apply("aaa", "a", "aa")).toBe("aaaaaa");
  });

  it("is null without matches", () => {
    expect(apply("abc", "z", "y")).toBeNull();
  });
});

describe("lineStart", () => {
  it("finds line offsets and clamps", () => {
    const text = "ab\ncd\n\nef";
    expect([0, 1, 2, 3, 4, 99].map((n) => lineStart(text, n))).toEqual([0, 0, 3, 6, 7, 7]);
  });
});
