# ADR-0067: The theme provider forwards `next-themes`' props unchanged

- Status: Accepted
- Date: 2026-11-22
- Issues: #437
- Reads: ADR-0059 (the `nonce` travels to `next-themes` as the `x-nonce` request
  header read by the root layout, and `disableTransitionOnChange` is the reason
  `style-src` needs `'unsafe-inline'`), `docs/design/field-lists/settings.md` §Screen
  (the theme preference and the values it takes), `CONTRIBUTING.md` §8.5 *Source*,
  and `#437` (the finding that no record states which props the wrapper carries)

## Context

`apps/web/src/components/theme-provider.tsx` is a `"use client"` module. It
renders `next-themes`' `ThemeProvider` around the children it is given and spreads
every other prop into that provider. `apps/web/src/app/layout.tsx:46-52` mounts it
from the Server Component root layout with `attribute="class"`,
`defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange` and
`nonce={nonce}`.

No record stated the wrapper's contract. ADR-0059 records that the `nonce` travels
to `next-themes`, and its `style-src 'unsafe-inline'` section records that
`disableTransitionOnChange` makes `next-themes` write a `<style>` element;
`docs/design/field-lists/settings.md:56` names the theme preference's values. None
of them says which props the wrapper carries, so
`apps/web/src/components/theme-provider.test.tsx` asserted the four values the
layout happens to pass: a call site's behaviour recorded as the expectation, which
`CONTRIBUTING.md` §8.5 *Source* refuses and #437 filed.

## Decision

**The wrapper is a transparent pass-through: its props are exactly `next-themes`'
props, its children render through it, and every other prop reaches `next-themes`
unchanged.**

- **It adds nothing.** No default value, no rewritten member, no prop of its own:
  `Readonly<ComponentProps<typeof NextThemesProvider>>` is the whole contract.
- **It removes nothing.** A prop the caller gives is in the bag the provider
  receives. Handling one inside the wrapper would make the wrapper a second
  authority on `next-themes`' configuration, and a caller's value could no longer
  be read off the call site.
- **It exists for the client boundary, not to narrow an API.** The root layout is
  a Server Component and `next-themes` needs a client module, so one `"use client"`
  module between them is the wrapper's entire job. A narrowed wrapper would grow a
  prop for each `next-themes` prop a later change wants, and its list would be a
  second copy of a dependency's API kept in step by hand.
- **`nonce` is a member of that bag, not an exception to it.** ADR-0059 says where
  its value comes from. This record says only that the wrapper forwards it the way
  it forwards every other prop, which is what makes the wrapper's contract one
  sentence instead of a list.

## Consequences

- **The component already carries this shape.**
  `apps/web/src/components/theme-provider.tsx` takes
  `Readonly<ComponentProps<typeof NextThemesProvider>>`, renders `children`
  explicitly and spreads the rest; this record states the contract that shape
  serves, and no production file changes with it.
- **The unit case traces here rather than to the layout.** In
  `apps/web/src/components/theme-provider.test.tsx`, "renders its children and
  hands every prop it is given to next-themes unchanged" renders a child through
  the wrapper and asserts `objectContaining` over five values the case chooses —
  `attribute: "data-theme"`, `defaultTheme: "dark"`, `enableSystem: false`,
  `disableTransitionOnChange: false` and `nonce: "case-nonce"` — so none of them is
  read off the layout's call site. `objectContaining` requires each key to be
  present, so a wrapper that destructured one out hands the provider no key and
  fails the expectation, and a wrapper that rewrote a value fails it on the value.
  Both booleans are passed explicitly and as `false` rather than as the layout's
  bare `true`, so no asserted value is the one that call site supplies.
- **Which values the layout passes stays the layout's decision.**
  `attribute="class"`, `defaultTheme="system"`, `enableSystem` and
  `disableTransitionOnChange` at `apps/web/src/app/layout.tsx:47-50` are that call
  site's choice, and no rule here fixes them; changing one is not a change to this
  contract. `nonce` is ADR-0059's.
- **A narrowing is its own decision.** A wrapper that stops forwarding a prop, or
  that owns a default a caller cannot override, changes the surface a caller sees;
  that supersedes this record rather than being read into it.
- **No schema, stored shape, route, backup member or flag changes.** The wrapper
  renders and owns no state. The evidence a reader can open is the component, the
  case and the layout named above, plus
  `pnpm --filter @zk-sats/web test:unit`, which runs the case, and `pnpm verify`,
  which runs it with the rest of the tree.
