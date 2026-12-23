import { describe, expect, it } from "vitest";
import { type Edit, duplicateLines, indent, moveLines, newLine, outdent } from "./indent";

const apply = (text: string, edit: Edit) =>
  text.slice(0, edit.start) + edit.text + text.slice(edit.end);

const selected = (text: string, edit: Edit) =>
  apply(text, edit).slice(edit.selectionStart, edit.selectionEnd);

describe("indent", () => {
  it("types a tab over a selection within one line", () => {
    const edit = indent("abc", 1, 2);
    expect(apply("abc", edit)).toBe("a\tc");
    expect(edit.selectionStart).toBe(2);
  });

  it("indents every selected line and keeps them selected", () => {
    const text = "one\n\ntwo\nthree";
    const edit = indent(text, 1, 7);
    expect(apply(text, edit)).toBe("\tone\n\n\ttwo\nthree");
    expect(selected(text, edit)).toBe("\tone\n\n\ttwo");
  });

  it("leaves out a line the selection only reaches the start of", () => {
    expect(apply("a\nb", indent("a\nb", 0, 2))).toBe("\ta\nb");
  });
});

describe("outdent", () => {
  it("removes a tab or up to four spaces from each line", () => {
    const text = "\t\ta\n      b\n  c\nd";
    expect(apply(text, outdent(text, 0, text.length)!)).toBe("\ta\n  b\nc\nd");
  });

  it("keeps the caret on the same character", () => {
    expect(outdent("a\n\tbc", 4, 4)).toMatchObject({ selectionStart: 3, selectionEnd: 3 });
    expect(outdent("    a", 1, 1)).toMatchObject({ selectionStart: 0, selectionEnd: 0 });
  });

  it("does nothing without indentation", () => {
    expect(outdent("a\nb", 0, 3)).toBeNull();
    expect(outdent("", 0, 0)).toBeNull();
  });
});

describe("newLine", () => {
  it("repeats the indentation before the caret", () => {
    expect(apply("\t  ab", newLine("\t  ab", 4, 4)!)).toBe("\t  a\n\t  b");
    // Only what is left of the caret, so the line is not indented twice.
    expect(apply("    a", newLine("    a", 2, 2)!)).toBe("  \n    a");
  });

  it("leaves unindented lines to the editor", () => {
    expect(newLine("ab\n", 3, 3)).toBeNull();
    expect(newLine("ab", 0, 0)).toBeNull();
  });
});

describe("moveLines", () => {
  it("moves a line up and the caret with it", () => {
    const edit = moveLines("a\nbc\nd", 4, 4, -1)!;
    expect(apply("a\nbc\nd", edit)).toBe("bc\na\nd");
    expect(edit.selectionStart).toBe(2);
  });

  it("moves a line down and the caret with it", () => {
    const edit = moveLines("a\nbc\nd", 0, 0, 1)!;
    expect(apply("a\nbc\nd", edit)).toBe("bc\na\nd");
    expect(edit.selectionStart).toBe(3);
  });

  it("moves every selected line, and not one the selection only reaches", () => {
    const text = "a\nb\nc\nd";
    const edit = moveLines(text, 2, 5, -1)!;
    expect(apply(text, edit)).toBe("b\nc\na\nd");
    expect(selected(text, edit)).toBe("b\nc");
    expect(apply(text, moveLines(text, 0, 4, 1)!)).toBe("c\na\nb\nd");
  });

  it("moves onto an empty last line", () => {
    expect(apply("a\n", moveLines("a\n", 0, 0, 1)!)).toBe("\na");
  });

  it("does nothing at the edges", () => {
    expect(moveLines("a\nb", 0, 0, -1)).toBeNull();
    expect(moveLines("a\nb", 3, 3, 1)).toBeNull();
  });
});

describe("duplicateLines", () => {
  it("copies the caret's line below and moves the caret onto the copy", () => {
    const edit = duplicateLines("a\nbc\nd", 3, 3);
    expect(apply("a\nbc\nd", edit)).toBe("a\nbc\nbc\nd");
    expect(edit.selectionStart).toBe(6);
  });

  it("copies every selected line", () => {
    const text = "a\nb\nc";
    const edit = duplicateLines(text, 0, 3);
    expect(apply(text, edit)).toBe("a\nb\na\nb\nc");
    expect(selected(text, edit)).toBe("a\nb");
  });

  it("works on the last line and on an empty document", () => {
    expect(apply("a", duplicateLines("a", 1, 1))).toBe("a\na");
    expect(apply("", duplicateLines("", 0, 0))).toBe("\n");
  });
});
