export interface StationRain {
  next24: number | null                              // forecast rain in the next 24 hours, mm
  last7: number | null                               // rain over the last 7 complete days, mm
  daily: { date: string; rain: number }[]            // those 7 days, oldest first (empty if unavailable)
  movementEnd: string                                // date of the newest ground movement record ('' if none)
  movementIsRecent: boolean                          // recent enough to be read next to today's weather
}
