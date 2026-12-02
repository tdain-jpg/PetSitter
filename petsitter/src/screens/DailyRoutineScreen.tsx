import { useState, useEffect, useMemo, useRef } from 'react';
import { safeGoBack } from '../lib/goBack';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  Switch,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Button, Card, Input, Select, ScreenContainer, SwitchRow, TimeField, Icon, IconLabel, speciesIconName } from '../components';
import { PetCareSheet, type PetCareKind } from '../components/PetCareSheet';
import { CheckMark } from '../components/CheckMark';
import { Chevron } from '../components/Chevron';
import { useAuth, useData } from '../contexts';
import { useGuideWithPets } from '../hooks';
import { parseLocalDate, toLocalDateKey } from '../lib/dates';
import { COLORS } from '../constants';
import { showAlert } from '../lib/showAlert';
import { showConfirm } from '../lib/dialogs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';
import { TIME_BLOCKS, buildGeneratedTasks, sortRoutineTasks, formatTaskTime, generalTaskKey } from '../lib/routineTasks';
import type { Guide, Pet, RoutineTask, TaskCompletion, TimeBlock, TaskCategory } from '../types';
import { friendlyError } from '../lib/errors';
import { dataService } from '../services';
import { useLiveRows } from '../lib/useLiveRows';

type Props = NativeStackScreenProps<MainStackParamList, 'DailyRoutine'>;



const TASK_CATEGORIES: { value: TaskCategory; label: string }[] = [
  { value: 'feeding', label: 'Feeding' },
  { value: 'medication', label: 'Medication' },
  { value: 'walk', label: 'Walk' },
  { value: 'play', label: 'Play' },
  { value: 'grooming', label: 'Grooming' },
  { value: 'litter', label: 'Litter' },
  { value: 'water', label: 'Water' },
  { value: 'other', label: 'Other' },
];

