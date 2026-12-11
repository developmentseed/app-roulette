# Gallery

One folder per sheet. The API commits `drawing.png` and `state.json` (queued) the moment someone
uploads; the `build-app` workflow adds the app (`index.html`), a phone screenshot, the rule check
and the agent transcript, and sets `state.json` to done or failed. This folder is the event's only
storage, and its record. CC BY 4.0.

`state.json` with `"hidden": true` means a volunteer took the app out of the gallery.
