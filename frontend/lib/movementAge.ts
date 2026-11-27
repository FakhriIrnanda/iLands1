// A ground movement record only counts as current while it is recent. One rule, used by every page.
export const MOVEMENT_MAX_AGE_DAYS = 7
export const isRecentRecord = (date: string) => Date.now() - Date.parse(date) <= MOVEMENT_MAX_AGE_DAYS * 86400000
