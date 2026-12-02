import type { ChatLineVM, ChatVM, ComputerVM, HomeVM, PendingItem } from "./types.ts"

/** PDF §12 mock fixtures (until live wire). */
export const HOME_FIXTURE_JSON = {
  home: {
    userName: "Omer",
    connection: "live",
    pending: [
      {
        id: "p1",
        title: "Cancel the duplicate health policy",
        detail:
          "You're covered twice for private health. Cancelling one saves about ₪1,700 a year.",
        savingText: "Saves about ₪1,700 a year",
        createdAt: "2026-12-02T17:13:00+02:00",
        source: "insurance_ok",
      },
    ],
    mission: {
      id: "m1",
      title: "Comparing car insurance quotes",
      summary: "Your renewal is ₪3,420. I'm checking three other insurers.",
      goal: "Same car cover for less than ₪3,420 a year",
      currentIndex: 2,
      status: "running",
      host: "portal.insurer-b.com",
      steps: [
        { text: "Read your current policy", status: "done" },
        { text: "Got your renewal price", status: "done" },
        { text: "Compare three quotes", status: "current" },
        { text: "Pick the best option for you", status: "todo" },
        { text: "Ask for your OK before switching", status: "todo" },
      ],
    },
    today: [
      { time: "09:40", text: "Read your car insurance policy" },
      { time: "09:42", text: "Got your renewal price" },
      { time: "10:05", text: "Found a duplicate health policy" },
      { time: "10:12", text: "Started comparing three quotes" },
    ],
    next: { title: "Electricity bill check", when: "Thu 09:00" },
  } satisfies HomeVM,
  variants: [
    "no pending",
    "3 pending",
    "no mission",
    "offline",
    "empty today",
    "long title (80 chars)",
    "Hebrew",
  ] as const,
}

export const homeFixture: HomeVM = structuredClone(HOME_FIXTURE_JSON.home)

export const chatFixture: ChatVM = {
  connection: homeFixture.connection,
  lines: [],
  thinking: false,
  credentialActive: false,
  showStatusStrip: false,
  mission: undefined,
  pending: homeFixture.pending,
}

const THREAD_LINES: ChatLineVM[] = [
  {
    id: "t1",
    role: "user",
    text: "Review my insurance",
  },
  {
    id: "t2",
    role: "agent",
    text:
      "I'm comparing your car renewal with three other quotes. I'll ask before switching anything.",
  },
  {
    id: "t3",
    role: "agent",
    text: "One thing needs your OK — the duplicate health policy.",
  },
]

export const chatFixtureVariants = {
  empty: structuredClone(chatFixture),

  thread: {
    connection: "live",
    lines: THREAD_LINES,
    thinking: false,
    credentialActive: false,
    showStatusStrip: true,
    mission: homeFixture.mission,
    pending: structuredClone(homeFixture.pending),
  } satisfies ChatVM,

  credential: {
    connection: "live",
    lines: THREAD_LINES.slice(0, 2),
    thinking: false,
    credentialActive: true,
    showStatusStrip: true,
    mission: homeFixture.mission,
    pending: [],
  } satisfies ChatVM,

  noMission: {
    connection: "live",
    lines: THREAD_LINES,
    thinking: false,
    credentialActive: false,
    showStatusStrip: false,
    mission: undefined,
    pending: structuredClone(homeFixture.pending),
  } satisfies ChatVM,
} as const

export type ChatFixtureVariant = keyof typeof chatFixtureVariants

const IDLE_MISSION = {
  id: "idle",
  title: "",
  goal: "",
  steps: [],
  currentIndex: 0,
  status: "done" as const,
}

const STREAM_JPEG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCABAAEAAQERA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQL/AP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//Z"

export const computerFixture: ComputerVM = {
  controller: "opero",
  passwordOnScreen: false,
  streamState: "connecting",
  mission: homeFixture.mission ?? IDLE_MISSION,
}

