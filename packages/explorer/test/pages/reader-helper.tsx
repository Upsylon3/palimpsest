import type { EntityRef } from "@palimpsest/core";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { ReaderContext, type Reader } from "../../src/ui/reader.js";

/** Renders `ui` inside a reader that records the pages opened. */
export function renderWithReader(ui: ReactElement, reader: Partial<Reader> = {}) {
  const opened: EntityRef[] = [];
  const value: Reader = {
    open: (ref) => opened.push(ref),
    hover: () => {},
    unhover: () => {},
    goToYear: () => {},
    show: () => {},
    chip: () => null,
    ...reader,
  };
  return { opened, ...render(<ReaderContext.Provider value={value}>{ui}</ReaderContext.Provider>) };
}
