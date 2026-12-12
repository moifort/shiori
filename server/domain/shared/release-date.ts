/** The calendar day a moment falls on in UTC (`YYYY-MM-DD`). */
export const todayOf = (now: Date): string => now.toISOString().slice(0, 10)

/** The calendar day `days` before `today` (`YYYY-MM-DD`). */
export const dayMinus = (today: string, days: number): string => {
  const [year, month, day] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day) - days * 86_400_000).toISOString().slice(0, 10)
}

/** The last day a date can mean: a book announced for "2027" may come out on
 *  December 31st, and is not out before then. */
export const lastDayOf = (date: string): string =>
  date.length === 10 ? date : date.length === 7 ? `${date}-31` : `${date}-12-31`

/** Whether a date is still to come: a day after today, or a month or a year
 *  not over yet. An absent date was found out already. */
export const isUpcoming = (date: string | undefined, today: string): boolean =>
  date !== undefined && (date.length === 10 ? date > today : lastDayOf(date) >= today)
