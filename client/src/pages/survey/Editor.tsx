import { appMessage as message, appModal } from '../../utils/antdFeedback';
import { copyText } from '../../utils/clipboard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spin, Switch } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import { useParams, useSearchParams } from 'react-router-dom';
import { useIsMobile } from '../../hooks/useIsMobile';
import { useMobileHeaderBack, useMobileHeaderTitle } from '../../navigation/mobileNav';
import { get, post, updateProject } from '../../api';
import type { Project, ProjectSetting } from '../../schema/project';
import { DATA_TYPES, type QuestionType, type SurveySchema } from '../../schema/types';
import { flattenSchema } from '../../schema/flatten';
import { collectVisibilityNodes, evaluateHierarchyVisible } from '../../schema/rules/visibility';
import type { AnswerValue } from '../../renderer/types';
import { createQuestion, createQuestionFromMeta, createSurvey, newId, normalizeSchema, type QuestionMeta } from '../../designer/defaults';
import type { RuleCopySource } from '../../designer/AttributePanel';
import { cloneNode, findNode, findParent, insertNode, moveNode, removeNode, updateNode } from '../../designer/tree';
import { useHistoryState } from '../../designer/useHistory';
import type { ImportSubmitPayload } from '../../features/import/ImportWizard';
import type { ProjectExportTarget } from '../../features/project/ProjectExportModal';
import { can, loadAuthorities } from '../../auth/permissions';
import { PERMISSION_CODES } from '../../auth/permission-codes';
import type { ImportFormat } from '../../api/import';
import { collectScoreGroups } from './editor/OutlinePanel';
import { EditorToolbar } from './EditorToolbar';
import { EditorLeftPalette, EditorRightPropsPanel } from './EditorLeftRightPanels';
import { EditorCanvasCard } from './EditorCanvasCard';
import { EditorOverlays } from './EditorOverlays';
import { useEditorLeaveGuard } from './useEditorLeaveGuard';

const CONTAINER: Set<QuestionType> = new Set(['Survey', 'QuestionSet', 'Pagination']);

