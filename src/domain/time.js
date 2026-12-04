const WEEKDAY_INDEX = Object.freeze({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 });

export function taipeiDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    weekday: WEEKDAY_INDEX[values.weekday],
    minuteOfDay: Number(values.hour) * 60 + Number(values.minute),
  };
}

function toMinute(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function isOpenForSchedule(schedule, weekday, minuteOfDay) {
  if (!schedule || !Array.isArray(schedule.days)) return null;
  const open = toMinute(schedule.open);
  const close = toMinute(schedule.close);
  if (open === null || close === null) return null;
  const opensToday = schedule.days.includes(weekday);
  if (open === close) return opensToday;
  if (close > open) return opensToday && minuteOfDay >= open && minuteOfDay < close;
  if (opensToday && minuteOfDay >= open) return true;
  const previousDay = (weekday + 6) % 7;
  return schedule.days.includes(previousDay) && minuteOfDay < close;
}

export function isRestaurantOpen(restaurant, date = new Date()) {
  const schedule = restaurant?.openingHours;
  if (!schedule) return null;
  const { weekday, minuteOfDay } = taipeiDateParts(date);
  return isOpenForSchedule(schedule, weekday, minuteOfDay);
}

export function formatTaipeiDate(date = new Date()) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

export function formatTaipeiTime(date = new Date()) {
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function toLocalDateTimeValue(date = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date).replace(" ", "T");
  return parts.slice(0, 16);
}

export function taipeiDateTimeFromInput(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const [datePart, timePart] = value.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  const roundTrip = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (roundTrip.getUTCFullYear() !== year || roundTrip.getUTCMonth() !== month - 1 || roundTrip.getUTCDate() !== day || hour > 23 || minute > 59) return null;
  // Asia/Taipei is UTC+8 and has no daylight-saving transition.
  const date = new Date(Date.UTC(year, month - 1, day, hour - 8, minute));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
