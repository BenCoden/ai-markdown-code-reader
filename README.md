# AI Markdown & Code Reader

AI Markdown & Code Reader is a VS Code extension that reads Markdown, AI chat replies, and C# and XML code aloud with text to speech. Click any paragraph, heading or list item, and it reads from there to the end, using free Microsoft Edge neural voices. C# and XML code blocks are read in plain English. Built for getting through long AI-generated replies quickly.

Previously called Markdown Read Aloud.

![A Markdown file next to the Reader in VS Code. The first paragraph is being read, and the floating toolbar shows play controls, the speed and the voice](docs/images/reader-dark.png)

The same in a light theme:

![The Markdown file and the Reader in a light theme](docs/images/reader-light.png)

Windows only. Pre-release.

## Features

- **Click-to-read.** Open a Markdown file, its preview, a Claude Code plan or a Claude Code chat, click the speaker icon in the title bar (or press `Ctrl+Shift+Alt+R`), then click any block in the Reader. Reading continues on its own.
- **Floating toolbar.** Play/pause, stop, previous/next block and speed (0.5× to 2.5×). Drag it anywhere. It collapses to a small play button when nothing is playing; turn that off with `readAloud.collapseToolbar`.
- **Free neural voices.** 309 Microsoft Edge voices, picked from a dropdown in the Read Aloud sidebar. The default is Andrew (en-US).
- **Reads Markdown naturally.** Link text only, bare URLs read as "link", image descriptions, `GetOrderById` read as "Get Order By I D", `x != null` read as "x is not null".
- **Tables row by row.** "Table, 2 rows, 2 columns. Columns: Setting, Default." Then each row: "Setting: speed. Default: 1." Click a row to start there.
- **C# blocks are summed up.** "C# code block. Class Order Service. Three methods: Load, Save, Validate. One property." A single method is read as its signature, and loose statements are counted. Parts of a file work too.
- **C# signatures.** Click **Signatures** on a C# block to hear every type and member with its parameters, types and documentation comments, without what is inside methods.
- **C# in plain English.** Click **Full** to hear every statement: "If order is null: Return false. Set total to zero. For each item in items: Add item Price to total."
- **XML blocks are summed up.** "XML code block. Root Project, with 3 children: Property Group, 2 Item Groups." This includes XSD, XAML, csproj and config files. Incomplete XML works too.
- **XML in full.** Click **Full** to hear every element, attribute, text and comment in order.
- **Other code blocks are announced as skipped.**
- **Pronunciation fixes.** A built-in list says JSON as "jay-son", SQL as "sequel", C# as "C sharp", .NET as "dot net" and more. Add your own words with **Read Aloud: Fix Pronunciation**.
- **Read Clipboard.** Paste a reply straight into the Reader without saving a file.
- **Instant replay.** Every block is cached, so replaying or reopening the same text doesn't fetch it again.
- **Keeps your place.** Play resumes where you stopped. The Reader updates when you edit the file.

Each C# block has buttons to hear a summary, the signatures, or everything:

<img src="docs/images/csharp-block.png" alt="A C# class in the Reader with the buttons Summary, Signatures and Full above it" width="620">

## Keys

| Action | Key |
|--|--|
| Open the Reader | `Ctrl+Shift+Alt+R` in a Markdown file or its preview |
| Read one block or table row only | `Alt+click` it |
| Copy a block as Markdown | Hover it, then click the copy icon at its top right |
| Play / pause | `Space` in the Reader, or `Ctrl+Alt+R` anywhere |
| Previous / next block | `←` / `→` in the Reader |
| Stop | `Esc` in the Reader |

Audio starts after your first click or key press in the Reader. VS Code only allows sound after you interact with the panel.

## Commands

- Read Aloud: Open Reader
- Read Aloud: Read Clipboard
- Read Aloud: Read Selection
- Read Aloud: Play / Pause, Stop, Next Block, Previous Block
- Read Aloud: Fix Pronunciation
- Read Aloud: Clear Audio Cache

## Settings

Open the Read Aloud icon in the Activity Bar for voice, speed, reading, pronunciation, code-block and cache settings. Everything is also under `readAloud.*` in VS Code settings.

<img src="docs/images/sidebar.png" alt="The Read Aloud sidebar with the default voice, the default speed, and a list of words with how they should sound" width="480">

### How tables are read

`readAloud.tables`, or **Tables** under **Reading** in the sidebar:

| Value | What is read |
|--|--|
| `labels` | The size, the column names, and every row with the column name before each cell: "Setting: speed. Default: 1." The default. |
| `values` | The same, without the column names in the rows: "speed. 1." |
| `announce` | Only the size: "Table, 4 rows, 3 columns." |

### How code is read

These are under **Reading** in the sidebar and `readAloud.*` in VS Code settings.

