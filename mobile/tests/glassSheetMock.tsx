import type { ReactNode } from "react";
import { Modal } from "react-native";

/**
 * GlassSheet without its native slide and drag: the test's own Modal mock,
 * open while `open` is, reporting its close as the real sheet does once gone.
 */
export function MockGlassSheet({
  open,
  accessory,
  onDismiss,
  children,
}: {
  open: boolean;
  accessory?: ReactNode;
  onDismiss?: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal visible={open} transparent onDismiss={onDismiss}>
      {accessory}
      {children}
    </Modal>
  );
}
