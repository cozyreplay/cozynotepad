import { describe, expect, it } from "vitest";
import { emptyHistory, type History, record, redo, undo } from "./history";

/** Records each text in turn, with the caret at the end of it. */
function edits(...texts: string[]) {
  let history: History = emptyHistory;
  for (let i = 1; i < texts.length; i++) history = record(history, texts[i - 1], texts[i]);
  return history;
}

/** Every text reached by undoing until nothing is left. */
function unwind(history: History, text: string) {
  const seen: string[] = [];
  for (let step = undo(history, text); step; step = undo(step.history, step.text)) {
    seen.push(step.text);
  }
  return seen;
}

describe("history", () => {
  it("undoes typing a word at a time", () => {
    const history = edits("", "h", "hi", "hi ", "hi y", "hi yo");
    expect(unwind(history, "hi yo")).toEqual(["hi ", ""]);
  });

  it("joins backspaces", () => {
    expect(unwind(edits("abc", "ab", "a"), "a")).toEqual(["abc"]);
  });

  it("joins forward deletes", () => {
    let history = record(emptyHistory, "abc", "ac", 1);
    history = record(history, "ac", "a", 1);
    expect(unwind(history, "a")).toEqual(["abc"]);
  });

  it("keeps a paste separate from typing", () => {
    expect(unwind(edits("", "a", "a pasted"), "a pasted")).toEqual(["a", ""]);
  });

  it("uses the caret to place a repeated character", () => {
    const history = record(emptyHistory, "aa", "aaa", 1);
    expect(undo(history, "aaa")).toMatchObject({ text: "aa", start: 0, end: 0 });
  });

  it("redoes what was undone", () => {
    const history = edits("one", "one two");
    const back = undo(history, "one two")!;
    expect(redo(back.history, back.text)).toMatchObject({ text: "one two", start: 7 });
  });

  it("drops redo after a new edit", () => {
    const back = undo(edits("", "a"), "a")!;
    const history = record(back.history, "", "b");
    expect(redo(history, "b")).toBeNull();
  });

  it("undoes a scattered replacement in one step", () => {
    const history = record(emptyHistory, "a-a-a", "bb-bb-bb");
    expect(undo(history, "bb-bb-bb")?.text).toBe("a-a-a");
  });

  it("treats an input method composition as one step", () => {
    let history = record(emptyHistory, "", "n", 1, true);
    history = record(history, "n", "に", 1, true);
    history = record(history, "に", "日本", 2, true);
    expect(unwind(history, "日本")).toEqual([""]);
  });

  it("ignores an unchanged text", () => {
    expect(record(emptyHistory, "a", "a")).toBe(emptyHistory);
  });
});
