export type Tone = "light" | "dark"

export type DockSlot = "home" | "computer" | "chat" | "vault" | "profile"

export type IconName =
  | "home"
  | "computer"
  | "vault"
  | "profile"
  | "plus"
  | "mic"
  | "send"
  | "close"
  | "chevron-down"
  | "chevron-up"
  | "chevron-end"
  | "check"
  | "list-check"
  | "calendar"
  | "shield"
  | "check-circle"
  | "clock"
  | "hand"
  | "keyboard"
  | "lock"
  | "document"
  | "expand"
  | "agent-cursor"

export interface PendingItem {
  id: string
  title: string
  detail: string
  savingText?: string
  createdAt: string
  source: "agent_question" | "insurance_ok" | "house_ok"
}

export interface MissionStep {
  text: string
  status: "done" | "current" | "todo"
}

export interface MissionVM {
  id: string
  title: string
  summary?: string
  goal: string
  steps: MissionStep[]
  currentIndex: number
  status: "running" | "waiting" | "done" | "failed"
  host?: string
}

export interface ActivityItem {
  time: string
  text: string
}

export interface ScheduledItem {
  title: string
  when: string
}

export interface HomeVM {
  userName: string
  connection: "live" | "offline"
  pending: PendingItem[]
  mission?: MissionVM
  today: ActivityItem[]
  next?: ScheduledItem
}

export type ChatRole = "user" | "agent"

export interface ChatLineVM {
  id: string
  role: ChatRole
  text: string
  thinking?: boolean
}

export interface ChatVM {
  connection: "live" | "offline"
  lines: ChatLineVM[]
  thinking: boolean
  thinkingText?: string
  credentialActive: boolean
  mission?: MissionVM
  showStatusStrip: boolean
  pending: PendingItem[]
}

export interface ComputerVM {
  controller: "opero" | "user"
  passwordOnScreen: boolean
  streamSrc?: MediaStream | string
  streamState: "connecting" | "live" | "lost"
  mission: MissionVM
}

export interface AttachmentVM {
  name: string
  sizeBytes: number
}

export interface VoiceVM {
  durationMs: number
}

export interface DockProps {
  active: DockSlot
  pending: boolean
  onNavigate(slot: DockSlot): void
}

export interface ComposerProps {
  tone: Tone
  placeholder: string
  disabled?: boolean
  onSend(input: { text: string; files: File[] }): void
  onVoice?(input: { blob: Blob; durationMs: number }): void
  maxFiles?: number
  accept?: string
}

export interface PromptChipProps {
  icon: IconName
  label: string
  badge?: number
  onPress(): void
}

export interface NeedsCardProps {
  item: PendingItem
  onReview(id: string): void
  onNotNow(id: string): void
}

export interface NowCardProps {
  mission: MissionVM
  onWatch(): void
}

export interface ComputerThumbProps {
  streamSrc?: MediaStream | string
  hidden?: boolean
  size: "card" | "mini"
  onPress(): void
}

export interface ActivityListProps {
  today: ActivityItem[]
  next?: ScheduledItem
  defaultOpen?: boolean
}

export interface UserBubbleProps {
  text: string
  attachments?: AttachmentVM[]
  voice?: VoiceVM
}

export interface AgentMessageProps {
  text: string
  thinking?: boolean
}

export interface MissionCardProps {
  mission: MissionVM
  onWatch(): void
}

export interface ApprovalCardProps {
  item: PendingItem
  onApprove(id: string): void
  onDecline(id: string): void
}

export interface StatusStripProps {
  mission: MissionVM
  onWatch(): void
}

export type RemoteInput =
  | { kind: "click"; x: number; y: number }
  | { kind: "scroll"; dx: number; dy: number }
  | { kind: "type"; text: string }
  | { kind: "press"; key: string }

export interface ComputerScreenProps {
  vm: ComputerVM
  onClose(): void
  onTakeOver(): void
  onGiveBack(): void
  onRemoteInput(e: RemoteInput): void
  onPlanMessage(input: { text: string; files: File[]; voice?: Blob }): void
  onGoalEdit(goal: string): void
}