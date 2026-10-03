'use client';

import {
  accountListView,
  activeFilterCount,
  addableRoles,
  DEFAULT_ACCOUNT_SORT,
  formatDateTimeInZone,
  hasCountPermissionToggle,
  isAdminRole,
  nextSort,
  OUTGOING_IM_ROLES,
  P,
  ROLE_LABELS,
  ROLES,
  sortColumn,
  temporaryPasswordValidUntil,
  type AccessFilter,
  type AccountSort,
  ACCOUNT_SORTS,
  type Role,
} from '@pvs/shared';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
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
import { RoleTag } from '@/components/RoleTag';
import { Sheet } from '@/components/Sheet';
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

function countCell(a: AccountRow) {
  if (a.role === 'owner' || a.role === 'inventory_manager') return P.alwaysOn;
  if (hasCountPermissionToggle(a.role)) return a.count_permission ? P.on : P.off;
  return P.dash;
}

/** LAYOUT-014 §4.11: search applies after a 300 ms pause in typing. */
const SEARCH_PAUSE_MS = 300;

function StatusBadge({ a }: { a: AccountRow }) {
  return a.status === 'active' ? (
    <Badge kind="badge-success" icon="circle-check">
      {P.active}
    </Badge>
  ) : (
    <Badge kind="badge-neutral" icon="x">
      {P.deactivated}
    </Badge>
  );
}

interface RowProps {
  tooltip: boolean;
  canManage: (a: AccountRow) => boolean;
  onManage: (a: AccountRow) => void;
}

function ManageCell({ a, canManage, onManage }: { a: AccountRow } & Omit<RowProps, 'tooltip'>) {
  return canManage(a) ? (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={() => onManage(a)}
      aria-label={`${P.manage}: ${a.name}`}
    >
      {P.manage}
    </button>
  ) : (
    <span className="font-caption muted">{P.managedByOwner}</span>
  );
}

