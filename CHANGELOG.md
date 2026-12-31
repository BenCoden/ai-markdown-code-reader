# Changelog

## 0.1.35

- **The word being read is highlighted in code**: in Signatures and Full of C# and XML, and in inline code in the text. "Get Order By I D" highlights `GetOrderById`, and "is not null" highlights `!=`, then `null`. Words that aren't in the code, such as "Method" or "Returns a", highlight only the block, and so does everything whose place isn't sure. What is spoken stays the same, and audio that was already saved works too.

## 0.1.34

- **The toolbar in the Reader collapses to a small play button** when nothing is playing and you haven't used it for 3 seconds. It opens again when you point at it, reach it with the keyboard, or start reading.
- New setting `readAloud.collapseToolbar`, also in the sidebar under **Reading**. Turn it off to always show the whole toolbar.
- The toolbar can't be dragged out of the Reader anymore, and stays in view when the Reader gets smaller.

## 0.1.33

- **Tables are read row by row**, with the column name before each cell: "Setting: speed. Default: 1." The size and the column names come first. Click a row to start there, or Alt+click to hear only that row. Previous and next go by row. Empty cells are skipped.
- New setting `readAloud.tables`, also in the sidebar under **Reading**: `labels` (the default), `values` for the cells without column names, and `announce` for only the size, as before.
- The header is no longer counted as a row: a table with two rows under its header is "2 rows". It was "3 rows".
- A table in a block quote is read too. The parts of that quote are then read one by one.
- Passwords and keys in tables are hidden, under a column such as "Password" and next to a name such as "Password" in the same row.

## 0.1.32

- Operators in inline code are read when it is clearly C#: `x != null` as "x is not null", `count >= 5` as "count is at least 5". They were left out, so the meaning was lost. In other text, such as `src/app` or `npm run build --watch`, symbols are still left out.
- The setting to leave out "Async" at the end of names works in inline code too, and in code inside C# documentation comments.

## 0.1.31

- The extension is now called **AI Markdown & Code Reader**, a clearer name that also covers code. It was called Markdown Read Aloud. Your settings, keys and commands stay the same.

## 0.1.30

- The README has pictures and answers to common questions. Nothing changed in the extension itself.

## 0.1.29

- One product-specific word was removed from the built-in pronunciation list. You can add your own words in the settings.

## 0.1.28

- Names with letters such as é, ö or ß are read whole, in inline code, C# and XML: `Größe` was read as "Gr e".
- "this" is left out of inline code, as in C# blocks: `this.total` is read as "total".

## 0.1.27

- The **Cache** section in the sidebar shows how much audio is saved, and has a button to clear it. It asks first.
- When Edge doesn't answer, you are told after 15 seconds instead of 45, and the message says that Edge can't be reached.
- Removed the settings `readAloud.provider` and `readAloud.windows.voice`. They had no effect.

## 0.1.26

- Passwords and keys in normal text are hidden too: "The password is `x`", "**Token:** x", and the same in comments. A plain word without a digit or symbol, outside of code marks and quotes, is still read, because "the password is required" sounds the same.
- `button.Click += (sender, args) => Close();` is read as "Add to button Click, a function of sender and args: Close."
- `Height="*"` in XAML is read as "Height star" instead of "Height empty".
- For contributors: every C# and XML speaking rule has a golden file in `test/golden` that shows how it is read.

## 0.1.25

- **Passwords and keys are no longer read.** "hidden" is said instead of the value, so it isn't sent to the voice service and isn't stored in the audio cache. This covers names such as password, pwd, secret, token, API key and client secret in C# and XML, and the parts inside a connection string. A password without such a name next to it, as in `Login("OwnerA", "x")`, can't be recognized. Audio from earlier versions can still have one in it: run **Read Aloud: Clear Audio Cache** to remove it.
- The C# and XML reading settings work, and are in the sidebar under **Reading**: access modifiers, attributes, "After the if.", the Async suffix, XML prefixes and "Three Items:".
- "Microsoft.NET.Test.Sdk" is read as "Microsoft dot net Test S D K", and follows your own entry for .NET.
- Fix: XML with thousands of comments or CDATA sections without an end took seconds to read.

## 0.1.24

- The **Full** button on XML blocks works. It reads every element, attribute, text and comment in order: "Package Reference, with Include Newtonsoft Json and Version 13.0.3." This includes XSD, XAML, csproj and config files.
- Three or more elements with the same name in a row are announced first, as in "Three Items:". "Inside Order" and "After Order" say where you are in nested XML.
- Blocks of about 300 to 450 characters start sooner too, because they are now fetched in parts like longer ones.
- Fix: commented-out C# code above a normal comment was read as part of it.
- Fix: long text without spaces could be split in the middle of an emoji.

