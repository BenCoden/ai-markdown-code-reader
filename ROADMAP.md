# Roadmap

AI Markdown & Code Reader is built in sprints. The full spec, with acceptance criteria for every story, is in [docs/requirements.md](docs/requirements.md). Each sprint below has a [GitHub milestone](https://github.com/BenCoden/ai-markdown-code-reader/milestones) with one issue per remaining story.

Story IDs (E1-5, E8-2 and so on) match the requirements doc.

## Done

### Sprint 0: Scaffold
- Repo, TypeScript + esbuild build, CI on `windows-latest`, VSIX packaging.

### Sprint 1: Edge voice and click-to-read
- Reader panel with rendered Markdown (E1-1), click any block to read from there (E1-2).
- Play, pause, resume, stop, previous and next (E1-3, E1-4); speed 0.5× to 2.5× (E1-6).
- Read Clipboard (E1-8) and Read Selection (E1-9).
- Title bar button on Markdown files and previews (E2-1), floating toolbar (E2-2), keyboard shortcuts (E2-6).
- Natural spoken Markdown: headings, lists, quotes, tables, links, images (E4-1, E4-2).
- Edge neural voices with a voice dropdown (E7-1, E3-1, E3-2), disk cache by content hash (E9-1).
- Reader follows file edits and keeps your place (E1-7).
- Alt+click reads a single block.

## Next

### Sprint 2: Highlighting and code summaries
- Done: default speed setting (E3-3) and cache size cap with LRU eviction (E9-2). Word highlighting (E1-5) was dropped; the Reader highlights the current block.
- Done: C# blocks have Summary / Signatures / Full buttons (E5-1), a Summary level (E5-2), and partial snippets work (E5-5).
- Done: XML blocks have Summary / Full buttons (E6-1), and malformed XML is read with a best effort (E6-4).

### Sprint 4: Full C# and XML reading
- Done: C# Signatures level (E5-3).
- Done: C# Full level in plain English (E5-4). Long blocks start reading before all of the audio is there.
- Done: XML Summary level (E6-2).
- Done: XML Full level (E6-3).
- Done: code-reading settings and a pronunciation dictionary (E3-7).
- Done: golden-file tests for every C# and XML speaking rule (E10-1).

### Sprint 5: v1.0
- Done: optional auto-open of the Reader for Markdown files (E2-5).
- Done: cache size display and a clear button (E3-8).
- Done: inline `code` spoken with the C# naming rules (E4-3), with operators when it is clearly C# ([#21](https://github.com/BenCoden/ai-markdown-code-reader/issues/21)).
- Done: tables read row by row, with the column name before each cell (E4-4, [#19](https://github.com/BenCoden/ai-markdown-code-reader/issues/19)).
- Done: the toolbar collapses to a pill when idle (E2-3, [#18](https://github.com/BenCoden/ai-markdown-code-reader/issues/18)).
- Done: the word being read is highlighted in C#, XML and inline code (E5-6, [#20](https://github.com/BenCoden/ai-markdown-code-reader/issues/20)).
- Done: lint and integration tests in CI (E10-3).
- Done: the ElevenLabs commands and settings are hidden until they work.

### After v1: ElevenLabs
- Opt-in per session or per block with Ctrl+click (E8-1); only the clicked block is generated (E8-2).
- Stop or continue with the free voice afterwards (E8-3).
- Permanent cache, never regenerated (E8-4, E9-3); duplicate clicks join the in-flight request (E8-5).
- Confirm prompt, per-request cap, daily and monthly budgets (E8-6, E8-7, E3-5).
- Code never sent unless enabled (E8-8); local usage log and remaining quota (E8-9, E8-10, E3-6, E2-4).
- Encrypted API key entry (E3-4).

### 2.0: Offline voices
- Windows' built-in offline voices as a second provider (E7-2, [#16](https://github.com/BenCoden/ai-markdown-code-reader/issues/16)).
- A Windows voice takes over when Edge can't be reached (E7-3, [#17](https://github.com/BenCoden/ai-markdown-code-reader/issues/17)).

## Out of Scope

- macOS and Linux.
- Code languages other than C# and XML (they are announced and skipped).
- Reading raw `.cs` or `.xml` files.
