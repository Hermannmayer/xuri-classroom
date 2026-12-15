import { DATA_TYPES, type Attribute, type ExamMatchRule, type ExamScoreMode, type QuestionType, type SurveySchema } from '../schema/types';

export interface QuestionMeta {
  /** 面板项唯一键（用于预设快捷题型如 mobile/idCard 与底层 FillBlank 区分） */
  key?: string;
  type: QuestionType;
  label: string;
  group: 'choice' | 'input' | 'common' | 'structure';
  title: string;
  /** 左侧题型栏悬停提示与属性面板用途说明 */
  hint?: string;
  /** 创建时合并到 attribute 的默认配置（如手机号/身份证/日期预设） */
  presetAttribute?: Partial<Attribute>;
}

export const QUESTION_META: QuestionMeta[] = [
  { type: 'Radio', label: '单选', group: 'choice', title: '单选题', hint: '从多个选项中选择唯一一项，支持自动判分' },
  { type: 'Checkbox', label: '多选', group: 'choice', title: '多选题', hint: '可勾选多个选项，支持全对/按项计分' },
  { type: 'Judge', label: '判断', group: 'choice', title: '判断题', hint: '正确 / 错误二选一，适合客观考核' },
  { type: 'Select', label: '下拉', group: 'choice', title: '下拉选择题', hint: '选项较多时折叠为下拉框，节省卷面空间' },
  { type: 'Cascader', label: '级联', group: 'choice', title: '级联选择题', hint: '多级联动选择（如部门/岗位/班组层级）' },
  { type: 'Nps', label: 'NPS', group: 'choice', title: 'NPS 净推荐值', hint: '0–10 分满意度/推荐度打分尺' },
  { type: 'MatrixRadio', label: '矩阵单选', group: 'choice', title: '矩阵单选题', hint: '多行题目共用同一组单选选项' },
  { type: 'MatrixCheckbox', label: '矩阵多选', group: 'choice', title: '矩阵多选题', hint: '多行题目共用同一组多选选项' },

  { type: 'FillBlank', label: '填空', group: 'input', title: '填空题', hint: '单行文本输入，可在右侧切换数字/邮箱等校验' },
  { type: 'MultipleBlank', label: '多空填空', group: 'input', title: '多空填空题', hint: '一道题内包含多个填空位，支持逐空判分' },
  { type: 'Textarea', label: '多行文本', group: 'input', title: '多行文本题', hint: '适合简答题、意见反馈等长文本作答' },
  { type: 'MatrixFillBlank', label: '矩阵填空', group: 'input', title: '矩阵填空题', hint: '表格形式的批量填空题' },
  { type: 'RichText', label: '富文本', group: 'input', title: '富文本题', hint: '支持作答者插入图片、公式与排版文字' },
  { type: 'Score', label: '评分', group: 'input', title: '评分题', hint: '星级打分，默认 0–5 星' },
  { type: 'Signature', label: '签名', group: 'input', title: '签名题', hint: '手写电子签名，适合确认单与签收表' },
  { type: 'Upload', label: '上传', group: 'input', title: '上传题', hint: '要求作答者上传图片或附件文件' },

  {
    key: 'preset_mobile',
    type: 'FillBlank',
    label: '手机号',
    group: 'common',
    title: '手机号码',
    hint: '自动校验 11 位中国大陆手机号，交卷时拦截格式错误',
    presetAttribute: { dataType: 'mobile', placeholder: '请输入 11 位手机号' },
  },
  {
    key: 'preset_idCard',
    type: 'FillBlank',
    label: '身份证号',
    group: 'common',
    title: '身份证号',
    hint: '严格校验 18 位身份证号（含出生日期与第 18 位校验码）',
    presetAttribute: { dataType: 'idCard', placeholder: '请输入 18 位身份证号' },
  },
  {
    key: 'preset_address',
    type: 'Address',
    label: '地址',
    group: 'common',
    title: '所在地区',
    hint: '省 / 市 / 区三级联动选择，支持搜索与详细地址输入',
    presetAttribute: { addressDetail: true, placeholder: '请输入详细地址（街道、门牌号等）' },
  },
  {
    key: 'preset_date',
    type: 'FillBlank',
    label: '日期',
    group: 'common',
    title: '日期',
    hint: '日历选择日期，可在右侧切换日期时间或纯时间',
    presetAttribute: { dataType: 'date', placeholder: '请选择日期' },
  },
  {
    key: 'preset_email',
    type: 'FillBlank',
    label: '邮箱',
    group: 'common',
    title: '电子邮箱',
    hint: '自动校验电子邮箱格式',
    presetAttribute: { dataType: 'email', placeholder: '请输入电子邮箱' },
  },

  {
    type: 'QuestionSet',
    label: '题组',
    group: 'structure',
    title: '题组',
    hint: '把一组关联题目打包为大题，支持整组条件显隐（子题默认跟随）与画布折叠',
  },
  {
    type: 'Remark',
    label: '说明',
    group: 'structure',
    title: '说明文字',
    hint: '仅展示提示文案或图片，不计分、不作答，可配显隐规则',
  },
  {
    type: 'SplitLine',
    label: '分割线',
    group: 'structure',
    title: '',
    hint: '视觉分割线，用于区分章节或板块',
  },
  {
    type: 'File',
    label: '文件资料',
    group: 'structure',
    title: '文件资料',
    hint: '嵌入阅读材料/规程文件，也可配置为带作答区的文件题',
  },
];

