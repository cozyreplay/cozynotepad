import { type FormEvent, type InputHTMLAttributes, useEffect, useRef, useState } from "react";
import type { Search } from "../hooks/useSearch";
import { Button } from "./Button";

const BAR = "flex flex-wrap items-center gap-1 border-b border-line bg-chrome px-2 py-1.5 text-sm";

function Input(props: InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return (
    <input
      type="text"
      spellCheck={false}
      autoComplete="off"
      className="w-56 rounded-md border border-line bg-paper px-2 py-1 outline-accent"
      {...props}
    />
  );
}

function useFocusOn(request: number) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), [request]);
  return ref;
}

export function SearchPanel({ search, readOnly }: { search: Search; readOnly: boolean }) {
  const { query, matches, current, options } = search;
  const input = useFocusOn(search.focusRequest);
  const none = matches.length === 0;

  return (
    <div role="search" className={BAR}>
      <div className="flex flex-wrap items-center gap-1">
        <Input
          ref={input}
          aria-label="Find"
          placeholder="Find"
          value={query}
          onChange={(e) => search.setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            search.step(e.shiftKey ? -1 : 1);
          }}
        />
        <span aria-live="polite" className="min-w-20 px-1 text-xs text-muted">
          {query && (none ? "No results" : `${current + 1} of ${matches.length}`)}
        </span>
        <Button disabled={none} onClick={() => search.step(-1)} title="Shift+F3">
          Previous
        </Button>
        <Button disabled={none} onClick={() => search.step(1)} title="F3">
          Next
        </Button>
        <Button aria-pressed={options.matchCase} onClick={() => search.toggle("matchCase")}>
          Match case
        </Button>
        <Button aria-pressed={options.wholeWord} onClick={() => search.toggle("wholeWord")}>
          Whole word
        </Button>
      </div>
      <Button onClick={search.close} title="Esc">
        Close
      </Button>
      {search.panel === "replace" && (
        <div className="flex w-full flex-wrap items-center gap-1">
          <Input
            aria-label="Replace with"
            placeholder="Replace with"
            value={search.replacement}
            onChange={(e) => search.setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              search.replace();
            }}
          />
          <Button disabled={none || readOnly} onClick={search.replace}>
            Replace
          </Button>
          <Button disabled={none || readOnly} onClick={search.replaceAll}>
            Replace all
          </Button>
        </div>
      )}
    </div>
  );
}

interface GoToProps {
  focusRequest: number;
  onGo: (line: number) => void;
  onClose: () => void;
}

export function GoToLine({ focusRequest, onGo, onClose }: GoToProps) {
  const [line, setLine] = useState("");
  const input = useFocusOn(focusRequest);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (line) onGo(Number(line));
  }

  return (
    <form className={BAR} onSubmit={submit}>
      <Input
        ref={input}
        aria-label="Line number"
        placeholder="Line number"
        inputMode="numeric"
        value={line}
        onChange={(e) => setLine(e.target.value.replace(/\D/g, ""))}
      />
      <Button type="submit" disabled={!line}>
        Go
      </Button>
      <Button onClick={onClose} title="Esc">
        Close
      </Button>
    </form>
  );
}
