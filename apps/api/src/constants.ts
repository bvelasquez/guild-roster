export const COLLECTION_PREFIX = "guildmanager";

export const COLLECTIONS = {
  users: `${COLLECTION_PREFIX}-users`,
  guilds: `${COLLECTION_PREFIX}-guilds`,
  guildMembers: `${COLLECTION_PREFIX}-guild-members`,
  guildApplications: `${COLLECTION_PREFIX}-guild-applications`,
  playerBuilds: `${COLLECTION_PREFIX}-player-builds`,
  warScheduleDefinitions: `${COLLECTION_PREFIX}-war-schedule-definitions`,
  warEvents: `${COLLECTION_PREFIX}-war-events`,
  warAttendance: `${COLLECTION_PREFIX}-war-attendance`
} as const;

export const ROLE_WEIGHT = {
  member: 1,
  officer: 2,
  master: 3
} as const;
