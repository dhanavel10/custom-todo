import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../models/task.dart';
import '../services/api_service.dart';
import '../services/notification_service.dart';
import '../theme/app_theme.dart';
import '../theme/quadrants.dart';
import '../widgets/task_card.dart';
import '../widgets/ui.dart';

class DayPlannerScreen extends StatefulWidget {
  const DayPlannerScreen({super.key});

  @override
  State<DayPlannerScreen> createState() => DayPlannerScreenState();
}

class DayPlannerScreenState extends State<DayPlannerScreen> {
  DateTime _selectedDate = DateTime.now();
  List<Task> _allTasks = [];
  bool _isLoading = true;
  bool _dragging = false;

  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    if (_allTasks.isEmpty) setState(() => _isLoading = true);
    try {
      final tasks = await ApiService().fetchTasks();
      NotificationService().syncScheduledTaskNotifications(tasks);
      if (mounted) {
        setState(() {
          _allTasks = tasks;
          _isLoading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  bool _isSameDay(DateTime a, DateTime b) => a.year == b.year && a.month == b.month && a.day == b.day;

  List<Task> _getTasksForDate(DateTime date) {
    return _allTasks.where((t) {
      if (t.status == 'ARCHIVED') return false;
      if (t.isRecurring) {
        return t.occursOnDate(date, parseDate(t.dueAt));
      }
      if (t.dueAt == null) {
        // Undated tasks surface on today (as "Anytime"), matching the previous behaviour
        return _isSameDay(date, DateTime.now());
      }
      final d = parseDate(t.dueAt);
      return d != null && _isSameDay(d, date);
    }).toList();
  }

  void _showAddForDay() {
    final isToday = _isSameDay(_selectedDate, DateTime.now());
    showAppSheet(
      context,
      (ctx) => _PlannerAddSheet(
        initialDate: _selectedDate,
        isToday: isToday,
        onSubmit: ({
          required String title,
          required DateTime scheduledAt,
          required String recurrenceType,
          required List<int> recurrenceDays,
        }) async {
          await ApiService().createTask(
            title: title,
            dueAt: scheduledAt.toUtc().toIso8601String(),
            recurrenceType: recurrenceType,
            recurrenceDays: recurrenceDays,
          );
          await refresh();
        },
      ),
    );
  }

  Future<void> _moveToDay(Task task, DateTime day) async {
    final cur = parseDate(task.dueAt);
    final target = DateTime(day.year, day.month, day.day, cur?.hour ?? 12, cur?.minute ?? 0);
    HapticFeedback.mediumImpact();
    await ApiService().updateTaskDueAt(task.id, target);
    if (mounted) showToast(context, 'Moved to ${DateFormat('EEE, MMM d').format(target)}', icon: Icons.event_repeat_rounded, color: context.palette.primary);
    refresh();
  }

  Future<void> _reschedule(Task task, DateTime? to) async {
    await ApiService().updateTaskDueAt(task.id, to);
    if (mounted) showToast(context, to == null ? 'Date removed' : 'Rescheduled to ${formatDue(to)}', icon: Icons.event_repeat_rounded, color: context.palette.primary);
    refresh();
  }

  Widget _card(Task t, String? time, String dateKey) {
    final doneForDay = t.isCompletedOnDate(dateKey);
    final card = TaskCard(
      task: t,
      timeLabel: time,
      isCompletedOverride: doneForDay,
      longPressOpensDetails: false,
      onToggle: (done) async {
        await ApiService().toggleTaskComplete(t.id, done == true, dateKey: t.isRecurring ? dateKey : null);
        refresh();
      },
      onMoveQuadrant: (q) async {
        await ApiService().moveTaskQuadrant(t.id, q);
        refresh();
      },
      onDelete: () async {
        await ApiService().deleteTask(t.id);
        refresh();
      },
      onReschedule: (d) => _reschedule(t, d),
    );
    if (doneForDay) return card;
    return LongPressDraggable<Task>(
      data: t,
      hapticFeedbackOnStart: true,
      onDragStarted: () => setState(() => _dragging = true),
      onDragEnd: (_) => setState(() => _dragging = false),
      feedback: _DragFeedback(task: t),
      childWhenDragging: Opacity(opacity: 0.35, child: card),
      child: card,
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final now = DateTime.now();
    final days = List.generate(7, (i) => DateTime(now.year, now.month, now.day).add(Duration(days: i)));
    final dayTasks = _getTasksForDate(_selectedDate);
    final selectedDateKey = DateFormat('yyyy-MM-dd').format(_selectedDate);
    final completedCount = dayTasks.where((t) => t.isCompletedOnDate(selectedDateKey)).length;
    final totalCount = dayTasks.length;
    final progress = totalCount > 0 ? completedCount / totalCount : 0.0;

    final groups = <String, List<Task>>{'Morning': [], 'Afternoon': [], 'Evening': [], 'Anytime': []};
    for (final t in dayTasks) {
      final d = parseDate(t.dueAt);
      if (d == null) {
        groups['Anytime']!.add(t);
      } else if (d.hour < 12) {
        groups['Morning']!.add(t);
      } else if (d.hour < 17) {
        groups['Afternoon']!.add(t);
      } else {
        groups['Evening']!.add(t);
      }
    }
    for (final g in groups.values) {
      g.sort((a, b) => (parseDate(a.dueAt) ?? DateTime(2100)).compareTo(parseDate(b.dueAt) ?? DateTime(2100)));
    }
    const groupIcons = {'Morning': Icons.wb_sunny_outlined, 'Afternoon': Icons.wb_twilight_rounded, 'Evening': Icons.nights_stay_outlined, 'Anytime': Icons.all_inclusive_rounded};

    return Column(children: [
      // 7-day ribbon — also a drop target for rescheduling
      SizedBox(
        height: 84,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          itemCount: days.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (context, idx) {
            final day = days[idx];
            final dayKey = DateFormat('yyyy-MM-dd').format(day);
            final count = _getTasksForDate(day).where((t) => !t.isCompletedOnDate(dayKey)).length;
            return DragTarget<Task>(
              onWillAcceptWithDetails: (d) => !_isSameDay(parseDate(d.data.dueAt) ?? DateTime(1900), day),
              onAcceptWithDetails: (d) => _moveToDay(d.data, day),
              builder: (context, cand, _) => _DayPill(
                day: day,
                isToday: _isSameDay(day, now),
                selected: _isSameDay(day, _selectedDate),
                count: count,
                hovering: cand.isNotEmpty,
                dragging: _dragging,
                onTap: () {
                  HapticFeedback.selectionClick();
                  setState(() => _selectedDate = day);
                },
              ),
            );
          },
        ),
      ),

      // Selected day summary
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
        child: Row(children: [
          Expanded(
            child: AnimatedSwitcher(
              duration: Motion.base,
              child: Column(key: ValueKey(_selectedDate.day), crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_isSameDay(_selectedDate, now) ? 'Today' : DateFormat('EEEE').format(_selectedDate), style: AppType.display(p.text).copyWith(fontSize: 26)),
                Text(
                  '${DateFormat('MMMM d').format(_selectedDate)} · ${totalCount == 0 ? 'nothing planned' : '$completedCount of $totalCount done'}',
                  style: AppType.caption(p.text2),
                ),
              ]),
            ),
          ),
          ProgressRing(
            value: progress,
            size: 54,
            stroke: 5.5,
            color: progress == 1 ? p.green : p.primary,
            center: Text('${(progress * 100).round()}%', style: AppType.number(p.text, size: 13)),
          ),
        ]),
      ),

      AnimatedSize(
        duration: Motion.base,
        child: _dragging
            ? Container(
                margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(color: p.primarySoft, borderRadius: BorderRadius.circular(Radii.md)),
                child: Row(children: [
                  Icon(Icons.pan_tool_alt_rounded, size: 16, color: p.primaryText),
                  const SizedBox(width: 8),
                  Text('Drop on a day above to reschedule', style: AppType.caption(p.primaryText).copyWith(fontWeight: FontWeight.w600)),
                ]),
              )
            : const SizedBox(width: double.infinity),
      ),

      Expanded(
        child: _isLoading
            ? const SkeletonList(rows: 4)
            : RefreshIndicator(
                onRefresh: refresh,
                child: dayTasks.isEmpty
                    ? ListView(children: [
                        const SizedBox(height: 24),
                        EmptyState(
                          icon: Icons.event_available_rounded,
                          title: 'A clear day',
                          message: 'Nothing is scheduled. Add something, or long-press a task on another day and drop it here.',
                          action: FilledButton.icon(onPressed: _showAddForDay, icon: const Icon(Icons.add_rounded, size: 18), label: const Text('Add task for this day')),
                        ),
                      ])
                    : ListView(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 110),
                        children: [
                          for (final e in groups.entries)
                            if (e.value.isNotEmpty) ...[
                              SectionLabel(e.key, icon: groupIcons[e.key], count: e.value.length),
                              for (final t in e.value) _card(t, parseDate(t.dueAt) == null ? null : DateFormat('h:mm a').format(parseDate(t.dueAt)!), selectedDateKey),
                            ],
                          const SizedBox(height: 10),
                          Pressable(
                            onTap: _showAddForDay,
                            child: Container(
                              height: 50,
                              decoration: BoxDecoration(borderRadius: BorderRadius.circular(Radii.lg), border: Border.all(color: p.borderStrong)),
                              child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                                Icon(Icons.add_rounded, color: p.primaryText, size: 20),
                                const SizedBox(width: 8),
                                Text('Add task for this day', style: AppType.card(p.text2).copyWith(fontSize: 13.5)),
                              ]),
                            ),
                          ),
                          const SizedBox(height: 10),
                          Center(child: Text('Tip: long-press a task and drop it on a day to move it', style: AppType.meta(p.text3))),
                        ],
                      ),
              ),
      ),
    ]);
  }
}

