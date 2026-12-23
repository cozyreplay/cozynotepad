import { describe, expect, it } from "vitest";
import { findMatches, lineStart, matchFrom, replaceAllEdit, stepMatch } from "./search";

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

describe("stepMatch", () => {
  const matches = findMatches("tea tea tea", "tea", plain);
  const caret = (at: number) => ({ start: at, end: at });

  it("moves on from the selected match, wrapping at both ends", () => {
    expect(stepMatch(matches, 0, 1, matches[0])).toBe(1);
    expect(stepMatch(matches, 2, 1, matches[2])).toBe(0);
    expect(stepMatch(matches, 0, -1, matches[0])).toBe(2);
  });

  it("does not skip the match after a caret that has moved", () => {
    expect(stepMatch(matches, matchFrom(matches, 2), 1, caret(2))).toBe(1);
    // Past the last match, the next one is the first.
    expect(stepMatch(matches, matchFrom(matches, 11), 1, caret(11))).toBe(0);
  });

  it("goes back to the match before a caret that has moved", () => {
    expect(stepMatch(matches, matchFrom(matches, 6), -1, caret(6))).toBe(1);
    expect(stepMatch(matches, matchFrom(matches, 11), -1, caret(11))).toBe(2);
  });
});
