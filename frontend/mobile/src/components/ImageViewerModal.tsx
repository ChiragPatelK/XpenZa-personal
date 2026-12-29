import React from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface ImageViewerModalProps {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
}

export function ImageViewerModal({ visible, uri, onClose }: ImageViewerModalProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, touchTarget } = theme;

  if (!uri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full-screen receipt"
            onPress={onClose}
            style={[
              styles.closeBtn,
              {
                minWidth: touchTarget.minSize,
                minHeight: touchTarget.minSize,
                backgroundColor: colors.yellow,
                borderColor: colors.border,
                borderWidth: borders.thick,
                borderRadius: radii.md,
              },
            ]}
          >
            <X size={24} color={colors.onAccent} strokeWidth={3} />
          </Pressable>
        </View>
        <Image source={{ uri }} style={styles.fullImage} resizeMode="contain" />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  topBar: {
    position: 'absolute',
    top: 44,
    right: 16,
    zIndex: 10,
  },
  closeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullImage: {
    width: '100%',
    height: '82%',
  },
});
