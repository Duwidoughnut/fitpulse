// Original FitPulse quotes rotate at Manila midnight, including in leap years.
const quotes = [
  'Put your next session on the calendar before you leave this one.',
  'Choose a pace you can come back to tomorrow.',
  'A steady rep teaches you more than a hurried one.',
  'Leave yourself room to learn the movement.',
  'Some days, showing up is the whole workout.',
  'Let the warm-up tell you what kind of day it is.',
  'A little more control is progress you can feel.',
  'Start with the weight you can move well.',
  'Your training partner might need the welcome you needed on day one.',
  'The best routine has room for the rest of your life.',
  'Notice the set that felt easier than it did last month.',
  'Make the first five minutes easy to start.',
  'Give each new movement a few patient tries.',
  'A quiet session still belongs in your training log.',
  'Set up your next rep with the same care as your first.',
  'Make room on the bench for someone learning.',
  'Count the walks and the stretches, too.',
  'Pick one thing to practice today. Let it be enough.',
  'A training log remembers the little wins for you.',
  'Breathe between sets. There is time for the next one.',
  'Build a habit you can keep on an ordinary Tuesday.',
  'Pay attention to the last rep you can do with care.',
  'Leave the gym with one thing you want to try again.',
  'A familiar movement can still teach you something new.',
  'Rest belongs on the calendar alongside your sessions.',
  'Keep a promise small enough to keep again.',
  'Welcome the person who walks in after you.',
  'Use your own starting line to measure progress.',
  'Take a moment to notice what feels stronger.',
  'Begin where your feet are today.'
]
export function dailyQuote(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric'
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, Number(value)])
  )
  const day =
    1 + (Date.UTC(parts.year, parts.month - 1, parts.day) - Date.UTC(parts.year, 0, 1)) / 86400000
  const index = day % quotes.length
  return { text: quotes[index], author: 'FitPulse', number: index + 1 }
}