| Setting | What it does |
|--|--|
| `csharp.readAccessModifiers` | Reads public, private, protected and internal. Off by default. |
| `csharp.attributes` | `name`: "Route attribute." `full`: "Route attribute, with 'orders'." `skip`: nothing. |
| `csharp.blockEndMarkers` | When "After the if." is said. `none`: never. `nested`: when more code follows, but not after an `if` that only returns or throws. `always`: also then. |
| `csharp.readAsyncSuffix` | Off reads `SaveAsync` as "Save", also in inline code. |
| `xml.namespacePrefixes` | `drop` reads `x:Name` as "Name", `read` as "x Name". |
| `xml.groupSiblings` | Announces rows of the same element: "Three Items:". |

Passwords, keys and tokens are read as "hidden". They are recognized by the name next to them, or above them in a table, so a value without one, as in `Login("OwnerA", "x")`, is still read.

### Pronunciation

Open the **Pronunciation** section in the Read Aloud sidebar to see your words and the built-in list. Add a word and how it sounds, then press **Add**; the Reader plays it right away. Each row has ▶ to hear it, **Edit**, and ✕ to remove it. Built-in entries have ▶, **Edit** (to use your own version) and **Off**.

Or, when the voice says a word wrong, select it in a Markdown file (or run the command and type it), choose **Read Aloud: Fix Pronunciation**, and type how it should sound. The Reader plays it right away; pick **Change** to try again or **Undo** to put it back.

- Spell letters with spaces (`S Q L`) and split syllables with hyphens (`jay-son`).
- Matching is whole-word and case-sensitive. `JSON` is fixed; `JSONL` and `json` are not.
- Your words are saved in `readAloud.pronunciation` and win over the built-in list. Set a word to `""` to turn a built-in fix off.

### Built-in list

These fixes ship with the extension (0.1.25). Turn any of them off or replace it from the **Pronunciation** section.

| Group | Written | Spoken as |
|--|--|--|
| Languages and platforms | `C#` | C sharp |
|  | `F#` | F sharp |
|  | `ASP.NET` | A S P dot net |
|  | `.NET` | dot net |
|  | `JSON` | jay-son |
|  | `YAML` | yammel |
|  | `SQL` | sequel |
|  | `PostgreSQL` | post-gress Q L |
|  | `GUID` | goo-id |
|  | `UUID` | U U I D |
|  | `nginx` | engine X |
|  | `kubectl` | cube control |
|  | `K8s` | kubernetes |
|  | `OAuth` | oh-auth |
|  | `Vite` | veet |
|  | `Claude` | clawed |
|  | `README` | read me |
| Acronyms voices try to say as words | `npm` | N P M |
|  | `CLI` | C L I |
|  | `IDE` | I D E |
|  | `API` | A P I |
|  | `UI` | U I |
| Code words | `async` | ay-sink |
|  | `enum` | ee-num |
|  | `char` | car |
|  | `regex` | rej-ex |
|  | `sudo` | soo-doo |
|  | `iframe` | eye-frame |
|  | `stdin` | standard in |
|  | `stdout` | standard out |
| Identifier pieces | `Id` | I D |
|  | `Sdk` | S D K |
|  | `Dto` | D T O |
|  | `Db` | database |
| Abbreviations | `e.g.` | for example |
|  | `i.e.` | that is |
|  | `etc.` | et cetera |
|  | `vs` | versus |
|  | `vs.` | versus |

## Questions

**Is it free?**
Yes. The extension is free and open source. It uses the free Microsoft Edge voices, so you don't need an account or an API key.

**Does it send my text anywhere?**
Yes, the text you play goes to Microsoft's Edge text-to-speech service, which makes the audio. Values recognized as passwords or keys are left out. The audio is kept on your computer, and there is no telemetry.

**Does it work offline?**
Only for text you have already played, because that audio is saved. New text needs an internet connection.

**Can it read AI answers aloud?**
Yes. It opens Claude Code chats and plans, and reads new replies as they arrive. You can also copy a reply from any AI chat and use **Read Aloud: Read Clipboard**.

**Does it write or summarize with AI?**
No. It reads text that is already there, including replies an AI wrote. The summaries of C# and XML blocks are put together by fixed rules on your computer.

**Does it work on a Mac or Linux?**
Not yet. It is made and tested for Windows only.

## Privacy

The text you play is sent to Microsoft's Edge text-to-speech service to generate audio. Values recognized as passwords or keys are left out. Audio is cached on your computer. The extension collects no telemetry.

## Known Limits

- The Edge voice relies on Microsoft's free Read Aloud service. It can be slow (1 to 8 seconds per block on a cold request) and may change without notice.
- In text, the current block is highlighted, not the current word. In code, the word being read is highlighted too.

## Roadmap and Contributing

- [Roadmap](https://github.com/BenCoden/ai-markdown-code-reader/blob/main/ROADMAP.md)
- [Contributing guide](https://github.com/BenCoden/ai-markdown-code-reader/blob/main/CONTRIBUTING.md)
- [Report a bug or request a feature](https://github.com/BenCoden/ai-markdown-code-reader/issues/new/choose)

## Troubleshooting

Errors and playback events are logged under View → Output → "Read Aloud".

## Support

AI Markdown & Code Reader is free and open source. If it saves you time, you can [buy me a coffee](https://buymeacoffee.com/bencoden) or [sponsor me on GitHub](https://github.com/sponsors/BenCoden).
