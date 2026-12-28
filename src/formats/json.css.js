export default `/* A row's sizes, in rem: a phone's are for a finger. json.js reads them. */
.json {
  --json-line: 1.5;
  --json-fold: 1.5;
  --json-leaf: 1.5;
  --json-indent: 1.25;
  --json-mark: 1.375;
  --json-key: #0369a1;
  --json-string: #0f766e;
  --json-other: #9a3412;
  position: relative;
  box-sizing: content-box;
  height: var(--tall);
  padding: 1rem 1rem 2rem;
  font: 0.8125rem / 1.5rem ui-monospace, SFMono-Regular, Menlo, "Roboto Mono", monospace;
  outline: none;
}

:root[data-theme="dark"] .json {
  --json-key: #7dd3fc;
  --json-string: #5eead4;
  --json-other: #fdba74;
}

@media (pointer: coarse) {
  .json {
    --json-fold: 3;
    --json-leaf: 2.125;
    padding-inline: 0.5rem;
  }
}

.json-part {
  position: absolute;
  inset-inline: inherit;
  width: calc(100% - 2rem);
}

@media (pointer: coarse) {
  .json-part {
    width: calc(100% - 1rem);
  }
}

.json-row {
  box-sizing: border-box;
  min-height: calc(var(--json-leaf) * 1rem);
  padding-block: calc((var(--json-leaf) - var(--json-line)) * 0.5rem);
  padding-inline-start: calc(var(--depth) * var(--json-indent) * 1rem + var(--json-mark) * 1rem);
  border-radius: 4px;
  position: relative;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.json-row.json-folds {
  min-height: calc(var(--json-fold) * 1rem);
  padding-block: calc((var(--json-fold) - var(--json-line)) * 0.5rem);
  cursor: default;
}

.json-row.json-folds::before {
  content: "";
  position: absolute;
  inset-inline-start: calc(var(--depth) * var(--json-indent) * 1rem + 0.375rem);
  top: calc(var(--json-fold) * 0.5rem - 0.25rem);
  width: 0.375rem;
  height: 0.375rem;
  border: solid var(--muted);
  border-width: 0 1.5px 1.5px 0;
  transform: rotate(-45deg);
}

.json-row[aria-expanded="true"]::before {
  transform: translateY(-1px) rotate(45deg);
}

@media (hover: hover) {
  .json-row:hover:not(.json-picked) {
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
}

.json-row.json-picked {
  background: var(--chosen);
}

.json:focus-visible .json-row.json-at {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.json-row > .json-key {
  color: var(--json-key);
}

.json-row > .json-quiet {
  color: var(--muted);
}

/* A long value wraps under its own start. */
.json-row > .json-string,
.json-row > .json-other {
  display: inline-block;
  max-width: calc(100% - var(--before) * 1ch);
  vertical-align: top;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.json-row > .json-string {
  color: var(--json-string);
}

.json-row > .json-other {
  color: var(--json-other);
}

.json-row mark {
  background: var(--mark);
  color: #111;
}

.json-row mark.json-now {
  background: var(--mark-now);
}

.json-wrong {
  margin: 0;
  padding: 0.75rem 1.25rem;
  border-bottom: 1px solid var(--line);
  font-size: 0.875rem;
}
`;
