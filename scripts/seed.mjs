// Fills a local deck with a made-up example: npm run dev, then npm run seed
const DECK = 'http://localhost:5173'

async function run(name, input) {
  const response = await fetch(`${DECK}/api/commands/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {
    console.error('No local deck is running. Start one with: npm run dev')
    process.exit(1)
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`${name}: ${body.error.message}`)
  return body
}
const day = (after) => new Date(Date.now() + after * 86_400_000).toISOString().slice(0, 10)

const NAME = 'Example'
const { dashboards } = await run('deck_overview', {})
if (dashboards.some(({ name }) => name === NAME)) {
  console.error(`This deck already has a dashboard called ${NAME}. Delete it first to start again.`)
  process.exit(1)
}

const { note } = await run('notes_add', {
  title: 'Weekend in Bath',
  icon: '🚆',
  text: '## To book\n\n- [x] Train\n- [ ] Dinner on Saturday\n\n**Leave by 9** to be there for lunch.',
})
await run('tasks_add', {
  tasks: [
    { title: 'Renew the library card', due: day(0), priority: 'high' },
    { title: 'Water the plants', due: day(0), repeat: { unit: 'week', every: 1 } },
    { title: 'Send the invoice', due: day(2) },
  ],
})
await run('habits_add', { name: 'Read for 20 minutes' })
await run('events_edit', {
  changes: [
    {
      action: 'add',
      title: 'Dentist',
      date: day(1),
      time: '09:30',
      endTime: '10:00',
      place: 'High Street',
    },
    { action: 'add', title: 'Weekend in Bath', date: day(4), endDate: day(6), colour: 'pink' },
    {
      action: 'add',
      title: 'Choir',
      date: day(2),
      time: '19:00',
      colour: 'violet',
      repeat: { unit: 'week', every: 1 },
    },
  ],
})
await run('tracker_save', {
  items: [
    {
      title: 'Parcel from the bookshop',
      group: 'Home',
      status: 'watching',
      headline: 'Out for delivery',
      date: day(1),
    },
    {
      title: 'Car insurance',
      group: 'Money',
      status: 'needs_you',
      headline: 'Two quotes to compare',
      date: day(3),
    },
  ],
})
// Last, so that a failure before this does not stop you trying again.
const { dashboard } = await run('dashboard_edit', { action: 'add', name: NAME })
await run('widgets_add', {
  dashboard: dashboard.id,
  widgets: [
    { type: 'tracker_attention', settings: {} },
    { type: 'calendar_next', title: 'Next up', settings: {} },
    { type: 'tasks_due', title: 'Due', settings: {} },
    { type: 'calendar_month', settings: {} },
    { type: 'habits_today', title: 'Habits', settings: {} },
    { type: 'note_pinned', settings: { note: note.id } },
  ],
})
console.log(`Added the ${NAME} dashboard. Open ${DECK}/#${dashboard.id}`)
