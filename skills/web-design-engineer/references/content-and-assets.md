# Content and Assets

Read when the task includes substantial copy, choosing imagery, or handling missing client material. For a small text correction, preserve the existing facts and voice without creating a new brief.

## Facts Before Copy

Collect the offer, audience, primary action and destination, and the evidence behind claims. Reuse existing project records rather than creating parallel documents. For a standalone job, [content-brief.example.json](../assets/content-brief.example.json) is a small reusable record; its null values deliberately describe an unfinished draft, not copy to publish.

Each fact has an id, value, status (`verified`, `draft`, `missing`), source, and `requiredForRelease`. A source can be a supplied brief's section, an authorised source URL, or a local asset/document reference. A reference is a traceability record; the checker does not prove its truth. Preserve zero and false as real values. `draft` means unconfirmed, not plausible enough to present as fact.

- Copy verified values exactly where accuracy matters: prices, dates, names, opening hours, contacts, measurements, availability and proof.
- Leave missing facts out of public copy, or visibly mark them in an explicitly draft preview. Do not infer hours/prices from a similar business. Ask for a missing decision only when the affected work depends on it; complete independent work meanwhile.
- Keep a supplied real address, phone number and domain intact. Use `.example` only for a clearly identified example; an example destination is not a working primary action.
- Preserve supplied SMS and app-link actions as well as ordinary web/contact links. The record checker rejects executable/document URL schemes; custom app destinations receive a manual-verification warning because record validation cannot establish whether the intended app is installed or the destination works.
- Mark only genuinely necessary facts/assets `requiredForRelease`. A missing optional photograph can be omitted; a required ordering destination must be resolved before that flow is usable.

## Voice and Copy Sequence

Record the audience, offer and one main action, then a short voice card: two or three useful traits, a supplied voice reference if available, and habits that do not fit this client. For example, a technical product may need exact terms and short instructions; a neighbourhood shop may need direct local information. Preserve a requested brand voice rather than forcing a house style.

Write the core content before choosing a layout: what is offered and for whom, the supported benefit, relevant evidence, and a clear next action. Add sections only within the requested scope. Write actual labels, empty/error states and confirmations alongside the main copy when those states exist. A confirmation describes what actually happened; a mock form never says a message was sent.

Read the result as the client and then as a first-time visitor. Replace interchangeable claims with supplied specifics; omit an unsupported claim rather than embellishing it. Repeated slogans and empty superlatives are review cues, not a universal word blacklist. Button labels should describe the action or destination in context; do not rewrite approved copy just to satisfy a stylistic linter.

For Traditional Chinese, use the requested locale (for example `zh-Hant`), local terminology and punctuation. Check mixed Chinese/Latin text, long names, numerals and multi-line buttons. English word counts, three-line headline limits and Latin negative tracking are not Chinese layout rules.

## Select Material Deliberately

1. Inspect supplied files and existing project assets first, including licence and usage context.
2. Use the installed icon/component library when appropriate. A brand logo represents that real brand; it does not establish a partnership or customer relationship. Do not draw a look-alike logo or invent a customer wall.
3. When authorised, find suitably licensed photographs or icons and retain the source, creator, licence and required credit. Download only selected material within existing network permissions; do not hotlink a search-result preview or add a remote font by default.
4. If the actual product, staff or place is unavailable, use a visible draft slot, a clearly identified licensed stand-in, or a text-led composition. Stock imagery must not appear to document the client's own product or premises. Put the draft identification where reviewers see the stand-in, as well as in the manifest.

The visual [asset-manifest.example.json](../assets/asset-manifest.example.json) records `id`, role, status, project-relative `localPath`, source, licence/permission, credit, alt intent, decorative flag and release requirement for photographs and icons. Fonts, packages and other dependencies stay in the project's existing records. Status is `client`, `licensed`, `stand-in`, or `missing`. Record explicit client permission for client material; public availability alone is not a licence. Keep credit in the location required by the licence, not necessarily the footer. Preserve existing captions and use semantic `figure`/`figcaption` when the content needs them.

An image's alt text communicates its purpose in context; a caption adds visible information and does not replace alt. Decorative imagery uses empty alt and `decorative: true`. Provide meaningful alt intent for informative imagery, and accessible names for icon-only controls. Asset reuse should preserve the existing component style and local build system; copying a whole external kit is unnecessary.

## Validate Records and Handoff

Copy the two JSON examples into a task's working notes only when useful, replace nulls from evidence, and remove irrelevant example entries. Paths in the manifest are relative to the consuming project's root, not to the skill directory. The originals intentionally have unresolved fields so a new task cannot mistake sample content for verified client facts.

```bash
node <skill>/scripts/check-content.mjs ./content-brief.json ./asset-manifest.json --root . --json
node <skill>/scripts/check-content.mjs ./content-brief.json ./asset-manifest.json --root . --release --json
```

Draft mode permits recorded missing/unconfirmed material with warnings. Release mode fails unresolved records marked `requiredForRelease`; invalid records, missing supplied files, unsafe paths and unsupported statuses fail in either mode. Exit 0 means record checks completed without failures, 1 means validation failures, and 2 means CLI/JSON/setup could not be checked. The tool reads local files and never downloads sources, checks licensing rights itself, verifies a factual claim, or publishes anything.

Before delivery, verify that the rendered page agrees with the records. List the remaining material, stand-ins and affected actions. A clean manifest is evidence about records, not proof that a page is complete, a link works, or publication is authorised.

## Provenance

The fact/voice-first workflow, recorded stand-ins and source-aware material selection are informed by [Taste Skill 2.5.1](https://github.com/Leonxlnx/taste-skill/tree/d1a2bb41d927083ac7118f60cfc9cdf711810ea0/skills/taste-skill), by Leonxlnx (upstream [MIT licence](https://github.com/Leonxlnx/taste-skill/blob/d1a2bb41d927083ac7118f60cfc9cdf711810ea0/LICENSE)). These instructions, JSON records and local checkers are original adaptations. No Taste photograph, logo, font, starter, script or runtime kit is bundled here; any later imported material needs its own provenance and licence notices.
