/** PDF 底图可视化套打配置弹窗：上传唯一 PDF 底图、拖拽定位题目/多手写签名/系统日期框、键盘微调与一键试打预览 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Empty,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Upload,
} from 'antd';
import {
  DeleteOutlined,
  EyeOutlined,
  FilePdfOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { get, post, updateProject } from '../../../api';
import type { PdfOverlayField, PdfOverlayTemplate, Project } from '../../../schema/project';
import { DATA_TYPES, type SurveySchema } from '../../../schema/types';

export interface PdfOverlayConfigModalProps {
  open: boolean;
  projectId: string;
  projectName?: string;
  onClose: () => void;
  onSaved?: (template: PdfOverlayTemplate | null) => void;
}

interface FlatQuestion {
  id: string;
  title: string;
  type: SurveySchema['type'];
  isSignature: boolean;
}

interface UploadTemplateResult {
  fileId: string;
  fileName: string;
  pageCount: number;
  widths?: number[];
  heights?: number[];
}

const SYSTEM_FIELDS: { key: string; label: string; sample: string; defaultW: number; defaultH: number }[] = [
  { key: 'submitYear', label: '提交年份 (yyyy)', sample: '2026', defaultW: 0.08, defaultH: 0.032 },
  { key: 'submitMonth', label: '提交月份 (MM)', sample: '12', defaultW: 0.055, defaultH: 0.032 },
  { key: 'submitDay', label: '提交日期 (dd)', sample: '28', defaultW: 0.055, defaultH: 0.032 },
  { key: 'submitDateCn', label: '中文日期 (年月日)', sample: '2026年12月28日', defaultW: 0.22, defaultH: 0.034 },
  { key: 'submitDate', label: '标准日期 (YYYY-MM-DD)', sample: '2026-12-28', defaultW: 0.18, defaultH: 0.034 },
  { key: 'answererName', label: '填写人姓名', sample: '张三', defaultW: 0.16, defaultH: 0.036 },
  { key: 'seq', label: '导出序号', sample: '1', defaultW: 0.07, defaultH: 0.032 },
];

function stripHtml(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function flattenQuestions(root?: SurveySchema): FlatQuestion[] {
  const result: FlatQuestion[] = [];
  const walk = (node?: SurveySchema) => {
    if (!node) return;
    if (node.id && node.type && DATA_TYPES.has(node.type)) {
      const title = stripHtml(node.title) || `题目 ${result.length + 1}`;
      result.push({
        id: node.id,
        title,
        type: node.type,
        isSignature: node.type === 'Signature',
      });
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        walk(child);
      }
    }
  };
  walk(root);
  return result;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeFieldId(): string {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function PdfOverlayConfigModal({
  open,
  projectId,
  projectName,
  onClose,
  onSaved,
}: PdfOverlayConfigModalProps) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [project, setProject] = useState<Project | null>(null);
  const [template, setTemplate] = useState<PdfOverlayTemplate | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    fieldId: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    stageW: number;
    stageH: number;
  } | null>(null);

  const questions = useMemo(() => flattenQuestions(project?.survey), [project?.survey]);
  const questionById = useMemo(() => {
    const map = new Map<string, FlatQuestion>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await get<Project>('/api/project', { id: projectId });
      setProject(data);
      const existing = data?.setting?.pdfOverlayTemplate ?? null;
      if (existing && existing.fileId) {
        setTemplate({
          fileId: existing.fileId,
          fileName: existing.fileName,
          pageCount: Math.max(1, existing.pageCount || 1),
          showInSurveyHeader: existing.showInSurveyHeader !== false,
          fileNamePattern: existing.fileNamePattern || `{{answererName}}-${data?.name || projectName || '套打文档'}`,
          fields: Array.isArray(existing.fields) ? existing.fields : [],
        });
      } else {
        setTemplate(null);
      }
      setPageIndex(0);
      setSelectedId(null);
    } catch (e) {
      message.error((e as Error).message || '加载问卷配置失败');
    } finally {
      setLoading(false);
    }
  }, [message, projectId, projectName]);

  useEffect(() => {
    if (open) {
      void loadProject();
    }
  }, [open, loadProject]);

  const pageFields = useMemo(
    () => (template?.fields ?? []).filter((f) => (f.pageIndex ?? 0) === pageIndex),
    [template?.fields, pageIndex],
  );

  const selectedField = useMemo(
    () => (template?.fields ?? []).find((f) => f.id === selectedId) ?? null,
    [template?.fields, selectedId],
  );

  const placedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const f of template?.fields ?? []) {
      set.add(`${f.sourceType}:${f.sourceKey}`);
    }
    return set;
  }, [template?.fields]);

  const updateField = useCallback((id: string, patch: Partial<PdfOverlayField>) => {
    setTemplate((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      };
    });
  }, []);

  const removeField = useCallback((id: string) => {
    setTemplate((prev) => {
      if (!prev) return prev;
      return { ...prev, fields: prev.fields.filter((f) => f.id !== id) };
    });
    setSelectedId((cur) => (cur === id ? null : cur));
  }, []);

  /** 键盘方向键微调选中框（方向键 1px，Shift+方向键 5px，Delete 删除） */
  useEffect(() => {
    if (!open || !selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeField(selectedId);
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      e.preventDefault();
      const stepPx = e.shiftKey ? 5 : 1;
      const dx = e.key === 'ArrowLeft' ? -stepPx / rect.width : e.key === 'ArrowRight' ? stepPx / rect.width : 0;
      const dy = e.key === 'ArrowUp' ? -stepPx / rect.height : e.key === 'ArrowDown' ? stepPx / rect.height : 0;
      setTemplate((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          fields: prev.fields.map((f) => {
            if (f.id !== selectedId) return f;
            return {
              ...f,
              xPct: Number(clamp(f.xPct + dx, 0, Math.max(0, 1 - f.wPct)).toFixed(4)),
              yPct: Number(clamp(f.yPct + dy, 0, Math.max(0, 1 - f.hPct)).toFixed(4)),
            };
          }),
        };
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, removeField, selectedId]);

  /** 指针拖拽移动与缩放 */
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.stageW <= 0 || drag.stageH <= 0) return;
      const dxPct = (e.clientX - drag.startX) / drag.stageW;
      const dyPct = (e.clientY - drag.startY) / drag.stageH;
      setTemplate((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          fields: prev.fields.map((f) => {
            if (f.id !== drag.fieldId) return f;
            if (drag.mode === 'move') {
              return {
                ...f,
                xPct: Number(clamp(drag.origX + dxPct, 0, Math.max(0, 1 - f.wPct)).toFixed(4)),
                yPct: Number(clamp(drag.origY + dyPct, 0, Math.max(0, 1 - f.hPct)).toFixed(4)),
              };
            }
            const maxW = Math.max(0.04, 1 - f.xPct);
            const maxH = Math.max(0.02, 1 - f.yPct);
            return {
              ...f,
              wPct: Number(clamp(drag.origW + dxPct, 0.04, maxW).toFixed(4)),
              hPct: Number(clamp(drag.origH + dyPct, 0.02, maxH).toFixed(4)),
            };
          }),
        };
      });
    };
    const onPointerUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleUploadPdf = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      message.error('仅支持上传 .pdf 格式文件（请在 Word/WPS 中另存为 PDF）');
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      message.error('PDF 底图大小不能超过 10MB');
      return false;
    }
    setUploading(true);
    setImgError(null);
    try {
      const formData = new FormData();
      formData.append('projectId', projectId);
      formData.append('file', file);
      const res = await post<UploadTemplateResult>('/api/answer/pdf-overlay/upload', formData);
      setTemplate((prev) => ({
        fileId: res.fileId,
        fileName: res.fileName || file.name,
        pageCount: Math.max(1, res.pageCount || 1),
        showInSurveyHeader: prev ? prev.showInSurveyHeader !== false : true,
        fileNamePattern: prev?.fileNamePattern || `{{answererName}}-${project?.name || projectName || '套打文档'}`,
        // 替换底图时保留页码范围内的既有框，减少重复摆框成本
        fields: (prev?.fields ?? []).filter((f) => (f.pageIndex ?? 0) < Math.max(1, res.pageCount || 1)),
      }));
      setPageIndex(0);
      setImgLoading(true);
      message.success(`PDF 底图已上传（共 ${res.pageCount} 页），请点击左侧题目放到对应空白处`);
    } catch (e) {
      message.error((e as Error).message || 'PDF 上传失败');
    } finally {
      setUploading(false);
    }
    return false;
  };

  const addQuestionField = (q: FlatQuestion) => {
    if (!template?.fileId) {
      message.warning('请先上传 PDF 底图');
      return;
    }
    const offset = (pageFields.length % 6) * 0.045;
    const isSig = q.isSignature;
    const newField: PdfOverlayField = {
      id: makeFieldId(),
      sourceType: 'QUESTION',
      sourceKey: q.id,
      label: q.title,
      pageIndex,
      xPct: Number(clamp(0.24 + (pageFields.length % 3) * 0.04, 0.05, 0.72).toFixed(4)),
      yPct: Number(clamp(0.62 + offset, 0.08, 0.88).toFixed(4)),
      wPct: isSig ? 0.24 : 0.3,
      hPct: isSig ? 0.055 : 0.036,
      fontSize: 11,
      align: 'LEFT',
    };
    setTemplate((prev) => (prev ? { ...prev, fields: [...prev.fields, newField] } : prev));
    setSelectedId(newField.id);
  };

  const addSystemField = (sys: (typeof SYSTEM_FIELDS)[number]) => {
    if (!template?.fileId) {
      message.warning('请先上传 PDF 底图');
      return;
    }
    const newField: PdfOverlayField = {
      id: makeFieldId(),
      sourceType: 'SYSTEM',
      sourceKey: sys.key,
      label: sys.label,
      pageIndex,
      xPct: 0.62,
      yPct: Number(clamp(0.82 + (pageFields.length % 4) * 0.02, 0.08, 0.92).toFixed(4)),
      wPct: sys.defaultW,
      hPct: sys.defaultH,
      fontSize: 11,
      align: 'CENTER',
    };
    setTemplate((prev) => (prev ? { ...prev, fields: [...prev.fields, newField] } : prev));
    setSelectedId(newField.id);
  };

  const startDrag = (e: React.PointerEvent, field: PdfOverlayField, mode: 'move' | 'resize') => {
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    setSelectedId(field.id);
    dragStateRef.current = {
      fieldId: field.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: field.xPct,
      origY: field.yPct,
      origW: field.wPct,
      origH: field.hPct,
      stageW: rect.width,
      stageH: rect.height,
    };
  };

  const handleSamplePreview = async () => {
    if (!template?.fileId) {
      message.warning('请先上传 PDF 底图');
      return;
    }
    setPreviewing(true);
    try {
      const res = await fetch(`/api/answer/pdf-overlay/preview?projectId=${encodeURIComponent(projectId)}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(template),
      });
      if (!res.ok) {
        let errMsg = `试打预览失败（${res.status}）`;
        try {
          const json = (await res.json()) as { message?: string };
          if (json?.message) errMsg = json.message;
        } catch {
          // 非 JSON 响应沿用状态码提示
        }
        throw new Error(errMsg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const win = window.open(url, '_blank', 'noopener');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${project?.name || projectName || '套打预览'}-试打预览.pdf`;
        a.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      message.error((e as Error).message || '生成试打预览失败');
    } finally {
      setPreviewing(false);
    }
  };

  const handleSave = async () => {
    if (!project) return;
    setSaving(true);
    try {
      const nextSetting = {
        ...(project.setting ?? {}),
        pdfOverlayTemplate: template ?? null,
      };
      await updateProject({ id: projectId, setting: nextSetting });
      message.success(template ? 'PDF 套打模板已保存' : '已清除 PDF 套打模板');
      onSaved?.(template ?? null);
      onClose();
    } catch (e) {
      message.error((e as Error).message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleClearTemplate = () => {
    setTemplate(null);
    setSelectedId(null);
    setPageIndex(0);
  };

  const previewImgUrl = template?.fileId
    ? `/api/answer/pdf-overlay/page/${pageIndex}?projectId=${encodeURIComponent(projectId)}&fileId=${encodeURIComponent(template.fileId)}`
    : '';

  const isSelectedSignature =
    selectedField?.sourceType === 'QUESTION' && questionById.get(selectedField.sourceKey)?.isSignature;

  return (
    <Modal
      title="配置 PDF 底图套打模板（保留原文档格式）"
      open={open}
      onCancel={onClose}
      width={1020}
      destroyOnHidden
      mask={{ closable: false }}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            {template?.fileId && (
              <Button danger type="text" size="small" onClick={handleClearTemplate}>
                清空底图配置
              </Button>
            )}
          </div>
          <Space>
            <Button onClick={onClose}>取消</Button>
            <Button
              icon={<EyeOutlined />}
              loading={previewing}
              disabled={!template?.fileId}
              onClick={() => void handleSamplePreview()}
            >
              一键试打预览
            </Button>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              保存模板配置
            </Button>
          </Space>
        </div>
      }
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', gap: 16, minHeight: 560, maxHeight: '72vh' }}>
          {/* 左侧：底图上传、阅读展示开关、题目与系统字段面板 */}
          <div
            style={{
              width: 270,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflowY: 'auto',
              paddingRight: 4,
            }}
          >
            <div
              style={{
                padding: 10,
                border: '1px solid var(--bp-border, #e5e7eb)',
                borderRadius: 8,
                background: 'var(--bp-surface-soft, #fafafa)',
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 13 }}>1. 上传唯一 PDF 底图</div>
              <Upload
                accept=".pdf,application/pdf"
                showUploadList={false}
                beforeUpload={(file) => handleUploadPdf(file)}
              >
                <Button icon={<UploadOutlined />} loading={uploading} block>
                  {template?.fileId ? '重新上传 PDF 底图' : '上传 PDF 底图（≤10MB）'}
                </Button>
              </Upload>
              {template?.fileId && (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--bp-text-soft)', wordBreak: 'break-all' }}>
                  <FilePdfOutlined style={{ marginRight: 4, color: '#d9363e' }} />
                  {template.fileName || '已上传底图.pdf'}（{template.pageCount} 页）
                </div>
              )}
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: '1px dashed var(--bp-border, #e5e7eb)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12 }}>填写页顶部展示原件</span>
                <Switch
                  size="small"
                  disabled={!template?.fileId}
                  checked={template ? template.showInSurveyHeader !== false : true}
                  onChange={(checked) =>
                    setTemplate((prev) => (prev ? { ...prev, showInSurveyHeader: checked } : prev))
                  }
                />
              </div>
              <div style={{ marginTop: 4, fontSize: 11, color: 'var(--bp-text-soft)', lineHeight: 1.45 }}>
                开启后，填写人打开问卷时会在顶部看到原版 PDF 正文，下方只需填表/手写签名。
              </div>
            </div>

            <div
              style={{
                padding: 10,
                border: '1px solid var(--bp-border, #e5e7eb)',
                borderRadius: 8,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 4, fontSize: 13 }}>2. 点击题目放到右侧底图</div>
              <div style={{ fontSize: 11, color: 'var(--bp-text-soft)', marginBottom: 8, lineHeight: 1.4 }}>
                支持添加多个「签名题」（如姓名、住址、电话均需手写），分别拖到对应空白处即可。
              </div>
              {questions.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>当前问卷还没有可映射的题目</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {questions.map((q) => {
                    const placed = placedKeys.has(`QUESTION:${q.id}`);
                    return (
                      <Button
                        key={q.id}
                        size="small"
                        block
                        style={{
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          height: 'auto',
                          paddingBlock: 5,
                        }}
                        disabled={!template?.fileId}
                        onClick={() => addQuestionField(q)}
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flex: 1,
                            marginRight: 6,
                          }}
                          title={q.title}
                        >
                          <PlusOutlined style={{ marginRight: 4, fontSize: 11 }} />
                          {q.title}
                        </span>
                        <Space size={4}>
                          {q.isSignature && <Tag color="blue" style={{ margin: 0 }}>手写</Tag>}
                          {placed && <Tag color="green" style={{ margin: 0 }}>已放</Tag>}
                        </Space>
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              style={{
                padding: 10,
                border: '1px solid var(--bp-border, #e5e7eb)',
                borderRadius: 8,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 13 }}>3. 系统字段（日期 / 序号）</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {SYSTEM_FIELDS.map((sys) => (
                  <Button
                    key={sys.key}
                    size="small"
                    disabled={!template?.fileId}
                    onClick={() => addSystemField(sys)}
                  >
                    + {sys.label}
                  </Button>
                ))}
              </div>
            </div>

            {template?.fileId && (
              <div
                style={{
                  padding: 10,
                  border: '1px solid var(--bp-border, #e5e7eb)',
                  borderRadius: 8,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 4, fontSize: 12 }}>按人拆分 ZIP 命名规则</div>
                <Input
                  size="small"
                  value={template.fileNamePattern ?? ''}
                  onChange={(e) =>
                    setTemplate((prev) => (prev ? { ...prev, fileNamePattern: e.target.value } : prev))
                  }
                  placeholder="{{answererName}}-承诺书"
                />
                <div style={{ marginTop: 4, fontSize: 11, color: 'var(--bp-text-soft)' }}>
                  可用占位符：{'{{answererName}}'}、{'{{seq}}'}，重名会自动加序号防覆盖。
                </div>
              </div>
            )}
          </div>

          {/* 右侧：PDF 预览画布 + 选中框属性微调条 */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* 顶部工具条：页码切换 + 选中框参数 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                padding: '6px 10px',
                border: '1px solid var(--bp-border, #e5e7eb)',
                borderRadius: 8,
                background: 'var(--bp-surface-soft, #fafafa)',
              }}
            >
              <Space size={8} wrap>
                {template && template.pageCount > 1 ? (
                  <>
                    <Button
                      size="small"
                      disabled={pageIndex <= 0}
                      onClick={() => {
                        setPageIndex((p) => Math.max(0, p - 1));
                        setSelectedId(null);
                        setImgLoading(true);
                      }}
                    >
                      上一页
                    </Button>
                    <span style={{ fontSize: 12 }}>
                      第 {pageIndex + 1} / {template.pageCount} 页
                    </span>
                    <Button
                      size="small"
                      disabled={pageIndex >= template.pageCount - 1}
                      onClick={() => {
                        setPageIndex((p) => Math.min(template.pageCount - 1, p + 1));
                        setSelectedId(null);
                        setImgLoading(true);
                      }}
                    >
                      下一页
                    </Button>
                  </>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--bp-text-soft)' }}>
                    拖动字段框定位，拖右下角缩放；选中后可用方向键 1px（Shift 5px）微调
                  </span>
                )}
              </Space>

              {selectedField && (
                <Space size={8} wrap>
                  <Tag color={isSelectedSignature ? 'blue' : 'geekblue'} style={{ margin: 0 }}>
                    {selectedField.label || selectedField.sourceKey}
                  </Tag>
                  {!isSelectedSignature && (
                    <>
                      <span style={{ fontSize: 12 }}>字号</span>
                      <InputNumber
                        size="small"
                        min={7}
                        max={28}
                        style={{ width: 64 }}
                        value={selectedField.fontSize ?? 11}
                        onChange={(v) =>
                          updateField(selectedField.id, { fontSize: typeof v === 'number' ? v : 11 })
                        }
                      />
                      <Segmented
                        size="small"
                        value={selectedField.align ?? 'LEFT'}
                        options={[
                          { label: '左', value: 'LEFT' },
                          { label: '中', value: 'CENTER' },
                          { label: '右', value: 'RIGHT' },
                        ]}
                        onChange={(v) =>
                          updateField(selectedField.id, { align: v as PdfOverlayField['align'] })
                        }
                      />
                    </>
                  )}
                  <Tooltip title="删除此映射框（Delete）">
                    <Button
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => removeField(selectedField.id)}
                    />
                  </Tooltip>
                </Space>
              )}
            </div>

            {imgError && <Alert type="error" showIcon title={imgError} />}

            {/* 画布滚动区 */}
            <div
              style={{
                flex: 1,
                overflow: 'auto',
                border: '1px solid var(--bp-border, #e5e7eb)',
                borderRadius: 8,
                background: '#eef0f4',
                padding: 16,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'flex-start',
              }}
              onClick={() => setSelectedId(null)}
            >
              {!template?.fileId ? (
                <div style={{ marginTop: 90 }}>
                  <Empty
                    description="请先在左侧上传 Word/WPS 导出的 PDF 底图（如《承诺书》原件）"
                  />
                </div>
              ) : (
                <Spin spinning={imgLoading}>
                  <div
                    ref={stageRef}
                    style={{
                      position: 'relative',
                      display: 'inline-block',
                      boxShadow: '0 4px 18px rgba(0,0,0,0.12)',
                      background: '#fff',
                      userSelect: 'none',
                      lineHeight: 0,
                    }}
                  >
                    <img
                      src={previewImgUrl}
                      alt="PDF底图预览"
                      draggable={false}
                      style={{
                        display: 'block',
                        maxWidth: 640,
                        width: '100%',
                        height: 'auto',
                      }}
                      onLoad={() => {
                        setImgLoading(false);
                        setImgError(null);
                      }}
                      onError={() => {
                        setImgLoading(false);
                        setImgError('PDF 页面预览加载失败，请确认文件未损坏且未加密');
                      }}
                    />

                    {pageFields.map((field) => {
                      const isSel = field.id === selectedId;
                      const isSig =
                        field.sourceType === 'QUESTION' && questionById.get(field.sourceKey)?.isSignature;
                      const sysMeta =
                        field.sourceType === 'SYSTEM'
                          ? SYSTEM_FIELDS.find((s) => s.key === field.sourceKey)
                          : undefined;
                      const previewText = isSig
                        ? `✍ 手写签名（${field.label || '签名'}）`
                        : sysMeta
                          ? sysMeta.sample
                          : field.label || field.sourceKey;

                      return (
                        <div
                          key={field.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(field.id);
                          }}
                          onPointerDown={(e) => startDrag(e, field, 'move')}
                          style={{
                            position: 'absolute',
                            left: `${field.xPct * 100}%`,
                            top: `${field.yPct * 100}%`,
                            width: `${field.wPct * 100}%`,
                            height: `${field.hPct * 100}%`,
                            border: isSel
                              ? '2px solid #1677ff'
                              : isSig
                                ? '1.5px dashed #722ed1'
                                : '1.5px dashed #1677ff',
                            background: isSel
                              ? 'rgba(22, 119, 255, 0.16)'
                              : isSig
                                ? 'rgba(114, 46, 209, 0.10)'
                                : 'rgba(22, 119, 255, 0.08)',
                            borderRadius: 3,
                            cursor: 'move',
                            boxSizing: 'border-box',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent:
                              field.align === 'CENTER'
                                ? 'center'
                                : field.align === 'RIGHT'
                                  ? 'flex-end'
                                  : 'flex-start',
                            padding: '0 4px',
                            overflow: 'hidden',
                            lineHeight: 1.2,
                            fontSize: Math.max(10, Math.min(16, field.fontSize ?? 11)),
                            color: isSig ? '#531dab' : '#0958d9',
                            fontWeight: 500,
                            whiteSpace: 'nowrap',
                          }}
                          title={`${field.label || field.sourceKey}（拖动移动，右下角缩放）`}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {previewText}
                          </span>
                          {/* 右下角缩放手柄 */}
                          <div
                            onPointerDown={(e) => startDrag(e, field, 'resize')}
                            style={{
                              position: 'absolute',
                              right: -1,
                              bottom: -1,
                              width: 10,
                              height: 10,
                              background: isSel ? '#1677ff' : '#69b1ff',
                              cursor: 'nwse-resize',
                              borderTopLeftRadius: 2,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </Spin>
              )}
            </div>
          </div>
        </div>
      </Spin>
    </Modal>
  );
}
