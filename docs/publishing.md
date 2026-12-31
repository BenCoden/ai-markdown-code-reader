# Publishing to the VS Code Marketplace

Status: not published. Publishing waits until the local test passes (audio plays inside the Reader).

## 1. Local Test (before anything else)

1. Download the `ai-markdown-code-reader-vsix` artifact from the latest CI run and unzip it.
2. `code --install-extension ai-markdown-code-reader.vsix`
3. Open a `.md` file, click the Read Aloud icon, click a paragraph.
4. Pass = you hear audio, and it continues to the next block.

## 2. Create the Publisher (one time)

1. Sign in at https://marketplace.visualstudio.com/manage/publishers with your Microsoft account.
2. Create publisher:
   - ID: `bencoden` (must match `publisher` in package.json)
   - Name: your display name

## 3. Create the Trusted Publishing Policy

On the `bencoden` publisher, open Trusted Publishing, expand Create, and enter:

| Field | Value |
|--|--|
| Policy name | `Release workflow` |
| Repository owner | `BenCoden` |
| Repository | `ai-markdown-code-reader` |
| Workflow | `publish.yml` |
| Environment | leave empty |

The policy belongs to this exact repo. A repo that replaces it needs a new policy, even with the same name.

## 4. Publish

GitHub → Actions → Publish → Run workflow. Leave "Publish as a pre-release" checked for the first release.

Reference: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
