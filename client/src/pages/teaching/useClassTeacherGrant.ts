// 班级任课老师授权弹窗状态与接口操作 Hook。
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, post } from '../../api';
import type { ClassNode } from './classTreeHelpers';

export interface ClassTeacherGrant {
  id: string;
  userId?: string;
  userName?: string;
  deptName?: string;
  accessLevel?: number;
  createAt?: string;
}

export interface ClassTeacherOption {
  id: string;
  name?: string;
  username?: string;
  deptName?: string;
}

interface MessageLike {
  success: (content: string) => void;
  warning: (content: string) => void;
  error: (content: string) => void;
}

export function useClassTeacherGrant(selected: ClassNode | undefined, message: MessageLike) {
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantSaving, setGrantSaving] = useState(false);
  const [teacherPickerOpen, setTeacherPickerOpen] = useState(false);
  const [teachers, setTeachers] = useState<ClassTeacherGrant[]>([]);
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [options, setOptions] = useState<ClassTeacherOption[]>([]);
  const [optionLoading, setOptionLoading] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [grantAccessLevel, setGrantAccessLevel] = useState<number>(1);
  const optionTimer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      if (optionTimer.current !== undefined) window.clearTimeout(optionTimer.current);
    },
    [],
  );

  const loadTeachers = useCallback(
    async (deptId: string) => {
      setTeacherLoading(true);
      try {
        const list = await get<ClassTeacherGrant[]>('/api/teaching/classes/teachers', { deptId });
        setTeachers(Array.isArray(list) ? list : []);
      } catch (e) {
        message.error((e as Error).message || '读取已授权任课老师失败');
        setTeachers([]);
      } finally {
        setTeacherLoading(false);
      }
    },
    [message],
  );

  const loadTeacherOptions = useCallback(
    async (kw?: string) => {
      setOptionLoading(true);
      try {
        const list = await get<ClassTeacherOption[]>('/api/teaching/classes/teacher-options', { keyword: kw });
        setOptions(Array.isArray(list) ? list : []);
      } catch (e) {
        message.error((e as Error).message || '读取老师列表失败');
        setOptions([]);
      } finally {
        setOptionLoading(false);
      }
    },
    [message],
  );

  const searchTeacherOptions = (kw: string) => {
    if (optionTimer.current !== undefined) window.clearTimeout(optionTimer.current);
    optionTimer.current = window.setTimeout(() => {
      void loadTeacherOptions(kw);
    }, 250);
  };

  const openGrantModal = () => {
    if (!selected) return;
    setSelectedUserIds([]);
    setGrantAccessLevel(1);
    setGrantOpen(true);
    void loadTeachers(selected.id);
    void loadTeacherOptions('');
  };

  const closeGrantModal = () => {
    setGrantOpen(false);
    setSelectedUserIds([]);
  };

  const removeTeacher = async (row: ClassTeacherGrant) => {
    if (!selected) return;
    try {
      await post('/api/teaching/classes/partner/delete', { deptId: selected.id, id: row.id });
      message.success('已取消 ' + (row.userName || '该老师') + ' 的查看权限');
      await loadTeachers(selected.id);
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  const submitGrant = async () => {
    if (!selected || grantSaving) return;
    if (selectedUserIds.length === 0) {
      message.warning('请先选择要授权的老师');
      return;
    }
    setGrantSaving(true);
    try {
      await post('/api/teaching/classes/partner/create', {
        deptId: selected.id,
        userIds: selectedUserIds,
        accessLevel: grantAccessLevel,
      });
      message.success(
        '已授权 ' + selectedUserIds.length + ' 位老师（' + (grantAccessLevel === 2 ? '可管理' : '只读') + '）',
      );
      setSelectedUserIds([]);
      await Promise.all([loadTeachers(selected.id), loadTeacherOptions('')]);
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setGrantSaving(false);
    }
  };

  const updateTeacherLevel = async (row: ClassTeacherGrant) => {
    if (!selected) return;
    const next = row.accessLevel === 2 ? 1 : 2;
    try {
      await post('/api/teaching/classes/partner/update', {
        deptId: selected.id,
        id: row.id,
        accessLevel: next,
      });
      message.success('已把「' + (row.userName || '该老师') + '」设为' + (next === 2 ? '可管理' : '只读'));
      await loadTeachers(selected.id);
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  return {
    grantOpen,
    grantSaving,
    teacherPickerOpen,
    setTeacherPickerOpen,
    teachers,
    teacherLoading,
    options,
    optionLoading,
    selectedUserIds,
    setSelectedUserIds,
    grantAccessLevel,
    setGrantAccessLevel,
    searchTeacherOptions,
    openGrantModal,
    closeGrantModal,
    removeTeacher,
    submitGrant,
    updateTeacherLevel,
  };
}
