export default [
  {
    id: 1,
    phase: '幼儿园',
    stages: ['小班', '中班', '大班'],
    terms: ['上学期', '下学期']
  },
  {
    id: 2,
    parentId: 1,
    phase: '小学',
    stages: ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 3,
    parentId: 2,
    phase: '初中',
    stages: ['七年级', '八年级', '九年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 4,
    parentId: 3,
    phase: '中专',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 5,
    parentId: 3,
    phase: '高中',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 6,
    parentId: 5,
    phase: '职业学院',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 7,
    parentId: 5,
    phase: '大学本科',
    stages: ['一年级', '二年级', '三年级', '四年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 8,
    parentId: 7,
    phase: '专业硕士研究生',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 9,
    parentId: 7,
    phase: '学术硕士研究生',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  },
  {
    id: 10,
    parentId: 7,
    phase: '博士研究生',
    stages: ['一年级', '二年级', '三年级'],
    terms: ['上学期', '下学期']
  }
]