/** Name and Role headers (LAYOUT-014 §4.11): a button in the th; only the sorted one has aria-sort. */
function SortHeader({
  column,
  label,
  sort,
  onSort,
}: {
  column: 'name' | 'role';
  label: string;
  sort: AccountSort;
  onSort?: (s: AccountSort) => void;
}) {
  if (!onSort) return <th scope="col">{label}</th>;
  const s = sortColumn(sort);
  const sorted = s.column === column;
  return (
    <th
      scope="col"
      className="sortable"
      aria-sort={sorted ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" className="sort" onClick={() => onSort(nextSort(sort, column))}>
        <span className="sort-label">{label}</span>
        <Icon
          name={sorted ? (s.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevrons-up-down'}
          size={16}
        />
      </button>
    </th>
  );
}

/** Desktop table (G4.3). No Veterinarian column, for any viewer (LAYOUT-014 §4.12). */
function AccountsTable({
  rows,
  caption,
  sort,
  onSort,
  empty,
  ...rp
}: RowProps & {
  rows: AccountRow[];
  caption: string;
  sort: AccountSort;
  onSort?: (s: AccountSort) => void;
  empty?: ReactNode;
}) {
  return (
    <div className="table-container responsive">
      <table className="data users">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <SortHeader column="name" label={P.col.name} sort={sort} onSort={onSort} />
            <th scope="col">{P.col.loginEmail}</th>
            <SortHeader column="role" label={P.col.role} sort={sort} onSort={onSort} />
            <th scope="col">{P.col.countPermission}</th>
            <th scope="col">{P.col.status}</th>
            <th scope="col">{P.col.actions}</th>
          </tr>
        </thead>
        <tbody>
          {empty ? (
            <tr className="empty-row">
              <td colSpan={6}>{empty}</td>
            </tr>
          ) : (
            rows.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.name}</th>
                <td>{a.email}</td>
                <td>
                  <RoleTag role={a.role} tooltip={rp.tooltip} />
                </td>
                <td>{countCell(a)}</td>
                <td>
                  <StatusBadge a={a} />
                </td>
                <td>
                  <ManageCell a={a} canManage={rp.canManage} onManage={rp.onManage} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Compact cards (LAYOUT-014 §2 phone order). No Veterinarian line. The card isn't a target. */
function AccountCards({
  rows,
  empty,
  ...rp
}: RowProps & { rows: AccountRow[]; empty?: ReactNode }) {
  if (empty)
    return (
      <div className="card-list">
        <div className="card">{empty}</div>
      </div>
    );
  return (
    <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {rows.map((a) => (
        <li key={a.id} className="card account-card">
          <p className="account-card-name">{a.name}</p>
          <dl className="account-card-list">
            <dt>{P.col.loginEmail}</dt>
            <dd>{a.email}</dd>
            <dt>{P.col.role}</dt>
            <dd>
              <RoleTag role={a.role} tooltip={rp.tooltip} />
            </dd>
            <dt>{P.col.countPermission}</dt>
            <dd>{countCell(a)}</dd>
            <dt>{P.col.status}</dt>
            <dd>
              <StatusBadge a={a} />
            </dd>
          </dl>
          <div>
            <ManageCell a={a} canManage={rp.canManage} onManage={rp.onManage} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Filtered to zero" panel (LAYOUT-014 §4.11 "No results"), inside the table body or a card. */
function NoResults({ line, onClear }: { line: string; onClear: () => void }) {
  return (
    <div className="no-results">
      <Icon name="search" size={28} />
      <p className="no-results-line">{line}</p>
      <button type="button" className="btn btn-tertiary" onClick={onClear}>
        {P.clearSearchAndFilters}
      </button>
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="field filter-select">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const roleFilterOptions = [
  { value: '', label: P.allRoles },
  ...ROLES.map((r) => ({ value: r, label: P.roleFilterOption[r] })),
];
const accessFilterOptions = [
  { value: '', label: P.accessOption.all },
  { value: 'with', label: P.accessOption.with },
  { value: 'without', label: P.accessOption.without },
];

/** The compact "Filters and sort" sheet body: drafts until Apply (LAYOUT-014 §4.11, G4.4). */
function FiltersSheetBody({
  sort,
  role,
  access,
  onApply,
}: {
  sort: AccountSort;
  role: Role | null;
  access: AccessFilter | null;
  onApply: (v: { sort: AccountSort; role: Role | null; access: AccessFilter | null }) => void;
}) {
  const [dSort, setDSort] = useState(sort);
  const [dRole, setDRole] = useState(role);
  const [dAccess, setDAccess] = useState(access);
  const name = useId();
  return (
    <div className="form-stack sheet-body">
      <fieldset className="field">
        <legend>{P.sortBy}</legend>
        <div className="radio-stack">
          {ACCOUNT_SORTS.map((s) => (
            <label key={s} className="radio">
              <input
                type="radio"
                name={name}
                value={s}
                checked={dSort === s}
                onChange={() => setDSort(s)}
              />
              {P.sortOption[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <FilterSelect
        id="sheet-role"
        label={P.role}
        value={dRole ?? ''}
        onChange={(v) => setDRole((v || null) as Role | null)}
        options={roleFilterOptions}
      />
      <FilterSelect
        id="sheet-access"
        label={P.controlledDrugAccess}
        value={dAccess ?? ''}
        onChange={(v) => setDAccess((v || null) as AccessFilter | null)}
        options={accessFilterOptions}
      />
      <div className="sheet-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onApply({ sort: dSort, role: dRole, access: dAccess })}
        >
          {P.apply}
        </button>
        <button
          type="button"
          className="btn btn-tertiary"
          onClick={() => {
            setDRole(null);
            setDAccess(null);
          }}
        >
          {P.clearFilters}
        </button>
      </div>
    </div>
  );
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
  // Search, filters, sort and the tooltip are for the Owner and IM only (LAYOUT-014 §4.5,
  // §4.11). The page already refuses everyone else (NotAvailable); this keeps the component honest.
  const admin = isAdminRole(viewerRole);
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

  // List state. All of it resets when leaving the screen (A9): it lives in this component.
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [access, setAccess] = useState<AccessFilter | null>(null);
  const [sort, setSort] = useState<AccountSort>(DEFAULT_ACCOUNT_SORT);
  const [lastChange, setLastChange] = useState<'filter' | 'sort' | null>(null);
  const [deactOpen, setDeactOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const accessPillRef = useRef<HTMLButtonElement>(null);
  const clearAllRef = useRef<HTMLButtonElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const deactId = useId();

  useEffect(() => {
    if (query === appliedQuery) return;
    const t = window.setTimeout(() => {
      setAppliedQuery(query);
      setLastChange('filter');
    }, SEARCH_PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [query, appliedQuery]);

  const filters = { query: admin ? appliedQuery : '', role, access };
  const view = accountListView(accounts, filters, sort);
  const { activeTotal: n, deactivatedTotal: dn } = view;
  const m = view.active.length;
  const dm = view.deactivated.length;

  const clearSearch = () => {
    setQuery('');
    setAppliedQuery('');
    setLastChange('filter');
  };
  const clearAll = () => {
    setQuery('');
    setAppliedQuery('');
    setRole(null);
    setAccess(null);
    setLastChange('filter');
    searchRef.current?.focus();
  };
  const changeSort = (s: AccountSort) => {
    setSort(s);
    setLastChange('sort');
  };
  const removeRole = () => {
    flushSync(() => {
      setRole(null);
      setLastChange('filter');
    });
    (accessPillRef.current ?? searchRef.current)?.focus();
  };
  const removeAccess = () => {
    flushSync(() => {
      setAccess(null);
      setLastChange('filter');
    });
    // The last pill: Clear all goes with the pill row, so focus goes to search, as Clear all does.
    (clearAllRef.current?.isConnected ? clearAllRef.current : searchRef.current)?.focus();
  };

  const rowProps: RowProps = {
    tooltip: admin,
    canManage,
    onManage: (a) => setOpen({ kind: 'manage', id: a.id }),
  };
  const filterCount = activeFilterCount(filters);
  const showControls = admin && !onlyOwner;

  const noActive = view.narrowed && m === 0;
  const noActiveLine = dm > 0 ? P.noActiveMatchButDeactivated(dm) : P.noActiveMatch;
  const noResults = noActive ? <NoResults line={noActiveLine} onClear={clearAll} /> : undefined;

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
      <div className="users-list">
        {showControls ? (
          <>
            <div className="filter-bar users-filter-bar">
              <div className="field search-field">
                <label htmlFor="users-search">{P.searchByName}</label>
                <div className="search-wrap">
                  <Icon name="search" />
                  <input
                    ref={searchRef}
                    id="users-search"
                    type="search"
                    className="input"
                    placeholder={P.searchPlaceholder}
                    autoComplete="off"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && query) {
                        e.preventDefault();
                        clearSearch();
                      }
                    }}
                  />
                  {query ? (
                    <button
                      type="button"
                      className="icon-button search-clear"
                      aria-label={P.clearSearch}
                      onClick={() => {
                        clearSearch();
                        searchRef.current?.focus();
                      }}
                    >
                      <Icon name="x" />
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="users-filter-desktop">
                <FilterSelect
                  id="users-role"
                  label={P.role}
                  value={role ?? ''}
                  onChange={(v) => {
                    setRole((v || null) as Role | null);
                    setLastChange('filter');
                  }}
                  options={roleFilterOptions}
                />
                <FilterSelect
                  id="users-access"
                  label={P.controlledDrugAccess}
                  value={access ?? ''}
                  onChange={(v) => {
                    setAccess((v || null) as AccessFilter | null);
                    setLastChange('filter');
                  }}
                  options={accessFilterOptions}
                />
              </div>
              <div className="users-filter-compact">
                <button
                  ref={filtersButtonRef}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setSheetKey((k) => k + 1);
                    setSheetOpen(true);
                  }}
                >
                  <Icon name="funnel" />
                  {P.filtersAndSort}
                  {filterCount > 0 ? ` (${filterCount})` : ''}
                </button>
              </div>
            </div>
            {role || access ? (
              <div className="filter-pills">
                {role ? (
                  <button
                    type="button"
                    className="btn btn-secondary filter-pill"
                    aria-label={P.removeRolePill(role)}
                    onClick={removeRole}
                  >
                    {P.rolePill(role)}
                    <Icon name="x" size={16} />
                  </button>
                ) : null}
                {access ? (
                  <button
                    ref={accessPillRef}
                    type="button"
                    className="btn btn-secondary filter-pill"
                    aria-label={P.removeAccessPill(access === 'with')}
                    onClick={removeAccess}
                  >
                    {P.accessPill(access === 'with')}
                    <Icon name="x" size={16} />
                  </button>
                ) : null}
                <button
                  ref={clearAllRef}
                  type="button"
                  className="btn btn-tertiary"
                  onClick={clearAll}
                >
                  {P.clearAll}
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        <p role="status" className="font-small muted users-count">
          {view.narrowed ? P.activeAccountsOf(m, n) : P.activeAccounts(n)}
          {view.narrowed && dn > 0 && lastChange ? (
            <span className="visually-hidden">. {P.deactivatedMatch(dm, dn)}</span>
          ) : null}
          {lastChange === 'sort' ? (
            <span className="visually-hidden">. {P.sortedBy[sort]}</span>
          ) : null}
        </p>
        <AccountsTable
          rows={view.active}
          caption={P.activeCaption}
          sort={sort}
          onSort={admin ? changeSort : undefined}
          empty={noResults}
          {...rowProps}
        />
        <AccountCards rows={view.active} empty={noResults} {...rowProps} />
      </div>
      {dn > 0 ? (
        <section className="deactivated-section">
          <h2>
            <button
              type="button"
              className="disclosure"
              aria-expanded={deactOpen}
              aria-controls={deactId}
              onClick={() => setDeactOpen((o) => !o)}
            >
              <Icon name={deactOpen ? 'chevron-down' : 'chevron-right'} />
              <span className="font-h4">
                {view.narrowed ? P.deactivatedSectionOf(dm, dn) : P.deactivatedSection(dn)}
              </span>
            </button>
          </h2>
          <div id={deactId} className="deactivated-content" hidden={!deactOpen}>
            {dm === 0 ? (
              <p className="font-small muted">{P.noDeactivatedMatch}</p>
            ) : (
              <>
                <AccountsTable
                  rows={view.deactivated}
                  caption={P.deactivatedCaption}
                  sort={sort}
                  onSort={admin ? changeSort : undefined}
                  {...rowProps}
                />
                <AccountCards rows={view.deactivated} {...rowProps} />
              </>
            )}
          </div>
        </section>
      ) : null}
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

      {showControls ? (
        <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={P.filtersAndSort}>
          <FiltersSheetBody
            key={sheetKey}
            sort={sort}
            role={role}
            access={access}
            onApply={(v) => {
              setSort(v.sort);
              setRole(v.role);
              setAccess(v.access);
              setLastChange(v.sort !== sort ? 'sort' : 'filter');
              setSheetOpen(false);
            }}
          />
        </Sheet>
      ) : null}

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