export default function SurveyEditor() {
  const { id = '' } = useParams();
  const isMobile = useIsMobile();
  const leaveToRef = useRef<() => void>(() => undefined);
  useMobileHeaderBack(isMobile ? () => leaveToRef.current() : null);
  const [mobilePane, setMobilePane] = useState<'canvas' | 'palette' | 'props'>('canvas');
  const skipBlockRef = useRef(false);

  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [setting, setSetting] = useState<ProjectSetting>({});
  const scoringEnabled =
    setting.mode === 'exam' ? setting.examSetting?.scoringEnabled !== false : setting.examSetting?.scoringEnabled === true;
  const { state: survey, set: setSurvey, reset, undo, redo, canUndo, canRedo } = useHistoryState<SurveySchema>(
    createSurvey('未命名'),
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [preview] = useState(false);
  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragFromRef = useRef<string | undefined>(undefined);
  const dragTypeRef = useRef<QuestionType | undefined>(undefined);
  const dragMetaRef = useRef<QuestionMeta | undefined>(undefined);
  const [batchVisibleOpen, setBatchVisibleOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [exportTarget, setExportTarget] = useState<ProjectExportTarget | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'quick' | 'question'>('quick');
  const [leftTab, setLeftTab] = useState<'palette' | 'outline' | 'theme'>('palette');
  const [requireOpen, setRequireOpen] = useState(false);
  const [requireSelected, setRequireSelected] = useState<Record<string, boolean>>({});
  const [requireValue, setRequireValue] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const baselineRef = useRef<string>('');
  const [scoreOpen, setScoreOpen] = useState(false);
  const [scoreSelected, setScoreSelected] = useState<Record<string, boolean>>({});
  const [scoreValue, setScoreValue] = useState(5);
  const [importWhole, setImportWhole] = useState(false);
  const [importFormats, setImportFormats] = useState<ImportFormat[]>(['text', 'excel', 'word']);

  const openImport = (whole: boolean, formats: ImportFormat[]) => {
    setImportWhole(whole);
    setImportFormats(formats);
    setImportOpen(true);
  };

  /** 从题库添加：作为新题组追加到末尾，一次 setSurvey = 一个撤销步 */
  const handleBankPick = (questions: SurveySchema[]) => {
    if (!questions.length) return;
    const group: SurveySchema = {
      id: newId(),
      type: 'QuestionSet',
      title: '从题库添加（' + questions.length + ' 题）',
      attribute: {},
      children: questions.map((question) => ({
        ...question,
        attribute: { ...(question.attribute ?? {}), required: true },
      })),
    };
    setSurvey(insertNode(survey, undefined, group));
    message.success('已添加 ' + questions.length + ' 题，记得保存');
  };
  const [themeText, setThemeText] = useState<{ backgroundImage: string; headerImage: string }>({
    backgroundImage: '',
    headerImage: '',
  });
  const [previewOpen, setPreviewOpen] = useState(false);



  const [authorities, setAuthorities] = useState<string[]>();
  const [aiOpen, setAiOpen] = useState(false);

  const [aiCheckOpen, setAiCheckOpen] = useState(false);

  const handledAiParamRef = useRef<string | null>(null);

  const [aiRewriteId, setAiRewriteId] = useState<string>();

  const [aiBefore, setAiBefore] = useState<Record<string, { title: string; description?: string }>>({});

  const [aiChip, setAiChip] = useState<{ top: number; left: number } | null>(null);

  /** 关掉 AI 面板就把 ?ai= 去掉 */
  const clearAiParam = useCallback(() => {
    if (!searchParams.has('ai')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('ai');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const uploadThemeImage = async (file: File, key: 'backgroundImage' | 'headerImage') => {
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('publicRead', 'true');
      const uploaded = await post<{ id?: string }>('/api/file/create', form);
      if (!uploaded?.id) throw new Error('上传失败：未返回文件 id');
      setThemeText((value) => ({ ...value, [key]: '/api/public/preview/' + uploaded.id }));
      message.success('图片已上传，点右上角「应用」生效');
    } catch (e) {
      message.error((e as Error).message);
    }
    return false;
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    get<Project>('/api/project', { id })
      .then((p) => {
        if (!alive) return;
        setName(p.name ?? '');
        const nextSetting = { ...(p.setting ?? {}) };
        if (!nextSetting.mode && p.mode && p.mode !== 'folder') nextSetting.mode = p.mode;
        setSetting(nextSetting);
        const initialSurvey = p.survey ?? createSurvey(p.name ?? '未命名');
        reset(initialSurvey);
        baselineRef.current = JSON.stringify({ name: p.name ?? '', survey: initialSurvey });
      })
      .catch((e: Error) => message.error(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, reset]);


  useEffect(() => {
    const root = canvasRef.current;
    if (!root) return;
    root.querySelectorAll('[data-qid]').forEach((el) => {
      el.classList.toggle('bp-selected', el.getAttribute('data-qid') === selectedId);
    });
  }, [selectedId, survey, preview]);


  useEffect(() => {
    if (!selectedId) return;
    const el = canvasRef.current?.querySelector(`[data-qid="${selectedId}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedId]);


  useEffect(() => {
    const root = canvasRef.current;
    if (!root || preview) return;
    root.querySelectorAll('[data-qid]').forEach((el) => {
      (el as HTMLElement).draggable = true;
    });
  }, [survey, preview]);

  const dirty = useMemo(
    () => baselineRef.current !== '' && JSON.stringify({ name, survey }) !== baselineRef.current,
    [name, survey],
  );

  const selected = useMemo(() => (selectedId ? findNode(survey, selectedId) : undefined), [survey, selectedId]);





  const canAi = can(authorities ?? [], PERMISSION_CODES.aiUse);
  const aiTarget = selected && DATA_TYPES.has(selected.type) ? selected : undefined;
  /** 右键菜单里的 AI 入口：同样只认数据题 */
  const contextAiTarget = useMemo(() => {
    if (!contextMenu || !canAi) return undefined;
    const node = findNode(survey, contextMenu.id);
    return node && DATA_TYPES.has(node.type) ? node : undefined;
  }, [contextMenu, canAi, survey]);

  const flatQuestions = useMemo(() => flattenSchema(survey), [survey]);
  /** 题号索引：质检结果里只有题目 id，界面上要显示成「第 N 题」得按当前卷子算 */
  const questionNumberById = useMemo(() => {
    const map = new Map<string, number>();
    for (const question of flatQuestions) {
      if (question.number) map.set(question.id, question.number);
    }
    return map;
  }, [flatQuestions]);
  const scoreGroups = useMemo(() => collectScoreGroups(survey), [survey]);
  const allScoreSelected = scoreGroups.length > 0 && scoreGroups.every((group) => scoreSelected[group.type]);

  useEffect(() => {
    setRightTab(selectedId ? 'question' : 'quick');
  }, [selectedId]);


  useEffect(() => {
    void loadAuthorities().then(setAuthorities);
  }, []);







  useEffect(() => {
    if (!canAi || !aiTarget) {
      setAiChip(null);
      return;
    }
    const canvas = canvasRef.current;
    const el = canvas?.querySelector<HTMLElement>(`[data-qid="${aiTarget.id}"]`);
    if (!canvas || !el) {
      setAiChip(null);
      return;
    }
    const update = () => {
      const rect = el.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();

      if (rect.bottom < canvasRect.top + 4 || rect.top > canvasRect.bottom - 4) {
        setAiChip(null);
        return;
      }
      const next = { top: rect.top + 4, left: Math.max(rect.left + 4, rect.right - 96) };
      setAiChip((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [canAi, aiTarget, survey]);

  /** 快捷设置：立即写 setting，和设置页同一份数据 */
  const patchAnswerSetting = (patch: Record<string, unknown>) => {
    const next = { ...setting, answerSetting: { ...(setting.answerSetting ?? {}), ...patch } };
    setSetting(next);
    void updateProject({ id, setting: next }).catch((e: Error) => message.error(e.message));
  };

  const openScoreModal = () => {
    const next: Record<string, boolean> = {};
    for (const group of scoreGroups) next[group.type] = false;
    setScoreSelected(next);
    setScoreValue(5);
    setScoreOpen(true);
  };

  const quickSwitch = (label: string, checked: boolean | undefined, onChange: (value: boolean) => void) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
      <span style={{ fontSize: 12 }}>{label}</span>
      <Switch size="small" checked={Boolean(checked)} onChange={onChange} />
    </div>
  );

  const openRequireModal = () => {
    const next: Record<string, boolean> = {};
    for (const group of scoreGroups) next[group.type] = false;
    setRequireSelected(next);
    setRequireValue(true);
    setRequireOpen(true);
  };

  const applyRequired = () => {
    const types = Object.keys(requireSelected).filter((type) => requireSelected[type]);
    if (!types.length) {
      message.warning('请至少勾选一种题型');
      return;
    }
    const next = JSON.parse(JSON.stringify(survey)) as SurveySchema;
    const walk = (nodes?: SurveySchema[]) => {
      for (const node of nodes ?? []) {
        if (types.includes(node.type)) {
          node.attribute = { ...(node.attribute ?? {}), required: requireValue };
        }
        walk(node.children);
      }
    };
    walk(next.children);
    setSurvey(next);
    setRequireOpen(false);
    message.success('已批量更新必填状态，记得保存');
  };

  const openAnswerPreview = async () => {
    if (dirty) {
      setSaving(true);
      try {
        await updateProject({ id, name, survey: normalizeSchema(survey), setting });
        baselineRef.current = JSON.stringify({ name, survey });
        message.success('已自动保存');
      } catch (e) {
        message.error('保存失败，无法预览：' + (e as Error).message);
        return;
      } finally {
        setSaving(false);
      }
    }
    setPreviewOpen(true);
  };

  const share = async () => {
    const url = location.origin + '/s/' + id;
    if (await copyText(url)) {
      message.success('答题链接已复制');
    } else {
      message.info(url);
    }
  };

  const togglePublish = async (nextStatus: number) => {
    setPublishing(true);
    try {
      const nextSetting = { ...setting, status: nextStatus };
      await updateProject({ id, name, survey: normalizeSchema(survey), setting: nextSetting });
      setSetting(nextSetting);
      baselineRef.current = JSON.stringify({ name, survey });
      const label = setting.mode === 'survey' ? '问卷' : '考试';
      message.success(nextStatus === 1 ? `已发布${label}` : `已暂停发布${label}`);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setPublishing(false);
    }
  };

  const publish = () => {
    if (setting.status === 1) {
      appModal.confirm({
        title: setting.mode === 'survey' ? '暂停发布问卷？' : '暂停发布考试？',
        content: '暂停后外部答题链接将暂时无法访问，随时可重新发布。',
        okText: '暂停发布',
        cancelText: '取消',
        onOk: () => togglePublish(0),
      });
      return;
    }
    void togglePublish(1);
  };

  const applyTypeScores = () => {
    const types = Object.keys(scoreSelected).filter((type) => scoreSelected[type]);
    if (!types.length) {
      message.warning('请至少勾选一种题型');
      return;
    }
    if (!(scoreValue > 0)) {
      message.warning('请输入大于 0 的分值');
      return;
    }
    const next = JSON.parse(JSON.stringify(survey)) as SurveySchema;
    const walk = (nodes?: SurveySchema[]) => {
      for (const node of nodes ?? []) {
        if (types.includes(node.type)) {
          node.attribute = { ...(node.attribute ?? {}), examScore: scoreValue };
        }
        walk(node.children);
      }
    };
    walk(next.children);
    setSurvey(next);
    setScoreOpen(false);
    message.success('已按题型更新分值，记得保存');
  };

  /** 导入落点选择用：当前试卷里的大题 */
  const importGroups = useMemo(
    () =>
      (survey.children ?? [])
        .filter((node) => node.type === 'QuestionSet')
        .map((node) => ({ id: node.id, title: node.title || '未命名题组' })),
    [survey],
  );

  /** 规则条件只能引用当前题之前的题，避免自引用 */
  const candidateQuestions = useMemo(() => {
    if (!selectedId) return [];
    const index = flatQuestions.findIndex((q) => q.id === selectedId);
    return index < 0 ? flatQuestions : flatQuestions.slice(0, index);
  }, [flatQuestions, selectedId]);

  /** 当前题之后的数据题，跳转规则只能选它们 */
  const followingQuestions = useMemo(() => {
    if (!selectedId) return [];
    const index = flatQuestions.findIndex((q) => q.id === selectedId);
    return index < 0 ? [] : flatQuestions.slice(index + 1);
  }, [flatQuestions, selectedId]);


  const displays = useMemo(
    () => evaluateHierarchyVisible(collectVisibilityNodes(survey), values),
    [survey, values],
  );

  const visibleRuleSources = useMemo<RuleCopySource[]>(() => {
    const sources: RuleCopySource[] = [];
    const walk = (nodes?: SurveySchema[]) => {
      for (const n of nodes ?? []) {
        if (n.attribute?.visibleRule) {
          const prefix = n.type === 'QuestionSet' ? '[题组] ' : '';
          sources.push({
            id: n.id,
            label: `${prefix}${n.title?.trim() || n.type}`,
            rule: n.attribute.visibleRule,
          });
        }
        if (n.children?.length && !['Radio', 'Checkbox', 'Judge', 'Select'].includes(n.type)) {
          walk(n.children);
        }
      }
    };
    walk(survey.children);
    return sources;
  }, [survey]);

  const applyBatchVisibleRule = useCallback(
    (targetIds: string[], visibleRule: string | undefined) => {
      const idSet = new Set(targetIds);
      const walk = (node: SurveySchema): SurveySchema => {
        let next = node;
        if (idSet.has(node.id)) {
          const attr = { ...(node.attribute ?? {}) };
          if (visibleRule) attr.visibleRule = visibleRule;
          else delete attr.visibleRule;
          next = { ...next, attribute: attr };
        }
        if (next.children?.length) {
          next = { ...next, children: next.children.map(walk) };
        }
        return next;
      };
      setSurvey(walk(survey));
      message.success(visibleRule ? `已为 ${targetIds.length} 项应用显隐规则` : `已清空 ${targetIds.length} 项的显隐规则`);
    },
    [survey, setSurvey, message],
  );

  const addQuestion = useCallback(
    (typeOrMeta: QuestionType | QuestionMeta) => {
      const node = typeof typeOrMeta === 'string' ? createQuestion(typeOrMeta) : createQuestionFromMeta(typeOrMeta);

      let parentId: string | undefined;
      if (selectedId) {
        const sel = findNode(survey, selectedId);
        parentId = sel && CONTAINER.has(sel.type) ? sel.id : findParent(survey, selectedId)?.id;
      }
      setSurvey(insertNode(survey, parentId, node));
      setSelectedId(node.id);
    },
    [survey, selectedId, setSurvey],
  );

  const handleRemove = useCallback(
    (nodeId: string) => {
      setSurvey(removeNode(survey, nodeId));
      if (selectedId === nodeId) setSelectedId(undefined);
    },
    [survey, selectedId, setSurvey],
  );

  const handleMove = useCallback(
    (nodeId: string, direction: -1 | 1) => {
      setSurvey(moveNode(survey, nodeId, direction));
    },
    [survey, setSurvey],
  );

  const handleContextAction = (key: string, targetId?: string) => {
    const nodeId = targetId ?? contextMenu?.id;
    if (!nodeId) return;
    setContextMenu(null);

    if (key === 'edit') {
      setSelectedId(nodeId);
      return;
    }
    if (key === 'copy') {
      const source = findNode(survey, nodeId);
      if (!source) return;
      const copy = cloneNode(source, newId);
      const parent = findParent(survey, nodeId);
      const index = parent?.children?.findIndex((child) => child.id === nodeId) ?? -1;
      setSurvey(insertNode(survey, parent?.id, copy, index >= 0 ? index + 1 : undefined));
      setSelectedId(copy.id);
      return;
    }
    if (key === 'ai') {
      openAiRewrite(nodeId);
      return;
    }
    if (key === 'up') {
      handleMove(nodeId, -1);
      return;
    }
    if (key === 'down') {
      handleMove(nodeId, 1);
      return;
    }
    if (key === 'delete') {
      appModal.confirm({
        title: '删除这道题？',
        content: '删除后不可恢复。',
        okText: '删除',
        cancelText: '取消',
        okButtonProps: { danger: true },
        onOk: () => handleRemove(nodeId),
      });
    }
  };

  const patchNode = useCallback(
    (patch: Partial<SurveySchema>) => {
      if (!selectedId) return;
      setSurvey((prev) => updateNode(prev, selectedId, patch));
    },
    [selectedId, setSurvey],
  );

  const patchAttribute = useCallback(
    (attributePatch: Record<string, unknown>) => {
      if (!selectedId) return;
      setSurvey((prev) =>
        updateNode(prev, selectedId, (node) => ({
          attribute: { ...node.attribute, ...attributePatch } as SurveySchema['attribute'],
        })),
      );
    },
    [selectedId, setSurvey],
  );

  const patchFileIds = useCallback(
    (update: (ids: string[]) => string[]) => {
      if (!selectedId) return;
      setSurvey((prev) =>
        updateNode(prev, selectedId, (node) => {
          const current = node.attribute?.fileIds;
          return {
            attribute: {
              ...node.attribute,
              fileIds: update(Array.isArray(current) ? current : []),
            },
          };
        }),
      );
    },
    [selectedId, setSurvey],
  );

  /** 保存指定的树 */
  const persist = async (tree: SurveySchema, hint = '已保存') => {
    setSaving(true);
    try {

      await updateProject({ id, name, survey: normalizeSchema(tree), setting });
      baselineRef.current = JSON.stringify({ name, survey: tree });
      message.success(hint);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    await persist(survey);
  };

  /** AI 组卷的结果写进画布 */
  const handleAiAdopt = (questions: SurveySchema[]) => {
    if (!questions.length) return;
    const group: SurveySchema = {
      id: newId(),
      type: 'QuestionSet',
      title: 'AI 组卷（' + questions.length + ' 题）',
      attribute: {},
      children: questions.map((question) => ({
        ...question,
        attribute: { ...(question.attribute ?? {}), required: question.attribute?.required ?? true },
      })),
    };
    setSurvey(insertNode(survey, undefined, group));
    setSelectedId(questions[0].id);
    message.success('已写入 ' + questions.length + ' 题，记得保存');
  };

  /** 打开 AI 优化侧栏 */
  const openAiRewrite = (nodeId: string) => {
    if (!findNode(survey, nodeId)) return;
    setAiRewriteId(nodeId);
  };

  /** 打开试卷质检 */
  const openAiCheck = () => {
    setAiCheckOpen(true);
    if (dirty) message.info('质检读的是已保存的试卷，刚才的改动要先保存才会算进去');
  };

  /** 采纳 AI 建议：只换题干，并把改之前的题干留成快照（同一道题只记第一次，恢复能回到最初） */
  const handleAiRewriteAdopt = (text: string) => {
    const nodeId = aiRewriteId;
    if (!nodeId) return;
    const node = findNode(survey, nodeId);
    if (!node) return;
    setAiBefore((prev) =>
      prev[nodeId] ? prev : { ...prev, [nodeId]: { title: node.title, description: node.description } },
    );
    setSurvey(updateNode(survey, nodeId, () => ({ title: text })));
    if (node.attribute?.richTitle) {

      message.warning('这道题题干里有富文本/图片，换成 AI 建议后图片会丢，需要时点「恢复原题干」');
      return;
    }
    message.success('已换成 AI 建议的题干，原题干已留快照');
  };

  /** 恢复 AI 改之前的题干（也算一个撤销步，手滑还能 Ctrl+Z） */
  const restoreAiBefore = (nodeId: string) => {
    const snapshot = aiBefore[nodeId];
    if (!snapshot) return;
    setSurvey(updateNode(survey, nodeId, () => ({ title: snapshot.title, description: snapshot.description })));
    setAiBefore((prev) => {
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    message.success('已恢复 AI 修改前的题干');
  };








  useEffect(() => {
    if (!canAi) return;
    const ai = searchParams.get('ai');
    if (!ai) {
      handledAiParamRef.current = null;
      return;
    }
    if (handledAiParamRef.current === ai) return;
    handledAiParamRef.current = ai;
    if (ai === 'pick') {
      setAiOpen(true);
      return;
    }
    if (ai === 'check') {
      openAiCheck();
      return;
    }
    if (ai === 'rewrite') {

      const target = selectedId ? findNode(survey, selectedId) : undefined;
      if (target && DATA_TYPES.has(target.type)) setAiRewriteId(target.id);
      else {
        message.info('先选中一道题，再让 AI 优化题干');
        clearAiParam();
      }
      return;
    }

    clearAiParam();
    // openAiCheck 每次渲染都是新函数，放进依赖会让整个 effect 空转；它只读 dirty 与 setState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAi, searchParams, selectedId, survey, dirty, clearAiParam]);


  const { leaveTo } = useEditorLeaveGuard({
    id,
    name,
    survey,
    setting,
    dirty,
    canUndo,
    canRedo,
    undo,
    redo,
    save,
    setSaving,
    baselineRef,
    skipBlockRef,
    leaveToRef,
  });

  /** 导入落地：新题组追加到末尾，或并入现有题组；一次 setSurvey = 一个撤销步 */
  const handleImportSubmit = async ({ preview, destination }: ImportSubmitPayload) => {
    const questions = preview.flat as SurveySchema[];
    if (!questions.length) {
      throw new Error('没有可导入的题目');
    }
    if (destination.type === 'whole-paper') {
      const nodes = (preview.tree?.children ?? []) as SurveySchema[];
      let next = survey;
      for (const node of nodes) {
        next = insertNode(next, undefined, node);
      }
      setSurvey(next);
    } else if (destination.type === 'new-group') {
      const group: SurveySchema = {
        id: newId(),
        title: destination.title,
        type: 'QuestionSet',
        attribute: {},
        children: questions,
      };
      setSurvey(insertNode(survey, undefined, group));
    } else if (destination.type === 'existing-group') {
      if (!findNode(survey, destination.groupId)) {
        throw new Error('题组不存在，请刷新后重试');
      }
      setSurvey(
        updateNode(survey, destination.groupId, (node) => ({
          children: [...(node.children ?? []), ...questions],
        })),
      );
    } else {
      throw new Error('请选择导入到哪个题组');
    }
    setSelectedId(questions[0].id);
    message.success('已导入 ' + questions.length + ' 题，共 ' + preview.stats.score + ' 分；记得保存');
  };

  useMobileHeaderTitle(isMobile ? (name || '题目设计') : undefined);

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: 'center' }}>
        <Spin />
      </div>
    );
  }

  return (
    <div
      style={
        isMobile
          ? { display: 'flex', flexDirection: 'column', gap: 10, minHeight: 'calc(100dvh - 130px)' }
          : { display: 'flex', flexDirection: 'column', gap: 12, height: 'calc(100dvh - 88px)', minHeight: 0 }
      }
    >
      <EditorToolbar
        id={id}
        isMobile={isMobile}
        name={name}
        setName={setName}
        setting={setting}
        dirty={dirty}
        saving={saving}
        publishing={publishing}
        canUndo={canUndo}
        canRedo={canRedo}
        canAi={canAi}
        scoringEnabled={scoringEnabled}
        survey={survey}
        mobilePane={mobilePane}
        setMobilePane={setMobilePane}
        undo={undo}
        redo={redo}
        save={save}
        publish={publish}
        share={share}
        leaveTo={leaveTo}
        openAnswerPreview={openAnswerPreview}
        openAiCheck={openAiCheck}
        openImport={openImport}
        setAiOpen={setAiOpen}
        setBankOpen={setBankOpen}
        setSelectedId={setSelectedId}
        setRightTab={setRightTab}
        setThemeText={setThemeText}
        setThemeOpen={setThemeOpen}
        setJsonText={setJsonText}
        setJsonOpen={setJsonOpen}
        setExportTarget={setExportTarget}
      />

      {!isMobile && canAi && aiChip && aiTarget && (
        <Button
          size="small"
          icon={<ThunderboltOutlined />}
          draggable={false}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            openAiRewrite(aiTarget.id);
          }}
          style={{
            position: 'fixed',
            top: aiChip.top,
            left: aiChip.left,
            zIndex: 30,
            border: '1px solid var(--bp-line)',
            background: 'var(--bp-panel-strong)',
            boxShadow: 'var(--xuri-shadow-float)',
          }}
        >
          AI 优化
        </Button>
      )}

      <div className="sk-designer" style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0 }}>
        {(!isMobile || mobilePane === 'palette') && (
          <EditorLeftPalette
            isMobile={isMobile}
            leftTab={leftTab}
            setLeftTab={setLeftTab}
            survey={survey}
            setSurvey={setSurvey}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            dragTypeRef={dragTypeRef}
            dragMetaRef={dragMetaRef}
            addQuestion={addQuestion}
            handleRemove={handleRemove}
            handleMove={handleMove}
            setBatchVisibleOpen={setBatchVisibleOpen}
            setThemeText={setThemeText}
            setThemeOpen={setThemeOpen}
          />
        )}

        {(!isMobile || mobilePane === 'canvas') && (
          <EditorCanvasCard
            isMobile={isMobile}
            canvasRef={canvasRef}
            survey={survey}
            setSurvey={setSurvey}
            values={values}
            setValues={setValues}
            preview={preview}
            displays={displays}
            selectedId={selectedId}
            selected={selected}
            setSelectedId={setSelectedId}
            setRightTab={setRightTab}
            setMobilePane={setMobilePane}
            setContextMenu={setContextMenu}
            setImportOpen={setImportOpen}
            handleContextAction={handleContextAction}
            dragFromRef={dragFromRef}
            dragTypeRef={dragTypeRef}
            dragMetaRef={dragMetaRef}
          />
        )}

        {(!isMobile || mobilePane === 'props') && (
          <EditorRightPropsPanel
            id={id}
            isMobile={isMobile}
            rightTab={rightTab}
            setRightTab={setRightTab}
            survey={survey}
            values={values}
            setValues={setValues}
            displays={displays}
            setting={setting}
            scoringEnabled={scoringEnabled}
            canAi={canAi}
            selected={selected}
            aiBefore={aiBefore}
            candidateQuestions={candidateQuestions}
            followingQuestions={followingQuestions}
            flatQuestions={flatQuestions}
            visibleRuleSources={visibleRuleSources}
            quickSwitch={quickSwitch}
            patchAnswerSetting={patchAnswerSetting}
            openScoreModal={openScoreModal}
            openRequireModal={openRequireModal}
            setBatchVisibleOpen={setBatchVisibleOpen}
            leaveTo={leaveTo}
            onPatchNode={patchNode}
            onPatchAttribute={patchAttribute}
            onPatchFileIds={patchFileIds}
            onOpenAiRewrite={openAiRewrite}
            onRestoreAiBefore={restoreAiBefore}
          />
        )}
      </div>


      <EditorOverlays
        id={id}
        name={name}
        isMobile={isMobile}
        canAi={canAi}
        survey={survey}
        setSurvey={setSurvey}
        setSelectedId={setSelectedId}
        flatQuestions={flatQuestions}
        questionNumberById={questionNumberById}
        batchVisibleOpen={batchVisibleOpen}
        setBatchVisibleOpen={setBatchVisibleOpen}
        applyBatchVisibleRule={applyBatchVisibleRule as never}
        jsonOpen={jsonOpen}
        setJsonOpen={setJsonOpen}
        jsonText={jsonText}
        setJsonText={setJsonText}
        scoreOpen={scoreOpen}
        setScoreOpen={setScoreOpen}
        applyTypeScores={applyTypeScores}
        allScoreSelected={allScoreSelected}
        scoreGroups={scoreGroups}
        scoreSelected={scoreSelected}
        setScoreSelected={setScoreSelected}
        scoreValue={scoreValue}
        setScoreValue={setScoreValue}
        requireOpen={requireOpen}
        setRequireOpen={setRequireOpen}
        applyRequired={applyRequired}
        requireSelected={requireSelected}
        setRequireSelected={setRequireSelected}
        requireValue={requireValue}
        setRequireValue={setRequireValue}
        previewOpen={previewOpen}
        setPreviewOpen={setPreviewOpen}
        aiOpen={aiOpen}
        setAiOpen={setAiOpen}
        handleAiAdopt={handleAiAdopt as never}
        aiCheckOpen={aiCheckOpen}
        setAiCheckOpen={setAiCheckOpen}
        aiRewriteId={aiRewriteId}
        setAiRewriteId={setAiRewriteId}
        handleAiRewriteAdopt={handleAiRewriteAdopt}
        clearAiParam={clearAiParam}
        bankOpen={bankOpen}
        setBankOpen={setBankOpen}
        handleBankPick={handleBankPick as never}
        importOpen={importOpen}
        setImportOpen={setImportOpen}
        importFormats={importFormats}
        importWhole={importWhole}
        importGroups={importGroups}
        handleImportSubmit={handleImportSubmit}
        exportTarget={exportTarget}
        setExportTarget={setExportTarget}
        themeOpen={themeOpen}
        setThemeOpen={setThemeOpen}
        themeText={themeText}
        setThemeText={setThemeText}
        uploadThemeImage={uploadThemeImage as never}
        contextMenu={contextMenu}
        setContextMenu={setContextMenu}
        contextAiTarget={Boolean(contextAiTarget)}
        handleContextAction={handleContextAction}
      />
    </div>
  );
}

