# Computer takeover

Pause stops Opero and lets the person click, type, and scroll the Computer picture. Resume hands the same page back. On the phone shell, full-screen buttons often read **Pause** / **Resume** (`fullPause` / `fullResume`); longer names **Pause agent** / **Resume agent** may still appear in contracts and older copy.

## Sub-features

- `take-stop` stops the agent and shows that the person is driving.
- `picture-input` sends a click, a key, and the wheel to that picture, and ignores the padding.
- `hand-back` shows that Opero is driving again and the next step starts from the page the person left.

## How to get to it (user POV)

- Open agent → open Computer via **Watch the agent’s computer** (`#agent-monitor`) or Chat strip **Watch** (prefer over sr-only Watch full screen).
- Press Pause (or Pause agent).
- Click / type / scroll the picture; click empty margin (no effect).
- Press Resume (or Resume agent).

## Driving it with control-ui

Preconditions:

- Doctor passes.
- Computer image visible (`screenHidden` false) for picture-input.

- **Open Computer.** Prefer `#agent-monitor` or Chat Watch. `drive.mjs handoff` opens full screen then cycles pause/resume using live `#take` / `#hand` textContent.
- **Pause.** Click `#take` by its visible name. Hint / driver UI shows person driving (`#driver-hint` may be clipped visually in `#full` but stays in DOM).
- **Use the picture.** Click image Computer / מחשב; type; wheel. Padding click does not send.
- **Hand back.** Click `#hand` by visible name.
- **Proof.** `evidence/handoff-driving/` and `handoff-returned/` hint cycle; picture change needs a later image snapshot.

## Gotchas

- Without a visible picture, click/key/wheel are Not checked — hint change alone is not enough.
- Do not hand back during real payment or booking.
- Phone one-tap open is also covered in [phone-ui-shell](./phone-ui-shell.md).
