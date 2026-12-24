import 'motion_permission_status.dart';

bool get motionPermissionNeedsPrompt => false;

Future<MotionPermissionStatus> requestMotionPermissionIfNeeded() async =>
    MotionPermissionStatus.granted;
