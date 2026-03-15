import { addMinutes, formatISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

export function nowUtc(): string {
  return formatISO(new Date());
}

export function buildEventTimes(input: {
  dateIso: string;
  timezone: string;
  prepTimeLocal: string;
  startTimeLocal: string;
  durationMinutes: number;
}): { prepAtUtc: string; startAtUtc: string; endAtUtc: string } {
  const prepLocal = new Date(`${input.dateIso}T${input.prepTimeLocal}:00`);
  const startLocal = new Date(`${input.dateIso}T${input.startTimeLocal}:00`);
  const prepAtUtcDate = fromZonedTime(prepLocal, input.timezone);
  const startAtUtcDate = fromZonedTime(startLocal, input.timezone);
  const endAtUtcDate = addMinutes(startAtUtcDate, input.durationMinutes);

  return {
    prepAtUtc: prepAtUtcDate.toISOString(),
    startAtUtc: startAtUtcDate.toISOString(),
    endAtUtc: endAtUtcDate.toISOString()
  };
}
