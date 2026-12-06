import { useId, useState } from 'react'
import { Icon } from './DashboardShell'
import './HelpCenter.css'

const articles = [
  {
    topic: 'Account & security',
    question: 'How do I update my profile?',
    answer: 'Open Settings and edit your full name in the Profile section. Save your changes when you are finished. A new profile photo is saved when its upload completes.'
  },
  {
    topic: 'Account & security',
    question: 'How do I change my password?',
    answer: 'Open Settings and enter your current password, a new password, and its confirmation. Follow the password requirements shown in the form, then choose Update password.'
  },
  {
    topic: 'Account & security',
    question: 'How do I change my email address?',
    answer: 'Use Change email in Settings. Enter your new email and current password, then follow the confirmation emails. Editing your full name does not change your sign-in email.'
  },
  {
    topic: 'Members & memberships',
    question: 'How do I create a member account?',
    answer: 'Open Members and choose Create Account. Complete the member details, select a membership plan, and follow the verification steps before submitting.',
    admin: true,
    ownerOnly: true
  },
  {
    topic: 'Members & memberships',
    question: 'Where can I review an expired membership?',
    answer: 'Open Members to review the member’s plan and expiry date. Reports also includes Expired and Renewal views for checking membership records.',
    admin: true
  },
  {
    topic: 'Attendance & QR',
    question: 'How do I record an entrance check-in?',
    answer: 'Open Attendance and scan the member’s FitPulse QR with the entrance scanner. You can also choose Scan QR with webcam on a supported device. Wait for confirmation that the check-in was recorded.',
    admin: true
  },
  {
    topic: 'Payments & reports',
    question: 'Does recording a payment charge the member?',
    answer: 'Recording a payment logs money already received. It does not charge a card or automatically extend a membership. Use the appropriate renewal action when renewing a plan.',
    admin: true
  },
  {
    topic: 'Payments & reports',
    question: 'How do I export records?',
    answer: 'Use Export CSV in Payments to download payment history. In Reports, choose the report type first, then select Export CSV.',
    admin: true
  },
  {
    topic: 'Equipment & reminders',
    question: 'How do I log an inspection or repair?',
    answer: 'Open Equipment and use Mark inspected or Log repair beside the equipment record. Repair history appears in the Maintenance & Repair Log below.',
    admin: true
  },
  {
    topic: 'Equipment & reminders',
    question: 'Where can I find membership and equipment reminders?',
    answer: 'Open Notifications under Preferences. It groups membership reminders and equipment inspection reminders. Gym Preferences in Settings controls the expiry reminder window.',
    admin: true
  },
  {
    topic: 'Using FitPulse',
    question: 'Why do I see only 10 records at a time?',
    answer: 'Record lists show up to 10 items per page. Use Next and Previous below the records to move between pages. Changing the search or sort order returns you to the first page.'
  },
  {
    topic: 'Using FitPulse',
    question: 'Where is my membership QR code?',
    answer: 'Open My QR on desktop, or use My QR in the mobile navigation. Your account’s membership details and attendance history are available from your member pages.',
    member: true
  }
]

export default function HelpCenter({ role = 'user', onNavigate }) {
  const searchId = useId()
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('All topics')
  const admin = ['admin', 'staff'].includes(role)
  const available = articles.filter(article =>
    (!article.admin || admin) && (!article.member || !admin) && (!article.ownerOnly || role === 'admin')
  )
  const topics = ['All topics', ...new Set(available.map(article => article.topic))]
  const search = query.trim().toLowerCase()
  const results = available.filter(article =>
    (topic === 'All topics' || article.topic === topic) &&
    `${article.question} ${article.answer}`.toLowerCase().includes(search)
  )

  return (
    <section className="help-center" aria-label="Help Center">
      <nav className="help-topics" aria-label="Help topics">
        <p>Browse topics</p>
        {topics.map(item => (
          <button key={item} type="button" aria-pressed={topic === item} onClick={() => setTopic(item)}>
            {item}
          </button>
        ))}
        <div className="help-shortcuts">
          <p>Quick links</p>
          <button type="button" onClick={() => onNavigate?.('Settings')}>
            <Icon name="sliders" size={17} /> Open Settings
          </button>
          <button type="button" onClick={() => onNavigate?.(admin ? 'Members' : 'Membership')}>
            <Icon name="card" size={17} /> {admin ? 'View Members' : 'My membership'}
          </button>
        </div>
      </nav>
      <article className="card clay help-articles">
        <div className="help-search-heading">
          <h2>How can we help?</h2>
          <p>Find a guide to the tools you use in FitPulse.</p>
          <label className="help-search" htmlFor={searchId}>
            <Icon name="search" size={18} />
            <span className="sr-only">Search help articles</span>
            <input id={searchId} type="search" value={query} placeholder="Search help articles"
              onChange={event => setQuery(event.target.value)} />
          </label>
          <p className="help-result-count" role="status">
            {results.length} {results.length === 1 ? 'article' : 'articles'}{topic !== 'All topics' && ` in ${topic}`}
          </p>
        </div>
        <div className="help-questions">
          {results.map(article => (
            <details key={article.question}>
              <summary>{article.question}<Icon name="plus" size={17} /></summary>
              <p>{article.answer}</p>
            </details>
          ))}
          {!results.length && (
            <div className="help-empty">
              <h3>No matching articles</h3>
              <p>Try a shorter search or choose another topic.</p>
              <button className="btn ghost" type="button" onClick={() => { setQuery(''); setTopic('All topics') }}>
                Clear filters
              </button>
            </div>
          )}
        </div>
      </article>
    </section>
  )
}