const generateId = () => `custom-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

// Both date helpers now live in lib/dates.ts. They were correct here — the
// comments explaining WHY are preserved at the definitions — but a third
// private copy of local-date handling is how MemorialScreen shipped a
// user-visible bug: everyone west of UTC saw deceased dates a day early.
// parseLocalDateKey's only behavioural difference was returning a Date
// unconditionally; parseLocalDate returns null for a malformed key, handled at
// the two call sites below.

export function DailyRoutineScreen({ navigation, route }: Props) {
  const { guideId } = route.params;
  const { user } = useAuth();
  const {
    getTaskCompletions,
    markTaskComplete,
    markTaskIncomplete,
    updateGuide,
  } = useData();

  /**
   * Guide, pets and write-permission all come from one resolver. It matters
   * here for two reasons at once.
   *
   * Reachability: a connected sitter's context arrays hold only their OWN
   * households, so looking the guide up there returned nothing and this screen
   * answered "Guide not found" — to the exact person the screen is for. Ticking
   * boxes is what a sitter account is FOR.
   *
   * Permission: authoring tasks writes to the GUIDE (custom tasks live in
   * guides.daily_routine), which RLS allows only to household members. For a
   * sitter "+ Add Task" is a PATCH matching zero rows, which PostgREST reports
   * as a 406. The old canEdit derived that from the same failed lookup, so it
   * fell through to its not-loaded-yet branch and returned "editable" for
   * precisely the case it existed to catch.
   */
  const { guide, pets: guidePets, loading: guideLoading, canEdit } = useGuideWithPets(guideId);

  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(new Date()));
  const [completions, setCompletions] = useState<TaskCompletion[]>([]);
  const [customTasks, setCustomTasks] = useState<RoutineTask[]>([]);

  // Task ids with a toggle currently in flight — taps on them are ignored so
  // rapid double-taps can't fire duplicate requests.
  const pendingTaskIds = useRef<Set<string>>(new Set());

  // Modal state for adding/editing tasks
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<RoutineTask | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    notes: '',
    time_block: 'morning' as TimeBlock,
    time: '',
    category: 'other' as TaskCategory,
    pet_id: '',
    is_recurring: true,
  });

  // Custom tasks are read out of the resolved guide rather than loaded
  // separately, so they arrive whichever way the guide did.
  useEffect(() => {
    setCustomTasks(guide?.daily_routine?.tasks?.filter((t) => t.is_custom) ?? []);
  }, [guide]);

  useEffect(() => {
    if (guide) {
      loadCompletions();
    }
  }, [selectedDate, guide]);

  const loadCompletions = async () => {
    const data = await getTaskCompletions(guideId, selectedDate);
    setCompletions(data);
  };

  // Live: when the sitter ticks or unticks a task, the owner's checklist
  // changes while they watch, instead of only after they reopen the screen.
  useLiveRows({
    table: 'task_completions',
    column: 'guide_id',
    value: guide ? guideId : null,
    onChange: () => void loadCompletions().catch(() => {}),
    isKnownId: (id) => completions.some((c) => c.id === id),
  });

  // Generate tasks from pet schedules.
  // Derivation lives in lib/routineTasks so the cross-client Today view builds
  // the identical list from the identical inputs. Two copies would drift, and a
  // drifted routine means a sitter is shown a different day than the owner
  // wrote.
  const hiddenKeys = guide?.daily_routine?.hidden_task_keys ?? [];
  const generatedTasks = useMemo(
    () => buildGeneratedTasks(guideId, guidePets, hiddenKeys),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guidePets, guideId, hiddenKeys.join('|')]
  );

  // Feeding and medication tasks are generated from the pet, so editing one
  // opens that pet's feeding or medication sheet (feedback, 2026-10-23: "easily
  // edit a routine and not just add a task").
  const [careSheet, setCareSheet] = useState<{ pet: Pet; kind: PetCareKind } | null>(null);

  // Combine auto-generated and custom tasks
  const allTasks = useMemo(
    () => sortRoutineTasks([...generatedTasks, ...customTasks]),
    [generatedTasks, customTasks]
  );

  // The state a tap just asked for, shown at once while the write is in
  // flight. Dropped when the write settles: on success the real completion
  // row has replaced it, on failure the checkbox falls back to the server's
  // answer and the alert says why.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  const isTaskCompleted = (taskId: string) => {
    if (taskId in optimistic) return optimistic[taskId];
    return completions.some((c) => c.task_id === taskId);
  };

  /**
   * "you" or "your sitter", never a name.
   *
   * completed_by holds a user id (0026), and comparing it to our own is enough
   * to answer the question an owner actually has — did I do this, or did the
   * person I am paying? Resolving it to a name would mean reading auth.users
   * for somebody else, which RLS rightly refuses.
   *
   * Null for rows written before 0026; those say nothing rather than guessing.
   */
  const completedByLabel = (taskId: string): string | null => {
    const who = completions.find((c) => c.task_id === taskId)?.completed_by;
    if (!who) return null;
    if (who === user?.id) return 'you';
    return canEdit ? 'your sitter' : 'the owner';
  };

  // A sitter ticks tasks only on a trip they were asked to take, or for a
  // household with Plus (0048). Checked once so the screen can say so plainly
  // instead of failing on the first tap.
  const [canWork, setCanWork] = useState(true);
  useEffect(() => {
    if (canEdit || !guideId) return;
    let cancelled = false;
    void dataService.canWorkGuide(guideId).then((v) => {
      if (!cancelled) setCanWork(v);
    });
    return () => {
      cancelled = true;
    };
  }, [canEdit, guideId]);

  const handleToggleTask = async (task: RoutineTask) => {
    if (!canEdit && !canWork) {
      showAlert(
        'Not your trip yet',
        "The owner hasn't asked you to take this trip, so tasks can't be ticked off here. Ask them to choose you under \"Pet sitter for this trip\"."
      );
      return;
    }
    // Ignore taps while a toggle for this task is already in flight
    if (pendingTaskIds.current.has(task.id)) return;
    pendingTaskIds.current.add(task.id);

    const isCompleted = isTaskCompleted(task.id);
    setOptimistic((o) => ({ ...o, [task.id]: !isCompleted }));
    try {
      if (isCompleted) {
        await markTaskIncomplete(guideId, task.id, selectedDate);
        setCompletions((prev) => prev.filter((c) => c.task_id !== task.id));
      } else {
        const completion = await markTaskComplete({
          task_id: task.id,
          guide_id: guideId,
          date: selectedDate,
          completed_at: new Date().toISOString(),
          // completed_by is deliberately NOT sent: migration 0026 pins it to
          // auth.uid() in a trigger. Sending one would imply the client's
          // opinion counted, and the person with the most reason to misreport
          // who fed the dog is the person who was supposed to.
        });
        setCompletions((prev) => [
          ...prev.filter((c) => c.task_id !== task.id),
          completion,
        ]);
      }
    } catch (err: any) {
      // Completions are only mutated after a successful write, so dropping
      // the optimistic entry below returns the checkbox to its pre-tap state.
      showAlert('Error', friendlyError(err, 'Failed to update the task. Please try again.'));
    } finally {
      pendingTaskIds.current.delete(task.id);
      setOptimistic((o) => {
        const { [task.id]: _drop, ...rest } = o;
        return rest;
      });
    }
  };

  const changeDate = (offset: number) => {
    // selectedDate is always a key we produced ourselves, so null here would
    // be a bug rather than user input — fall back to today instead of crashing.
    const date = parseLocalDate(selectedDate) ?? new Date();
    date.setDate(date.getDate() + offset);
    setSelectedDate(toLocalDateKey(date));
  };

  const formatDate = (dateStr: string) => {
    const now = new Date();
    const tomorrowDate = new Date(now);
    tomorrowDate.setDate(now.getDate() + 1);
    const yesterdayDate = new Date(now);
    yesterdayDate.setDate(now.getDate() - 1);

    if (dateStr === toLocalDateKey(now)) return 'Today';
    if (dateStr === toLocalDateKey(tomorrowDate)) return 'Tomorrow';
    if (dateStr === toLocalDateKey(yesterdayDate)) return 'Yesterday';

    return (parseLocalDate(dateStr) ?? new Date()).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  // Save custom tasks to guide
  /**
   * Returns false if the write failed, having already told the user why. Every
   * caller must honour that: this used to throw into three un-awaited handlers,
   * so a refused PATCH left the modal open with no error, no close, and an
   * uncaught rejection in the console — the user's only clue that "Add Task"
   * had done nothing was that nothing happened.
   */
  const saveCustomTasks = async (updatedTasks: RoutineTask[]): Promise<boolean> => {
    if (!guide) return false;
    const dailyRoutine = guide.daily_routine || { id: guideId, guide_id: guideId, tasks: [] };
    try {
      await updateGuide(guideId, {
        daily_routine: {
          ...dailyRoutine,
          tasks: updatedTasks,
        },
      });
    } catch (err: any) {
      showAlert('Error', friendlyError(err, "Couldn't save the task. Please try again."));
      return false;
    }
    // Local state only after the write lands, so a failure leaves the list
    // showing what the server actually holds.
    setCustomTasks(updatedTasks);
    return true;
  };

  // Open modal to add new task
  const handleAddTask = () => {
    setEditingTask(null);
    setTaskForm({
      title: '',
      description: '',
      notes: '',
      time_block: 'morning',
      time: '',
      category: 'other',
      pet_id: '',
      is_recurring: true,
    });
    setShowTaskModal(true);
  };

  // Open modal to edit existing task
  const handleEditTask = (task: RoutineTask) => {
    if (!task.is_custom) return; // Can only edit custom tasks
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description || '',
      notes: task.notes || '',
      time_block: task.time_block,
      time: task.time || '',
      category: task.category,
      pet_id: task.pet_id || '',
      is_recurring: task.is_recurring,
    });
    setShowTaskModal(true);
  };

  // Save task from modal
  const handleSaveTask = async () => {
    if (!taskForm.title.trim()) return;

    if (editingTask) {
      // Update existing task
      const updatedTasks = customTasks.map((t) =>
        t.id === editingTask.id
          ? {
              ...t,
              ...taskForm,
              // Empty optional fields must become undefined, not ''. The create
              // branch below already did this; the edit branch spread taskForm
              // raw, so editing a task wrote empty strings back over fields the
              // form had correctly left unset — which is where the stored ''
              // values that broke rendering came from.
              description: taskForm.description || undefined,
              notes: taskForm.notes || undefined,
              time: taskForm.time || undefined,
              pet_id: taskForm.pet_id || undefined,
            }
          : t
      );
      if (!(await saveCustomTasks(updatedTasks))) return;
    } else {
      // Create new task. Order is max(existing)+1 — counting tasks
      // (customTasks.length + generatedTasks.length) could collide with an
      // existing order when the generated count later shrinks, which would
      // make the move up/down swap a no-op.
      const maxOrder = [...generatedTasks, ...customTasks].reduce(
        (max, t) => Math.max(max, t.order),
        -1
      );
      const newTask: RoutineTask = {
        id: generateId(),
        title: taskForm.title,
        description: taskForm.description || undefined,
        notes: taskForm.notes || undefined,
        time_block: taskForm.time_block,
        time: taskForm.time || undefined,
        category: taskForm.category,
        pet_id: taskForm.pet_id || undefined,
        is_recurring: taskForm.is_recurring,
        is_custom: true,
        order: maxOrder + 1,
      };
      if (!(await saveCustomTasks([...customTasks, newTask]))) return;
    }

    setShowTaskModal(false);
  };

  // Delete custom task
  const handleDeleteTask = async (taskId: string) => {
    const task = customTasks.find((t) => t.id === taskId);
    const confirmed = await showConfirm({
      title: 'Delete Task',
      message: task
        ? `Delete "${task.title}"? This cannot be undone.`
        : 'Delete this task? This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;

    const updatedTasks = customTasks.filter((t) => t.id !== taskId);
    await saveCustomTasks(updatedTasks);
  };

  /**
   * Walks, litter and water are generated for every guide with a dog or a cat.
   * Not everyone walks their dog twice a day, so these can be removed; the key
   * is remembered on the guide so they are not built again.
   */
  const saveHiddenKeys = async (keys: string[]) => {
    if (!guide) return;
    const dailyRoutine = guide.daily_routine || { id: guideId, guide_id: guideId, tasks: customTasks };
    try {
      await updateGuide(guideId, { daily_routine: { ...dailyRoutine, hidden_task_keys: keys } });
    } catch (err: any) {
      showAlert('Error', friendlyError(err, "Couldn't update the routine. Please try again."));
    }
  };

  const handleRemoveGeneralTask = async (task: RoutineTask) => {
    const key = generalTaskKey(guideId, task.id);
    if (!key) return;
    const confirmed = await showConfirm({
      title: 'Remove Task',
      message: `Remove "${task.title}" from this routine? You can add it back at the bottom of the list.`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    await saveHiddenKeys([...hiddenKeys, key]);
  };

  const handleEditGeneratedTask = (task: RoutineTask) => {
    const pet = guidePets.find((p) => p.id === task.pet_id);
    if (!pet) return;
    setCareSheet({ pet, kind: task.category === 'medication' ? 'medications' : 'feeding' });
  };

  // Move task up or down within its time block
  const handleMoveTask = async (task: RoutineTask, direction: 'up' | 'down') => {
    if (!task.is_custom) return;

    const blockTasks = customTasks
      .filter((t) => t.time_block === task.time_block)
      .sort((a, b) => a.order - b.order);

    const currentIndex = blockTasks.findIndex((t) => t.id === task.id);
    if (currentIndex === -1) return;

    const newIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= blockTasks.length) return;

    // Reorder within the block, then NORMALIZE orders to sequential values.
    // Swapping raw order values is a no-op when two tasks ended up with the
    // same order (possible when the generated task count changed between
    // creates). Custom orders start after the generated tasks' 0..n-1 range
    // so they keep sorting after them within a time block.
    const reordered = [...blockTasks];
    [reordered[currentIndex], reordered[newIndex]] = [reordered[newIndex], reordered[currentIndex]];
    const base = generatedTasks.length;
    const orderById = new Map(reordered.map((t, i) => [t.id, base + i]));
    const updatedTasks = customTasks.map((t) =>
      orderById.has(t.id) ? { ...t, order: orderById.get(t.id)! } : t
    );

    await saveCustomTasks(updatedTasks);
  };

  const completedCount = allTasks.filter((t) => isTaskCompleted(t.id)).length;
  const totalCount = allTasks.length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  // The resolver holds this true until both the context load and the by-id
  // fallback have had their turn, so "not found" below is an answer, not a race.
  if (guideLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!guide) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-200">
        <Text className="text-xl text-tan-500 mb-4">Guide not found</Text>
        <Button title="Go Back" onPress={() => safeGoBack(navigation)} variant="outline" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cream-200">
      <StatusBar style="dark" />

      {/* Header */}
      <View className="bg-cream-50 border-b border-tan-200">
        <ScreenContainer variant="content">
        <View className="flex-row items-center justify-between px-4 pt-12 pb-2">
          <View className="flex-row items-center">
            <Button title="Back" back onPress={() => safeGoBack(navigation)} variant="outline" />
          </View>
          {canEdit ? (
            <Button title="+ Add Task" onPress={handleAddTask} variant="primary" />
          ) : null}
        </View>

        {/* Every other screen puts a large title under its controls; this one
            went straight from the buttons to the date navigator, so a sitter
            arriving from a link had nothing naming what they were looking at.
            The guide's name rather than a generic label, because "which
            household's routine is this" is the question a sitter actually has
            with several clients open. */}
        <Text className="text-2xl font-bold text-brown-800 px-4 pb-1">
          {guide?.title ? `${guide.title}: routine` : 'Daily Routine'}
        </Text>

        {/* Date Navigator */}
        <View className="flex-row items-center justify-between px-4 py-3">
          <Pressable
            onPress={() => changeDate(-1)}
            className="bg-tan-100 px-4 py-2 rounded-lg items-center justify-center"
            style={{ minWidth: 48, minHeight: 44 }}
            accessibilityRole="button"
            accessibilityLabel="Previous day"
          >
            <Chevron direction="left" color={COLORS.secondary} size={10} />
          </Pressable>
          <Text className="text-lg font-semibold text-brown-800">
            {formatDate(selectedDate)}
          </Text>
          <Pressable
            onPress={() => changeDate(1)}
            className="bg-tan-100 px-4 py-2 rounded-lg items-center justify-center"
            style={{ minWidth: 48, minHeight: 44 }}
            accessibilityRole="button"
            accessibilityLabel="Next day"
          >
            <Chevron direction="right" color={COLORS.secondary} size={10} />
          </Pressable>
        </View>

        {/* Progress Bar */}
        <View className="px-4 pb-4">
          <View className="flex-row justify-between mb-1">
            <Text className="text-tan-500 text-sm">Progress</Text>
            <Text className="text-tan-500 text-sm">
              {completedCount}/{totalCount} ({progressPercent}%)
            </Text>
          </View>
          <View className="bg-tan-200 h-2 rounded-full overflow-hidden">
            <View
              className="bg-primary-500 h-full"
              style={{ width: `${progressPercent}%` }}
            />
          </View>
        </View>
        </ScreenContainer>
      </View>

      <ScrollView className="flex-1 p-4">
        <ScreenContainer variant="content">
        {!canEdit && !canWork ? (
          <View className="bg-warm-50 border border-warm-300 rounded-xl p-4 mb-4">
            <Text className="text-brown-800 font-semibold">Read only</Text>
            <Text className="text-brown-700 leading-6 mt-1">
              The owner hasn&apos;t asked you to take this trip, so you can read the routine but not
              tick it off. Ask them to choose you under &quot;Pet sitter for this trip&quot;.
            </Text>
          </View>
        ) : null}
        {TIME_BLOCKS.map((block) => {
          const blockTasks = allTasks.filter((t) => t.time_block === block.id);
          if (blockTasks.length === 0) return null;

          return (
            <Card key={block.id} className="mb-4">
              <View className="flex-row items-center gap-2 mb-4">
                <Icon name={block.id} size={28} />
                <Text className="text-lg font-semibold text-brown-800">{block.label}</Text>
              </View>

              {blockTasks.map((task, taskIndex) => {
                const completed = isTaskCompleted(task.id);
                const pet = guidePets.find((p) => p.id === task.pet_id);
                const customBlockTasks = blockTasks.filter((t) => t.is_custom);
                const isFirstCustom = task.is_custom && customBlockTasks[0]?.id === task.id;
                const isLastCustom = task.is_custom && customBlockTasks[customBlockTasks.length - 1]?.id === task.id;

                return (
                  <View key={task.id} className="mb-2">
                    <Pressable
                      onPress={() => handleToggleTask(task)}
                      accessibilityRole="checkbox"
                      accessibilityLabel={task.title}
                      accessibilityState={{ checked: completed }}
                      aria-checked={completed}
                      className={`flex-row items-start p-3 rounded-lg border ${
                        completed ? 'bg-primary-50 border-primary-200' : 'bg-cream-50 border-tan-200'
                      }`}
                    >
                      <View className="mr-3">
                        <CheckMark checked={completed} size={26} />
                      </View>
                      <View className="flex-1">
                        <View className="flex-row items-center gap-2">
                          <Text
                            className={`font-medium flex-1 ${
                              completed ? 'text-primary-700 line-through' : 'text-brown-800'
                            }`}
                          >
                            {task.title}
                          </Text>
                          {task.is_custom && (
                            <View className="bg-secondary-100 px-2 py-0.5 rounded">
                              <Text className="text-secondary-700 text-xs">Custom</Text>
                            </View>
                          )}
                        </View>
                        {/* Ternaries, not `&&`. These fields are stored as
                            EMPTY STRINGS by the add-task form, and `'' && …`
                            renders the empty string itself — a bare text node
                            inside a View. On web that is 26 console errors per
                            visit; on native it throws. */}
                        {task.description ? (
                          <Text className={`text-sm ${completed ? 'text-primary-600' : 'text-tan-500'}`}>
                            {task.description}
                          </Text>
                        ) : null}
                        {task.notes ? (
                          <Text className={`text-sm italic ${completed ? 'text-primary-500' : 'text-tan-500'}`}>
                            Note: {task.notes}
                          </Text>
                        ) : null}
                        {task.time ? (
                          <Text className={`text-sm ${completed ? 'text-primary-500' : 'text-tan-500'}`}>
                            {formatTaskTime(task.time)}
                          </Text>
                        ) : null}
                        {/* Only once it's done, and only when we know: rows
                            predating 0026 have no author and say nothing
                            rather than guessing. */}
                        {completed && completedByLabel(task.id) ? (
                          <Text className="text-sm text-primary-500">
                            Done by {completedByLabel(task.id)}
                          </Text>
                        ) : null}
                        {pet && (
                          <IconLabel icon={speciesIconName(pet.species)} size={18} className={`text-sm ${completed ? 'text-primary-500' : 'text-tan-500'}`}>
                            {pet.name}
                          </IconLabel>
                        )}
                      </View>
                    </Pressable>

                    {/* Edit/Delete/Move buttons for custom tasks: owner only;
                        a sitter ticks tasks, they don't author them. */}
                    {task.is_custom && canEdit && (
                      <View className="flex-row justify-end gap-2 mt-1 px-2">
                        {!isFirstCustom && (
                          <Pressable
                            onPress={() => handleMoveTask(task, 'up')}
                            style={{ minHeight: 44, justifyContent: 'center' }}
                            className="bg-tan-100 px-3 rounded"
                            accessibilityRole="button"
                            accessibilityLabel="Move task up"
                          >
                            <Text className="text-xs">↑</Text>
                          </Pressable>
                        )}
                        {!isLastCustom && (
                          <Pressable
                            onPress={() => handleMoveTask(task, 'down')}
                            style={{ minHeight: 44, justifyContent: 'center' }}
                            className="bg-tan-100 px-3 rounded"
                            accessibilityRole="button"
                            accessibilityLabel="Move task down"
                          >
                            <Text className="text-xs">↓</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => handleEditTask(task)}
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          className="bg-secondary-100 px-3 rounded"
                          accessibilityRole="button"
                          accessibilityLabel="Edit task"
                        >
                          <Text className="text-secondary-600 text-xs">Edit</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => handleDeleteTask(task.id)}
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          className="bg-accent-100 px-3 rounded"
                          accessibilityRole="button"
                          accessibilityLabel="Delete task"
                        >
                          <Text className="text-accent-600 text-xs">Delete</Text>
                        </Pressable>
                      </View>
                    )}

                    {/* Generated tasks, owner only. Feeding and medication are
                        edited on the pet; walks, litter and water can be removed. */}
                    {!task.is_custom && canEdit && (pet || generalTaskKey(guideId, task.id)) ? (
                      <View className="flex-row justify-end gap-2 mt-1 px-2">
                        {pet && (task.category === 'feeding' || task.category === 'medication') ? (
                          <Pressable
                            onPress={() => handleEditGeneratedTask(task)}
                            style={{ minHeight: 44, justifyContent: 'center' }}
                            className="bg-secondary-100 px-3 rounded"
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${pet.name}'s ${task.category === 'medication' ? 'medications' : 'feeding'}`}
                          >
                            <Text className="text-secondary-600 text-xs">Edit</Text>
                          </Pressable>
                        ) : null}
                        {generalTaskKey(guideId, task.id) ? (
                          <Pressable
                            onPress={() => handleRemoveGeneralTask(task)}
                            style={{ minHeight: 44, justifyContent: 'center' }}
                            className="bg-accent-100 px-3 rounded"
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${task.title}`}
                          >
                            <Text className="text-accent-600 text-xs">Remove</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          );
        })}

        {canEdit && hiddenKeys.length > 0 ? (
          <View className="items-center mb-4">
            <Button
              title={`Add back ${hiddenKeys.length} removed ${hiddenKeys.length === 1 ? 'task' : 'tasks'}`}
              onPress={() => saveHiddenKeys([])}
              variant="outline"
            />
          </View>
        ) : null}

        {allTasks.length === 0 && (
          <Card className="items-center py-8">
            <Icon name="guide" size={60} style={{ marginBottom: 16 }} />
            <Text className="text-xl font-semibold text-brown-800 mb-2">No Tasks</Text>
            <Text className="text-tan-500 text-center mb-4">
              {canEdit
                ? 'Add feeding schedules and medications to your pets, or create custom tasks.'
                : "This guide's owner hasn't added any tasks yet."}
            </Text>
            {canEdit ? (
              <Button title="+ Add Custom Task" onPress={handleAddTask} variant="primary" />
            ) : null}
          </Card>
        )}
        </ScreenContainer>
      </ScrollView>

      {/* Add/Edit Task Modal */}
      <Modal
        visible={showTaskModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowTaskModal(false)}
      >
        <View className="flex-1 justify-end bg-black/50">
          {/* Width-capped inline (not via ScreenContainer): max-h-[85%] must stay
              relative to the flex-1 overlay for the sheet to scroll correctly. */}
          <View
            className="bg-cream-50 rounded-t-3xl p-6 max-h-[85%] w-full self-center"
            style={{ maxWidth: 520 }}
          >
            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="flex-row justify-between items-center mb-6">
                <Text className="text-xl font-bold text-brown-800">
                  {editingTask ? 'Edit Task' : 'Add Custom Task'}
                </Text>
                <Pressable
                  onPress={() => setShowTaskModal(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close task modal"
                  style={{ minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}
                >
                  <Icon name="close" size={22} />
                </Pressable>
              </View>

              {/* Task Title */}
              <Input
                label="Task Title *"
                value={taskForm.title}
                onChangeText={(text) => setTaskForm((f) => ({ ...f, title: text }))}
                placeholder="e.g., Give treats"
                autoCapitalize="sentences"
              />

              {/* Description */}
              <Input
                label="Description"
                value={taskForm.description}
                onChangeText={(text) => setTaskForm((f) => ({ ...f, description: text }))}
                placeholder="Brief description of the task"
                autoCapitalize="sentences"
                multiline
                numberOfLines={2}
              />

              {/* Notes */}
              <Input
                label="Notes"
                value={taskForm.notes}
                onChangeText={(text) => setTaskForm((f) => ({ ...f, notes: text }))}
                placeholder="Additional notes for the sitter"
                autoCapitalize="sentences"
                multiline
                numberOfLines={2}
              />

              {/* Time Block */}
              <Select
                label="Time Block *"
                value={taskForm.time_block}
                onValueChange={(value) => setTaskForm((f) => ({ ...f, time_block: value as TimeBlock }))}
                options={TIME_BLOCKS.map((tb) => ({ value: tb.id, label: `${tb.icon} ${tb.label}` }))}
              />

              {/* Specific Time */}
              <TimeField
                label="Specific Time (optional)"
                value={taskForm.time}
                onChange={(text) => setTaskForm((f) => ({ ...f, time: text }))}
                defaultToNoon={false}
              />

              {/* Category */}
              <Select
                label="Category"
                value={taskForm.category}
                onValueChange={(value) => setTaskForm((f) => ({ ...f, category: value as TaskCategory }))}
                options={TASK_CATEGORIES}
              />

              {/* Pet Selection */}
              {guidePets.length > 0 && (
                <Select
                  label="For Pet (optional)"
                  value={taskForm.pet_id}
                  onValueChange={(value) => setTaskForm((f) => ({ ...f, pet_id: value }))}
                  options={[
                    { value: '', label: 'General (no specific pet)' },
                    ...guidePets.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                />
              )}

              {/* Is Recurring */}
              <SwitchRow
                label="Daily Recurring Task"
                value={taskForm.is_recurring}
                onValueChange={(value) => setTaskForm((f) => ({ ...f, is_recurring: value }))}
                trackColor={{ false: COLORS.border, true: COLORS.primary100 }}
                thumbColor={taskForm.is_recurring ? COLORS.primary : COLORS.tan}
                className="mb-6"
              />

              {/* Action Buttons */}
              <View className="gap-3">
                <Button
                  title={editingTask ? 'Save Changes' : 'Add Task'}
                  onPress={handleSaveTask}
                  variant="primary"
                  disabled={!taskForm.title.trim()}
                />
                <Button
                  title="Cancel"
                  onPress={() => setShowTaskModal(false)}
                  variant="outline"
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {canEdit ? (
        <PetCareSheet
          pet={careSheet?.pet ?? null}
          kind={careSheet?.kind ?? 'feeding'}
          visible={careSheet !== null}
          onClose={() => setCareSheet(null)}
        />
      ) : null}
    </View>
  );
}
