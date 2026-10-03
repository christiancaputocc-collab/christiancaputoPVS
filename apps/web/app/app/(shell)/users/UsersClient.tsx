'use client';

import {
  addableRoles,
  formatDateTimeInZone,
  hasCountPermissionToggle,
  OUTGOING_IM_ROLES,
  P,
  ROLE_LABELS,
  temporaryPasswordValidUntil,
  type Role,
} from '@pvs/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CancelButton, Dialog } from '@/components/Dialog';
import {
  ErrorSummary,
  PasswordField,
  SelectField,
  SubmitButton,
  TextField,
  Toggle,
  useFormAction,
  YesNoField,
} from '@/components/forms';
import { Badge, Banner, EmptyPanel, Icon } from '@/components/ui';
import {
  accountStatus,
  addAccount,
  setTemporaryPassword,
  updateAccount,
  type ActionState,
} from './actions';

export interface AccountRow {
  for_clinic_id: string;
  id: string;
  name: string;
  email: string;
  role: Role;
  is_vet: boolean | null;
  count_permission: boolean;
  status: 'active' | 'deactivated';
  must_change_password: boolean;
  temp_password_set_at: string | null;
  temp_password_expired: boolean | null;
  has_records: boolean;
}

type Open =
  | { kind: 'add' }
  | { kind: 'manage'; id: string }
  | { kind: 'temp'; id: string }
  | { kind: 'deactivate' | 'reactivate' | 'delete'; id: string }
  | null;

const roleOptions = (roles: Role[]) => roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

function vetCell(a: AccountRow) {
  if (a.role === 'owner' || a.role === 'inventory_manager') return a.is_vet ? P.yes : P.no;
  if (a.role === 'veterinarian') return P.yes;
  return P.dash;
}
function countCell(a: AccountRow) {
  if (a.role === 'owner' || a.role === 'inventory_manager') return P.alwaysOn;
  if (hasCountPermissionToggle(a.role)) return a.count_permission ? P.on : P.off;
  return P.dash;
}

