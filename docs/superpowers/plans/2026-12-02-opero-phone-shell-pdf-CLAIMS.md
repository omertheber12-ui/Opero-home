# Opero phone shell PDF — PR claims

## Class

behavior

## Claims

- The dock renders five slots in LTR DOM order: home, computer, chat (orb), vault, profile.
- Pending items show the needs card on home with a non-pending orb; off home, the orb uses the pending aria label per `pendingMachine`.
- Solid navy (`var(--navy)`) fills only `.now-card` and `.user-bubble`; neither surface uses the glass `.lg` class.
- The ambient layer renders exactly three `.ambient-blob` elements.
- The composer shows the mic when empty and swaps to send after text entry.
- Empty chat shows the three ready prompts (insurance, review pending, what’s on today).
- The mission status strip appears only when a running mission is present in the chat fixture.
- Computer sign-in hides `#screen` and shows the signing veil; idle chrome does not fade over the veil.
- `main.tsx` imports `motion.css`, and the reduced-motion block disables animation on listed motion classes.
- Offline home shows `status.offline`, greys the live pill, and does not show `status.live`.