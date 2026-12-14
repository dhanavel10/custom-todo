class TaskAIAnalysis {
  final String source;
  final String model;
  final num urgencyScore;
  final num importanceScore;
  final String reasoning;

  TaskAIAnalysis({
    required this.source,
    required this.model,
    required this.urgencyScore,
    required this.importanceScore,
    required this.reasoning,
  });

  factory TaskAIAnalysis.fromJson(Map<String, dynamic> json) {
    return TaskAIAnalysis(
      source: json['source']?.toString() ?? '',
      model: json['model']?.toString() ?? '',
      urgencyScore: json['urgencyScore'] ?? 0,
      importanceScore: json['importanceScore'] ?? 0,
      reasoning: json['reasoning']?.toString() ?? '',
    );
  }
}

class Task {
  final String id;
  final String userId;
  final String? captureId;
  final String title;
  final String? description;
  final String status;
  final String? priority;
  final String? category;
  final String? urgency;
  final String? importance;
  final String? eisenhowerQuadrant;
  final bool isDeadline;
  final TaskAIAnalysis? aiAnalysis;
  final String? dueAt;
  final String recurrenceType;
  final List<int> recurrenceDays;
  final List<String> recurrenceCompletions;
  final String? completedAt;
  final String createdAt;
  final String updatedAt;

  Task({
    required this.id,
    required this.userId,
    this.captureId,
    required this.title,
    this.description,
    required this.status,
    this.priority,
    this.category,
    this.urgency,
    this.importance,
    this.eisenhowerQuadrant,
    this.isDeadline = false,
    this.aiAnalysis,
    this.dueAt,
    this.recurrenceType = 'NONE',
    this.recurrenceDays = const [],
    this.recurrenceCompletions = const [],
    this.completedAt,
    required this.createdAt,
    required this.updatedAt,
  });

  bool get isCompleted => status == 'COMPLETED';
  bool get isRecurring => recurrenceType != 'NONE';

  bool isCompletedOnDate(String dateKey) {
    if (!isRecurring) return isCompleted;
    return recurrenceCompletions.contains(dateKey);
  }

  /// Weekday index matching JS Date.getDay(): 0 = Sun .. 6 = Sat.
  static int jsWeekday(DateTime d) => d.weekday % 7;

  bool occursOnDate(DateTime date, DateTime? parsedDue) {
    if (!isRecurring) {
      if (parsedDue == null) return false;
      return parsedDue.year == date.year && parsedDue.month == date.month && parsedDue.day == date.day;
    }
    if (parsedDue != null) {
      final startDay = DateTime(parsedDue.year, parsedDue.month, parsedDue.day);
      final targetDay = DateTime(date.year, date.month, date.day);
      if (targetDay.isBefore(startDay)) return false;
    }
    if (recurrenceType == 'DAILY') return true;
    if (recurrenceType == 'WEEKLY') return recurrenceDays.contains(jsWeekday(date));
    return false;
  }

  String? get recurrenceLabel {
    if (recurrenceType == 'DAILY') return 'Daily';
    if (recurrenceType == 'WEEKLY' && recurrenceDays.isNotEmpty) {
      if (recurrenceDays.length == 7) return 'Daily';
      const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return recurrenceDays.map((d) => (d >= 0 && d < 7) ? names[d] : '').where((s) => s.isNotEmpty).join(', ');
    }
    return null;
  }

  factory Task.fromJson(Map<String, dynamic> json) {
    return Task(
      id: json['id']?.toString() ?? '',
      userId: json['userId']?.toString() ?? '',
      captureId: json['captureId']?.toString(),
      title: json['title']?.toString() ?? 'Untitled Task',
      description: json['description']?.toString(),
      status: json['status']?.toString() ?? 'TODO',
      priority: json['priority']?.toString(),
      category: json['category']?.toString(),
      urgency: json['urgency']?.toString(),
      importance: json['importance']?.toString(),
      eisenhowerQuadrant: json['eisenhowerQuadrant']?.toString(),
      isDeadline: json['isDeadline'] == true,
      aiAnalysis: json['aiAnalysis'] != null && json['aiAnalysis'] is Map<String, dynamic>
          ? TaskAIAnalysis.fromJson(json['aiAnalysis'])
          : null,
      dueAt: json['dueAt']?.toString(),
      recurrenceType: json['recurrenceType']?.toString() ?? 'NONE',
      recurrenceDays: (json['recurrenceDays'] as List?)?.map((e) => int.tryParse(e.toString()) ?? -1).where((d) => d >= 0 && d <= 6).toList() ?? const [],
      recurrenceCompletions: (json['recurrenceCompletions'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      completedAt: json['completedAt']?.toString(),
      createdAt: json['createdAt']?.toString() ?? DateTime.now().toIso8601String(),
      updatedAt: json['updatedAt']?.toString() ?? DateTime.now().toIso8601String(),
    );
  }

  Task copyWith({
    String? status,
    String? eisenhowerQuadrant,
    String? completedAt,
  }) {
    return Task(
      id: id,
      userId: userId,
      captureId: captureId,
      title: title,
      description: description,
      status: status ?? this.status,
      priority: priority,
      category: category,
      urgency: urgency,
      importance: importance,
      eisenhowerQuadrant: eisenhowerQuadrant ?? this.eisenhowerQuadrant,
      isDeadline: isDeadline,
      aiAnalysis: aiAnalysis,
      dueAt: dueAt,
      recurrenceType: recurrenceType,
      recurrenceDays: recurrenceDays,
      recurrenceCompletions: recurrenceCompletions,
      completedAt: completedAt ?? this.completedAt,
      createdAt: createdAt,
      updatedAt: updatedAt,
    );
  }
}
