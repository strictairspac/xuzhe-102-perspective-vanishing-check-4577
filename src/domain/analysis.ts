import type { Item, Parameters, PlotPath, Result } from '../core/types'
import { numberLabel as format } from '../core/workspace'

export function evaluate(items: Item[], parameters: Parameters): Result {
  const limit = Number(parameters.limit)
  const lines = items.flatMap(item => {
    const [x, y, x2, y2, weight] = ['x1', 'y1', 'x2', 'y2', 'weight'].map(key => Number(item.values[key]))
    const dx = x2 - x
    const dy = y2 - y
    const length = Math.hypot(dx, dy)
    if (length < Number(parameters.minimum) || length === 0) return []
    const a = -dy / length
    const b = dx / length
    return [{ item, a, b, c: a*x + b*y, weight, start: [x, y], end: [x2, y2] }]
  })
  const fittedIds = new Set(lines.map(line => line.item.id))
  const skipped = items.filter(item => !fittedIds.has(item.id))
  const [aa, ab, bb, ac, bc] = lines.reduce(([aa, ab, bb, ac, bc], { a, b, c, weight }) => [
    aa + weight*a*a, ab + weight*a*b, bb + weight*b*b, ac + weight*a*c, bc + weight*b*c,
  ], [0, 0, 0, 0, 0])
  const determinant = aa*bb - ab**2
  const excluded = skipped.map(item => ({
    id: item.id, title: item.name, tone: 'warn' as const, value: '未纳入', detail: '描线过短。',
  }))
  const counts = { label: '有效延线', value: String(lines.length), detail: `排除 ${skipped.length} 条短线` }
  if (lines.length < 2 || determinant <= (aa + bb)**2 * 1e-6) {
    return {
      headline: '当前线组无法可靠拟合', summary: '至少需要两条非平行且长度达到门槛的延线。请核对原稿。',
      metrics: [counts, { label: '拟合点', value: '—', detail: '需补充同方向结构边' }],
      findings: excluded, plot: { title: '正交偏差', unit: 'px', variant: 'bars', marks: [] },
    }
  }

  const x = (ac*bb - bc*ab) / determinant
  const y = (bc*aa - ac*ab) / determinant
  const rows = lines.map(line => {
    const signed = line.a*x + line.b*y - line.c
    return { ...line, distance: Math.abs(signed), foot: [x - signed*line.a, y - signed*line.b] }
  })
  const points = [[x, y], ...rows.flatMap(line => [line.start, line.end, line.foot])]
  const minX = Math.min(...points.map(point => point[0]))
  const minY = Math.min(...points.map(point => point[1]))
  const spanX = Math.max(...points.map(point => point[0])) - minX
  const spanY = Math.max(...points.map(point => point[1])) - minY
  const scale = Math.min(352 / Math.max(spanX, 1), 184 / Math.max(spanY, 1))
  const project = ([px, py]: number[]): [number, number] => [24 + (px - minX)*scale, 24 + (py - minY)*scale]
  const marker = project([x, y])
  const paths: PlotPath[] = rows.flatMap(line => {
    const along = ([px, py]: number[]) => line.b*px - line.a*py
    const extent = [line.start, line.end, line.foot].sort((p, q) => along(p) - along(q))
    return [
      { points: [project(extent[0]), project(extent[2])], tone: line.distance > limit ? 'warn' : 'good' },
      { points: [project(line.foot), marker], tone: 'neutral' },
    ]
  })
  paths.push({ points: [[marker[0] - 4, marker[1]], [marker[0] + 4, marker[1]]], tone: 'warn' },
    { points: [[marker[0], marker[1] - 4], [marker[0], marker[1] + 4]], tone: 'warn' })
  const over = rows.filter(line => line.distance > limit).length
  return {
    headline: over ? '发现超差延线' : '消失点符合当前容差',
    summary: `拟合点为（${format(x)}，${format(y)}）px。超差线条请核对原稿和空间方向。`,
    metrics: [counts,
      { label: '最大正交偏差', value: `${format(Math.max(...rows.map(line => line.distance)))} px`, detail: '拟合点到各延线的垂距' },
      { label: '超差延线', value: `${over} / ${lines.length}`, detail: `偏差超过 ${format(limit)} px` },
    ],
    findings: [...rows.map(({ item, distance, weight }) => ({
      id: item.id, title: item.name, value: `${format(distance)} px`, detail: `拟合权重 ${format(weight)}。`,
      tone: distance > limit ? 'warn' as const : 'good' as const,
    })), ...excluded],
    plot: { title: '消失点与延线偏差', unit: 'px', variant: 'bars',
      marks: rows.map(line => ({ label: line.item.name, value: line.distance, limit })),
      layout: { width: 400, height: 232, paths } },
  }
}
