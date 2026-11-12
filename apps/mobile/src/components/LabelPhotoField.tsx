import { P } from '@pvs/shared';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { color, radius, space } from '../theme';
import { Banner, Button, Field } from './ui';

export interface LabelPhoto {
  uri: string;
  name: string;
  contentType: string;
}

/** Minimal DOM surface for the Expo web fallback (the phone tsconfig has no DOM lib). */
interface WebFileInput {
  type: string;
  accept: string;
  files: ArrayLike<{ name: string; type: string }> | null;
  onchange: (() => void) | null;
  setAttribute(name: string, value: string): void;
  click(): void;
}
interface WebDoc {
  createElement(tag: 'input'): WebFileInput;
}

/**
 * PVS-028d addendum §2: phone Take photo on the Add to inventory screen. A label photo uses a
 * shutter (unlike the barcode viewfinder, which reads on its own). Expo web falls back to the
 * browser's image picker so QA can still exercise the control.
 */
export function LabelPhotoField({
  photo,
  onPhoto,
  onRemove,
}: {
  photo: LabelPhoto | null;
  onPhoto: (p: LabelPhoto) => void;
  onRemove: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const cam = useRef<CameraView>(null);

  async function start() {
    if (Platform.OS === 'web') {
      const doc = (globalThis as unknown as { document?: WebDoc }).document;
      if (!doc) return;
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      input.setAttribute('capture', 'environment');
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const url = (
          globalThis as unknown as { URL: { createObjectURL(f: unknown): string } }
        ).URL.createObjectURL(file);
        onPhoto({ uri: url, name: file.name, contentType: file.type || 'image/jpeg' });
      };
      input.click();
      return;
    }
    const granted = permission?.granted || (await requestPermission()).granted;
    setDenied(!granted);
    if (granted) setOpen(true);
  }

  async function shoot() {
    if (!cam.current) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.8 });
      if (pic?.uri) {
        onPhoto({ uri: pic.uri, name: `label-${Date.now()}.jpg`, contentType: 'image/jpeg' });
        setOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Field label={P.labelPhoto} help={P.labelPhotoHelpPhone}>
      {denied ? <Banner kind="info" title={P.labelPhotoCameraPermission} /> : null}
      {photo ? (
        <View style={{ gap: space[2] }}>
          <Image
            source={{ uri: photo.uri }}
            accessibilityLabel={P.labelPhoto}
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }}
            resizeMode="cover"
          />
          <Button label={P.labelPhotoRemove} kind="secondary" onPress={onRemove} />
        </View>
      ) : open ? (
        <View style={{ gap: space[2] }}>
          <View
            style={{
              width: '100%',
              aspectRatio: 3 / 4,
              borderRadius: radius.md,
              overflow: 'hidden',
              backgroundColor: color['text-default'],
            }}
          >
            <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
          </View>
          <Button label={P.labelPhotoAddPhone} onPress={() => void shoot()} busy={busy} />
          <Button label={P.cancel} kind="secondary" onPress={() => setOpen(false)} />
        </View>
      ) : (
        <Button label={P.labelPhotoAddPhone} kind="secondary" onPress={() => void start()} />
      )}
    </Field>
  );
}
