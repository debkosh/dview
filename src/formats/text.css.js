export default `.text-source {
  padding: 1.25rem;
  font: 0.8125rem / 1.5rem ui-monospace, SFMono-Regular, Menlo, "Roboto Mono", monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 4;
}

/* Only the blocks near the view are laid out. */
.text-source > div {
  content-visibility: auto;
  contain-intrinsic-height: auto calc(var(--lines) * 1.5rem);
}

.text-source > .text-wrong {
  background: color-mix(in srgb, #dc2626 18%, transparent);
  box-shadow: -4px 0 0 #dc2626;
}

::highlight(found) {
  background: var(--mark);
  color: #111;
}

::highlight(found-now) {
  background: var(--mark-now);
  color: #111;
}
`;