## 0.1.23

- The **Full** button on C# blocks works. It reads every declaration and statement in plain English: "For each order in orders: If order Total is greater than 100: Save, with order. After the loop. Return true."
- Long blocks and paragraphs start sooner. They are fetched in parts, and reading starts as soon as the first part is there. If a part can't be fetched, a message says which one, and Play tries that part again.
- Play after Stop continues in the part of the block where you stopped, at the same level.
- Fix: a plain `&` or `<` in a documentation comment dropped the text after it. In XML blocks, a plain `&` hid the elements after it.
- Fix: a class without a name, as in unfinished code, was read as "Class ."

## 0.1.22

- The **Signatures** button on C# blocks works. It reads the declaration of every type and member, without what is inside methods: "Class Order Service, implements I Order Service. Field repository, an I Order Repository, read-only. Async method Get By Id Async. Takes int id. Returns a nullable Order."
- Documentation comments are part of it: the `<summary>` right before its member, then parameters and the return value.
- To make it the default, set **Code: Default Level** to `signatures`. XML blocks have no signatures and keep reading their summary.
- Fix: words such as "User" and "Unit" now get "a" instead of "an".
- Fix: XML names that end in "ss" or "x" have a plural ("2 Addresses"), and an element inside a comment is no longer counted.

## 0.1.21

- XML code blocks are now summed up instead of only counted in lines: "XML code block. Root Project, with 3 children: Property Group, 2 Item Groups." This includes XAML, csproj, config, props, targets and resx blocks. Blocks marked `xsd` work too; they were skipped before.
- Pieces of XML work too: several top-level elements, missing end tags and stray characters. XML without any element is still announced by its line count.

## 0.1.20

- The Edge voice now uses the extension's own connection. The library used from 0.1.1 to 0.1.19 is licensed under the GPL, which doesn't fit this extension's MIT license. Voices and settings are the same.
- The package now includes the licenses of the libraries it uses, in `THIRD-PARTY-NOTICES.txt`.

## 0.1.19

- C# code blocks are now summed up instead of only counted in lines: "C# code block. Class Order Service. Three methods: Load, Save, Validate. One property."
- A single method is read as its signature: "Async method Get By Id Async. Takes int id. Returns a nullable Order." Loose statements are counted and the first one is read.
- Parts of a file work too: members without their class, code that was cut off, and `...` for left-out parts. C# that can't be understood is still announced by its line count.
- Fix: the word `constructor` in inline code was read as JavaScript code.
- Fix: **Read Clipboard**, **Read Selection** and the Fix Pronunciation test opened the Reader but didn't start reading, and the next file opened could start by itself. VS Code may still block sound until you click in a new Reader once; a message now says so.

## 0.1.18

- Removed the ElevenLabs commands, settings and sidebar section, which didn't do anything yet. They come back when those voices work. If ElevenLabs was set as the provider, the free voice is used.
- Fix: changing **Default speed** no longer changes the speed of an open Reader. The default applies when a new Reader opens, and its toolbar shows it right away.

## 0.1.17

- C# code blocks show **Summary**, **Signatures** and **Full** buttons; XML blocks show **Summary** and **Full**. The level being read is highlighted. Clicking a block body uses the **Code block default** setting. Signatures and Full are greyed out until their reading is built (Sprint 4), and fall back to Summary. A level button reads the block even when the default is set to skip code.
- The hover copy button on code blocks sits below the header so it no longer covers the level buttons.
- The free-voice audio cache now stays under `readAloud.cache.maxSizeMB` (default 500 MB). When it goes over, the least recently played Edge and Windows clips are deleted until it is back under 90% of the cap. ElevenLabs audio is never deleted automatically.
- Removed the Highlight setting. The Reader highlights the block being read; word-by-word highlighting is no longer planned.

## 0.1.16

