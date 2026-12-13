import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme/app_theme.dart';
import 'ui.dart';

/// Saves the exported JSON backup to a local file (when supported) and
/// presents a preview dialog with Copy JSON & file location details.
Future<void> showExportResultDialog(
  BuildContext context, {
  required String jsonText,
  required String filename,
}) async {
  String? savedPath;
  if (!kIsWeb) {
    try {
      final candidates = <Directory>[
        if (Platform.isAndroid) Directory('/storage/emulated/0/Download'),
        Directory.systemTemp,
      ];
      for (final dir in candidates) {
        if (await dir.exists()) {
          final file = File('${dir.path}/$filename');
          await file.writeAsString(jsonText);
          savedPath = file.path;
          break;
        }
      }
    } catch (_) {
      // Fallback gracefully if storage isn't writable
    }
  }

  String prettyJson = jsonText;
  int taskCount = 0;
  int noteCount = 0;
  int captureCount = 0;
  String? accountLabel;

  try {
    final decoded = jsonDecode(jsonText);
    if (decoded is Map<String, dynamic>) {
      prettyJson = const JsonEncoder.withIndent('  ').convert(decoded);
      taskCount = (decoded['tasks'] as List?)?.length ?? 0;
      noteCount = (decoded['notes'] as List?)?.length ?? 0;
      captureCount = (decoded['captures'] as List?)?.length ?? 0;
      final user = decoded['user'] as Map<String, dynamic>?;
      accountLabel = (user?['email'] ?? user?['username'])?.toString();
    }
  } catch (_) {}

  if (!context.mounted) return;
  final p = context.palette;

  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: p.soft(p.green),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(Icons.download_done_rounded, color: p.green, size: 20),
          ),
          const SizedBox(width: 10),
          const Expanded(child: Text('Export Ready')),
        ],
      ),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (accountLabel != null)
              Text('Account: $accountLabel', style: AppType.caption(p.text2).copyWith(fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                Tag('$taskCount tasks', color: p.primary),
                Tag('$noteCount notes', color: p.teal),
                Tag('$captureCount captures', color: p.amber),
              ],
            ),
            if (savedPath != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: p.surface2,
                  borderRadius: BorderRadius.circular(Radii.md),
                  border: Border.all(color: p.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Saved file', style: AppType.meta(p.text3)),
                    const SizedBox(height: 2),
                    Text(savedPath, style: AppType.mono(p.text, size: 11.5)),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            Container(
              height: 170,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: p.sunken,
                borderRadius: BorderRadius.circular(Radii.md),
                border: Border.all(color: p.borderSubtle),
              ),
              child: SingleChildScrollView(
                child: SelectableText(
                  prettyJson,
                  style: AppType.mono(p.text2, size: 11),
                ),
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('Close'),
        ),
        FilledButton.icon(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: prettyJson));
            if (ctx.mounted) {
              Navigator.pop(ctx);
              showToast(context, 'Export JSON copied to clipboard', icon: Icons.copy_rounded);
            }
          },
          icon: const Icon(Icons.copy_rounded, size: 16),
          label: const Text('Copy JSON'),
        ),
      ],
    ),
  );
}