export function UsersClient({
  accounts,
  viewerRole,
  viewerName,
  viewerId,
  clinicName,
  timeZone,
  children,
}: {
  accounts: AccountRow[];
  viewerRole: Role;
  viewerName: string;
  viewerId: string;
  clinicName: string;
  timeZone: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<Open>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const isOwner = viewerRole === 'owner';
  const im = accounts.find((a) => a.role === 'inventory_manager');
  const byId = (id: string) => accounts.find((a) => a.id === id);
  const canManage = (a: AccountRow) =>
    isOwner || (a.role !== 'owner' && a.role !== 'inventory_manager');
  const onlyOwner = accounts.length === 1 && accounts[0]!.role === 'owner';
  const done = (msg: string) => {
    setOpen(null);
    setSuccess(msg);
  };
  useEffect(() => {
    if (success) bannerRef.current?.querySelector<HTMLElement>('[role=status]')?.focus();
  }, [success]);

  const target = open && 'id' in open ? byId(open.id) : undefined;

  return (
    <>
      <div className="page-head">
        <h1 tabIndex={-1}>{P.usersTitle}</h1>
        <button type="button" className="btn btn-primary" onClick={() => setOpen({ kind: 'add' })}>
          <Icon name="user-plus" />
          {P.addAccount}
        </button>
      </div>
      <div ref={bannerRef}>{success ? <Banner kind="success" title={success} focus /> : null}</div>
      <div className="table-container responsive">
        <table className="data">
          <thead>
            <tr>
              <th scope="col">{P.col.name}</th>
              <th scope="col">{P.col.loginEmail}</th>
              <th scope="col">{P.col.role}</th>
              <th scope="col">{P.col.veterinarian}</th>
              <th scope="col">{P.col.countPermission}</th>
              <th scope="col">{P.col.status}</th>
              <th scope="col">{P.col.actions}</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.name}</th>
                <td>{a.email}</td>
                <td>
                  <Badge kind="badge-role">{ROLE_LABELS[a.role]}</Badge>
                </td>
                <td>{vetCell(a)}</td>
                <td>{countCell(a)}</td>
                <td>
                  {a.status === 'active' ? (
                    <Badge kind="badge-success" icon="circle-check">
                      {P.active}
                    </Badge>
                  ) : (
                    <Badge kind="badge-neutral" icon="x">
                      {P.deactivated}
                    </Badge>
                  )}
                </td>
                <td>
                  {canManage(a) ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setOpen({ kind: 'manage', id: a.id })}
                      aria-label={`${P.manage}: ${a.name}`}
                    >
                      {P.manage}
                    </button>
                  ) : (
                    <span className="font-caption muted">{P.managedByOwner}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {accounts.map((a) => (
          <li key={a.id} className="card font-small">
            <p className="font-small-600">{a.name}</p>
            <p className="muted">{a.email}</p>
            <div className="badge-row">
              <Badge kind="badge-role">{ROLE_LABELS[a.role]}</Badge>
            </div>
            <p>
              {P.col.veterinarian}: {vetCell(a)} · {P.col.countPermission}: {countCell(a)}
            </p>
            {canManage(a) ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setOpen({ kind: 'manage', id: a.id })}
                aria-label={`${P.manage}: ${a.name}`}
              >
                {P.manage}
              </button>
            ) : (
              <span className="font-caption muted">{P.managedByOwner}</span>
            )}
          </li>
        ))}
      </ul>
      {onlyOwner ? (
        <EmptyPanel
          image="/brand/empty-state-users.svg"
          title={P.noOtherAccountsTitle}
          line={P.noOtherAccountsLine}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setOpen({ kind: 'add' })}
          >
            {P.addAccount}
          </button>
        </EmptyPanel>
      ) : null}
      {children}

      <Dialog open={open?.kind === 'add'} onClose={() => setOpen(null)} title={P.addAccount}>
        {open?.kind === 'add' ? (
          <AddAccountForm
            viewerRole={viewerRole}
            clinicName={clinicName}
            im={im}
            onDone={done}
            onCancel={() => setOpen(null)}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={open?.kind === 'manage'}
        onClose={() => setOpen(null)}
        title={target?.name ?? ''}
      >
        {open?.kind === 'manage' && target ? (
          <ManageForm
            a={target}
            viewerRole={viewerRole}
            viewerId={viewerId}
            im={im}
            clinicName={clinicName}
            timeZone={timeZone}
            onDone={done}
            onCancel={() => setOpen(null)}
            onOpen={(kind) => setOpen({ kind, id: target.id })}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={open?.kind === 'temp'}
        onClose={() => setOpen({ kind: 'manage', id: target!.id })}
        title={target ? P.setTempTitle(target.name) : ''}
      >
        {open?.kind === 'temp' && target ? (
          <TempPasswordForm
            a={target}
            viewerName={viewerName}
            onDone={done}
            onCancel={() => setOpen({ kind: 'manage', id: target.id })}
          />
        ) : null}
      </Dialog>
      {(['deactivate', 'reactivate', 'delete'] as const).map((k) => (
        <Dialog
          key={k}
          open={open?.kind === k}
          onClose={() => setOpen(target ? { kind: 'manage', id: target.id } : null)}
          title={
            target
              ? k === 'deactivate'
                ? P.deactivateTitle(target.name)
                : k === 'reactivate'
                  ? P.reactivateTitle(target.name)
                  : P.deleteTitle(target.name)
              : ''
          }
        >
          {open?.kind === k && target ? (
            <StatusForm
              op={k}
              a={target}
              onDone={done}
              onCancel={() => setOpen({ kind: 'manage', id: target.id })}
            />
          ) : null}
        </Dialog>
      ))}
    </>
  );
}

function AddAccountForm({
  viewerRole,
  clinicName,
  im,
  onDone,
  onCancel,
}: {
  viewerRole: Role;
  clinicName: string;
  im?: AccountRow;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(addAccount, {});
  const [role, setRole] = useState('');
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const roles = addableRoles(viewerRole);
  const isIm = role === 'inventory_manager';
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary
        errors={errors}
        order={['name', 'email', 'role', 'is_vet', 'outgoing_role', 'temporary_password']}
        labels={errors.is_vet ? { is_vet: P.chooseYesNoSummary } : undefined}
      />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="clinic_has_im" value={im ? 'yes' : 'no'} />
      <TextField name="name" label={P.name} autoComplete="off" error={errors.name} />
      <TextField
        name="email"
        label={P.loginEmail}
        type="email"
        autoComplete="off"
        error={errors.email}
      />
      <SelectField
        name="role"
        label={P.role}
        help={P.roleHelp(roles.map((r) => ROLE_LABELS[r]))}
        placeholder={P.chooseRole}
        options={roleOptions(roles)}
        error={errors.role}
        onChange={setRole}
      />
      {isIm ? (
        <YesNoField
          name="is_vet"
          legend={P.isVetQuestion}
          help={P.isVetHelp}
          error={errors.is_vet}
        />
      ) : null}
      {isIm && im ? (
        <>
          <Banner kind="info" title={P.alreadyHasIm(clinicName, im.name)} />
          <SelectField
            name="outgoing_role"
            label={P.newRoleFor(im.name)}
            placeholder={P.chooseNewRole}
            options={roleOptions(OUTGOING_IM_ROLES)}
            error={errors.outgoing_role}
          />
        </>
      ) : null}
      {role === 'veterinarian' || role === 'technician_controlled' ? (
        <p className="font-small muted">{P.countStartsOff}</p>
      ) : null}
      <PasswordField
        name="temporary_password"
        label={P.temporaryPassword}
        help={P.helpTemporaryPassword}
        autoComplete="new-password"
        error={errors.temporary_password}
      />
      <p className="readonly-value">{P.clinicReadOnly(clinicName)}</p>
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.addAccount}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function ManageForm({
  a,
  viewerRole,
  viewerId,
  im,
  clinicName,
  timeZone,
  onDone,
  onCancel,
  onOpen,
}: {
  a: AccountRow;
  viewerRole: Role;
  viewerId: string;
  im?: AccountRow;
  clinicName: string;
  timeZone: string;
  onDone: (m: string) => void;
  onCancel: () => void;
  onOpen: (k: 'temp' | 'deactivate' | 'reactivate' | 'delete') => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(updateAccount, {});
  const isOwner = viewerRole === 'owner';
  const ownRow = a.role === 'owner';
  const [role, setRole] = useState<Role>(a.role);
  const [vet, setVet] = useState<boolean>(!!a.is_vet);
  const [count, setCount] = useState<boolean>(a.count_permission);
  const [confirm, setConfirm] = useState<'replace' | 'remove' | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);

  const roleChoices: Role[] = isOwner
    ? ['staff_member', 'technician', 'technician_controlled', 'veterinarian', 'inventory_manager']
    : ['staff_member', 'technician', 'technician_controlled', 'veterinarian'];
  const changed = role !== a.role;
  const replacing = role === 'inventory_manager' && changed && im && im.id !== a.id;
  const removing = a.role === 'inventory_manager' && changed;
  const showVetToggle =
    isOwner && (a.role === 'owner' || a.role === 'inventory_manager') && !changed;
  const showCount = hasCountPermissionToggle(a.role) && !changed && a.status === 'active';
  const showTemp =
    a.must_change_password &&
    a.status === 'active' &&
    a.temp_password_set_at &&
    a.id !== viewerId &&
    (isOwner
      ? a.role !== 'owner'
      : ['staff_member', 'technician', 'technician_controlled', 'veterinarian'].includes(a.role));
  const tempExpired = !!a.temp_password_expired; // computed by the server clock (clinic_accounts view)
  const errors = state.errors ?? {};

  const submitMain = (e: React.FormEvent<HTMLFormElement>) => {
    if ((replacing || removing) && !confirm) {
      e.preventDefault();
      setConfirm(replacing ? 'replace' : 'remove');
      return;
    }
    onSubmit(e);
  };

  return (
    <form ref={formRef} onSubmit={submitMain} className="form-stack" noValidate>
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      {!ownRow ? (
        <>
          <SelectField
            name="role"
            label={P.role}
            defaultValue={a.role}
            options={roleOptions(roleChoices)}
            onChange={(v) => {
              setRole(v as Role);
              setConfirm(null);
            }}
          />
          {changed && hasCountPermissionToggle(a.role) && a.count_permission ? (
            <Banner kind="info" title={P.countWillTurnOff} />
          ) : null}
          {changed && role === 'veterinarian' ? (
            <p className="font-small muted">{P.vetFixedYes}</p>
          ) : null}
          {changed && role === 'inventory_manager' ? (
            <p className="font-small muted">
              {a.role === 'veterinarian' ? P.vetStartsYes : P.vetStartsNo}
            </p>
          ) : null}
        </>
      ) : (
        <input type="hidden" name="role" value="" />
      )}
      <div className="field">
        <span className="label">{P.veterinarian}</span>
        {showVetToggle ? (
          <div>
            <Toggle
              label={`${P.veterinarian}: ${a.name}`}
              checked={vet}
              onChange={setVet}
              name="is_vet"
            />
          </div>
        ) : a.role === 'veterinarian' || (changed && role === 'veterinarian') ? (
          <span>{P.yes}</span>
        ) : a.role === 'owner' || a.role === 'inventory_manager' ? (
          <span>{a.is_vet ? P.yes : P.no}</span>
        ) : (
          <span>{P.dash}</span>
        )}
      </div>
      {!showVetToggle ? <input type="hidden" name="is_vet" value="" /> : null}
      {showCount ? (
        <div className="field">
          <span className="label">{P.countPermission}</span>
          <div>
            <Toggle
              label={`${P.countPermission}: ${a.name}`}
              checked={count}
              onChange={setCount}
              name="count_permission"
            />
          </div>
        </div>
      ) : (
        <input type="hidden" name="count_permission" value="" />
      )}
      {showTemp && a.temp_password_set_at ? (
        <div className="field">
          <span className="label">{P.temporaryPasswordSection}</span>
          <p className="font-small muted">
            {tempExpired
              ? P.tempStatusExpired(formatDateTimeInZone(a.temp_password_set_at, timeZone))
              : P.tempStatusValid(
                  formatDateTimeInZone(a.temp_password_set_at, timeZone),
                  formatDateTimeInZone(
                    temporaryPasswordValidUntil(a.temp_password_set_at).toISOString(),
                    timeZone,
                  ),
                )}
          </p>
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => onOpen('temp')}>
              <Icon name="key-round" />
              {P.setNewTemporaryPassword}
            </button>
          </div>
        </div>
      ) : null}
      {!ownRow ? (
        <>
          <hr className="divider" />
          <div className="field">
            <span className="label">{P.accountStatus}</span>
            <div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpen(a.status === 'active' ? 'deactivate' : 'reactivate')}
              >
                {a.status === 'active' ? P.deactivate : P.reactivate}
              </button>
            </div>
            {!a.has_records ? (
              <div>
                <button
                  type="button"
                  className="btn btn-destructive"
                  onClick={() => onOpen('delete')}
                >
                  {P.deleteAccount}
                </button>
              </div>
            ) : (
              <p className="font-small muted">{P.hasRecords}</p>
            )}
          </div>
        </>
      ) : null}
      {/* Replace IM / Remove IM confirmations (S5): their own dialog over Manage; one save. */}
      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm === 'replace' ? P.replaceImTitle(a.name) : P.removeImTitle}
      >
        {confirm ? (
          <div className="form-stack">
            <ErrorSummary errors={errors} order={['outgoing_role']} />
            {state.banner ? <Banner kind="error" title={state.banner} /> : null}
            <Banner
              kind="info"
              title={
                confirm === 'replace'
                  ? P.alreadyHasIm(clinicName, im!.name)
                  : P.removeImLine(clinicName)
              }
            />
            {confirm === 'replace' ? (
              <>
                <SelectField
                  name="outgoing_role"
                  label={P.newRoleFor(im!.name)}
                  placeholder={P.chooseNewRole}
                  options={roleOptions(OUTGOING_IM_ROLES)}
                  error={errors.outgoing_role}
                />
                <p className="font-small">{P.replaceImSummary(a.name, im!.name)}</p>
              </>
            ) : null}
            <input
              type="hidden"
              name="needs_outgoing"
              value={confirm === 'replace' ? 'yes' : 'no'}
            />
            <p className="font-small muted">{P.auditNoteAccount}</p>
            <div className="dialog-actions">
              <SubmitButton pending={pending}>{P.confirm}</SubmitButton>
              <CancelButton onClick={() => setConfirm(null)} />
            </div>
          </div>
        ) : null}
      </Dialog>
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.saveChanges}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function TempPasswordForm({
  a,
  viewerName,
  onDone,
  onCancel,
}: {
  a: AccountRow;
  viewerName: string;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(setTemporaryPassword, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={['temporary_password']} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <p>{P.setTempLine}</p>
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      <PasswordField
        name="temporary_password"
        label={P.newTemporaryPassword}
        help={P.helpNewTemporaryPassword}
        autoComplete="new-password"
        error={errors.temporary_password}
      />
      <p className="font-small muted">{P.setTempAudit(viewerName)}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.setTempButton}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function StatusForm({
  op,
  a,
  onDone,
  onCancel,
}: {
  op: 'deactivate' | 'reactivate' | 'delete';
  a: AccountRow;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(accountStatus, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const vetOrTplus = hasCountPermissionToggle(a.role);
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="account_id" value={a.id} />
      <input type="hidden" name="account_name" value={a.name} />
      {op === 'deactivate' ? (
        <>
          <p>{P.deactivateLine}</p>
          {vetOrTplus ? <p className="font-small">{P.countTurnsOff}</p> : null}
        </>
      ) : op === 'reactivate' ? (
        <>
          <p>{P.reactivateLine}</p>
          {vetOrTplus ? <p className="font-small">{P.countStartsOff}</p> : null}
        </>
      ) : (
        <p>{P.deleteLine}</p>
      )}
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending} kind={op === 'delete' ? 'destructive' : 'primary'}>
          {op === 'deactivate'
            ? P.deactivate
            : op === 'reactivate'
              ? P.reactivate
              : P.deleteAccount}
        </SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}
