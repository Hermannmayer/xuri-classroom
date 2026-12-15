/** 属性面板字段描述（按题型白名单过滤，避免无关属性干扰出题） */
import type { Attribute, QuestionType } from '../schema/types';

export type AttributeControl = 'text' | 'number' | 'switch' | 'select' | 'textarea' | 'range' | 'custom';

export const ATTRIBUTE_GROUPS = ['基础', '数据', '校验', '考试', '规则'] as const;
export type AttributeGroup = (typeof ATTRIBUTE_GROUPS)[number];

export interface AttributeOption {
  label: string;
  value: string;
}

export interface AttributeField {
  key: keyof Attribute;
  label: string;
  control: AttributeControl;
  group: AttributeGroup;
  options?: AttributeOption[];
  hint?: string;
  /** 仅在列出的题型下展示；未声明则默认对所有数据题生效 */
  types?: QuestionType[];
  /** range 控件的左右占位符 */
  rangeLabels?: [string, string];
}

const DISPLAY_OPTIONS: AttributeOption[] = [
  { label: '显示', value: 'visible' },
  { label: '隐藏', value: 'hidden' },
  { label: '不显示', value: 'none' },
];

const DATA_TYPE_OPTIONS: AttributeOption[] = [
  { label: '不限', value: 'text' },
  { label: '手机号（严格校验）', value: 'mobile' },
  { label: '身份证号（严格校验）', value: 'idCard' },
  { label: '邮箱', value: 'email' },
  { label: '数字', value: 'number' },
  { label: '日期', value: 'date' },
  { label: '日期时间', value: 'dateTime' },
  { label: '时间', value: 'time' },
  { label: '中文', value: 'chinese' },
  { label: '字母', value: 'alphabet' },
  { label: '密码', value: 'password' },
];

const EXAM_MODE_OPTIONS: AttributeOption[] = [
  { label: '唯一选项', value: 'onlyOne' },
  { label: '全部选对', value: 'selectAll' },
  { label: '按答对项计分', value: 'selectCorrect' },
  { label: '按选项分值', value: 'select' },
  { label: '人工打分', value: 'manual' },
  { label: '不计分', value: 'none' },
];

const EXAM_MATCH_RULE_OPTIONS: AttributeOption[] = [
  { label: '完全一致', value: 'completeSame' },
  { label: '包含关键词', value: 'contain' },
];

const ALL_DATA_TYPES: QuestionType[] = [
  'Radio',
  'Checkbox',
  'Judge',
  'Select',
  'Cascader',
  'Nps',
  'MatrixRadio',
  'MatrixCheckbox',
  'MatrixFillBlank',
  'FillBlank',
  'MultipleBlank',
  'Textarea',
  'RichText',
  'Address',
  'Score',
  'Signature',
  'Upload',
];

const RULE_HINT = '条件满足时才显示本题；题组设置后，组内子题默认跟随一起显隐';

