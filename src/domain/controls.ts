import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {
    "key": "limit",
    "label": "允许正交偏差",
    "type": "number",
    "unit": "px",
    "min": 0.1,
    "max": 250,
    "step": 0.1
  },
  {
    "key": "minimum",
    "label": "最短有效描线",
    "type": "number",
    "unit": "px",
    "min": 1,
    "max": 1000,
    "step": 1
  }
]

export const scenarios: Scenario[] = [
  {
    "name": "课堂讲评",
    "description": "容许手绘端点有一定偏差。",
    "values": {
      "limit": 40,
      "minimum": 10
    }
  },
  {
    "name": "印刷校稿",
    "description": "检测精修阶段的像素偏差。",
    "values": {
      "limit": 4,
      "minimum": 10
    }
  },
  {
    "name": "短线降噪",
    "description": "只保留跨越较长画幅的结构边。",
    "values": {
      "limit": 10,
      "minimum": 160
    }
  }
]
