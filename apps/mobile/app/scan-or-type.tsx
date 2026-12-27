import {
  NDC_PATTERNS,
  P,
  RECEIPT_BUCKET,
  SAMPLE_BARCODES,
  SCHEDULES,
  INITIAL_SCAN_FLOW,
  buildReceiveStockArgs,
  createOnReceiveGroups,
  createOnReceiveRpcArgs,
  formatNdc,
  isControlledGroup,
  isDrugGroup,
  itemLabel,
  linkBarcodeRefusal,
  notFoundMessage,
  newReceiptObjectId,
  ndcDigits,
  ndcState,
  scanFlowReducer,
  scanItemFromCreate,
  searchByDisplayName,
  shouldAdvanceAfterLink,
  storeReceiptPhoto,
  validateCreateOnReceive,
  applyLabelRead,
  type ProductGroup,
  type FieldErrors,
  type ScanItem,
} from '@pvs/shared';
import { router } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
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
  const [linkQuery, setLinkQuery] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cameraOff, setCameraOff] = useState(false);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [step, dispatch] = useReducer(scanFlowReducer, INITIAL_SCAN_FLOW);
  const [receive, setReceive] = useState({
    quantity: '',
    location_id: '',
    lot: '',
    expires_on: '',
  });
  const [prefill, setPrefill] = useState<{ lot?: string; exp?: string }>({});
  const [photoFill, setPhotoFill] = useState<{ lot?: string; exp?: string }>({});
  const [receiving, setReceiving] = useState(false);
  const receiveLock = useRef(false);
  const [creating, setCreating] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [createErrors, setCreateErrors] = useState<FieldErrors>({});
  const [photo, setPhoto] = useState<LabelPhoto | null>(null);
  const [reading, setReading] = useState(false);
  const [seenReceiveKey, setSeenReceiveKey] = useState('');

  const active = step.kind === 'identified' || step.kind === 'receive' ? step : null;
  const receiveKey = active
    ? `${active.kind}|${active.item.item_id}|${active.barcode ?? ''}|${active.decode.lot ?? ''}|${active.decode.expiresOn ?? ''}`
    : '';
  if (receiveKey !== seenReceiveKey) {
    setSeenReceiveKey(receiveKey);
    if (active) {
      setReceive({
        quantity: '',
        location_id: active.item.default_location_id ?? locations[0]?.id ?? '',
        lot: active.decode.lot ?? '',
        expires_on: active.decode.expiresOn ?? '',
      });
      setPrefill({ lot: active.decode.lot, exp: active.decode.expiresOn });
      setPhoto(null);
      setPhotoFill({});
      setErrors({});
    }
  }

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
  const linkMatches = useMemo(
    () => (items && linkQuery.trim() ? searchByDisplayName(items, linkQuery) : []),
    [items, linkQuery],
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
    if (!raw.trim() || !items) return;
    setMessage(null);
    setLinkError(null);
    setCreateErrors({});
    dispatch({ type: 'commit-scan', raw, items });
  }

  function resetScan() {
    dispatch({ type: 'reset' });
    setPhoto(null);
    setPhotoFill({});
    setErrors({});
    setCreateErrors({});
    setPrefill({});
    setMessage(null);
    setLinkError(null);
    setLinkQuery('');
  }

  async function onLabelPhoto(p: LabelPhoto) {
    setPhoto(p);
    if (!active || !isDrugGroup(active.item.product_group)) return;
    const before = receive;
    setReading(true);
    const read = await readLabelPhoto(p.uri);
    setReading(false);
    const filled = applyLabelRead({ lot: before.lot, expires_on: before.expires_on }, read);
    setPhotoFill((f) => ({
      lot: filled.lot !== before.lot ? filled.lot : f.lot,
      exp: filled.expires_on !== before.expires_on ? filled.expires_on : f.exp,
    }));
    setReceive((r) => applyLabelRead(r, read));
  }

  async function markReceived() {
    if (!clinic || !active || receiveLock.current) return;
    const checked = buildReceiveStockArgs({
      clinicId: clinic.id,
      itemId: active.item.item_id,
      productGroup: active.item.product_group,
      values: receive,
      barcode: active.barcode,
    });
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) return;

    receiveLock.current = true;
    setReceiving(true);
    try {
      let attachmentPath: string | null = null;
      let attachmentType: string | null = null;
      if (photo) {
        let body: Blob;
        try {
          body = await (await fetch(photo.uri)).blob();
        } catch {
          setMessage(P.serverRefusal);
          return;
        }
        const stored = await storeReceiptPhoto(
          async (path, fileBody, contentType) => {
            const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, fileBody, {
              contentType,
              upsert: false,
            });
            return !error;
          },
          clinic.id,
          { body, contentType: photo.contentType, fileName: photo.name },
          newReceiptObjectId(),
        );
        if ('error' in stored) {
          setMessage(P.serverRefusal);
          return;
        }
        attachmentPath = stored.path;
        attachmentType = stored.contentType;
      }
      const built = buildReceiveStockArgs({
        clinicId: clinic.id,
        itemId: active.item.item_id,
        productGroup: active.item.product_group,
        values: receive,
        barcode: active.barcode,
        attachmentPath,
        attachmentContentType: attachmentType,
      });
      if (!built.ok) {
        setErrors(built.errors);
        return;
      }
      const { error } = await supabase.rpc('receive_stock', built.args);
      if (error) {
        setMessage(notFoundMessage(error.message) ?? P.serverRefusal);
        return;
      }
      setPhotoFill({});
      setMessage(P.receiveSaved);
      dispatch({ type: 'saved', itemId: active.item.item_id });
    } finally {
      receiveLock.current = false;
      setReceiving(false);
    }
  }

  async function saveCreated() {
    if (!clinic || step.kind !== 'create') return;
    const draftErrors = validateCreateOnReceive(step.draft, step.decode.ndcDigits);
    setCreateErrors(draftErrors);
    if (Object.keys(draftErrors).length) return;
    setCreating(true);
    const { data, error } = await supabase.rpc(
      'create_item_on_receive',
      createOnReceiveRpcArgs(clinic.id, step.draft),
    );
    setCreating(false);
    if (error || !data) {
      setMessage(
        error?.message?.includes('controlled_substance_block')
          ? P.controlledGateTitle
          : P.serverRefusal,
      );
      return;
    }
    setAttempt((n) => n + 1);
    dispatch({ type: 'created', item: scanItemFromCreate(String(data), step.draft) });
  }

  async function linkTo(item: ScanItem) {
    if (!clinic || step.kind !== 'link') return;
    setLinking(true);
    const { error } = await supabase.rpc('link_item_barcode', {
      p_clinic: clinic.id,
      p_item: item.item_id,
      p_barcode: step.barcode,
    });
    setLinking(false);
    if (error || !shouldAdvanceAfterLink(!error)) {
      setLinkError(linkBarcodeRefusal(error?.message));
      return;
    }
    setLinkError(null);
    dispatch({ type: 'linked', item });
  }

  if (!clinic) return null;
  if (!items) {
    return (
      <Screen>
        <ActivityIndicator color={color.primary} />
      </Screen>
    );
  }

  const showFinder = !cameraOff && (step.kind === 'search' || step.kind === 'saved');

  return (
    <Screen>
      <H1>{P.scanOrTypeTitle}</H1>
      <Body>{P.scanOrTypeHelp}</Body>
      {cameraOff ? <Banner kind="info" title={P.scanCameraPermission} /> : null}
      {showFinder ? (
        <BarcodeViewfinder
          active={!receiving}
          onScan={(v) => {
            setScanValue(v);
            commitScan(v);
          }}
          onUnavailable={() => setCameraOff(true)}
        />
      ) : null}
      {message ? (
        <Banner kind={step.kind === 'saved' ? 'success' : 'error'} title={message} />
      ) : null}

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

      {step.kind === 'search' ? (
        <>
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
                    accessibilityLabel={labelOf(m)}
                    onPress={() => {
                      setMessage(null);
                      dispatch({ type: 'pick-item', item: m });
                    }}
                    style={rowStyle}
                  >
                    <Text style={type('body')}>{labelOf(m)}</Text>
                  </Pressable>
                ))
              )}
            </View>
          ) : null}
        </>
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

      {step.kind === 'confirm-facts' ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.drugFactsConfirmTitle}>
            <Body>{P.drugFactsConfirmLead}</Body>
            <Body>{labelOf(step.item)}</Body>
            {step.item.ndc ? <Body>NDC {step.item.ndc}</Body> : null}
            {step.item.schedule ? <Body>Schedule {step.item.schedule}</Body> : null}
          </Banner>
          <Button
            label={P.drugFactsConfirmContinue}
            onPress={() => dispatch({ type: 'confirm-continue' })}
          />
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      {step.kind === 'unknown' ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.unknownBarcodeTitle}>
            <Body>{P.unknownBarcodeLead}</Body>
          </Banner>
          <Text style={type('small')}>{step.barcode}</Text>
          <Button
            label={P.createItemAndReceive}
            onPress={() => {
              if (!locations[0]) return;
              setCreateErrors({});
              setMessage(null);
              dispatch({ type: 'begin-create', defaultLocationId: locations[0].id });
            }}
          />
          <Button
            label={P.linkBarcodeToExisting}
            kind="secondary"
            onPress={() => {
              setLinkQuery('');
              setLinkError(null);
              dispatch({ type: 'begin-link' });
            }}
          />
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      {step.kind === 'link' ? (
        <View style={{ gap: space[2] }}>
          <Body>{P.linkBarcodeSearchHelp}</Body>
          <Text style={type('small')}>{step.barcode}</Text>
          <TextInput
            accessibilityLabel={P.scanOrTypePlaceholder}
            value={linkQuery}
            onChangeText={setLinkQuery}
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          {linkMatches.map((m) => (
            <Pressable
              key={m.item_id}
              accessibilityRole="button"
              accessibilityLabel={labelOf(m)}
              onPress={() => void linkTo(m)}
              style={rowStyle}
            >
              <Text style={type('body')}>{labelOf(m)}</Text>
            </Pressable>
          ))}
          {linkError ? <Banner kind="error" title={linkError} /> : null}
          {linking ? <ActivityIndicator color={color.primary} /> : null}
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      {step.kind === 'create' ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.createItemAndReceive}>
            <Body>{step.barcode}</Body>
          </Banner>
          <TextField
            label="Name"
            value={step.draft.name}
            onChangeText={(t) => dispatch({ type: 'update-draft', patch: { name: t } })}
            error={createErrors.name}
          />
          <TextField
            label="Manufacturer"
            value={step.draft.manufacturer}
            onChangeText={(t) => dispatch({ type: 'update-draft', patch: { manufacturer: t } })}
            error={createErrors.manufacturer}
          />
          <Text style={type('small', 600)}>Product group</Text>
          {createOnReceiveGroups(step.decode.ndcDigits).map((g) => (
            <Pressable
              key={g}
              accessibilityRole="button"
              accessibilityLabel={P.productGroups[g]}
              onPress={() => dispatch({ type: 'update-draft', patch: { product_group: g } })}
              style={[rowStyle, step.draft.product_group === g && { borderColor: color.primary }]}
            >
              <Text>{P.productGroups[g]}</Text>
            </Pressable>
          ))}
          {createErrors.product_group ? (
            <Banner kind="error" title={createErrors.product_group} />
          ) : null}
          {isDrugGroup(step.draft.product_group) ? (
            <>
              <TextField
                label={P.ndc}
                value={step.draft.ndc}
                onChangeText={(t) => dispatch({ type: 'update-draft', patch: { ndc: t } })}
                error={createErrors.ndc}
              />
              {ndcState(step.draft.ndc) === 'needs_format'
                ? NDC_PATTERNS.map((pattern) => (
                    <Button
                      key={pattern}
                      kind="secondary"
                      label={P.ndcFormatOption(
                        formatNdc(ndcDigits(step.draft.ndc), pattern),
                        pattern,
                      )}
                      onPress={() =>
                        dispatch({
                          type: 'update-draft',
                          patch: { ndc: formatNdc(ndcDigits(step.draft.ndc), pattern) },
                        })
                      }
                    />
                  ))
                : null}
              {createErrors.ndc_format ? (
                <Banner kind="error" title={createErrors.ndc_format} />
              ) : null}
              <TextField
                label={P.strength}
                value={step.draft.strength}
                onChangeText={(t) => dispatch({ type: 'update-draft', patch: { strength: t } })}
                error={createErrors.strength}
              />
              <TextField
                label={P.dosageForm}
                value={step.draft.dosage_form}
                onChangeText={(t) => dispatch({ type: 'update-draft', patch: { dosage_form: t } })}
                error={createErrors.dosage_form}
              />
            </>
          ) : null}
          {isControlledGroup(step.draft.product_group) ? (
            <>
              <Text style={type('small', 600)}>{P.scheduleField}</Text>
              {SCHEDULES.map((s) => (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityLabel={P.schedule(s)}
                  onPress={() => dispatch({ type: 'update-draft', patch: { schedule: s } })}
                  style={[rowStyle, step.draft.schedule === s && { borderColor: color.primary }]}
                >
                  <Text>{s}</Text>
                </Pressable>
              ))}
              {createErrors.schedule ? <Banner kind="error" title={createErrors.schedule} /> : null}
              <TextField
                label={P.unitsPerContainer}
                value={step.draft.units_per_container}
                onChangeText={(t) =>
                  dispatch({ type: 'update-draft', patch: { units_per_container: t } })
                }
                keyboardType="number-pad"
                error={createErrors.units_per_container}
              />
            </>
          ) : null}
          <Text style={type('small', 600)}>{P.receiveLocation}</Text>
          {locations.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => dispatch({ type: 'update-draft', patch: { default_location: l.id } })}
              style={[
                rowStyle,
                step.draft.default_location === l.id && { borderColor: color.primary },
              ]}
            >
              <Text>{l.name}</Text>
            </Pressable>
          ))}
          <Button
            label={P.createItemAndReceive}
            onPress={() => void saveCreated()}
            busy={creating}
          />
          <Button label={P.cancel} kind="secondary" onPress={resetScan} />
        </View>
      ) : null}

      {active ? (
        <View style={{ gap: space[2] }}>
          <Banner kind="info" title={P.scanExactOpened}>
            <Body>{labelOf(active.item)}</Body>
          </Banner>
          <Text style={type('h3')}>{P.addToInventory}</Text>
          <TextField
            label={P.receiveQuantity}
            value={receive.quantity}
            onChangeText={(t) => setReceive({ ...receive, quantity: t })}
            keyboardType="number-pad"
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
          {step.kind !== 'saved' ? (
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
            onPress={() => router.push(`/inventory/${active.item.item_id}`)}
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
