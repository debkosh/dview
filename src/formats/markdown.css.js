export default `.md-page {
  max-width: 42.5rem;
  margin: 0 auto;
  padding: 1.75rem 1.5rem 3rem;
  font-size: 0.9375rem;
  line-height: 1.5rem;
  overflow-wrap: break-word;
}

@media (max-width: 600px) {
  .md-page {
    padding-inline: 1.125rem;
  }
}

.md-page > :first-child {
  margin-top: 0;
}

.md-page :is(h1, h2, h3, h4, h5, h6) {
  margin: 1.5rem 0 0.5rem;
  font-size: 0.9375rem;
  font-weight: 700;
  line-height: 1.5rem;
  scroll-margin-top: 0.75rem;
}

.md-page h1 {
  font-size: 1.625rem;
  line-height: 2rem;
}

.md-page h2 {
  font-size: 1.125rem;
}

.md-page :is(p, ul, ol, blockquote, pre, .md-wide) {
  margin: 0 0 1rem;
}

.md-page li > :is(ul, ol),
.md-page li > p {
  margin-bottom: 0.25rem;
}

.md-page :is(ul, ol) {
  padding-inline-start: 2rem;
}

.md-page li.md-box {
  list-style: none;
  margin-inline-start: -1.25rem;
}

.md-page a {
  color: var(--accent);
  text-decoration: none;
}

.md-page a:hover {
  text-decoration: underline;
}

.md-page code {
  padding: 0.125rem 0.375rem;
  border-radius: 4px;
  background: var(--code);
  font: 0.78125rem / 1.1875rem ui-monospace, SFMono-Regular, Menlo, "Roboto Mono", monospace;
}

.md-page pre {
  overflow-x: auto;
  padding: 0.75rem 0.875rem;
  border-radius: 6px;
  background: var(--code);
  line-height: 1.1875rem;
}

.md-page pre code {
  padding: 0;
  background: none;
}

.md-page .md-wide {
  overflow-x: auto;
}

.md-page table {
  border-collapse: collapse;
}

.md-page :is(th, td) {
  padding: 0.375rem 0.75rem;
  border: 1px solid var(--line);
  text-align: start;
}

.md-page blockquote {
  padding-inline-start: 1rem;
  border-inline-start: 3px solid var(--line);
  color: var(--muted);
}

.md-page hr {
  height: 1px;
  margin: 1.5rem 0;
  border: 0;
  background: var(--line);
}

.md-page img {
  max-width: 100%;
}

.md-page .md-no-picture {
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--muted);
  font-size: 0.8125rem;
}

.md-page :is(pre, .md-wide):focus-visible {
  outline: 2px solid var(--accent);
}
`;