export const attributeSchema: AttributeField[] = [
  // 基础
  {
    key: 'display',
    label: '默认显示状态',
    control: 'select',
    group: '基础',
    options: DISPLAY_OPTIONS,
    types: ALL_DATA_TYPES,
  },
  { key: 'required', label: '必填', control: 'switch', group: '基础', types: ALL_DATA_TYPES },
  {
    key: 'placeholder',
    label: '占位提示',
    control: 'text',
    group: '基础',
    types: ['FillBlank', 'MultipleBlank', 'Textarea', 'RichText', 'Select', 'Cascader', 'Address'],
  },
  {
    key: 'addressDetail',
    label: '显示详细地址输入框',
    control: 'switch',
    group: '基础',
    types: ['Address'],
    hint: '开启后在省市区下方额外展示街道/门牌号输入框',
  },

  // 数据
  {
    key: 'dataType',
    label: '输入格式 / 校验类型',
    control: 'select',
    group: '数据',
    options: DATA_TYPE_OPTIONS,
    types: ['FillBlank'],
  },
  {
    key: 'columns',
    label: '选项排布列数',
    control: 'number',
    group: '数据',
    types: ['Radio', 'Checkbox', 'Judge'],
    hint: '如填 2 表示每行排 2 个选项',
  },
  {
    key: 'rows',
    label: '输入框行数',
    control: 'number',
    group: '数据',
    types: ['Textarea'],
  },
  {
    key: 'scope',
    label: '数值 / 分值范围',
    control: 'range',
    group: '数据',
    types: ['FillBlank', 'Score'],
    rangeLabels: ['最小值', '最大值'],
    hint: '超出范围禁止提交；评分题上限决定星数（默认 0~5）',
  },
  {
    key: 'softScope',
    label: '范围软校验',
    control: 'range',
    group: '数据',
    types: ['FillBlank'],
    rangeLabels: ['建议下限', '建议上限'],
    hint: '超出范围仅提示警告',
  },
  {
    key: 'fileAccept',
    label: '允许的文件类型',
    control: 'text',
    group: '数据',
    types: ['Upload'],
    hint: '如 png,jpg,pdf；留空按系统白名单',
  },
  {
    key: 'maxFileSize',
    label: '单文件大小上限 (MB)',
    control: 'number',
    group: '数据',
    types: ['Upload', 'Signature'],
  },
  {
    key: 'maxFileCount',
    label: '文件数量上限',
    control: 'number',
    group: '数据',
    types: ['Upload'],
  },

  // 校验
  {
    key: 'textLimit',
    label: '文字长度限制',
    control: 'range',
    group: '校验',
    types: ['FillBlank', 'Textarea', 'MultipleBlank'],
    rangeLabels: ['最少字数', '最多字数'],
  },
  {
    key: 'answerLimit',
    label: '最多/最少选几项',
    control: 'range',
    group: '校验',
    types: ['Checkbox'],
    rangeLabels: ['最少选', '最多选'],
  },
  {
    key: 'numericScale',
    label: '小数位数',
    control: 'number',
    group: '校验',
    types: ['FillBlank'],
  },

  // 考试
  { key: 'examScore', label: '分值', control: 'number', group: '考试', types: ALL_DATA_TYPES },
  {
    key: 'examAnswerMode',
    label: '判分模式',
    control: 'select',
    group: '考试',
    options: EXAM_MODE_OPTIONS,
    types: ['Radio', 'Checkbox', 'Judge', 'Select', 'FillBlank', 'MultipleBlank', 'Textarea', 'RichText'],
  },
  {
    key: 'examMatchRule',
    label: '填空匹配规则',
    control: 'select',
    group: '考试',
    options: EXAM_MATCH_RULE_OPTIONS,
    types: ['FillBlank', 'MultipleBlank'],
    hint: '默认完全一致；多组等价答案可换行分隔',
  },
  { key: 'examAnalysis', label: '答案解析', control: 'textarea', group: '考试', types: ALL_DATA_TYPES },

  // 规则
  {
    key: 'visibleRule',
    label: '显隐规则',
    control: 'textarea',
    group: '规则',
    hint: RULE_HINT,
    types: [...ALL_DATA_TYPES, 'QuestionSet', 'Remark', 'SplitLine', 'File'],
  },
  {
    key: 'requiredRule',
    label: '必填规则',
    control: 'textarea',
    group: '规则',
    types: ALL_DATA_TYPES,
  },
  {
    key: 'jumpRule',
    label: '跳转规则',
    control: 'custom',
    group: '规则',
    hint: '条件成立时跳到后面的某道题，或提前结束答题',
    types: ALL_DATA_TYPES,
  },
  {
    key: 'calculate',
    label: '计算规则',
    control: 'custom',
    group: '规则',
    hint: '把来源题的数值按运算结果自动填到本题',
    types: ['FillBlank', 'Score', 'Nps'],
  },
];
