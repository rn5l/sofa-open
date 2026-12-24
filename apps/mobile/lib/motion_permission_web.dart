import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'motion_permission_status.dart';

@JS('DeviceMotionEvent')
external JSObject? get _deviceMotionEvent;

bool _permissionGranted = false;

bool get motionPermissionNeedsPrompt =>
    !_permissionGranted && (_deviceMotionEvent?.has('requestPermission') ?? false);

/// Requests iOS Safari 13+ DeviceMotion permission when required and caches
/// the granted state for the lifetime of the browser tab.
Future<MotionPermissionStatus> requestMotionPermissionIfNeeded() async {
  if (_permissionGranted) return MotionPermissionStatus.granted;
  final ctor = _deviceMotionEvent;
  if (ctor == null) return MotionPermissionStatus.denied;
  if (!ctor.has('requestPermission')) {
    _permissionGranted = true;
    return MotionPermissionStatus.granted;
  }
  try {
    final promise = ctor.callMethod<JSPromise<JSString>>('requestPermission'.toJS);
    final res = await promise.toDart;
    if (res.toDart == 'granted') {
      _permissionGranted = true;
      return MotionPermissionStatus.granted;
    }
    return MotionPermissionStatus.denied;
  } catch (e) {
    final msg = e.toString().toLowerCase();
    if (msg.contains('notallowederror') ||
        msg.contains('gesture') ||
        msg.contains('user')) {
      return MotionPermissionStatus.needsGesture;
    }
    return MotionPermissionStatus.denied;
  }
}