class _DayPill extends StatelessWidget {
  final DateTime day;
  final bool isToday;
  final bool selected;
  final int count;
  final bool hovering;
  final bool dragging;
  final VoidCallback onTap;
  const _DayPill({required this.day, required this.isToday, required this.selected, required this.count, required this.hovering, required this.dragging, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final fg = selected ? p.bg : p.text;
    return Semantics(
      selected: selected,
      button: true,
      label: '${DateFormat('EEEE d').format(day)}, $count open',
      child: Pressable(
        onTap: onTap,
        child: AnimatedScale(
          scale: hovering ? 1.08 : 1,
          duration: Motion.base,
          curve: Motion.spring,
          child: AnimatedContainer(
            duration: Motion.base,
            curve: Motion.out,
            width: 54,
            decoration: BoxDecoration(
              color: hovering ? p.primarySoft : (selected ? p.text : p.surface),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: hovering ? p.primary : (dragging ? p.primary.withValues(alpha: 0.4) : (isToday && !selected ? p.primary : p.borderSubtle)), width: hovering || (isToday && !selected) ? 1.5 : 1),
              boxShadow: selected ? [BoxShadow(color: Colors.black.withValues(alpha: p.isDark ? 0.4 : 0.15), blurRadius: 10, offset: const Offset(0, 4))] : null,
            ),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Text(isToday ? 'TODAY' : DateFormat('E').format(day).toUpperCase(), style: AppType.eyebrow(selected ? p.bg.withValues(alpha: 0.75) : (isToday ? p.primaryText : p.text3)).copyWith(fontSize: 9.5, letterSpacing: 0.6)),
              const SizedBox(height: 2),
              Text('${day.day}', style: AppType.number(fg, size: 19)),
              const SizedBox(height: 3),
              SizedBox(
                height: 5,
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  for (var i = 0; i < count.clamp(0, 3); i++)
                    Container(margin: const EdgeInsets.symmetric(horizontal: 1), width: 4.5, height: 4.5, decoration: BoxDecoration(shape: BoxShape.circle, color: selected ? p.bg.withValues(alpha: 0.8) : p.primary)),
                ]),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _DragFeedback extends StatelessWidget {
  final Task task;
  const _DragFeedback({required this.task});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final q = quadrantFor(task.eisenhowerQuadrant);
    return Material(
      color: Colors.transparent,
      child: Transform.rotate(
        angle: -0.03,
        child: Container(
          width: MediaQuery.of(context).size.width * 0.72,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: p.surface,
            borderRadius: BorderRadius.circular(Radii.lg),
            border: Border.all(color: p.primary, width: 1.5),
            boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.22), blurRadius: 24, offset: const Offset(0, 10))],
          ),
          child: Row(children: [
            Container(width: 4, height: 28, decoration: BoxDecoration(color: q?.colorOf(p) ?? p.primary, borderRadius: BorderRadius.circular(2))),
            const SizedBox(width: 10),
            Expanded(child: Text(task.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppType.card(p.text))),
            Icon(Icons.open_with_rounded, size: 18, color: p.primaryText),
          ]),
        ),
      ),
    );
  }
}

