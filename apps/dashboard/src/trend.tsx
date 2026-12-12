import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Report } from './api'

export default function Trend({ data }: { data: Report['trend'] }) {
  return (
  <ResponsiveContainer width="100%" height={190}>
    <BarChart data={data} margin={{ top: 12, right: 12 }}>
      <CartesianGrid vertical={false} stroke="#e7eaf2" strokeDasharray="4 4" />
      <XAxis dataKey="date" tickFormatter={v => v.slice(5)} tickLine={false} axisLine={false} fontSize={12} />
      <YAxis allowDecimals={false} width={34} tickLine={false} axisLine={false} fontSize={12} />
      <Tooltip cursor={{ fill: '#f3f3ff' }} />
      <Bar dataKey="count" name="Events" radius={[6,6,0,0]} maxBarSize={46} fill="#6356df" isAnimationActive={false} />
    </BarChart>
  </ResponsiveContainer>
  )
}
