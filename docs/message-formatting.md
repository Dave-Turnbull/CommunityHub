# Message formatting

Message, comment and forum-post bodies render clickable links and a small fixed set of
inline formatting. It is render-only: the stored and sent text is always the raw source
string, the edit box shows and saves that source, and nothing on the backend knows about it.

## Pieces

- `resources/js/services/messageFormat.ts` — `formatMessage(content)`, a pure tokenizer
  returning a `MessageToken[]`. No DOM, no dependencies.
- `resources/js/components/chat/MessageContent.tsx` — maps tokens to React elements. Used
  for `MessageRow`'s body, `CommentThread`'s comment body (not the `[deleted]` tombstone),
  and `ForumChannelContent`'s post detail body. Takes `memberNames`
  (username → display name) and `selfUsername`, used to resolve `mention` tokens — see
  "Mentions" below — plus `customEmojis` (name → image_url), used to resolve
  `customEmoji` tokens — see "Custom emojis" below. Every call site threads these down
  from the page (`Channels/Show` builds `memberNames` from its `members` prop and
  `customEmojis` from its `custom_emojis` prop, `DM/Show` from the conversation's
  `participants` and has no custom-emoji data at all), through
  `TextChannelContent`/`MessageList`/`MessageRow`/`CommentThread`/`ForumChannelContent`.

Compact previews stay plain text: the line-clamped post-list preview in
`ForumChannelContent` and `ReplyPreviewContent` render `content` as a raw string, because
block elements (code blocks, quotes) do not belong inside a clamp.

The containers around `MessageContent` are `<div>`s, not `<p>`s (a `<pre>`/`<blockquote>`
inside a `<p>` is invalid HTML), and keep `whitespace-pre-wrap break-words` so newlines
render as they did before formatting existed.

## Syntax

| Syntax | Result |
|---|---|
| `http://…` / `https://…` bare URL | `<a target="_blank" rel="noopener noreferrer">`; the URL itself is the link text |
| `` ```⏎ … ⏎``` `` (fence lines on their own) | `<pre><code>`, contents literal; an optional language word after the opening fence is dropped |
| `` `code` `` | `<code>`, contents literal |
| `**bold**` | `<strong>` |
| `*italic*`, `_italic_` | `<em>` |
| `~~strike~~` | `<del>` |
| line starting `> ` | `<blockquote>`; consecutive quote lines form one quote; inline formatting applies inside |
| `@username` (1-32 of `[a-z0-9_.]`, not preceded by a letter/digit) | a display-name chip when `username` resolves in `memberNames`; otherwise the raw `@username` text |
| `:name:` (1-32 of `[a-z0-9_]`) | the room's custom emoji image when `name` resolves in `customEmojis`; otherwise the raw `:name:` text |

Emphasis may nest (`***both***`, `**bold *and italic***`) and may contain links and inline
code. There are no headings, lists, tables, images, `[text](url)` links or HTML; `<`/`>` are
ordinary text.

### Rules for the ambiguous cases

- **Schemes.** Only `http`/`https` (case-insensitive) are ever linked, and only when not
  preceded by a letter/digit and followed by a letter/digit host. `javascript:`, `data:`,
  `mailto:`, `ftp:`, `//host` and `www.` stay text.
- **URL extent.** A URL runs to whitespace or one of `<` `>` `"` `` ` ``. Trailing
  `.` `,` `!` `?` `:` `;` and the emphasis characters `*` `_` `~` are trimmed (the latter so
  `**https://a.com**` closes the bold), as is a `)` or `]` with no matching opener inside the
  URL; a balanced pair (`…/Foo_(bar)`) is kept.
- **Underscores.** `_` opens only when not preceded by a letter/digit and closes only when not
  followed by one, so `snake_case_names` is untouched. URLs are consumed before delimiters, so
  underscores inside them never italicise. A run of two or more underscores is literal.
  `*` and `~~` may be intraword (`a*b*c`).
- **Flanking.** A marker opens only if the next character is not whitespace and closes only if
  the previous one is not; `2 * 3 * 4` is untouched. Empty emphasis (`****`) and unmatched
  markers render literally. A single `~` is literal.
- **Inline code** is a single backtick pair on one line; runs of two or more backticks, an
  empty pair or an unterminated backtick are literal text.
- **Fences.** The opener line is ` ``` ` plus an optional language word; the closer is a line
  that is exactly ` ``` `. An unclosed fence renders as plain text (formatting still applies
  to it as ordinary text). Fence markers elsewhere in a line are not fences.
