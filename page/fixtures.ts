import type { ViewState } from "../shared/types.js"

export const idle: ViewState = {
  type: "state",
  greeting: "Good evening, Omer",
  homeLine: "You're clear.",
  needs: null,
  now: null,
  today: [],
  next: "",
  thread: [],
  plan: null,
  phase: "idle",
  driver: "agent",
  screen: { hidden: false, image: null, liveUrl: null },
}

export const working: ViewState = {
  ...idle,
  homeLine: "One thing needs you.",
  needs: {
    title: "Cancel the duplicate health policy",
    body: "You're covered twice for private health. Cancelling one saves about ₪1,700 a year.",
    actions: ["review", "not-now"],
  },
  phase: "running",
  thread: [
    { role: "user", text: "Check my car insurance renewal" },
    { role: "agent", text: "On it. I'll compare your renewal with three other insurers. I won't pay or change anything without your OK." },
  ],
  plan: {
    end: "Same car cover for less than ₪3,420 a year",
    current: 2,
    steps: [
      { id: "s1", text: "Read your current policy", done: true },
      { id: "s2", text: "Got your renewal price", done: true },
      { id: "s3", text: "Comparing three quotes", done: false },
      { id: "s4", text: "Pick the best option for you", done: false },
      { id: "s5", text: "Ask for your OK before switching", done: false },
    ],
  },
  now: { step: 3, total: 5, line: "Comparing car insurance quotes", site: "portal.insurer-b.com/quote" },
  today: [
    "09:40 Read your car insurance policy",
    "09:42 Got your renewal price",
    "10:05 Found a duplicate health policy",
    "10:12 Started comparing three quotes",
  ],
  next: "Electricity bill check · Thu 09:00",
  screen: {
    hidden: false,
    image: null,
    liveUrl: "https://www.browserbase.com/devtools/inspector.html?live=test",
  },
}

export const signing: ViewState = {
  ...working,
  phase: "signing-in",
  screen: { hidden: true, image: null, liveUrl: null },
}