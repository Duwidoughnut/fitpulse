export default function UserGreeting({ name }) {
  return <p className="dashboard-greeting">Hello, {name?.trim() || 'there'}!</p>
}
