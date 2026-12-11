import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {
    "key": "x1",
    "label": "起点横坐标",
    "type": "number",
    "unit": "px",
    "min": -3000,
    "max": 3000,
    "step": 1
  },
  {
    "key": "y1",
    "label": "起点纵坐标",
    "type": "number",
    "unit": "px",
    "min": -3000,
    "max": 3000,
    "step": 1
  },
  {
    "key": "x2",
    "label": "终点横坐标",
    "type": "number",
    "unit": "px",
    "min": -3000,
    "max": 3000,
    "step": 1
  },
  {
    "key": "y2",
    "label": "终点纵坐标",
    "type": "number",
    "unit": "px",
    "min": -3000,
    "max": 3000,
    "step": 1
  },
  {
    "key": "weight",
    "label": "置信权重",
    "type": "number",
    "unit": "",
    "min": 0.1,
    "max": 10,
    "step": 0.1
  }
]

export const seedRecords: Item[] = [
  {
    "id": "102-1",
    "name": "左檐上缘",
    "group": "临街立面",
    "note": "沿窗台向右收束。",
    "values": {
      "x1": 40,
      "y1": 66,
      "x2": 180,
      "y2": 101,
      "weight": 1
    }
  },
  {
    "id": "102-2",
    "name": "左檐下缘",
    "group": "临街立面",
    "note": "端点取墙角附近。",
    "values": {
      "x1": 30,
      "y1": 94,
      "x2": 190,
      "y2": 122,
      "weight": 1
    }
  },
  {
    "id": "102-3",
    "name": "首层窗线",
    "group": "临街立面",
    "note": "从窗框左端向右。",
    "values": {
      "x1": 55,
      "y1": 285,
      "x2": 220,
      "y2": 216,
      "weight": 1
    }
  },
  {
    "id": "102-4",
    "name": "右檐上缘",
    "group": "临街立面",
    "note": "右侧交叉校核。",
    "values": {
      "x1": 660,
      "y1": 92,
      "x2": 520,
      "y2": 119,
      "weight": 1
    }
  },
  {
    "id": "102-5",
    "name": "石栏压顶",
    "group": "临街立面",
    "note": "石材缺角导致描线偏低。",
    "values": {
      "x1": 72,
      "y1": 329,
      "x2": 220,
      "y2": 259,
      "weight": 0.5
    }
  },
  {
    "id": "102-6",
    "name": "右下台阶",
    "group": "临街立面",
    "note": "取一级台阶边缘。",
    "values": {
      "x1": 670,
      "y1": 330,
      "x2": 500,
      "y2": 247,
      "weight": 1
    }
  }
]
