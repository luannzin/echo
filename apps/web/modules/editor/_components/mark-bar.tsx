"use client";

import { Highlighter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import type { CaretPoint } from "@/shared/lib/caret-point";
import { copy } from "@/shared/lib/i18n";
import { markChord } from "@/shared/lib/shortcuts";

/** The room the bar needs above the line it sits on. With less, it opens under the selection. */
const REACH = 48;
/** How far it stays clear of the selected line, the same as the `/` menu does. */
const GAP = 8;

/**
 * The highlighter beside a selection: the pointer's way to what Ctrl Shift H does from the keyboard,
 * with the chord printed on it so the pointer teaches the keys.
 *
 * Above the selection, where the eye already is, and under it on a touch screen, where the system's
 * own copy-and-paste menu has taken the space above. Which screen this is is the stylesheet's to
 * say (`pointer-coarse`), so both places are worked out here and the CSS picks one.
 *
 * Like the `/` menu it never takes focus: a press that moved the caret would take the selection away
 * with it. The keyboard already has the chord, so there is nothing here to tab to.
 */
export const MarkBar = ({
  start,
  end,
  room,
  marked,
  onMark,
}: {
  /** Where the selection starts and ends, in the surface's own coordinates. */
  start: CaretPoint;
  end: CaretPoint;
  /** How wide the surface is, so a selection at the end of a long line keeps its bar on screen. */
  room: number;
  /** Whether the pen is already on the words, which makes the button take it off. */
  marked: boolean;
  onMark: () => void;
}) => {
  const words = copy().editor;
  const chord = markChord();
  const place = {
    left: start.left,
    "--room": `${room - start.left}px`,
    "--above": `${start.top - GAP}px`,
    "--below": `${end.top + end.height + GAP}px`,
  } as React.CSSProperties;

  return (
    <div
      style={place}
      // Pulled back by however much of it would hang past the right edge, measured against its own
      // width (`100%`), which is whatever the label and the zoom make it.
      className={`pointer-events-none absolute z-30 w-max translate-x-[min(0px,calc(var(--room)_-_100%))] pointer-coarse:top-(--below) pointer-coarse:translate-y-0 ${
        start.top < REACH ? "top-(--below)" : "top-(--above) -translate-y-full"
      }`}
    >
      <div className="pointer-events-auto flex animate-rise items-center rounded-lg border bg-card/95 p-1 shadow-lg backdrop-blur-sm">
        <Button
          variant="ghost"
          size="sm"
          tabIndex={-1}
          aria-keyshortcuts={chord.named}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onMark}
          // Amber when the pen is on, the colour the preview paints a highlight in.
          className={marked ? "[&_svg]:text-warning" : "text-muted-foreground"}
        >
          <Highlighter aria-hidden="true" />
          {/*
            Both labels hold the same cell and one is hidden, so the bar is as wide as the longer one
            either way: pressing it does not resize it under the pointer that pressed it.
          */}
          <span className="grid text-start">
            <span className={`[grid-area:1/1] ${marked ? "invisible" : ""}`}>
              {words.highlight}
            </span>
            <span className={`[grid-area:1/1] ${marked ? "" : "invisible"}`}>
              {words.removeHighlight}
            </span>
          </span>
          <Kbd aria-hidden="true">{chord.printed}</Kbd>
        </Button>
      </div>
    </div>
  );
};
