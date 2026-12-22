interface WebCameraViewProps {
  maxWidth: number;
  quality: number;
  itemIcon: string;
  itemLabel: string;
  hintText: string;
  timeText: string;
  cancelLabel: string;
  errorTitle: string;
  errorBody: string;
  onCapture: (data: { uri: string; base64: string }) => void;
  onCancel: () => void;
}

/** Native builds use expo-camera directly inside match/[id].tsx. */
export function WebCameraView(_props: WebCameraViewProps) {
  return null;
}