class _PlannerAddSheet extends StatefulWidget {
  final DateTime initialDate;
  final bool isToday;
  final Future<void> Function({
    required String title,
    required DateTime scheduledAt,
    required String recurrenceType,
    required List<int> recurrenceDays,
  }) onSubmit;

  const _PlannerAddSheet({
    required this.initialDate,
    required this.isToday,
    required this.onSubmit,
  });

  @override
  State<_PlannerAddSheet> createState() => _PlannerAddSheetState();
}

class _PlannerAddSheetState extends State<_PlannerAddSheet> {
  final _ctrl = TextEditingController();
  late TimeOfDay _time;
  String _recurrenceType = 'NONE';
  late List<int> _recurrenceDays;
  bool _saving = false;
  String? _error;

  static const _dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  @override
  void initState() {
    super.initState();
    _time = const TimeOfDay(hour: 9, minute: 0);
    _recurrenceDays = [Task.jsWeekday(widget.initialDate)];
    _ctrl.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _pickTime() async {
    final picked = await showTimePicker(context: context, initialTime: _time);
    if (picked != null && mounted) {
      setState(() => _time = picked);
    }
  }

  Future<void> _submit() async {
    final title = _ctrl.text.trim();
    if (title.isEmpty || _saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    final scheduledAt = DateTime(
      widget.initialDate.year,
      widget.initialDate.month,
      widget.initialDate.day,
      _time.hour,
      _time.minute,
    );
    try {
      await widget.onSubmit(
        title: title,
        scheduledAt: scheduledAt,
        recurrenceType: _recurrenceType,
        recurrenceDays: _recurrenceType == 'WEEKLY' ? _recurrenceDays : const [],
      );
      if (mounted) Navigator.pop(context);
    } catch (_) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = 'Could not add the task. Check your connection.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final formattedTime = _time.format(context);
    return SheetScaffold(
      title: widget.isToday ? 'Add to today' : 'Add to ${DateFormat('EEE, MMM d').format(widget.initialDate)}',
      subtitle: 'Schedule a one-time or daily routine task',
      icon: Icons.event_available_rounded,
      iconColor: p.primary,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        TextField(
          controller: _ctrl,
          autofocus: true,
          enabled: !_saving,
          textInputAction: TextInputAction.done,
          textCapitalization: TextCapitalization.sentences,
          style: AppType.body(p.text).copyWith(fontSize: 16),
          decoration: InputDecoration(
            hintText: 'What needs to get done?',
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.md), borderSide: BorderSide(color: p.primary, width: 1.6)),
          ),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 12),
        Row(children: [
          Icon(Icons.access_time_rounded, size: 17, color: p.text3),
          const SizedBox(width: 8),
          Text('Time', style: AppType.caption(p.text2).copyWith(fontWeight: FontWeight.w600)),
          const Spacer(),
          ActionChip(
            avatar: Icon(Icons.schedule_rounded, size: 16, color: p.primaryText),
            label: Text(formattedTime, style: AppType.caption(p.primaryText).copyWith(fontWeight: FontWeight.w700)),
            backgroundColor: p.primarySoft,
            side: BorderSide(color: p.primary.withValues(alpha: 0.3)),
            onPressed: _saving ? null : _pickTime,
          ),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Icon(Icons.repeat_rounded, size: 17, color: p.text3),
          const SizedBox(width: 8),
          Text('Repeat', style: AppType.caption(p.text2).copyWith(fontWeight: FontWeight.w600)),
        ]),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final opt in [
            ('NONE', widget.isToday ? 'Today only' : 'This day'),
            ('DAILY', 'Daily'),
            ('WEEKLY', 'Select days'),
          ])
            ChoiceChip(
              label: Text(opt.$2),
              selected: _recurrenceType == opt.$1,
              onSelected: _saving
                  ? null
                  : (_) {
                      HapticFeedback.selectionClick();
                      setState(() {
                        _recurrenceType = opt.$1;
                        if (_recurrenceType == 'WEEKLY' && _recurrenceDays.isEmpty) {
                          _recurrenceDays = [Task.jsWeekday(widget.initialDate)];
                        }
                      });
                    },
            ),
        ]),
        if (_recurrenceType == 'WEEKLY') ...[
          const SizedBox(height: 10),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (var i = 0; i < 7; i++)
              FilterChip(
                label: Text(_dayNames[i]),
                selected: _recurrenceDays.contains(i),
                onSelected: _saving
                    ? null
                    : (sel) {
                        HapticFeedback.selectionClick();
                        setState(() {
                          if (sel) {
                            _recurrenceDays = [..._recurrenceDays, i]..sort();
                          } else if (_recurrenceDays.length > 1) {
                            _recurrenceDays = _recurrenceDays.where((d) => d != i).toList();
                          }
                        });
                      },
              ),
          ]),
        ],
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: AppType.caption(p.coral))),
        const SizedBox(height: 16),
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: p.primary),
          onPressed: _ctrl.text.trim().isEmpty || _saving ? null : _submit,
          icon: _saving
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : const Icon(Icons.add_rounded, size: 20),
          label: Text(_recurrenceType == 'NONE' ? 'Add task' : 'Add routine task'),
        ),
      ]),
    );
  }
}