- **Quotes.** The `> ` prefix needs the space; `>x` and mid-line `>` are text. The newline
  adjoining a block (fence or quote) is consumed; every other newline stays in the text.
- **Nesting** is capped at 8 open emphasis levels; an opener beyond that is literal.
- **Mentions.** `@` opens a mention only when not preceded by a letter/digit (so
  `a@b.com` stays text); the username run is 1-32 characters of `[a-z0-9_.]` (matching
  the registration username charset). A run longer than 32 characters is left as
  literal text rather than truncated. `@` inside a URL, inline code, or a fenced block
  is never a mention — those are consumed before the mention check runs.
- **Custom emojis.** `:name:` requires an immediate closing `:` — the name run is 1-32
  characters of `[a-z0-9_]` (matching `custom_emojis.name`'s own regex/max), with no
  surrounding-character restriction (unlike mentions, `:` doesn't collide with ordinary
  word characters the way `@` can). `https://` never opens one: the URL branch runs
  first and consumes the whole `https://host/...` span before the tokenizer would ever
  revisit its `:`, and even on a bare `:` not preceded by `h`, the character right after
  it (`/`) isn't in `[a-z0-9_]`, so the name run is empty and the colon falls through to
  text. A `:` with no name run, an unterminated `:name` (no closing colon before 32
  characters or before another non-name character), or a name over 32 characters all
  stay literal text.

## Mentions

The tokenizer always emits a `mention` token for a syntactically valid `@username`,
independent of whether that user actually exists — `formatMessage` has no access to
member data. `MessageContent`'s `memberNames` prop (username → display name) is what
turns a token into a chip: resolved renders the display name as a chip (`bg-accent-
tertiary text-accent-primary`, or `bg-accent-secondary text-inverse` when `username ===
selfUsername`); unresolved renders the mention's raw `@username` text unchanged,
indistinguishable from plain text. This means a mention of someone outside the current
member/participant list (e.g. a removed member) silently falls back to text rather than
erroring.

## Custom emojis

The tokenizer always emits a `customEmoji` token for a syntactically valid `:name:`,
independent of whether a custom emoji by that name actually exists — `formatMessage`
has no access to room data. `MessageContent`'s `customEmojis` prop (name → image_url)
is what turns a token into an `<img>`: resolved renders the image
(`inline-block w-5 h-5 align-text-bottom object-contain`, `alt`/`title` both the raw
`:name:`); unresolved — including every page with no `customEmojis` map at all, which
is every conversation/DM page today, since resolution is deliberately room-scoped —
renders the raw `:name:` text unchanged, indistinguishable from plain text.

A custom emoji is inserted into a message and stored in a reaction the same way: the
literal string `:name:`. `MessageRow`'s reaction pills resolve a `:name:`-shaped
reaction against the same map and render the image in place of the emoji glyph;
an unresolved one (wrong room, deleted since, or no map at all) renders the raw string
as the pill's "emoji". The emoji picker's custom section (backed by `emoji-picker-react`'s
own `customEmojis` prop) inserts/reacts with `:name:` for exactly this reason — no
special-casing needed on the send/react path, since a reaction is validated server-side
only as `string, max:64`.

## Safety model

- Text only reaches the DOM as React text nodes; there is no `dangerouslySetInnerHTML` and no
  HTML parsing. `<script>` is displayed, not executed.
- The only attribute built from user text is `href`, and the tokenizer only produces a `link`
  token for strings that begin `http://` or `https://`.
- Tokenizing is linear: a single left-to-right pass with a flat output list and an opener
  stack bounded at 8, no backtracking regexes, and a fence scan that is abandoned for the rest
  of the message once one opener has no closer. `messageFormat.test.ts` formats ~50 KB of
  adversarial input (`*`, `_`, backticks, fences, repeated schemes, trailing punctuation) and
  asserts it completes quickly.

## Styling

Theme tokens only: links `text-text-link hover:text-text-link-hover hover:underline
break-all`; inline code and code blocks `bg-third rounded` with Tailwind's stock `font-mono`
(the theme exposes no monospace family variable of its own); block code scrolls horizontally
(`overflow-x-auto whitespace-pre`); quotes `border-l-4 border-sixth pl-3 text-text-secondary`.

## Extending

Add a token type to `messageFormat.ts`, handle it in `MessageContent.tsx`, and add a tokenizer
test for the positive case and each negative case. Keep new syntax linear-time and covered by
the hostile-input test.
