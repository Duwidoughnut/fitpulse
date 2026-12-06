// Public-domain translations by Elizabeth Carter and George Long, checked against MIT's Classics Archive.
const collections = [
  {
    author: 'Epictetus',
    work: 'The Enchiridion',
    source: 'https://classics.mit.edu/Epictetus/epicench.html',
    passages: [
      'Begin therefore from little things.',
      'Exercise, therefore, what is in your control.',
      'In every affair consider what precedes and follows, and then undertake it.',
      'Some things are in our control and others not.',
      'With every accident, ask yourself what abilities you have for making a proper use of it.',
      'Don’t demand that things happen as you wish, but wish that they happen as they do happen, and you will go on well.'
    ]
  },
  {
    author: 'Marcus Aurelius',
    work: 'Meditations, Book IV',
    source: 'https://classics.mit.edu/Antoninus/meditations.4.four.html',
    passages: [
      'Let no act be done without a purpose, nor otherwise than according to the perfect principles of art.',
      'The universe is transformation: life is opinion.',
      'Make thyself all simplicity.',
      'Do not disturb thyself.',
      'Be sober in thy relaxation.',
      'Love the art, poor as it may be, which thou hast learned, and be content with it.',
      'Nothing for me is too early nor too late, which is in due time for thee.'
    ]
  },
  {
    author: 'Marcus Aurelius',
    work: 'Meditations, Book V',
    source: 'https://classics.mit.edu/Antoninus/meditations.5.five.html',
    passages: [
      'I am rising to the work of a human being.',
      'Such as are thy habitual thoughts, such also will be the character of thy mind.',
      'Nothing happens to any man which he is not formed by nature to bear.'
    ]
  },
  {
    author: 'Marcus Aurelius',
    work: 'Meditations, Book VI',
    source: 'https://classics.mit.edu/Antoninus/meditations.6.six.html',
    passages: [
      'Look within. Let neither the peculiar quality of anything nor its value escape thee.',
      'The best way of avenging thyself is not to become like the wrong doer.',
      'If a thing is difficult to be accomplished by thyself, do not think that it is impossible for man.',
      'Accustom thyself to attend carefully to what is said by another, and as much as it is possible, be in the speaker’s mind.',
      'That which is not good for the swarm, neither is it good for the bee.',
      'But towards human beings, as they have reason, behave in a social spirit.'
    ]
  },
  {
    author: 'Marcus Aurelius',
    work: 'Meditations, Book VII',
    source: 'https://classics.mit.edu/Antoninus/meditations.7.seven.html',
    passages: [
      'Confine thyself to the present.',
      'Direct thy attention to what is said.',
      'Look within. Within is the fountain of good, and it will ever bubble up, if thou wilt ever dig.',
      'Think not so much of what thou hast not as of what thou hast.',
      'To recover thy life is in thy power.'
    ]
  },
  {
    author: 'Marcus Aurelius',
    work: 'Meditations, Book VIII',
    source: 'https://classics.mit.edu/Antoninus/meditations.8.eight.html',
    passages: [
      'Attend to the matter which is before thee, whether it is an opinion or an act or a word.',
      'Do not disturb thyself by thinking of the whole of thy life.',
      'Different things delight different people.'
    ]
  }
]

export const quotes = collections.flatMap(({ passages, ...attribution }) =>
  passages.map((text) => ({ text, ...attribution }))
)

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
  const date = [
    parts.year,
    String(parts.month).padStart(2, '0'),
    String(parts.day).padStart(2, '0')
  ].join('-')
  return { ...quotes[index], date, number: index + 1, total: quotes.length }
}
