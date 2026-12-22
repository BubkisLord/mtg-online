# AI for the deck generator (optional)

The deck generator needs no AI. With this set up, its form gets a **Describe it** box: type "an annoying blue deck that
steals creatures" and a small language model fills in the form. The model never picks the deck. Your own server does, from
the form, so the deck is always legal, and anything the model makes up is dropped.

It runs on the host's PC with [Ollama](https://ollama.com): free, private, and no internet needed once it is installed.
Friends need nothing.

1. Install Ollama from <https://ollama.com/download>.
2. Download a small model (about 3.5 GB): `ollama pull qwen3.5:4b`
3. Add this to `config.json`, then restart the server:

   ```json
   "ai": { "model": "qwen3.5:4b" }
   ```

`"url"` can point somewhere else if Ollama runs on another PC in the house (the default is `http://127.0.0.1:11434`).

- The first description is slow while the model loads. After that, expect seconds with a graphics card, longer without.
- It answers one person at a time and gives up after 90 seconds. If it is too slow, try a smaller model (`qwen3.5:2b`).
- Any Ollama model works. Bigger ones understand odd requests better.
- To turn it off, take `"ai"` out of `config.json`.