export const computerFixtureVariants = {
  watch: {
    ...structuredClone(computerFixture),
    streamState: "live",
    streamSrc: STREAM_JPEG,
  } satisfies ComputerVM,

  control: {
    ...structuredClone(computerFixture),
    controller: "user",
    streamState: "live",
    streamSrc: STREAM_JPEG,
  } satisfies ComputerVM,

  signin: {
    ...structuredClone(computerFixture),
    passwordOnScreen: true,
    streamState: "live",
    streamSrc: STREAM_JPEG,
  } satisfies ComputerVM,

  connecting: {
    ...structuredClone(computerFixture),
    streamState: "connecting",
    streamSrc: undefined,
  } satisfies ComputerVM,

  lost: {
    ...structuredClone(computerFixture),
    streamState: "lost",
    streamSrc: undefined,
  } satisfies ComputerVM,

  empty: {
    controller: "opero",
    passwordOnScreen: false,
    streamState: "connecting",
    mission: structuredClone(IDLE_MISSION),
  } satisfies ComputerVM,
} as const

export type ComputerFixtureVariant = keyof typeof computerFixtureVariants

const LONG_TITLE =
  "Cancel the overlapping supplemental health rider on policy #8842 before renewal."

const extraPending: PendingItem[] = [
  {
    id: "p2",
    title: "Switch car insurance at renewal",
    detail: "Same cover for about ₪2,020 less a year if you approve the switch.",
    savingText: "Saves about ₪2,020 a year",
    createdAt: "2026-12-02T16:00:00+02:00",
    source: "insurance_ok",
  },
  {
    id: "p3",
    title: "Approve the house utility bundle",
    detail: "Opero lined up a cheaper electricity and gas bundle for next month.",
    createdAt: "2026-12-02T15:30:00+02:00",
    source: "house_ok",
  },
]

export const homeFixtureVariants = {
  noPending: {
    ...structuredClone(homeFixture),
    pending: [],
  } satisfies HomeVM,

  threePending: {
    ...structuredClone(homeFixture),
    pending: [...homeFixture.pending, ...extraPending],
  } satisfies HomeVM,

  noMission: {
    ...structuredClone(homeFixture),
    mission: undefined,
  } satisfies HomeVM,

  offline: {
    ...structuredClone(homeFixture),
    connection: "offline",
  } satisfies HomeVM,

  emptyToday: {
    ...structuredClone(homeFixture),
    today: [],
  } satisfies HomeVM,

  longTitle: {
    ...structuredClone(homeFixture),
    pending: [
      {
        ...homeFixture.pending[0]!,
        id: "p-long",
        title: LONG_TITLE,
      },
    ],
  } satisfies HomeVM,

  hebrew: {
    userName: "עומר",
    connection: "live",
    pending: [
      {
        id: "p-he",
        title: "לבטל את פוליסת הבריאות הכפולה",
        detail: "יש לכם כיסוי כפול לבריאות פרטית. ביטול אחד מהם חוסך כ-₪1,700 בשנה.",
        savingText: "חוסך כ-₪1,700 בשנה",
        createdAt: "2026-12-02T17:13:00+02:00",
        source: "insurance_ok",
      },
    ],
    mission: homeFixture.mission
      ? {
          ...homeFixture.mission,
          title: "השוואת הצעות ביטוח רכב",
          summary: "החידוש עולה ₪3,420. אני בודק שלושה מבטחים נוספים.",
          goal: "אותו כיסוי לרכב בפחות מ-₪3,420 בשנה",
          steps: [
            { text: "קראתי את הפוליסה הנוכחית", status: "done" },
            { text: "קיבלתי את מחיר החידוש", status: "done" },
            { text: "משווה שלוש הצעות", status: "current" },
            { text: "בוחר את האפשרות הטובה ביותר", status: "todo" },
            { text: "מבקש את האישור שלכם לפני המעבר", status: "todo" },
          ],
        }
      : undefined,
    today: [
      { time: "09:40", text: "קראתי את פוליסת ביטוח הרכב" },
      { time: "09:42", text: "קיבלתי את מחיר החידוש" },
      { time: "10:05", text: "מצאתי פוליסת בריאות כפולה" },
      { time: "10:12", text: "התחלתי להשוות שלוש הצעות" },
    ],
    next: { title: "בדיקת חשבון חשמל", when: "ה׳ 09:00" },
  } satisfies HomeVM,
} as const

export type HomeFixtureVariant = keyof typeof homeFixtureVariants