export const GROUP_LABEL: Record<QuestionMeta['group'], string> = {
  choice: '选择',
  input: '填写',
  common: '常用信息',
  structure: '结构',
};

/** 供属性面板展示的中文题型名与一句话用途 */
export function questionTypeInfo(schema: SurveySchema): { label: string; hint?: string } {
  if (schema.type === 'FillBlank' && schema.attribute?.dataType) {
    const dt = schema.attribute.dataType;
    const preset = QUESTION_META.find((m) => m.type === 'FillBlank' && m.presetAttribute?.dataType === dt);
    if (preset) return { label: preset.label, hint: preset.hint };
  }
  const meta = QUESTION_META.find((m) => m.type === schema.type && !m.presetAttribute);
  if (meta) return { label: meta.label, hint: meta.hint };
  const fallback = QUESTION_META.find((m) => m.type === schema.type);
  return { label: fallback?.label ?? schema.type, hint: fallback?.hint };
}

/** 题型对应的默认判分模式（与后端 AnswerScoreEvaluator 对齐，避免新建题默认得 0 分） */
export function defaultExamAnswerMode(type: QuestionType): ExamScoreMode | undefined {
  switch (type) {
    case 'Radio':
    case 'Judge':
    case 'Select':
      return 'onlyOne';
    case 'Checkbox':
    case 'FillBlank':
    case 'MultipleBlank':
      return 'selectAll';
    case 'Textarea':
    case 'RichText':
      return 'manual';
    default:
      return undefined;
  }
}

/** 填空题默认匹配规则（与后端 AnswerScoreEvaluator.optionValueMatchCorrectAnswer 对齐） */
export function defaultExamMatchRule(type: QuestionType): ExamMatchRule | undefined {
  if (type === 'FillBlank' || type === 'MultipleBlank') {
    return 'completeSame';
  }
  return undefined;
}

let seq = 0;
export const newId = () => {
  seq += 1;
  return `${Date.now().toString(36)}${seq.toString(36)}`;
};

const OPTION_TYPES: QuestionType[] = ['Radio', 'Checkbox', 'Select'];
const MATRIX_TYPES: QuestionType[] = ['MatrixRadio', 'MatrixCheckbox', 'MatrixFillBlank'];

