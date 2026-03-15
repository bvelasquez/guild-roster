export type GuildRole = "master" | "officer" | "member";
export type MembershipStatus = "pending" | "approved" | "rejected";
export type ApplicationStatus = "pending" | "approved" | "rejected" | "withdrawn";
export type EventStatus = "scheduled" | "cancelled";
export type AttendanceStatus = "attending" | "tentative" | "not_attending";
export type EventType = "node_war" | "siege_war" | "custom";
export type ScheduleType = "recurring" | "one_off";
export type AuthProvider = "discord" | "password";
export type DiscordLinkSource = "oauth" | "manual";

export interface CharacterProfile {
  name: string;
  classTag: string;
  gearScore: number;
  garmothUrl?: string;
}

export interface GuildManagerUser {
  id: string;
  email: string;
  displayName: string;
  familyName?: string;
  characters?: CharacterProfile[];
  photoURL?: string;
  authProvider: AuthProvider;
  discordUserId?: string;
  discordLinkedAtUtc?: string;
  discordLinkSource?: DiscordLinkSource;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface Guild {
  id: string;
  name: string;
  description?: string;
  discordUrl?: string;
  logoUrl?: string;
  ownerUserId: string;
  inviteCode: string;
  timezone: string;
  prepOffsetMinutes: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface GuildMember {
  id: string;
  guildId: string;
  userId: string;
  role: GuildRole;
  status: MembershipStatus;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface GuildApplication {
  id: string;
  guildId: string;
  userId: string;
  status: ApplicationStatus;
  source: "search" | "invite";
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface PlayerBuild {
  id: string;
  guildId: string;
  userId: string;
  classTag: string;
  roleTag?: string;
  gearScore: number;
  garmothUrl?: string;
  updatedAtUtc: string;
}

export interface WarScheduleDefinition {
  id: string;
  guildId: string;
  name: string;
  scheduleType: ScheduleType;
  eventType: EventType;
  timezone: string;
  prepTimeLocal: string;
  startTimeLocal: string;
  durationMinutes: number;
  recurringDays?: number[];
  oneOffDate?: string;
  active: boolean;
  createdByUserId: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface WarEvent {
  id: string;
  guildId: string;
  scheduleDefinitionId: string;
  eventType: EventType;
  title: string;
  timezone: string;
  prepAtUtc: string;
  startAtUtc: string;
  endAtUtc: string;
  status: EventStatus;
  cancelledAtUtc?: string;
  cancelledByUserId?: string;
  cancellationReason?: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface WarAttendance {
  id: string;
  guildId: string;
  eventId: string;
  userId: string;
  status: AttendanceStatus;
  characterName?: string;
  actualAttended?: boolean;
  updatedAtUtc: string;
}

export interface ApiResult<T> {
  data: T;
}
