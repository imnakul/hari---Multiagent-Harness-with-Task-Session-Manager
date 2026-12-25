import { CameraView } from "expo-camera";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/ui/theme";

import { useConnectionStyles } from "./ConnectScreen";

/**
 * The full-screen camera that reads a desktop's pairing code. The caller asks
 * for camera access first. Shared by the first screen and, for a second
 * computer (L-480), Settings → Computers.
 */
export function PairingScanner({
  open,
  onClose,
  onScanned,
  hint = "Scan the code in desktop Settings → Connections",
}: {
  open: boolean;
  onClose: () => void;
  onScanned: (data: string) => void;
  hint?: string;
}) {
  const colors = useColors();
  const connectionStyles = useConnectionStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {open ? (
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => onScanned(data)}
          />
        ) : null}
        <View style={{ padding: 24, paddingBottom: insets.bottom + 24 }}>
          <Text style={[connectionStyles.subtitle, { textAlign: "center" }]}>
            {hint}
          </Text>
          <Pressable onPress={onClose}>
            <Text style={connectionStyles.secondary}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
