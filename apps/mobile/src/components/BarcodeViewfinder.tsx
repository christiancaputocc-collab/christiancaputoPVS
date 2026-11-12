import { INITIAL_LIVE_SCAN, P, nextLiveScan } from '@pvs/shared';
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { color, radius, space } from '../theme';

/** Linear and 2D symbologies on clinic packs (UPC/EAN, Code 128/39/93, ITF, Codabar, QR, PDF417, DataMatrix). */
export const CLINIC_BARCODE_TYPES: BarcodeType[] = [
  'upc_a',
  'upc_e',
  'ean13',
  'ean8',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
  'pdf417',
  'datamatrix',
];

/**
 * PVS-028d addendum §1: live camera preview that reads a barcode on its own as soon as a stable,
 * complete code is in view (MacroFactor-style interaction). No shutter. The whole frame is read;
 * the outline is only a hint.
 *
 * `active=false` pauses reads (e.g. after identify) without a second identify path: accepted
 * values go to `onScan`, which is the screen's existing commitScan.
 * Permission denied, camera missing, or Expo web preview → `onUnavailable` (Check 252 fallback).
 */
export function BarcodeViewfinder({
  active,
  onScan,
  onUnavailable,
}: {
  active: boolean;
  onScan: (value: string) => void;
  onUnavailable: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const live = useRef(INITIAL_LIVE_SCAN);

  useEffect(() => {
    if (Platform.OS === 'web') {
      onUnavailable();
      return;
    }
    if (!permission) return;
    if (permission.granted) return;
    if (permission.canAskAgain) {
      void requestPermission().then((r) => {
        if (!r.granted) onUnavailable();
      });
    } else {
      onUnavailable();
    }
  }, [permission, requestPermission, onUnavailable]);

  useEffect(() => {
    live.current = INITIAL_LIVE_SCAN;
  }, [active]);

  if (Platform.OS === 'web' || !permission?.granted) return null;

  return (
    <View
      accessible
      accessibilityLabel={P.scanOrTypeHelp}
      style={{
        width: '100%',
        aspectRatio: 1,
        borderRadius: radius.md,
        overflow: 'hidden',
        backgroundColor: color['text-default'],
      }}
    >
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: CLINIC_BARCODE_TYPES }}
        onMountError={onUnavailable}
        onBarcodeScanned={
          active
            ? (r) => {
                const next = nextLiveScan(live.current, r.data, Date.now());
                live.current = next.state;
                if (next.accept) onScan(next.accept);
              }
            : undefined
        }
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: space[6],
          bottom: space[6],
          left: space[6],
          right: space[6],
          borderWidth: 1,
          borderColor: color['surface-base'],
          borderRadius: radius.md,
        }}
      />
    </View>
  );
}
