// Names for saved reports. The browser uses the page title as the file name when printing to PDF,
// so each report view sets its title to one of these (short, and different for Daily and Weekly).

/** '2026-12-18T08' -> 'Daily-Report-2026-12-18-08h' */
export function dailyFileName(snapshotId: string): string {
  return `Daily-Report-${snapshotId.slice(0, 10)}-${snapshotId.slice(11, 13)}h`
}

/** Week ending '2026-12-18' -> 'Weekly-Report-2026-12-18' */
export function weeklyFileName(weekEnd: string): string {
  return `Weekly-Report-${weekEnd}`
}
