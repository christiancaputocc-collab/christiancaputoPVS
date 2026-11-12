import {
  P,
  SAMPLE_BARCODES,
  applyLabelRead,
  decodeScanSymbol,
  identifyFromScan,
  isDrugGroup,
  itemLabel,
  searchByDisplayName,
  type ProductGroup,
  type FieldErrors,
  type ScanItem,
  validateReceiveForm,
} from '@pvs/shared';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { BarcodeViewfinder } from '../src/components/BarcodeViewfinder';
import { LabelPhotoField, type LabelPhoto } from '../src/components/LabelPhotoField';
import { Screen } from '../src/components/Shell';
import { Banner, Button, H1, Body, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth';
import { readLabelPhoto } from '../src/lib/labelRead';
import { supabase } from '../src/lib/supabase';
import { color, layout, radius, space, type } from '../src/theme';

type Loc = { id: string; name: string };

export default function ScanOrTypeScreen() {
  const { clinic } = useAuth();
  const [items, setItems] = useState<ScanItem[] | null>(null);
  const [locations, setLocations] = useState<Loc[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [scanValue, setScanValue] = useState('');
  const [nameQuery, setNameQuery] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  // Live viewfinder is the primary scan path; denied / no camera / Expo web → typed fallback (252).
  const [cameraOff, setCameraOff] = useState(false);
  const onCameraUnavailable = useCallback(() => setCameraOff(true), []);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [identified, setIdentified] = useState<ScanItem | null>(null);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [receive, setReceive] = useState({
    quantity: '',
    location_id: '',
    lot: '',
    expires_on: '',
  });
  const [prefill, setPrefill] = useState<{ lot?: string; exp?: string }>({});
  // Wording fix 262: values the label photo read actually filled (only empty fields are filled,
  // so GS1-prefilled or typed values never land here). Help shows while the field still equals it.
  const [photoFill, setPhotoFill] = useState<{ lot?: string; exp?: string }>({});
  const [receiving, setReceiving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [photo, setPhoto] = useState<LabelPhoto | null>(null);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!clinic) return;
    let alive = true;
    Promise.all([
      supabase.from('item_rows').select('*').eq('clinic_id', clinic.id),
      supabase.from('locations').select('id, name').eq('clinic_id', clinic.id).order('name'),
      supabase.from('item_barcodes').select('item_id, barcode').eq('clinic_id', clinic.id),
      supabase
        .from('items')
        .select('id, ndc, schedule, default_location_id')
        .eq('clinic_id', clinic.id),
    ]).then(([itemsRes, locRes, bcRes, ndcRes]) => {
      if (!alive) return;
      const barcodes = new Map<string, string[]>();
      for (const row of bcRes.data ?? []) {
        const list = barcodes.get(row.item_id) ?? [];
        list.push(row.barcode);
        barcodes.set(row.item_id, list);
      }
      const extras = new Map((ndcRes.data ?? []).map((r) => [r.id, r]));
      const mapped: ScanItem[] = (itemsRes.data ?? []).map((r) => {
        const ex = extras.get(r.item_id);
        return {
          item_id: r.item_id,
          item_name: r.item_name,
          manufacturer: r.manufacturer,
          product_group: r.product_group as ProductGroup,
          strength: r.strength,
          dosage_form: r.dosage_form,
          ndc: ex?.ndc ?? null,
          barcodes: barcodes.get(r.item_id) ?? [],
          default_location_id: ex?.default_location_id ?? r.default_location_id,
          schedule: ex?.schedule ?? r.schedule,
        };
      });
      setItems(mapped);
      setLocations((locRes.data ?? []) as Loc[]);
    });
    return () => {
      alive = false;
    };
  }, [clinic, attempt]);

  const matches = useMemo(
    () => (items && nameQuery.trim() ? searchByDisplayName(items, nameQuery) : []),
    [items, nameQuery],
  );

  function labelOf(i: ScanItem) {
    return itemLabel({
      name: i.item_name,
      product_group: i.product_group,
      strength: i.strength,
      dosage_form: i.dosage_form,
    });
  }

  function commitScan(raw: string) {
    const code = raw.trim();
    if (!code || !items) return;
    setMessage(null);
    setSaved(false);
    setErrors({});
    setPhoto(null);
    setPhotoFill({});
    const result = identifyFromScan(code, items);
    const decode = decodeScanSymbol(code);
    if (result.kind === 'exact') {
      setUnknown(null);
      setIdentified(result.item);
      setPrefill({ lot: decode.lot, exp: decode.expiresOn });
      setReceive({
        quantity: '',
        location_id: result.item.default_location_id ?? locations[0]?.id ?? '',
        lot: decode.lot ?? '',
        expires_on: decode.expiresOn ?? '',
      });
      return;
    }
    if (result.kind === 'unknown') {
      setIdentified(null);
      setUnknown(result.barcode);
      setPrefill({ lot: decode.lot, exp: decode.expiresOn });
    }
  }

  function resetScan() {
    setIdentified(null);
    setUnknown(null);
    setPhoto(null);
    setPhotoFill({});
    setErrors({});
    setPrefill({});
    setSaved(false);
    setMessage(null);
  }

  /** Addendum §2: keep the photo for the receipt; when expiration is required, read the label
   *  on-device and fill only empty Lot / Expiration date fields for staff to confirm or edit. */
  async function onLabelPhoto(p: LabelPhoto) {
    setPhoto(p);
    if (!identified || !isDrugGroup(identified.product_group)) return;
    const before = receive; // fields as they were when the photo was taken
    setReading(true);
    const read = await readLabelPhoto(p.uri);
    setReading(false);
    // Record only the fields the read actually fills (empty before, value read), never
    // GS1-prefilled or typed ones; applyLabelRead itself still never overwrites a value.
    const filled = applyLabelRead({ lot: before.lot, expires_on: before.expires_on }, read);
    setPhotoFill((f) => ({
      lot: filled.lot !== before.lot ? filled.lot : f.lot,
      exp: filled.expires_on !== before.expires_on ? filled.expires_on : f.exp,
    }));
    setReceive((r) => applyLabelRead(r, read));
  }

  async function markReceived() {
    if (!clinic || !identified) return;
    const errs = validateReceiveForm(receive, identified.product_group);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setReceiving(true);
    const { error } = await supabase.rpc('receive_stock', {
      p_clinic: clinic.id,
      p_item: identified.item_id,
      p_quantity: Number(receive.quantity),
      p_location: receive.location_id,
      p_lot: receive.lot.trim() || '-',
      p_expires_on: receive.expires_on.trim() || null,
      p_barcode: null,
      p_attachment_path: photo ? `receipts/local/${identified.item_id}/${photo.name}` : null,
      p_attachment_content_type: photo ? photo.contentType : null,
    });
    setReceiving(false);
    if (error) {
      setMessage(P.serverRefusal);
      return;
    }
    setSaved(true);
    setPhotoFill({});
    setMessage(P.receiveSaved);
  }

  if (!clinic) return null;
  if (!items) {
    return (
      <Screen>
        <ActivityIndicator color={color.primary} />
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>{P.scanOrTypeTitle}</H1>
      <Body>{P.scanOrTypeHelp}</Body>
      {cameraOff ? (
        <Banner kind="info" title={P.scanCameraPermission} />
      ) : (!identified && !unknown) || saved ? (
        <BarcodeViewfinder
          active={!receiving}
          onScan={(v) => {
            setScanValue(v);
            commitScan(v);
          }}
          onUnavailable={onCameraUnavailable}
        />
      ) : null}
      {message ? <Banner kind={saved ? 'success' : 'error'} title={message} /> : null}

      <Text style={type('small', 600)}>{P.scanBarcodePlaceholder}</Text>
      <TextInput
        accessibilityLabel={P.scanBarcodePlaceholder}
        value={scanValue}
        onChangeText={setScanValue}
        onSubmitEditing={() => commitScan(scanValue)}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        style={inputStyle}
      />
      <Button label={P.scanOrTypeTitle} onPress={() => commitScan(scanValue)} />

      <Text style={type('small', 600)}>{P.scanOrTypePlaceholder}</Text>
      <TextInput
        accessibilityLabel={P.scanOrTypePlaceholder}
        value={nameQuery}
        onChangeText={setNameQuery}
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle}
      />
      {nameQuery.trim() ? (
        <View>
          <Text style={type('h3')}>{P.scanPickListTitle}</Text>
          {matches.length === 0 ? (
            <Body>{P.scanNoMatches}</Body>
          ) : (
            matches.map((m) => (
              <Pressable
                key={m.item_id}
                accessibilityRole="button"
                onPress={() => {
                  setIdentified(m);
                  setUnknown(null);
                  setPhoto(null);
                  setPhotoFill({});
                  setErrors({});
                  setSaved(false);
                  setPrefill({});
                  setReceive({
                    quantity: '',
                    location_id: m.default_location_id ?? locations[0]?.id ?? '',
                    lot: '',
                    expires_on: '',
                  });
                }}
                style={rowStyle}
              >
                <Text style={type('body')}>{labelOf(m)}</Text>
                <Text style={[type('small'), { color: color['text-muted'] }]}>
                  {[m.manufacturer, m.ndc, m.barcodes[0]].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      <Button
        label={P.sampleBarcodesTitle}
        kind="secondary"
        onPress={() => setSamplesOpen((o) => !o)}
      />
      {samplesOpen ? (
        <View>
          <Body>{P.sampleBarcodesHelp}</Body>
          {SAMPLE_BARCODES.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => {
                setSamplesOpen(false);
                setScanValue(s.symbol);
                commitScan(s.symbol);
              }}
              style={rowStyle}
            >
              <Text style={type('body')}>{s.label}</Text>
              <Text style={[type('small'), { color: color['text-muted'] }]}>{s.help}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {unknown ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.unknownBarcodeTitle}>
            <Body>{P.unknownBarcodeLead}</Body>
          </Banner>
          <Text style={type('small')}>{unknown}</Text>
          <Button
            label={P.createItemAndReceive}
            onPress={() => {
              // Create-on-receive: navigate to a minimal create by calling RPC from inventory later;
              // for Phase 2 mobile, staff enter Supplies defaults here.
              void (async () => {
                if (!clinic) return;
                const loc = locations[0]?.id;
                if (!loc) return;
                const { data, error } = await supabase.rpc('create_item_on_receive', {
                  p_clinic: clinic.id,
                  p_name: `Received ${unknown.slice(-4)}`,
                  p_manufacturer: null,
                  p_unit: 'each',
                  p_product_group: 'not_medication',
                  p_schedule: null,
                  p_units_per_container: null,
                  p_default_location: loc,
                  p_reorder_point: 0,
                  p_warning_window_days: null,
                  p_barcodes: [unknown],
                  p_ndc: null,
                  p_strength: null,
                  p_dosage_form: null,
                });
                if (error || !data) {
                  setMessage(P.serverRefusal);
                  return;
                }
                setAttempt((n) => n + 1);
                const created = {
                  item_id: data as string,
                  item_name: `Received ${unknown.slice(-4)}`,
                  manufacturer: null,
                  product_group: 'not_medication' as ProductGroup,
                  strength: null,
                  dosage_form: null,
                  ndc: null,
                  barcodes: [unknown],
                  default_location_id: loc,
                };
                setUnknown(null);
                setIdentified(created);
                setReceive({
                  quantity: '',
                  location_id: loc,
                  lot: prefill.lot ?? '',
                  expires_on: prefill.exp ?? '',
                });
              })();
            }}
          />
          <Button
            label={P.linkBarcodeToExisting}
            kind="secondary"
            onPress={() => setNameQuery('')}
          />
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      {identified ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.scanExactOpened}>
            <Body>{labelOf(identified)}</Body>
          </Banner>
          <Text style={type('h3')}>{P.addToInventory}</Text>
          <TextField
            label={P.receiveQuantity}
            value={receive.quantity}
            onChangeText={(t) => setReceive({ ...receive, quantity: t })}
            keyboardType="decimal-pad"
            error={errors.quantity}
          />
          <Text style={type('small', 600)}>{P.receiveLocation}</Text>
          {locations.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => setReceive({ ...receive, location_id: l.id })}
              style={[rowStyle, receive.location_id === l.id && { borderColor: color.primary }]}
            >
              <Text>{l.name}</Text>
            </Pressable>
          ))}
          {errors.location_id ? <Banner kind="error" title={errors.location_id} /> : null}
          <TextField
            label={P.receiveLot}
            value={receive.lot}
            onChangeText={(t) => setReceive({ ...receive, lot: t })}
            help={
              photoFill.lot && receive.lot === photoFill.lot
                ? P.labelPhotoFilledHelp
                : prefill.lot && receive.lot === prefill.lot
                  ? P.receiveLotPrefillHelp
                  : undefined
            }
          />
          <TextField
            label={P.receiveExpiration}
            value={receive.expires_on}
            onChangeText={(t) => setReceive({ ...receive, expires_on: t })}
            placeholder="YYYY-MM-DD"
            help={
              photoFill.exp && receive.expires_on === photoFill.exp
                ? P.labelPhotoFilledHelp
                : prefill.exp && receive.expires_on === prefill.exp
                  ? P.receiveExpirationPrefillHelp
                  : undefined
            }
            error={errors.expires_on}
          />
          {!saved ? (
            <LabelPhotoField
              photo={photo}
              onPhoto={(p) => void onLabelPhoto(p)}
              onRemove={() => setPhoto(null)}
            />
          ) : null}
          {reading ? <ActivityIndicator color={color.primary} /> : null}
          <Button label={P.receiveSave} onPress={() => void markReceived()} busy={receiving} />
          <Button
            label={P.viewDetails}
            kind="secondary"
            onPress={() => router.push(`/inventory/${identified.item_id}`)}
          />
          <Button label={P.reportIssue} kind="secondary" onPress={() => router.push('/account')} />
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      <Button label={P.inventoryTitle} kind="secondary" onPress={() => router.push('/inventory')} />
    </Screen>
  );
}

const inputStyle = {
  minHeight: layout.target,
  borderWidth: 1,
  borderColor: color['border-control'],
  borderRadius: radius.md,
  paddingHorizontal: space[3],
  backgroundColor: color['surface-base'],
  ...type('body'),
};

const rowStyle = {
  minHeight: layout.target,
  paddingVertical: space[2],
  paddingHorizontal: space[3],
  borderWidth: 1,
  borderColor: color['border-control'],
  borderRadius: radius.md,
  marginBottom: space[2],
  backgroundColor: color['surface-base'],
};
