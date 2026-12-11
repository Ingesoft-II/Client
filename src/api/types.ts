export interface ProblemDetails {
  type: string
  title: string
  status: number
  detail: string
  instance?: string
  traceId?: string
  errors?: ValidationIssue[]
}

export interface ValidationIssue {
  field: string
  message: string
}

export interface GoogleAuthRequest {
  idToken: string
}

export interface GoogleAuthResponse {
  challengeId: string
  channel: 'EMAIL'
  expiresInSec: number
}

export interface TwoFactorVerifyRequest {
  challengeId: string
  code: string
}

export interface RefreshRequest {
  refreshToken: string
}

export interface LogoutRequest {
  refreshToken: string
}

export interface PlayerInfo {
  playerId: string
  displayName: string
  roles: PlayerRole[]
}

export type PlayerRole = 'PLAYER' | 'MODERATOR'

export interface AccountStatus {
  status: 'ACTIVE' | 'SUSPENDED' | 'BANNED'
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  expiresInSec: number
  player: PlayerInfo
}

export interface AccountMe {
  playerId: string
  email: string
  displayName: string
  roles: PlayerRole[]
  status: AccountStatus['status']
  createdAt: string
}

export interface UpdateDisplayNameRequest {
  displayName: string
}

export interface PublicPlayer {
  playerId: string
  displayName: string
}

export type GameMode = 'RANKED' | 'ARCADE'
export type TicketState = 'WAITING' | 'MATCHED' | 'CANCELLED' | 'EXPIRED'
export type Region = 'sa-east' | 'na-east' | 'eu-west'

export interface CreateTicketRequest {
  members: string[]
  mode: GameMode
  region: Region
  latencyMs: number
}

export interface ServerInfo {
  host: string
  port: number
  token: string
}

export interface TicketResponse {
  ticketId: string
  state: TicketState
  mode: GameMode
  region: Region
  createdAt: string
  partidaId: string | null
  server: ServerInfo | null
}

export interface ActiveMatchResponse {
  partidaId: string
  mode: GameMode
  map: string
  region: Region
  server: ServerInfo
  teamA: MatchPlayer[]
  teamB: MatchPlayer[]
}

export interface MatchPlayer {
  playerId: string
  kills: number
  deaths: number
  assists: number
  score: number
  ratingDelta?: number | null
}

export interface PlayerProgress {
  playerId: string
  rating: number
  level: number
  xp: number
  stats: PlayerStats
}

export interface PublicPlayerProgress {
  playerId: string
  rating: number
  level: number
  stats: PlayerStats
}

export interface PlayerStats {
  matches: number
  wins: number
  losses: number
  kills: number
  deaths: number
  assists: number
  winRate: number
  kd: number
}

export interface MatchSummary {
  partidaId: string
  mode: GameMode
  map: string
  playedAt: string
  durationSec: number
  result: 'WIN' | 'LOSS'
  team: 'A' | 'B'
  kills: number
  deaths: number
  assists: number
  score: number
  ratingBefore: number | null
  ratingAfter: number | null
  ratingDelta: number | null
}

export interface MatchDetail {
  partidaId: string
  mode: GameMode
  map: string
  region: Region
  startedAt: string
  endedAt: string
  winner: 'A' | 'B'
  teamA: MatchPlayer[]
  teamB: MatchPlayer[]
}

export type ItemType = 'SKIN' | 'EMOTE' | 'BATTLE_PASS'
export type ItemRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY'
export type PurchaseSource = 'PURCHASE' | 'UNLOCK' | 'DEFAULT'

export interface CatalogItem {
  itemId: string
  name: string
  type: ItemType
  rarity: ItemRarity
  priceCents: number
  currency: string
  unlockLevel: number | null
  previewUrl: string | null
  owned: boolean
}

export interface InventoryItem {
  itemId: string
  name: string
  type: ItemType
  rarity: ItemRarity
  acquiredAt: string
  source: PurchaseSource
  equipped: boolean
}

export interface PurchaseRequest {
  itemId: string
  paymentMethodToken: string
}

export interface PurchaseResponse {
  purchaseId: string
  status: 'COMPLETED' | 'PENDING' | 'FAILED'
  itemId: string
}

export interface EquipRequest {
  itemId: string
}

export type ReportCategory = 'CHEAT' | 'ABUSIVE_CHAT' | 'GRIEFING' | 'OTHER'
export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED'
export type SanctionType = 'WARNING' | 'SUSPENSION' | 'BAN'

export interface CreateReportRequest {
  reportedPlayerId: string
  partidaId: string
  category: ReportCategory
  reason: string
}

export interface CreateReportResponse {
  reportId: string
  status: ReportStatus
}

export interface AntiCheatAlert {
  alertId: string
  type: string
  confidence: number
  detectedAt: string
}

export interface ReportEvidence {
  antiCheatAlerts: AntiCheatAlert[]
  otherReportsCount: number
  replayUrl: string | null
}

export interface ReportDetail {
  reportId: string
  reportedPlayerId: string
  reporterPlayerId: string
  partidaId: string
  category: ReportCategory
  reason: string
  status: ReportStatus
  createdAt: string
  evidence: ReportEvidence
  history: PreviousSanction[]
  suggestedSanction: SuggestedSanction | null
}

export interface PreviousSanction {
  sanctionId: string
  type: SanctionType
  reason: string
  appliedAt: string
}

export interface SuggestedSanction {
  type: SanctionType
  durationHours: number | null
}

export interface ApplySanctionRequest {
  type: SanctionType
  durationHours: number | null
  reason: string
}

export interface ApplySanctionResponse {
  sanctionId: string
}

export interface DismissReportRequest {
  reason: string
}

export interface PaginatedResponse<T> {
  items: T[]
  page: number
  size: number
  total: number
}