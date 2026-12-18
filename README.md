<div align="center">
  <img src="docs/assets/nexora.png" width="92" alt="Nexora logo">
  <h1>Nexora</h1>
  <p><strong>Your AI workspace for learning, coding and conversations.</strong></p>
  <p>Windows x64 · Bring your own API key · Local Whisper transcription</p>
  <a href="https://github.com/aryanshror/Nexora/releases/latest"><strong>Download Nexora →</strong></a>
  · <a href="#quick-start">Quick start</a>
  · <a href="#screenshots-and-shortcuts">Shortcuts</a>
  · <a href="#developer-notes">Build from source</a>
</div>

---

## What is Nexora?

Nexora brings AI chat, document analysis, screenshot questions and transcription into a single Windows desktop workspace. Choose an answer provider, use your own API key and work through questions at your pace.

| Feature | What you can do |
| --- | --- |
| AI chat | Study, code, rehearse presentations and practice interviews. |
| Screenshot analysis | Capture a screen or selected window, review it, then ask a vision-capable model. |
| Local speech recognition | Transcribe system audio with Whisper; microphone dictation is separate. |
| Document attachments | Read supported PDF, DOCX, plain text, code and images. |
| Flexible AI providers | Choose a provider, load available models and save credentials locally. |
| Window controls | Minimize and restore normally from the taskbar, shortcut or tray. |

## Quick start