- Fix: in a Claude Code chat, the Reader skipped the progress updates Claude writes between tool calls (shown with "· summary"), so live reading seemed to stop until the final answer. Newer models store these as narration thinking blocks; the Reader now reads them, using the same check Claude Code uses. Hidden reasoning is still skipped. Turn this off with **Read Claude's progress updates** in the Reading section (`readAloud.claude.readProgressUpdates`).
- New **Pronunciation** section in the Read Aloud sidebar: add, edit, hear and remove your own words, and browse the built-in list, where each entry can be heard, edited or turned off.
- Pronunciation dictionary now applies to all text, not only inline code, with a built-in list of common developer terms (JSON, SQL, C#, .NET, async, enum and more).
- New command **Read Aloud: Fix Pronunciation**: type how a word should sound, hear it right away, then keep, change or undo it. Also on the editor right-click menu when text is selected.

## 0.1.15

- Adds a Sponsor button on the Marketplace page that links to GitHub Sponsors. The README Support section also links to Buy Me a Coffee.

## 0.1.14

- Fix: after closing the Reader, the button on the Claude chat could say "No Claude reply found". While Claude is working with tools only, the Reader shows the previous reply; it prefers chats that have replies; and with no reply yet it opens and waits.
- Fix: the title-bar button works when the focused editor group is empty, for example right after closing the Reader.
- The Read Aloud log records which tab and transcript each Open Reader used.

## 0.1.13

- Claude chat: when reading reaches the end of Claude's reply, the Reader waits and reads new text as Claude adds it, then moves on to Claude's next reply. Pause or Stop ends the wait.

## 0.1.12

- The Read Aloud sidebar uses native collapsible sections (Voice, Reading, ElevenLabs, Cache), like the Explorer. ElevenLabs and Cache start collapsed. Sections can be collapsed, resized and reordered.

## 0.1.11

- Hover a block in the Reader to show a copy button. It copies that block's Markdown to the clipboard without starting, stopping or moving playback.

## 0.1.10

- The Read Aloud button and `Ctrl+Shift+Alt+R` work on the Claude Code chat tab. The Reader shows Claude's latest reply (no tool calls, command output or thinking) from the chat's saved transcript, and updates as Claude replies.

## 0.1.9

- The Read Aloud button and `Ctrl+Shift+Alt+R` work on Claude Code's plan review panel. The Reader opens the plan file from Claude's plans folder.

## 0.1.8

- Alt+click a block to read only that block. Play then continues from the next block.

## 0.1.7

- `Ctrl+Shift+Alt+R` opens the Reader from a Markdown file or its preview.

## 0.1.6

- The Read Aloud button shows on the Markdown preview title bar.
- First Marketplace pre-release, as `bencoden.text-to-speech-for-markdown`.

## 0.1.5

- Play now always does something: it resumes a paused block, continues from the block you stopped on, or starts at
  the top before anything was read or after reading finished. Play after a playback error retries that block.
- Pressing Play while a block is loading cancels it.
- Clicks, controls, block endings and state changes are written to the Read Aloud log.

## 0.1.4

- Fix: reading stopped after the first block with "play() can only be initiated by a user gesture". The Reader now
  uses one audio element, unlocked by your first click or key press, and swaps each block's audio into it.

## 0.1.3

- Default voice is a dropdown in the sidebar, filled from the live Edge voice list (309 voices), grouped by
  language with English (United States) first. The list is cached for 24 hours.
- Edge audio is MP3 instead of WebM/Opus, a format VS Code's player is known to support.
- Errors and playback events are written to the "Read Aloud" output channel (View > Output).
- Windows voice fields are hidden from the sidebar until the Windows provider ships.

## 0.1.2

- Fix: audio didn't play in the Reader ("no supported source was found"). Audio bytes are now sent to the webview
  and played from a Blob URL instead of loading the cached file through the webview resource loader.
- Playback errors include the audio type, whether the player supports it, and the byte count.

## 0.1.1

- Edge voice now uses @andresaya/edge-tts and the current Edge endpoint (api.msedgeservices.com). The previous
  library's older endpoint dropped 40-80% of requests; the new one succeeded 10 of 10 in testing.
- Toolbar error messages wrap onto their own line instead of squeezing the toolbar.

## 0.1.0 (Sprint 1)

- Edge neural voice playback with word timings, persistent connection and retry on dropped streams
- Click-to-read: start at any block and continue forward; play/pause, stop, previous/next, speed
- Read-ahead of 2 blocks with preloading for near-gapless playback
- Disk audio cache keyed by spoken text and voice; in-flight request de-duplication
- Prose-to-speech rules for headings, paragraphs, lists, quotes, links, images, inline code and tables
- Read Clipboard / Read Selection start immediately; Reader keeps position on file edits

## 0.0.1

- Project scaffold: commands, Reader panel, settings sidebar, Markdown block pipeline, cache key, budget guard.