export function createQuestion(type: QuestionType, title?: string): SurveySchema {
  const meta = QUESTION_META.find((m) => m.type === type && !m.presetAttribute) ?? QUESTION_META.find((m) => m.type === type);
  const examAnswerMode = defaultExamAnswerMode(type);
  const examMatchRule = defaultExamMatchRule(type);
  const base: SurveySchema = {
    id: newId(),
    title: title ?? meta?.title ?? type,
    type,
    attribute: {},
  };

  if (OPTION_TYPES.includes(type) || type === 'Judge') {
    base.attribute = {
      required: false,
      ...(examAnswerMode ? { examAnswerMode } : {}),
    };

    const labels = type === 'Judge' ? ['正确', '错误'] : ['选项一', '选项二'];
    const optionIds = [newId(), newId()];
    base.dataSource = optionIds.map((id, i) => ({ label: labels[i], value: id }));
    base.children = optionIds.map((id, i) => ({
      id,
      title: labels[i],
      type: 'Option',
      attribute: {},
    }));
  } else if (type === 'FillBlank' || type === 'Textarea') {
    base.attribute = {
      required: false,
      placeholder: '请输入',
      ...(type === 'Textarea' ? { rows: 3 } : {}),
      ...(examAnswerMode ? { examAnswerMode } : {}),
      ...(examMatchRule ? { examMatchRule } : {}),
    };

    base.children = [{ id: newId(), title: '', type: 'Option', attribute: {} }];
  } else if (type === 'MultipleBlank') {
    base.attribute = {
      required: false,
      placeholder: '请输入',
      ...(examAnswerMode ? { examAnswerMode } : {}),
      ...(examMatchRule ? { examMatchRule } : {}),
    };
    base.children = [0, 1].map(() => ({ id: newId(), title: '', type: 'Option' as QuestionType, attribute: {} }));
  } else if (type === 'Nps') {
    base.attribute = { required: false, npsStartNum: 0, npsTotalNum: 11 };

    base.children = [{ id: newId(), title: '', type: 'Option', attribute: {} }];
  } else if (MATRIX_TYPES.includes(type)) {
    base.attribute = { required: false };

    base.row = ['矩阵行1', '矩阵行2'].map((rowTitle) => ({ id: newId(), title: rowTitle }));
    const columnIds = ['选项一', '选项二'].map((label) => ({ id: newId(), label }));
    base.dataSource = columnIds.map(({ id, label }) => ({ label, value: id }));
    base.children = columnIds.map(({ id, label }) => ({ id, title: label, type: 'Option' as QuestionType, attribute: {} }));
  } else if (type === 'Cascader') {
    base.attribute = { required: false, placeholder: '请选择' };
    const lv1 = newId();
    const lv2 = newId();
    const lv3 = newId();
    base.dataSource = [
      {
        label: '一级选项',
        value: lv1,
        children: [{ label: '二级选项', value: lv2, children: [{ label: '三级选项', value: lv3 }] }],
      },
    ];
    base.children = [{ id: newId(), title: '', type: 'Option', attribute: {} }];
  } else if (type === 'Address') {
    base.attribute = { required: false, addressDetail: true, placeholder: '请输入详细地址（街道、门牌号等）' };
    base.children = [{ id: newId(), title: '', type: 'Option', attribute: {} }];
  } else if (type === 'RichText') {
    base.attribute = { required: false, placeholder: '请输入答案，可插入图片和公式', examAnswerMode: 'manual' as const };
  } else if (type === 'Score') {
    base.attribute = { scope: '[0,5]' };
  } else if (type === 'Signature' || type === 'Upload') {
    base.attribute = { required: false, maxFileSize: 5, maxFileCount: 1 };
    base.children = [{ id: newId(), title: '', type: 'Option', attribute: {} }];
  } else if (type === 'QuestionSet') {
    base.children = [];
  } else if (type === 'Remark') {
    base.attribute = { content: '这里是一段说明文字' };
  }

  return base;
}

/** 按左侧题型栏元数据创建题目（支持手机号/身份证号/日期/邮箱等快捷预设） */
export function createQuestionFromMeta(meta: QuestionMeta): SurveySchema {
  const node = createQuestion(meta.type, meta.title);
  if (meta.presetAttribute) {
    node.attribute = { ...node.attribute, ...meta.presetAttribute };
  }
  return node;
}

export function createSurvey(title: string): SurveySchema {
  return { id: newId(), title, type: 'Survey', attribute: {}, children: [] };
}

/** 给选项追加一行；value 用递增编号，保证与已有选项不冲突 */
export function nextOptionValue(schema: SurveySchema): string {
  const existing = new Set((schema.dataSource ?? []).map((o) => o.value));
  let i = (schema.dataSource?.length ?? 0) + 1;
  while (existing.has(`o${i}`)) i += 1;
  return `o${i}`;
}

/** 保证每道数据题都有 children */
export function normalizeSchema(schema: SurveySchema): SurveySchema {
  const children = schema.children?.map(normalizeSchema);
  if (!DATA_TYPES.has(schema.type)) return { ...schema, children };
  if (children && children.length) return { ...schema, children };

  if (schema.type === 'Radio' || schema.type === 'Checkbox' || schema.type === 'Select' || MATRIX_TYPES.includes(schema.type)) {
    const options = schema.dataSource ?? [];
    if (options.length) {
      return {
        ...schema,
        children: options.map((o) => ({ id: o.value, title: o.label, type: 'Option' as QuestionType, attribute: {} })),
      };
    }
  }
  return { ...schema, children: [{ id: newId(), title: '', type: 'Option' as QuestionType, attribute: {} }] };
}
