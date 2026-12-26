// 编辑器离开拦截、自动保存跳转与快捷键 Hook。
import { useEffect, type MutableRefObject } from 'react';
import { Button, Modal, Space } from 'antd';
import { useBlocker, useNavigate } from 'react-router-dom';
import { appMessage as message, appModal } from '../../utils/antdFeedback';
import { updateProject } from '../../api';
import type { ProjectSetting } from '../../schema/project';
import type { SurveySchema } from '../../schema/types';
import { normalizeSchema } from '../../designer/defaults';

export interface UseEditorLeaveGuardOptions {
  id: string;
  name: string;
  survey: SurveySchema;
  setting: ProjectSetting;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  save: () => void | Promise<void>;
  setSaving: (saving: boolean) => void;
  baselineRef: MutableRefObject<string>;
  skipBlockRef: MutableRefObject<boolean>;
  leaveToRef: MutableRefObject<() => void>;
}

export function useEditorLeaveGuard(opts: UseEditorLeaveGuardOptions) {
  const {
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
  } = opts;
  const navigate = useNavigate();

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        void save();
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      const typing =
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
      if (typing) return;
      if (key === 'z' && !event.shiftKey && canUndo) {
        event.preventDefault();
        undo();
      } else if ((key === 'y' || (key === 'z' && event.shiftKey)) && canRedo) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canUndo, canRedo, undo, redo, save]);

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate(setting.mode === 'survey' ? '/survey/list' : '/teaching/exam', { replace: true });
  };

  const leaveTo = async (target?: string) => {
    const action = () => {
      skipBlockRef.current = true;
      if (target) navigate(target);
      else goBack();
      window.setTimeout(() => {
        skipBlockRef.current = false;
      }, 0);
    };
    if (!dirty) {
      action();
      return;
    }
    setSaving(true);
    try {
      await updateProject({ id, name, survey: normalizeSchema(survey), setting });
      baselineRef.current = JSON.stringify({ name, survey });
      message.success('已自动保存');
      action();
    } catch (e) {
      message.error('保存失败，已留在当前页：' + (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const blocker = useBlocker(() => dirty && !skipBlockRef.current);
  leaveToRef.current = () => void leaveTo();

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    appModal.confirm({
      title: '有未保存的修改',
      content: '离开前是否保存当前问卷/试卷的改动？',
      okText: '保存并离开',
      cancelText: '留在此页',
      footer: (_, { OkBtn, CancelBtn }) => (
        <Space>
          <CancelBtn />
          <Button
            danger
            onClick={() => {
              Modal.destroyAll();
              blocker.proceed();
            }}
          >
            放弃修改
          </Button>
          <OkBtn />
        </Space>
      ),
      onCancel: () => blocker.reset(),
      onOk: async () => {
        try {
          await updateProject({ id, name, survey: normalizeSchema(survey), setting });
          baselineRef.current = JSON.stringify({ name, survey });
          message.success('已保存');
          blocker.proceed();
        } catch (e) {
          message.error('保存失败：' + (e as Error).message);
          blocker.reset();
        }
      },
    });
  }, [blocker, id, name, survey, setting, baselineRef]);

  return { leaveTo };
}
