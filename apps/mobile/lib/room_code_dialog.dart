import 'package:material_ui/material_ui.dart';

/// Opens a pure-Flutter 4-digit room-code dialog with a tactile 0–9 keypad so
/// iOS Safari never spawns an HTML `<input>` or creates a Shake-to-Undo stack.
Future<bool?> showRoomCodeDialog(
  BuildContext context, {
  String initialCode = '',
  required Future<String?> Function(String code) onSubmit,
}) {
  return showDialog<bool>(
    context: context,
    builder: (_) => _RoomCodeDialog(
      initialCode: initialCode,
      onSubmit: onSubmit,
    ),
  );
}

class _RoomCodeDialog extends StatefulWidget {
  const _RoomCodeDialog({
    required this.initialCode,
    required this.onSubmit,
  });

  final String initialCode;
  final Future<String?> Function(String code) onSubmit;

  @override
  State<_RoomCodeDialog> createState() => _RoomCodeDialogState();
}

class _RoomCodeDialogState extends State<_RoomCodeDialog> {
  late String _code;
  String? _errorText;
  bool _joining = false;

  @override
  void initState() {
    super.initState();
    final digits = widget.initialCode.replaceAll(RegExp(r'\D'), '');
    _code = digits.length > 4 ? digits.substring(0, 4) : digits;
  }

  void _appendDigit(String digit) {
    if (_joining || _code.length >= 4) return;
    setState(() {
      _code = '$_code$digit';
      _errorText = null;
    });
  }

  void _backspace() {
    if (_joining || _code.isEmpty) return;
    setState(() {
      _code = _code.substring(0, _code.length - 1);
      _errorText = null;
    });
  }

  void _clear() {
    if (_joining || _code.isEmpty) return;
    setState(() {
      _code = '';
      _errorText = null;
    });
  }

  Future<void> _submit() async {
    if (_joining || _code.length != 4) return;
    setState(() {
      _joining = true;
      _errorText = null;
    });
    final err = await widget.onSubmit(_code);
    if (!mounted) return;
    if (err == null) {
      Navigator.pop(context, true);
    } else {
      setState(() {
        _joining = false;
        _errorText = err;
      });
    }
  }

  Widget _digitSlot(int index, ColorScheme scheme) {
    final filled = index < _code.length;
    final active = index == _code.length && !_joining;
    return Expanded(
      child: Container(
        height: 54,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.45),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: _errorText != null
                ? scheme.error
                : active
                ? scheme.primary
                : scheme.outlineVariant,
            width: active || _errorText != null ? 2 : 1,
          ),
        ),
        child: Text(
          filled ? _code[index] : '·',
          style: TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.w800,
            color: filled ? scheme.onSurface : scheme.onSurfaceVariant,
          ),
        ),
      ),
    );
  }

  Widget _keyButton(String digit) {
    return Expanded(
      child: SizedBox(
        height: 48,
        child: OutlinedButton(
          onPressed: _joining || _code.length >= 4
              ? null
              : () => _appendDigit(digit),
          style: OutlinedButton.styleFrom(
            padding: EdgeInsets.zero,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
          child: Text(
            digit,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
          ),
        ),
      ),
    );
  }

  Widget _actionKey({
    required IconData icon,
    required String tooltip,
    required VoidCallback? onPressed,
  }) {
    return Expanded(
      child: SizedBox(
        height: 48,
        child: OutlinedButton(
          onPressed: onPressed,
          style: OutlinedButton.styleFrom(
            padding: EdgeInsets.zero,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
          child: Tooltip(message: tooltip, child: Icon(icon, size: 22)),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AlertDialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      title: const Text('Mit Fernseher verbinden'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Gib den 4-stelligen Raumcode vom Fernseher ein (oder scanne den QR-Code).',
            ),
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (var i = 0; i < 4; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  _digitSlot(i, scheme),
                ],
              ],
            ),
            if (_errorText != null) ...[
              const SizedBox(height: 10),
              Text(
                _errorText!,
                textAlign: TextAlign.center,
                style: TextStyle(color: scheme.error, fontSize: 13),
              ),
            ],
            const SizedBox(height: 14),
            Row(
              children: [
                _keyButton('1'),
                const SizedBox(width: 8),
                _keyButton('2'),
                const SizedBox(width: 8),
                _keyButton('3'),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                _keyButton('4'),
                const SizedBox(width: 8),
                _keyButton('5'),
                const SizedBox(width: 8),
                _keyButton('6'),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                _keyButton('7'),
                const SizedBox(width: 8),
                _keyButton('8'),
                const SizedBox(width: 8),
                _keyButton('9'),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                _actionKey(
                  icon: Icons.clear,
                  tooltip: 'Leeren',
                  onPressed: _joining || _code.isEmpty ? null : _clear,
                ),
                const SizedBox(width: 8),
                _keyButton('0'),
                const SizedBox(width: 8),
                _actionKey(
                  icon: Icons.backspace_outlined,
                  tooltip: 'Löschen',
                  onPressed: _joining || _code.isEmpty ? null : _backspace,
                ),
              ],
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _joining ? null : () => Navigator.pop(context, false),
          child: const Text('Abbrechen'),
        ),
        FilledButton(
          onPressed: _joining || _code.length < 4 ? null : _submit,
          child: Text(_joining ? 'Verbinde …' : 'Verbinden'),
        ),
      ],
    );
  }
}