1. Close previous copies of the app.
2. Download **Nexora-v1.3.0-Portable.exe** from [GitHub Releases](https://github.com/aryanshror/Nexora/releases/latest).
3. Run the portable EXE on Windows x64. Node.js, npm and Git are not required for this build.
4. Open **Settings**, choose your AI provider, paste your own API key, click **Load models**, select a compatible model and save.
5. Start a chat or choose **Screenshot** to capture an image, preview it and ask a question.

The release is unsigned; verify the release source and checksum before launch. Portable mode still stores preferences, downloaded models and conversations in your Windows profile. Existing local profile data is retained by the rebrand. Provider charges or free-tier limits may apply.

For Gemini, create your key at [Google AI Studio](https://aistudio.google.com/apikey). Do not post keys in GitHub, screenshots or chat. 

For reading questions from screenshots, select a vision-capable model under Settings. For transcription, open **Transcription**, choose a Whisper model, and click Start with the other participants’ consent.

## System audio

1. Get permission to transcribe the session. Use **Transcription** to choose the local Whisper language and model. Base is the default, Tiny is faster. ElevenLabs only applies to microphone dictation.
2. Click **Start** at the top of the chat. Windows may report display capture because Chromium requests a video track to access output audio. The app immediately stops that video track without reading frames. On the first run allow time for the local model download.
3. Wait for the green ring and timer. Play speech through your default Windows output. The level bar moves with sound. Whisper adds text after pauses or roughly every 18 seconds of continuous sound, plus processing time. This captures the output mix, which can include alerts, other apps, echo and microphone monitoring. It cannot identify a specific speaker. No microphone is opened by Start.
4. Choose **Analyze transcript** for a single answer. Alternatively enable **Auto replies** and confirm permission to send new transcript segments to your answer provider. Each segment can trigger a request, even if it contains no question. Text sent for answers and the resulting replies become part of chat history. Raw system audio is not saved by the app.
5. **Stop** disconnects audio and finishes local processing. **Cancel** during final processing discards the remaining audio. Copy any unsent transcript you want to keep before changing chats or quitting. **Clear** clears the transcript, leaving previous chat messages intact.

## Screenshots and shortcuts

| Control | Action |
| --- | --- |
| Screenshot | Select a window or screen, then click Capture. |
| Ctrl + Alt + S | Preview the display under the pointer before the app comes to the foreground. |
| Ctrl + Alt + R | Minimize to the taskbar or restore. Minimizing disables automatic replies. Listening continues until Stop. |
| Top-bar minus button | Minimize to the taskbar. |
| Nexora system tray icon | Right-click for Restore, Minimize or Quit; double-click to restore. |
| Keyboard icon | Check shortcut availability and open help. |

Review the preview and optionally type a question. **Analyze** sends this image to your selected vision model. **Attach** adds it to the draft instead. **Discard** closes the preview. Screenshots are one at a time. For a region, use Windows + Shift + S and paste the snip into chat. Protected or minimized windows can return blank images. If a shortcut is taken, close any previous copy or conflicting application and restart.

1. Open Settings, choose your provider, paste its API key and click **Load models**. Choose an answer model and save. Lists of six or more have a search field. Each provider remembers its last saved model and automatically refreshes its list when selected with a saved key. Choose manual entry if the endpoint does not list models. Provider billing and model permissions apply. A subscription to a chat website may not include API access.
2. Start in General AI Assistant. Pick another instruction preset from the top menu to change the purpose of the conversation. Use a new chat to separate topics. Use Practice quiz to set up a guided quiz.
3. Paste an image, drop a file or choose Documents to add references to your next question. Images need a vision-capable model. Text PDFs, DOCX, plain text and selected code files are supported. Scanned pages need image input. Limit each file to 12 MB and each document to 60,000 characters. Attachments are sent only with the current request. Reattach for follow-ups that require the original data.
4. Click the microphone to dictate. Initial Whisper loading downloads a model from Hugging Face. Wait for the recording indicator before speaking. Click again to stop, then review the draft before sending. Each recording is limited to two minutes. Set Hindi or another supported language in Transcription if needed. Tiny uses fewer resources, Base is the default, and Small is a larger download. The optional ElevenLabs setting sends the recording to its transcription API after you stop.
5. Search past chats in the sidebar. Download exports the current chat as unencrypted Markdown. The trash icon deletes one chat after confirmation.

## Scope and privacy

This is an independent study and practice application. Follow the rules of any assessment and obtain consent before recording. Window controls use normal Windows minimization. The taskbar icon stays visible; screenshots and screen sharing are not altered. There is no phone service, stealth feature or proctoring bypass. Translation operates on submitted text, system transcript segments or completed dictation. The seven modes use one underlying chat interface.

API keys and chat records use Windows-backed Electron encryption in a local SQLite database. Anyone who can use your signed-in Windows account may be able to read chats. The current provider receives the last 12 messages of the open chat when you send a question, even after changing providers. Use a new chat before switching if you want to separate contexts. Check the destination before using a custom HTTPS endpoint. Model IDs are editable examples. No keys are included.

## Developer notes

Nexora uses its own source, independent of Open-Cluely. It uses Electron, a vanilla JavaScript renderer, Node SQLite, Transformers.js Whisper via WebAssembly, PDF.js, Mammoth, DOMPurify, Marked and KaTeX. On Windows with Node 26 and npm, run these commands in Nexora to rebuild.

```powershell
npm.cmd ci
node node_modules/electron/install.js
npm.cmd test
npm.cmd start
npm.cmd run build
```

The automated smoke check uses a fresh temporary profile, a dummy API key and a mocked streamed response. It writes preview.png in the working directory.

```powershell
node node_modules/electron/cli.js . --nexora-test
```

Add `--check-voice` to download Tiny and test inference on synthetic silence. No microphone input is taken by the test.


## Release verification

SHA-256 for Nexora-v1.3.0-Portable.exe:

`0c6ec6a356177c3dcaee91acd915f1e7538f5e357bc660bd5705501a95b8ad12`

On Windows, run `Get-FileHash .\Nexora-v1.3.0-Portable.exe -Algorithm SHA256` and compare the result.

## Credits

Nexora is a rebrand of the Optimized Rocky Local Assistant project. Original development credit remains with Optimized Rocky. This release updates the app identity, documentation and website while retaining its existing profile compatibility.

No new license is granted by this rebrand. Obtain the original author's permission before public redistribution.

